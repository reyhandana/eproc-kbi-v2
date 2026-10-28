import { getActorInstansiId } from './eprocStruktur.js';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { mapLegacyContractStatus } from './eprocContractHelpers.js';
import {
    DEFAULT_CRITERIA,
    EVAL_BLOCKS_VENDOR,
    EVAL_MSG,
    REVIEW_KINDS,
    REVIEW_STATUSES,
    assertCanEditScores,
    nextReviewStatus,
    parseRevisionHistory,
    parseRevisionReason,
    parseReviewMeta,
    parseScoreInputs,
    planRevision,
    resolveEvalSort,
    summarizeVendor,
    weightedTotal,
    type ScoreInput,
    type ScoreScale,
} from './eprocContractVendorEvalHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { type EprocCtx } from './eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';

/** Konteks pemanggil handler modul penilaian. */
export type VendorEvalCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas baris yang dilihat aktor. */
type EvalScope = { kind: 'tenant' } | { kind: 'pic'; userId: string } | { kind: 'none' };

/** Kolom header kontrak yang dipakai bila sudah ada. */
type ContractColumns = {
    title: boolean;
    type: boolean;
    pic: boolean;
    nomor: boolean;
};

/** Grup yang melihat seluruh kontrak tenant. */
const BROAD_GROUPS = ['developer', 'tim-pengadaan', 'executive'] as const;

/** Grup yang boleh mengisi dan mengajukan. */
const EDITOR_GROUPS = ['developer', 'tim-pengadaan'] as const;

/** Grup yang boleh meninjau, menyetujui, dan mengunci. */
const APPROVER_GROUPS = ['developer', 'tim-pengadaan'] as const;

/** Status kontrak yang boleh dinilai. */
const EVAL_PHASE = new Set(['active', 'completed', 'suspended', 'closed']);

/** Angka dari count Postgres. */
function num(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** ID yang dikembalikan insert Postgres. */
function insertedId(rows: unknown, key: string): string {
    const first = Array.isArray(rows) ? rows[0] : rows;
    if (first && typeof first === 'object') return String((first as Record<string, unknown>)[key] ?? '');
    return String(first ?? '');
}

/** Instansi actor untuk baris kontrak/penilaian (`instansi_id`). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate(EVAL_MSG.TENANT);
    }
    return instansiId;
}

/** Pastikan tabel penilaian ada. */
async function assertEvalTables(knex: Knex): Promise<void> {
    for (const name of ['contract', 'vendor_performance_criterion', 'vendor_performance_review', 'vendor_performance_scores'] as const) {
        if (!(await knex.schema.hasTable(name))) throw errValidate(EVAL_MSG.NOT_AVAILABLE);
    }
}

/** Kolom header yang relevan. */
async function loadColumns(knex: Knex): Promise<ContractColumns> {
    const [title, type, pic, nomor] = await Promise.all([
        knex.schema.hasColumn('contract', 'contract_title'),
        knex.schema.hasColumn('contract', 'contract_type'),
        knex.schema.hasColumn('contract', 'pic_user_id'),
        knex.schema.hasColumn('contract', 'contract_nomor'),
    ]);
    return { title, type, pic, nomor };
}

/** User anggota satu grup? */
async function hasGroup(knex: Knex, userId: string, groupId: string): Promise<boolean> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) return false;
    const row = await knex('fw_group_has_users').where({ user_id: userId, group_id: groupId }).first('user_id');
    return row !== undefined;
}

/** User anggota salah satu grup? */
async function hasAnyGroup(knex: Knex, userId: string, groups: readonly string[]): Promise<boolean> {
    for (const groupId of groups) {
        if (await hasGroup(knex, userId, groupId)) return true;
    }
    return false;
}

/** Tolak bila aktor tidak punya salah satu grup yang diminta. */
async function assertGroups(knex: Knex, userId: string, groups: readonly string[], message: string): Promise<void> {
    if (!(await hasAnyGroup(knex, userId, groups))) throw errRbac(message);
}

/** Lingkup baris menurut peran. Penyedia tidak menilai. */
async function resolveScope(knex: Knex, ctx: VendorEvalCtx): Promise<EvalScope> {
    if (await hasAnyGroup(knex, ctx.userId, BROAD_GROUPS)) return { kind: 'tenant' };
    if (await hasGroup(knex, ctx.userId, 'contract-owner')) return { kind: 'pic', userId: ctx.userId };
    return { kind: 'none' };
}

/** Terapkan lingkup ke query beralias `c`. */
function applyScope(q: Knex.QueryBuilder, scope: EvalScope, hasPic: boolean): Knex.QueryBuilder {
    if (scope.kind === 'none') return q.whereRaw('1 = 0');
    if (scope.kind === 'pic') {
        if (!hasPic) return q.whereRaw('1 = 0');
        return q.andWhere('c.pic_user_id', scope.userId);
    }
    return q;
}

/** Status kanonik header kontrak. */
function contractStatus(row: Record<string, unknown>): string {
    try {
        return mapLegacyContractStatus(String(row.contract_status ?? ''));
    } catch {
        return '';
    }
}

/** Jejak audit bila tabel ada. */
async function audit(
    knex: Knex,
    ctx: VendorEvalCtx,
    tenantId: string,
    id: string,
    action: string,
    before: unknown,
    after: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, {
        tenantId,
        entity: 'vendor_performance_review',
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Notifikasi non-kritis ke PIC kontrak. */
async function notifyPic(knex: Knex, picUserId: unknown, actorId: string, judul: string, pesan: string, reviewId: string): Promise<void> {
    const target = String(picUserId ?? '').trim();
    if (!target || target === actorId) return;
    try {
        await eprocNotify(knex, {
            user_id: target,
            jenis: 'info',
            judul,
            pesan,
            module_id: 'contract-vendor-eval',
            entity_type: 'vendor_performance_review',
            entity_id: reviewId,
        });
    } catch {
        /* pengingat tidak menggagalkan penilaian */
    }
}

/** Isi indikator bawaan bila tenant belum punya. */
async function ensureDefaultCriteria(knex: Knex, instansiId: string, userId: string): Promise<void> {
    await knex.transaction(async (trx) => {
        await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`vendor-perf:${instansiId}`]);
        const existing = await trx('vendor_performance_criterion').where({ instansi_id: instansiId }).count({ c: '*' }).first();
        if (num(existing?.c) > 0) return;
        await trx('vendor_performance_criterion').insert(DEFAULT_CRITERIA.map((row) => ({
            instansi_id: instansiId,
            criterion_kode: row.kode,
            criterion_nama: row.nama,
            criterion_bobot: row.bobot,
            criterion_urutan: row.urutan,
            criterion_aktif: true,
            created_by: userId,
            updated_by: userId,
        })));
    });
}

/** Indikator aktif tenant, urut. */
async function loadActiveCriteria(knex: Knex, instansiId: string): Promise<Record<string, unknown>[]> {
    return knex('vendor_performance_criterion')
        .where({ instansi_id: instansiId, criterion_aktif: true })
        .orderBy('criterion_urutan', 'asc')
        .select(
            'vendor_performance_criterion_id',
            'criterion_kode',
            'criterion_nama',
            'criterion_bobot',
            'criterion_urutan',
        ) as Promise<Record<string, unknown>[]>;
}

/** Pasangkan nilai klien ke bobot tersimpan, lalu hitung total. */
function buildLines(criteria: Record<string, unknown>[], inputs: ScoreInput[], scale: ScoreScale) {
    const byId = new Map(inputs.map((row) => [row.criterionId, row]));
    if (byId.size !== inputs.length) throw errValidate(EVAL_MSG.CRITERION);
    const known = new Set(criteria.map((row) => String(row.vendor_performance_criterion_id)));
    for (const input of inputs) {
        if (!known.has(input.criterionId)) throw errValidate(EVAL_MSG.CRITERION);
    }
    if (inputs.length !== criteria.length) throw errValidate(EVAL_MSG.SCORE_MISSING);
    const lines = criteria.map((row) => {
        const id = String(row.vendor_performance_criterion_id);
        const input = byId.get(id);
        if (!input) throw errValidate(EVAL_MSG.SCORE_MISSING);
        return {
            criterionId: id,
            weight: Number(row.criterion_bobot),
            score: input.score,
            comment: input.comment,
        };
    });
    return { lines, total: weightedTotal(lines, scale) };
}

/** Header kontrak dalam lingkup aktor. */
async function fetchContract(
    knex: Knex,
    instansiId: string,
    contractId: string,
    scope: EvalScope,
    hasPic: boolean,
): Promise<Record<string, unknown>> {
    let q = knex('contract as c').where({ 'c.instansi_id': instansiId, 'c.contract_id': contractId });
    q = applyScope(q, scope, hasPic);
    const row = (await q.first()) as Record<string, unknown> | undefined;
    if (row) return row;
    const exists = await knex('contract').where({ instansi_id: instansiId, contract_id: contractId }).first('contract_id');
    if (exists) throw errRbac(scope.kind === 'pic' ? EVAL_MSG.PIC_ONLY : EVAL_MSG.CONTRACT_NOT_FOUND);
    throw errValidate(EVAL_MSG.CONTRACT_NOT_FOUND);
}

/** Ringkas baris daftar. */
function mapReviewRow(row: Record<string, unknown>, scores: Record<string, unknown>[]): Record<string, unknown> {
    const id = String(row.vendor_performance_review_id);
    return {
        vendor_performance_review_id: id,
        contract_id: row.contract_id,
        contract_nomor: row.contract_nomor ?? null,
        contract_title: row.contract_title ?? null,
        contract_type: row.contract_type ?? null,
        vendor_id: row.vendor_id,
        vendor_nama: row.vendor_nama ?? null,
        review_jenis: row.review_jenis,
        review_periode_mulai: row.review_periode_mulai,
        review_periode_selesai: row.review_periode_selesai,
        reviewer_id: row.reviewer_id,
        reviewer_nama: row.reviewer_nama ?? null,
        score_scale: row.score_scale,
        nilai_lulus: row.nilai_lulus == null ? null : Number(row.nilai_lulus),
        total_score: row.total_score == null ? null : Number(row.total_score),
        review_status: row.review_status,
        review_catatan: row.review_catatan,
        review_bukti: row.review_bukti,
        revision_reason: row.revision_reason,
        revision_history: parseRevisionHistory(row.revision_history),
        finalized_at: row.finalized_at ?? null,
        blocks_vendor: EVAL_BLOCKS_VENDOR,
        scores: scores.filter((score) => String(score.vendor_performance_review_id) === id),
    };
}

/** Akses modul: hitungan dalam lingkup. */
export async function dataList(knex: Knex, ctx: VendorEvalCtx) {
    await assertEvalTables(knex);
    await instansiOf(knex, ctx, {});
    const instansiId = await instansiOf(knex, ctx, {});
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    let q = knex('vendor_performance_review as r')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
        })
        .where('r.instansi_id', instansiId);
    q = applyScope(q, scope, columns.pic);
    const totalRow = (await q.clone().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const finalRow = (await q.clone().where('r.review_status', 'finalized').count({ c: '*' }).first()) as { c?: unknown } | undefined;
    return {
        review_total: num(totalRow?.c),
        finalized_total: num(finalRow?.c),
        blocks_vendor: EVAL_BLOCKS_VENDOR,
        pic_scope: scope.kind === 'pic',
    };
}

/** Daftar indikator aktif. Bobot bawaan diisi bila tenant masih kosong. */
export async function criterionList(knex: Knex, ctx: VendorEvalCtx) {
    await assertEvalTables(knex);
    await instansiOf(knex, ctx, {});
    const instansiId = await instansiOf(knex, ctx, {});
    await ensureDefaultCriteria(knex, instansiId, ctx.userId);
    const rows = await loadActiveCriteria(knex, instansiId);
    return rows.map((row) => ({
        vendor_performance_criterion_id: row.vendor_performance_criterion_id,
        criterion_kode: row.criterion_kode,
        criterion_nama: row.criterion_nama,
        criterion_bobot: Number(row.criterion_bobot),
        criterion_urutan: Number(row.criterion_urutan),
    }));
}

/** Satu penilaian beserta skor indikator, dalam lingkup aktor. */
export async function reviewGet(knex: Knex, ctx: VendorEvalCtx, params: Record<string, unknown>) {
    await assertEvalTables(knex);
    await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const reviewId = String(params.vendor_performance_review_id ?? params.review_id ?? '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewId)) {
        throw errValidate(EVAL_MSG.ID);
    }
    const select: (string | Knex.Raw)[] = [
        'r.vendor_performance_review_id',
        'r.contract_id',
        'r.vendor_id',
        'r.review_jenis',
        'r.review_periode_mulai',
        'r.review_periode_selesai',
        'r.reviewer_id',
        'r.score_scale',
        'r.nilai_lulus',
        'r.total_score',
        'r.review_status',
        'r.review_catatan',
        'r.review_bukti',
        'r.revision_reason',
        'r.revision_history',
        'r.finalized_at',
        'r.created_at',
    ];
    if (columns.title) select.push('c.contract_title');
    if (columns.nomor) select.push('c.contract_nomor');
    if (columns.type) select.push('c.contract_type');

    let q = knex('vendor_performance_review as r')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
        })
        .where({ 'r.instansi_id': instansiId, 'r.vendor_performance_review_id': reviewId });
    q = applyScope(q, scope, columns.pic);
    if (await knex.schema.hasTable('vendor')) {
        q = q.leftJoin('vendor as v', 'v.vendor_id', 'r.vendor_id');
        select.push('v.vendor_nama');
    }
    if (await knex.schema.hasTable('fw_users')) {
        q = q.leftJoin('fw_users as u', 'u.user_id', 'r.reviewer_id');
        select.push('u.nama as reviewer_nama');
    }
    const row = (await q.select(select).first()) as Record<string, unknown> | undefined;
    if (!row) {
        const exists = await knex('vendor_performance_review')
            .where({ instansi_id: instansiId, vendor_performance_review_id: reviewId })
            .first('vendor_performance_review_id');
        if (exists && scope.kind === 'pic') throw errRbac(EVAL_MSG.PIC_ONLY);
        throw errValidate(EVAL_MSG.NOT_FOUND);
    }
    const scores = (await knex('vendor_performance_scores as s')
        .join('vendor_performance_criterion as k', 'k.vendor_performance_criterion_id', 's.vendor_performance_criterion_id')
        .where('s.vendor_performance_review_id', reviewId)
        .orderBy('k.criterion_urutan', 'asc')
        .select(
            's.vendor_performance_review_id',
            's.vendor_performance_criterion_id',
            's.score_bobot',
            's.score_nilai',
            's.score_catatan',
            'k.criterion_nama',
            'k.criterion_kode',
        )) as Record<string, unknown>[];
    const mappedScores = scores.map((score) => ({
        vendor_performance_review_id: score.vendor_performance_review_id,
        vendor_performance_criterion_id: score.vendor_performance_criterion_id,
        criterion_nama: score.criterion_nama,
        criterion_kode: score.criterion_kode,
        bobot: Number(score.score_bobot),
        nilai: Number(score.score_nilai),
        catatan: score.score_catatan,
    }));
    return mapReviewRow(row, mappedScores);
}

/** Daftar penilaian beserta nilai indikator pada halaman ini. */
export async function reviewList(knex: Knex, ctx: VendorEvalCtx, params: Record<string, unknown>) {
    await assertEvalTables(knex);
    await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const { page, limit, offset } = parsePageLimit(params, 20);
    const sort = resolveEvalSort(params.sort_field, params.sort_order);
    const status = String(params.review_status ?? params.status ?? '').trim();
    const jenis = String(params.review_jenis ?? '').trim();
    const contractId = String(params.contract_id ?? '').trim();

    let base = knex('vendor_performance_review as r')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
        })
        .where('r.instansi_id', instansiId);
    base = applyScope(base, scope, columns.pic);
    if (contractId) base = base.andWhere('r.contract_id', contractId);
    if (jenis && (REVIEW_KINDS as readonly string[]).includes(jenis)) base = base.andWhere('r.review_jenis', jenis);
    const keywordColumns = [
        columns.title ? 'c.contract_title' : '',
        columns.nomor ? 'c.contract_nomor' : '',
    ].filter(Boolean);
    base = applyKeywordIlike(base, String(params.keyword ?? params.q ?? ''), keywordColumns);

    const summaryRows = (await base.clone()
        .groupBy('r.review_status')
        .select('r.review_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const name of REVIEW_STATUSES) statusCounts[name] = 0;
    for (const row of summaryRows) statusCounts[String(row.review_status)] = num(row.c);

    let filtered = base.clone();
    if (status && (REVIEW_STATUSES as readonly string[]).includes(status)) filtered = filtered.andWhere('r.review_status', status);
    const totalRow = (await filtered.clone().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const total = num(totalRow?.c);

    const select: (string | Knex.Raw)[] = [
        'r.vendor_performance_review_id',
        'r.contract_id',
        'r.vendor_id',
        'r.review_jenis',
        'r.review_periode_mulai',
        'r.review_periode_selesai',
        'r.reviewer_id',
        'r.score_scale',
        'r.nilai_lulus',
        'r.total_score',
        'r.review_status',
        'r.review_catatan',
        'r.review_bukti',
        'r.revision_reason',
        'r.revision_history',
        'r.finalized_at',
        'r.created_at',
    ];
    if (columns.title) select.push('c.contract_title');
    if (columns.nomor) select.push('c.contract_nomor');
    if (columns.type) select.push('c.contract_type');

    let list = filtered.clone().orderBy(sort.column, sort.dir).offset(offset).limit(limit);
    if (await knex.schema.hasTable('vendor')) {
        list = list.leftJoin('vendor as v', 'v.vendor_id', 'r.vendor_id');
        select.push('v.vendor_nama');
    }
    if (await knex.schema.hasTable('fw_users')) {
        list = list.leftJoin('fw_users as u', 'u.user_id', 'r.reviewer_id');
        select.push('u.nama as reviewer_nama');
    }
    const rows = (await list.select(select)) as Record<string, unknown>[];
    const ids = rows.map((row) => String(row.vendor_performance_review_id));
    const scores = ids.length
        ? (await knex('vendor_performance_scores as s')
            .join('vendor_performance_criterion as k', 'k.vendor_performance_criterion_id', 's.vendor_performance_criterion_id')
            .whereIn('s.vendor_performance_review_id', ids)
            .orderBy('k.criterion_urutan', 'asc')
            .select(
                's.vendor_performance_review_id',
                's.vendor_performance_criterion_id',
                's.score_bobot',
                's.score_nilai',
                's.score_catatan',
                'k.criterion_nama',
                'k.criterion_kode',
            )) as Record<string, unknown>[]
        : [];
    const mappedScores = scores.map((score) => ({
        vendor_performance_review_id: score.vendor_performance_review_id,
        vendor_performance_criterion_id: score.vendor_performance_criterion_id,
        criterion_nama: score.criterion_nama,
        criterion_kode: score.criterion_kode,
        bobot: Number(score.score_bobot),
        nilai: Number(score.score_nilai),
        catatan: score.score_catatan,
    }));

    return {
        ...listResponse(rows.map((row) => mapReviewRow(row, mappedScores)), total, page, limit),
        summary: {
            status_counts: statusCounts,
            blocks_vendor: EVAL_BLOCKS_VENDOR,
        },
    };
}

/** Simpan draf, atau revisi final bila ada alasan. Tidak mengubah status penyedia. */
export async function reviewUpsert(knex: Knex, ctx: VendorEvalCtx, params: Record<string, unknown>) {
    await assertEvalTables(knex);
    await assertGroups(knex, ctx.userId, EDITOR_GROUPS, EVAL_MSG.EDIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const meta = parseReviewMeta(params);
    const inputs = parseScoreInputs(params.scores, meta.scale);
    const reason = parseRevisionReason(params.revision_reason);
    await ensureDefaultCriteria(knex, instansiId, ctx.userId);
    const criteria = await loadActiveCriteria(knex, instansiId);
    const { lines, total } = buildLines(criteria, inputs, meta.scale);
    const contract = await fetchContract(knex, instansiId, meta.contractId, scope, columns.pic);
    if (!EVAL_PHASE.has(contractStatus(contract))) throw errValidate(EVAL_MSG.CONTRACT_PHASE);
    const vendorId = String(contract.vendor_id ?? '').trim();
    if (!vendorId) throw errValidate(EVAL_MSG.VENDOR_MISSING);

    const saved = await knex.transaction(async (trx) => {
        const existing = meta.id
            ? (await trx('vendor_performance_review')
                .where({ instansi_id: instansiId, vendor_performance_review_id: meta.id, contract_id: meta.contractId })
                .first()) as Record<string, unknown> | undefined
            : undefined;
        if (meta.id && !existing) throw errValidate(EVAL_MSG.NOT_FOUND);
        const mode = existing ? assertCanEditScores(String(existing.review_status), reason) : 'update';
        const revision = mode === 'revise'
            ? planRevision({
                status: 'finalized',
                total: existing?.total_score == null ? null : Number(existing.total_score),
                reason,
                history: parseRevisionHistory(existing?.revision_history),
                at: new Date().toISOString(),
                by: ctx.userId,
            })
            : null;
        const payload = {
            review_jenis: meta.jenis,
            review_periode_mulai: meta.periodeMulai,
            review_periode_selesai: meta.periodeSelesai,
            reviewer_id: meta.reviewerId || (existing ? String(existing.reviewer_id ?? ctx.userId) : ctx.userId),
            score_scale: meta.scale,
            nilai_lulus: meta.nilaiLulus,
            total_score: total,
            review_status: revision ? revision.status : 'draft',
            review_catatan: meta.catatan,
            review_bukti: meta.bukti,
            revision_reason: revision ? revision.revisionReason : existing?.revision_reason ?? null,
            revision_history: trx.raw('?::jsonb', [JSON.stringify(revision ? revision.history : parseRevisionHistory(existing?.revision_history))]),
            approved_by: revision ? null : existing?.approved_by ?? null,
            approved_at: revision ? null : existing?.approved_at ?? null,
            finalized_by: revision ? null : existing?.finalized_by ?? null,
            finalized_at: revision ? null : existing?.finalized_at ?? null,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        };
        let reviewId = meta.id ?? '';
        if (existing) {
            await trx('vendor_performance_review').where({ vendor_performance_review_id: reviewId }).update(payload);
        } else {
            const inserted = await trx('vendor_performance_review').insert({
                ...payload,
                instansi_id: instansiId,
                contract_id: meta.contractId,
                vendor_id: vendorId,
                created_by: ctx.userId,
            }).returning('vendor_performance_review_id');
            reviewId = insertedId(inserted, 'vendor_performance_review_id');
        }
        await trx('vendor_performance_scores').where({ vendor_performance_review_id: reviewId }).delete();
        await trx('vendor_performance_scores').insert(lines.map((line) => ({
            instansi_id: instansiId,
            vendor_performance_review_id: reviewId,
            vendor_performance_criterion_id: line.criterionId,
            score_bobot: line.weight,
            score_nilai: line.score,
            score_catatan: line.comment,
            created_by: ctx.userId,
            updated_by: ctx.userId,
        })));
        await audit(trx, ctx, configTenantId, reviewId, revision ? 'review_revise' : 'review_upsert', existing ?? null, {
            total_score: total,
            review_status: payload.review_status,
            blocks_vendor: EVAL_BLOCKS_VENDOR,
        });
        return { reviewId, revised: Boolean(revision) };
    });

    return {
        result: {
            ok: true,
            vendor_performance_review_id: saved.reviewId,
            total_score: total,
            blocks_vendor: EVAL_BLOCKS_VENDOR,
        },
        message: saved.revised ? 'Penilaian final dibuka kembali sebagai draf.' : 'Penilaian disimpan.',
    };
}

/** Ajukan, tinjau, setujui, atau kunci. Kunci tidak mengubah penyedia. */
async function transition(
    knex: Knex,
    ctx: VendorEvalCtx,
    params: Record<string, unknown>,
    step: 'submit' | 'approve' | 'finalize',
    message: string,
): Promise<{ result: Record<string, unknown>; message: string }> {
    await assertEvalTables(knex);
    const groups = step === 'submit' ? EDITOR_GROUPS : APPROVER_GROUPS;
    await assertGroups(knex, ctx.userId, groups, step === 'submit' ? EVAL_MSG.EDIT_DENIED : EVAL_MSG.APPROVE_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const reviewId = String(params.vendor_performance_review_id ?? params.review_id ?? '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewId)) {
        throw errValidate(EVAL_MSG.ID);
    }
    let q = knex('vendor_performance_review as r')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
        })
        .where({ 'r.instansi_id': instansiId, 'r.vendor_performance_review_id': reviewId });
    q = applyScope(q, scope, columns.pic);
    const row = (await q.first('r.*', 'c.pic_user_id')) as Record<string, unknown> | undefined;
    if (!row) {
        const exists = await knex('vendor_performance_review')
            .where({ instansi_id: instansiId, vendor_performance_review_id: reviewId })
            .first('vendor_performance_review_id');
        if (exists && scope.kind === 'pic') throw errRbac(EVAL_MSG.PIC_ONLY);
        throw errValidate(EVAL_MSG.NOT_FOUND);
    }
    const mode = step === 'approve' && String(params.mode ?? 'setujui') === 'tinjau' ? 'tinjau' : 'setujui';
    const next = nextReviewStatus(String(row.review_status), step, mode);
    const patch: Record<string, unknown> = {
        review_status: next,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (next === 'approved') {
        patch.approved_by = ctx.userId;
        patch.approved_at = knex.fn.now();
    }
    if (next === 'finalized') {
        patch.finalized_by = ctx.userId;
        patch.finalized_at = knex.fn.now();
    }
    await knex('vendor_performance_review').where({ vendor_performance_review_id: reviewId }).update(patch);
    await audit(knex, ctx, configTenantId, reviewId, `review_${step}`, { review_status: row.review_status }, {
        review_status: next,
        blocks_vendor: EVAL_BLOCKS_VENDOR,
    });
    if (next === 'submitted' || next === 'finalized') {
        const judul = next === 'finalized' ? 'Penilaian kinerja dikunci' : 'Penilaian kinerja diajukan';
        await notifyPic(knex, row.pic_user_id, ctx.userId, judul, message, reviewId);
    }
    return {
        result: {
            ok: true,
            vendor_performance_review_id: reviewId,
            review_status: next,
            blocks_vendor: EVAL_BLOCKS_VENDOR,
        },
        message,
    };
}

/** Ajukan draf. */
export async function reviewSubmit(knex: Knex, ctx: VendorEvalCtx, params: Record<string, unknown>) {
    return transition(knex, ctx, params, 'submit', 'Penilaian diajukan.');
}

/** Tandai ditinjau atau setujui. */
export async function reviewApprove(knex: Knex, ctx: VendorEvalCtx, params: Record<string, unknown>) {
    const mode = String(params.mode ?? 'setujui') === 'tinjau' ? 'tinjau' : 'setujui';
    return transition(knex, ctx, params, 'approve', mode === 'tinjau' ? 'Penilaian ditandai sedang ditinjau.' : 'Penilaian disetujui.');
}

/** Kunci penilaian final. Tidak menonaktifkan penyedia. */
export async function reviewFinalize(knex: Knex, ctx: VendorEvalCtx, params: Record<string, unknown>) {
    return transition(knex, ctx, params, 'finalize', 'Penilaian dikunci. Penyedia tidak dinonaktifkan.');
}

/** Rekap nilai final per penyedia. Filter periode dan jenis pekerjaan. */
export async function vendorScoreSummary(knex: Knex, ctx: VendorEvalCtx, params: Record<string, unknown>) {
    await assertEvalTables(knex);
    await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const vendorId = String(params.vendor_id ?? '').trim();
    if (vendorId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(vendorId)) {
        throw errValidate(EVAL_MSG.ID);
    }
    const contractType = String(params.contract_type ?? '').trim();
    const mulai = String(params.periode_mulai ?? '').trim().slice(0, 10);
    const selesai = String(params.periode_selesai ?? '').trim().slice(0, 10);
    let q = knex('vendor_performance_review as r')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
        })
        .where('r.instansi_id', instansiId);
    q = applyScope(q, scope, columns.pic);
    if (vendorId) q = q.andWhere('r.vendor_id', vendorId);
    if (contractType && columns.type) q = q.andWhere('c.contract_type', contractType);
    if (/^\d{4}-\d{2}-\d{2}$/.test(mulai)) q = q.andWhere('r.review_periode_selesai', '>=', mulai);
    if (/^\d{4}-\d{2}-\d{2}$/.test(selesai)) q = q.andWhere('r.review_periode_mulai', '<=', selesai);
    const hasVendor = await knex.schema.hasTable('vendor');
    if (hasVendor) q = q.leftJoin('vendor as v', 'v.vendor_id', 'r.vendor_id');

    const rows = (await q.clone()
        .groupBy('r.vendor_id')
        .select('r.vendor_id')
        .select(knex.raw(hasVendor ? 'max(v.vendor_nama) as vendor_nama' : 'null as vendor_nama'))
        .select(knex.raw("count(*) filter (where r.review_status = 'finalized') as finalized_count"))
        .select(knex.raw('count(distinct r.contract_id) as contract_count'))
        .select(knex.raw("avg(r.total_score) filter (where r.review_status = 'finalized') as average"))
        .select(knex.raw("count(*) filter (where r.review_status = 'finalized' and r.total_score < r.nilai_lulus) as below_passing"))) as Record<string, unknown>[];

    const flat = (await q.clone().where('r.review_status', 'finalized').select('r.total_score', 'r.nilai_lulus', 'r.review_status')) as Record<string, unknown>[];
    const overall = summarizeVendor(flat.map((row) => ({
        total: row.total_score == null ? null : Number(row.total_score),
        nilaiLulus: Number(row.nilai_lulus ?? 70),
        status: String(row.review_status),
    })));

    return {
        blocks_vendor: EVAL_BLOCKS_VENDOR,
        average: overall.average,
        finalized_count: overall.finalizedCount,
        below_passing: overall.belowPassing,
        vendors: rows.map((row) => ({
            vendor_id: row.vendor_id,
            vendor_nama: row.vendor_nama ?? null,
            average: row.average == null ? null : Math.round(Number(row.average) * 100) / 100,
            finalized_count: num(row.finalized_count),
            contract_count: num(row.contract_count),
            below_passing: num(row.below_passing),
            blocks_vendor: EVAL_BLOCKS_VENDOR,
        })),
    };
}
