import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { mapLegacyContractStatus } from './eprocContractHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { type EprocCtx } from './eprocTenant.js';
import { getActorInstansiId } from './eprocStruktur.js';
import { isVendorActor, requireOwnVendorId } from './eprocTahapContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';
import {
    PROGRESS_MSG,
    assertCanDeactivateMilestone,
    assertCumulativeVerifiedAtMost100,
    assertMilestoneWeightsSum100,
    nextMilestoneStatus,
    nextReportStatus,
    reportWriteMode,
    resolveApprovedIncrement,
    resolveMilestoneSort,
    resolveMilestoneStatusFilter,
    resolveReportSort,
    resolveReportStatusFilter,
} from './eprocContractProgressHelpers.js';

/** Konteks pemanggil handler modul progres. */
export type ProgressCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas baris yang dilihat aktor. */
type ProgressScope =
    | { kind: 'tenant' }
    | { kind: 'vendor'; vendorId: string }
    | { kind: 'pic'; userId: string };

/** Kolom header yang dipakai progres bila skrip pelaksanaan sudah jalan. */
type ProgressColumns = {
    title: boolean;
    pic: boolean;
    progress: boolean;
};

/** Grup yang melihat seluruh kontrak tenant. */
const BROAD_GROUPS = ['developer', 'tim-pengadaan', 'pengawas-teknis', 'executive'] as const;

/** Grup yang boleh mengatur milestone. */
const EDITOR_GROUPS = ['developer', 'tim-pengadaan', 'contract-owner'] as const;

/** Grup yang boleh memverifikasi laporan. */
const VERIFIER_GROUPS = ['developer', 'pengawas-teknis'] as const;

/** Grup yang boleh mengajukan laporan. */
const SUBMITTER_GROUPS = ['developer', 'tim-pengadaan', 'contract-owner', 'vendor'] as const;

/** Status kontrak yang masih boleh diubah milestone-nya. */
const MILESTONE_PHASE = new Set(['draft', 'pending_approval', 'active', 'suspended']);

/** Subquery persen resmi per milestone (alias `m`). */
const VERIFIED_SQL = `(
    SELECT COALESCE(SUM(v.progress_verification_progres), 0)
    FROM progress_verification v
    INNER JOIN progress_report pr
        ON pr.progress_report_id = v.progress_report_id
       AND pr.instansi_id = v.instansi_id
    WHERE pr.contract_milestone_id = m.contract_milestone_id
      AND pr.instansi_id = m.instansi_id
      AND pr.progress_report_status = 'approved'
      AND v.progress_verification_keputusan IN ('accepted', 'partial')
)`;

/** Angka dari count/sum Postgres. */
function num(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Instansi actor untuk baris kontrak/progres (`instansi_id`). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate(PROGRESS_MSG.TENANT);
    }
    return instansiId;
}

/** Pastikan tabel progres pelaksanaan ada. */
async function assertProgressTables(knex: Knex): Promise<void> {
    const names = ['contract', 'contract_milestone', 'progress_report', 'progress_verification'] as const;
    for (const name of names) {
        if (!(await knex.schema.hasTable(name))) {
            throw errValidate(PROGRESS_MSG.NOT_AVAILABLE);
        }
    }
}

/** Kolom header yang relevan untuk daftar dan aturan bobot. */
async function loadColumns(knex: Knex): Promise<ProgressColumns> {
    const [title, pic, progress] = await Promise.all([
        knex.schema.hasColumn('contract', 'contract_title'),
        knex.schema.hasColumn('contract', 'pic_user_id'),
        knex.schema.hasColumn('contract', 'progress_method'),
    ]);
    return { title, pic, progress };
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
async function assertGroups(
    knex: Knex,
    userId: string,
    groups: readonly string[],
    message: string,
): Promise<void> {
    if (!(await hasAnyGroup(knex, userId, groups))) throw errRbac(message);
}

/**
 * Lingkup baris: staf luas melihat tenant, PIC hanya kontrak tugasnya,
 * penyedia murni hanya kontraknya sendiri.
 */
async function resolveScope(knex: Knex, ctx: ProgressCtx): Promise<ProgressScope> {
    if (await hasAnyGroup(knex, ctx.userId, BROAD_GROUPS)) return { kind: 'tenant' };
    if (await hasGroup(knex, ctx.userId, 'contract-owner')) return { kind: 'pic', userId: ctx.userId };
    if (await isVendorActor(knex, ctx.userId)) {
        const vendorId = await requireOwnVendorId(knex, ctx.userId, PROGRESS_MSG.VENDOR_UNLINKED);
        return { kind: 'vendor', vendorId };
    }
    return { kind: 'tenant' };
}

/** Terapkan lingkup ke query beralias `c`. */
function applyScope(q: Knex.QueryBuilder, scope: ProgressScope, hasPic: boolean): Knex.QueryBuilder {
    if (scope.kind === 'vendor') {
        if (!scope.vendorId) return q.whereRaw('1 = 0');
        return q.andWhere('c.vendor_id', scope.vendorId);
    }
    if (scope.kind === 'pic') {
        if (!hasPic) return q.whereRaw('1 = 0');
        return q.andWhere('c.pic_user_id', scope.userId);
    }
    return q;
}

/** Pesan bila kontrak ada tetapi di luar lingkup aktor. */
function outOfScopeError(scope: ProgressScope): Error {
    if (scope.kind === 'vendor') return errRbac(PROGRESS_MSG.OWN_ONLY);
    if (scope.kind === 'pic') return errRbac(PROGRESS_MSG.PIC_ONLY);
    return errValidate(PROGRESS_MSG.CONTRACT_NOT_FOUND);
}

/** Header kontrak dalam lingkup aktor. */
async function fetchContract(
    knex: Knex,
    instansiId: string,
    contractId: string,
    scope: ProgressScope,
    hasPic: boolean,
): Promise<Record<string, unknown>> {
    let q = knex('contract as c').where({ 'c.instansi_id': instansiId, 'c.contract_id': contractId });
    q = applyScope(q, scope, hasPic);
    const row = (await q.first()) as Record<string, unknown> | undefined;
    if (row) return row;
    const exists = await knex('contract').where({ instansi_id: instansiId, contract_id: contractId }).first('contract_id');
    if (exists) throw outOfScopeError(scope);
    throw errValidate(PROGRESS_MSG.CONTRACT_NOT_FOUND);
}

/** Status kanonik header kontrak. */
function contractStatus(row: Record<string, unknown>): string {
    return mapLegacyContractStatus(String(row.contract_status ?? ''));
}

/** Model berbobot mewajibkan jumlah bobot aktif 100%. */
function requiresWeights(row: Record<string, unknown>, hasMethod: boolean): boolean {
    if (!hasMethod) return true;
    const method = String(row.progress_method ?? '').trim();
    return method === '' || method === 'weighted_milestone';
}

/** UUID wajib. */
function requireId(value: unknown, message: string): string {
    const text = String(value ?? '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional. */
function optionalId(value: unknown, message: string): string | null {
    if (value == null || String(value).trim() === '') return null;
    return requireId(value, message);
}

/** Teks wajib dengan batas panjang. */
function requireText(value: unknown, message: string, max: number, tooLong: string): string {
    const text = String(value ?? '').trim();
    if (!text) throw errValidate(message);
    if (text.length > max) throw errValidate(tooLong);
    return text;
}

/** Teks opsional dengan batas panjang. */
function optionalText(value: unknown, max: number, tooLong: string): string | null {
    const text = String(value ?? '').trim();
    if (!text) return null;
    if (text.length > max) throw errValidate(tooLong);
    return text;
}

/** Tanggal YYYY-MM-DD atau kosong. */
function optionalDate(value: unknown): string | null {
    if (value == null || String(value).trim() === '') return null;
    const text = String(value).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) {
        throw errValidate(PROGRESS_MSG.DATE_INVALID);
    }
    return text;
}

/** Bobot 0–100. */
function parseBobot(value: unknown): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) throw errValidate(PROGRESS_MSG.WEIGHT_RANGE);
    return Math.round(parsed * 100) / 100;
}

/** Klaim laporan di atas 0 sampai 100. */
function parseKlaim(value: unknown): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) throw errValidate(PROGRESS_MSG.CLAIM_RANGE);
    return Math.round(parsed * 100) / 100;
}

/** Volume opsional tidak negatif. */
function optionalVolume(value: unknown): number | null {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) throw errValidate(PROGRESS_MSG.VOLUME);
    return parsed;
}

/** Urutan opsional. */
function optionalUrutan(value: unknown): number | null {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9999) throw errValidate(PROGRESS_MSG.URUTAN);
    return parsed;
}

/** Bendera aktif. */
function parseAktif(value: unknown, fallback: boolean): boolean {
    if (value == null || value === '') return fallback;
    if (value === true || value === 1 || value === '1' || value === 'true') return true;
    if (value === false || value === 0 || value === '0' || value === 'false') return false;
    return fallback;
}

/** Angka persentase opsional untuk verifikasi. */
function optionalPercent(value: unknown): number | null {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw errValidate(PROGRESS_MSG.CUMULATIVE_INVALID);
    return parsed;
}

/** Ubah pelanggaran CHECK menjadi pesan pengguna. */
function reraise(err: unknown): never {
    const code = (err as { code?: string }).code;
    if (code === '23514') throw errValidate(PROGRESS_MSG.CHECK_FAILED);
    throw err;
}

/** Jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: ProgressCtx,
    tenantId: string,
    entity: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, {
        tenantId,
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Notifikasi non-kritis. */
async function notifySafe(
    knex: Knex,
    userId: string,
    judul: string,
    pesan: string,
    entityId: string,
): Promise<void> {
    const target = String(userId ?? '').trim();
    if (!target) return;
    try {
        await eprocNotify(knex, {
            user_id: target,
            jenis: 'info',
            judul,
            pesan,
            module_id: 'contract-progress',
            entity_type: 'progress_report',
            entity_id: entityId,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** User id unik, tanpa pengirim sendiri. */
async function notifyUsers(
    knex: Knex,
    userIds: string[],
    exceptUserId: string,
    judul: string,
    pesan: string,
    entityId: string,
): Promise<void> {
    const seen = new Set<string>();
    for (const userId of userIds) {
        const id = String(userId ?? '').trim();
        if (!id || id === exceptUserId || seen.has(id)) continue;
        seen.add(id);
        await notifySafe(knex, id, judul, pesan, entityId);
    }
}

/** Tanggal tersimpan menjadi YYYY-MM-DD (string atau Date lokal). */
function milestoneDayKey(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${value.getFullYear()}-${month}-${day}`;
    }
    const text = String(value ?? '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

/** Tenggat hari ini, tujuh hari ke depan, atau sudah lewat. Kosong bila masih jauh. */
function milestoneDueFlag(iso: string | null): 'soon' | 'late' | null {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const due = Date.parse(`${iso}T00:00:00Z`);
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const diff = Math.round((due - today) / 86_400_000);
    if (!Number.isFinite(diff)) return null;
    if (diff < 0) return 'late';
    if (diff <= 7) return 'soon';
    return null;
}

/** Ingatkan PIC, pengawas, dan penyedia saat tenggat milestone dekat atau terlewat. */
async function notifyMilestoneWindow(
    knex: Knex,
    ctx: ProgressCtx,
    jatuhTempo: string | null,
    judul: string,
    entityId: string,
    contract: Record<string, unknown>,
    milestonePic: string | null,
    hasPic: boolean,
): Promise<void> {
    const flag = milestoneDueFlag(jatuhTempo);
    if (!flag) return;
    const penerima = [
        ...(await pengawasIds(knex)),
        ...(await vendorUserIds(knex, String(contract.vendor_id ?? ''))),
    ];
    if (hasPic) penerima.push(String(contract.pic_user_id ?? ''));
    if (milestonePic) penerima.push(milestonePic);
    const when = flag === 'late' ? 'sudah melewati tenggat' : 'mendekati tenggat (7 hari)';
    await notifyUsers(
        knex,
        penerima,
        ctx.userId,
        flag === 'late' ? 'Milestone terlambat' : 'Milestone mendekati tenggat',
        `Milestone ${judul} ${when}.`,
        entityId,
    );
}

/** Anggota grup pengawas teknis. */
async function pengawasIds(knex: Knex): Promise<string[]> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) return [];
    const rows = (await knex('fw_group_has_users').where({ group_id: 'pengawas-teknis' }).select('user_id')) as {
        user_id?: string;
    }[];
    return rows.map((row) => String(row.user_id ?? ''));
}

/** Akun yang terhubung ke penyedia kontrak. */
async function vendorUserIds(knex: Knex, vendorId: string): Promise<string[]> {
    const id = String(vendorId ?? '').trim();
    if (!id || !(await knex.schema.hasTable('vendor_user'))) return [];
    const rows = (await knex('vendor_user').where({ vendor_id: id }).select('user_id')) as { user_id?: string }[];
    return rows.map((row) => String(row.user_id ?? ''));
}

/** Jumlah progres resmi pada satu milestone. */
async function verifiedSum(knex: Knex, instansiId: string, milestoneId: string): Promise<number> {
    const row = (await knex('progress_verification as v')
        .join('progress_report as r', 'r.progress_report_id', 'v.progress_report_id')
        .where('r.instansi_id', instansiId)
        .where('v.instansi_id', instansiId)
        .where('r.contract_milestone_id', milestoneId)
        .where('r.progress_report_status', 'approved')
        .whereIn('v.progress_verification_keputusan', ['accepted', 'partial'])
        .sum({ total: 'v.progress_verification_progres' })
        .first()) as { total?: unknown } | undefined;
    return num(row?.total);
}

/** Ambil id dari hasil insert Postgres (objek atau nilai mentah). */
function insertedId(rows: unknown, key: string): string {
    const first = Array.isArray(rows) ? rows[0] : rows;
    if (first && typeof first === 'object') {
        return String((first as Record<string, unknown>)[key] ?? '');
    }
    return String(first ?? '');
}

/** Nomor laporan berikutnya per kontrak dan tahun, di dalam transaksi. */
async function nextReportNo(trx: Knex.Transaction, instansiId: string, contractId: string, periode: string): Promise<string> {
    const year = periode.slice(0, 4);
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`prg:${instansiId}:${contractId}:${year}`]);
    const row = (await trx('progress_report')
        .where({ instansi_id: instansiId, contract_id: contractId })
        .where('progress_report_nomor', 'like', `PRG-${year}-%`)
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    return `PRG-${year}-${String(num(row?.c) + 1).padStart(4, '0')}`;
}

/** Paksa bobot aktif = 100% untuk model berbobot. */
async function assertActiveWeights(trx: Knex, instansiId: string, contractId: string): Promise<void> {
    const rows = (await trx('contract_milestone')
        .where({ instansi_id: instansiId, contract_id: contractId, contract_milestone_aktif: true })
        .select('contract_milestone_bobot')) as { contract_milestone_bobot?: unknown }[];
    assertMilestoneWeightsSum100(rows.map((row) => ({ weight: row.contract_milestone_bobot as number, active: true })));
}

/** Ringkasan hitungan status dari query milestone. */
function statusSummary(rows: Record<string, unknown>[]): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const row of rows) {
        counts[String(row.contract_milestone_status ?? '')] = num(row.c);
    }
    return counts;
}

/** Query milestone dalam lingkup, alias `m` + `c`. */
function milestoneBase(knex: Knex, instansiId: string, scope: ProgressScope, hasPic: boolean): Knex.QueryBuilder {
    let q = knex('contract_milestone as m')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'm.contract_id').andOn('c.instansi_id', '=', 'm.instansi_id');
        })
        .where('m.instansi_id', instansiId);
    q = applyScope(q, scope, hasPic);
    return q;
}

/** Ringkasan akses modul: jumlah milestone dalam lingkup. */
export async function dataList(knex: Knex, ctx: ProgressCtx) {
    await assertProgressTables(knex);
    await instansiOf(knex, ctx, {});
    const instansiId = await instansiOf(knex, ctx, {});
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const base = milestoneBase(knex, instansiId, scope, columns.pic);
    const totalRow = (await base.clone().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const awaitingRow = (await base
        .clone()
        .where('m.contract_milestone_status', 'awaiting_verification')
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    return {
        milestone_total: num(totalRow?.c),
        awaiting_verification: num(awaitingRow?.c),
        vendor_scope: scope.kind === 'vendor',
        pic_scope: scope.kind === 'pic',
    };
}

/** Daftar milestone berpaginasi plus ringkasan dan progres resmi bila satu kontrak. */
export async function milestoneList(knex: Knex, ctx: ProgressCtx, params: Record<string, unknown>) {
    await assertProgressTables(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = optionalId(params.contract_id, PROGRESS_MSG.CONTRACT_NOT_FOUND);
    if (contractId) await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    const status = resolveMilestoneStatusFilter(params.status ?? params.contract_milestone_status);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();

    let q = milestoneBase(knex, instansiId, scope, columns.pic);
    if (contractId) q = q.andWhere('m.contract_id', contractId);
    const keywordCols = ['m.contract_milestone_judul', 'm.contract_milestone_deliverable', 'c.contract_nomor'];
    if (columns.title) keywordCols.push('c.contract_title');
    q = applyKeywordIlike(q, keyword, keywordCols);

    const countRows = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('m.contract_milestone_status')
        .select('m.contract_milestone_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts = statusSummary(countRows);
    const milestoneTotal = Object.values(statusCounts).reduce((sum, value) => sum + value, 0);

    let officialProgress: number | null = null;
    let weightsOk: boolean | null = null;
    if (contractId) {
        const contract = await fetchContract(knex, instansiId, contractId, scope, columns.pic);
        const activeRows = (await knex('contract_milestone as m')
            .where({ instansi_id: instansiId, contract_id: contractId, contract_milestone_aktif: true })
            .select('m.contract_milestone_bobot', knex.raw(`${VERIFIED_SQL} as verified_percent`))) as Record<
            string,
            unknown
        >[];
        const weighted = requiresWeights(contract, columns.progress);
        if (weighted) {
            officialProgress = activeRows.reduce(
                (sum, row) => sum + (num(row.contract_milestone_bobot) * num(row.verified_percent)) / 100,
                0,
            );
            try {
                assertMilestoneWeightsSum100(
                    activeRows.map((row) => ({ weight: row.contract_milestone_bobot as number, active: true })),
                );
                weightsOk = true;
            } catch {
                weightsOk = false;
            }
        } else {
            officialProgress = activeRows.length
                ? activeRows.reduce((sum, row) => sum + num(row.verified_percent), 0) / activeRows.length
                : 0;
            weightsOk = true;
        }
        officialProgress = Math.round(officialProgress * 100) / 100;
    }

    if (status) q = q.andWhere('m.contract_milestone_status', status);
    const totalRow = (await q.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const sort = resolveMilestoneSort(params.sort_field, params.sort_order);
    const selectCols: (string | Knex.Raw)[] = [
        'm.contract_milestone_id',
        'm.contract_id',
        'm.contract_milestone_judul',
        'm.contract_milestone_bobot',
        'm.contract_milestone_mulai',
        'm.contract_milestone_selesai',
        'm.contract_milestone_jatuh_tempo',
        'm.contract_milestone_status',
        'm.contract_milestone_aktif',
        'm.contract_milestone_urutan',
        'm.pic_user_id',
        'm.contract_milestone_deliverable',
        'c.contract_nomor',
        'c.contract_status',
        'c.vendor_id',
        knex.raw(`${VERIFIED_SQL} as verified_percent`),
    ];
    if (columns.title) selectCols.push('c.contract_title');
    if (columns.progress) selectCols.push('c.progress_method');
    const rows = (await q
        .clone()
        .clearSelect()
        .select(selectCols)
        .orderBy(sort.column, sort.order)
        .orderBy('m.contract_milestone_judul', 'asc')
        .offset(offset)
        .limit(limit)) as Record<string, unknown>[];

    return {
        ...listResponse(
            rows.map((row) => ({
                ...row,
                contract_milestone_bobot: num(row.contract_milestone_bobot),
                verified_percent: num(row.verified_percent),
            })),
            num(totalRow?.c),
            page,
            limit,
        ),
        summary: {
            milestone_total: milestoneTotal,
            status_counts: statusCounts,
            awaiting_verification: statusCounts.awaiting_verification ?? 0,
            revision_required: statusCounts.revision_required ?? 0,
            completed: statusCounts.completed ?? 0,
            official_progress: officialProgress,
            weights_ok: weightsOk,
        },
    };
}

/** Tambah atau ubah satu milestone. Jumlah bobot 100% dicek saat simpan susunan atau saat ajukan. */
export async function milestoneUpsert(knex: Knex, ctx: ProgressCtx, params: Record<string, unknown>) {
    await assertProgressTables(knex);
    await assertGroups(knex, ctx.userId, EDITOR_GROUPS, PROGRESS_MSG.EDIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireId(params.contract_id, PROGRESS_MSG.CONTRACT_NOT_FOUND);
    const contract = await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    if (!MILESTONE_PHASE.has(contractStatus(contract))) throw errValidate(PROGRESS_MSG.MILESTONE_PHASE);

    const judul = requireText(params.judul ?? params.contract_milestone_judul, PROGRESS_MSG.TITLE_REQUIRED, 255, PROGRESS_MSG.TITLE_LONG);
    const bobot = parseBobot(params.bobot ?? params.contract_milestone_bobot);
    const mulai = optionalDate(params.mulai ?? params.contract_milestone_mulai);
    const selesai = optionalDate(params.selesai ?? params.contract_milestone_selesai);
    const jatuhTempo = optionalDate(params.jatuh_tempo ?? params.contract_milestone_jatuh_tempo);
    if (mulai && selesai && selesai < mulai) throw errValidate(PROGRESS_MSG.DATE_ORDER);
    const urutan = optionalUrutan(params.urutan ?? params.contract_milestone_urutan);
    const picUserId = optionalText(params.pic_user_id, 50, PROGRESS_MSG.TITLE_LONG);
    const deliverable = optionalText(
        params.deliverable ?? params.contract_milestone_deliverable,
        4000,
        PROGRESS_MSG.NOTE_LONG,
    );
    const milestoneId = optionalId(params.contract_milestone_id, PROGRESS_MSG.NOT_FOUND);
    const aktif = parseAktif(params.aktif ?? params.contract_milestone_aktif, true);

    try {
        const savedId = await knex.transaction(async (trx) => {
            if (!milestoneId) {
                const inserted = (await trx('contract_milestone')
                    .insert({
                        instansi_id: instansiId,
                        contract_id: contractId,
                        contract_milestone_judul: judul,
                        contract_milestone_bobot: bobot,
                        contract_milestone_mulai: mulai,
                        contract_milestone_selesai: selesai,
                        contract_milestone_jatuh_tempo: jatuhTempo,
                        contract_milestone_status: 'not_started',
                        contract_milestone_aktif: aktif,
                        contract_milestone_urutan: urutan,
                        pic_user_id: picUserId,
                        contract_milestone_deliverable: deliverable,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('contract_milestone_id')) as unknown;
                const id = insertedId(inserted, 'contract_milestone_id');
                await audit(trx, ctx, configTenantId, 'contract_milestone', id, 'upsert', null, { judul, bobot, aktif });
                return { id, dueChanged: Boolean(jatuhTempo) };
            }

            const existing = (await trx('contract_milestone')
                .where({ instansi_id: instansiId, contract_id: contractId, contract_milestone_id: milestoneId })
                .forUpdate()
                .first()) as Record<string, unknown> | undefined;
            if (!existing) throw errValidate(PROGRESS_MSG.NOT_FOUND);
            if (existing.contract_milestone_aktif !== false && !aktif) {
                const verified = await verifiedSum(trx, instansiId, milestoneId);
                assertCanDeactivateMilestone(verified, String(existing.contract_milestone_status ?? ''));
            }
            await trx('contract_milestone').where({ contract_milestone_id: milestoneId, instansi_id: instansiId }).update({
                contract_milestone_judul: judul,
                contract_milestone_bobot: bobot,
                contract_milestone_mulai: mulai,
                contract_milestone_selesai: selesai,
                contract_milestone_jatuh_tempo: jatuhTempo,
                contract_milestone_aktif: aktif,
                contract_milestone_urutan: urutan,
                pic_user_id: picUserId,
                contract_milestone_deliverable: deliverable,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
            await audit(trx, ctx, configTenantId, 'contract_milestone', milestoneId, 'upsert', existing, { judul, bobot, aktif });
            const previousDue = milestoneDayKey(existing.contract_milestone_jatuh_tempo);
            return { id: milestoneId, dueChanged: previousDue !== (jatuhTempo ?? '') };
        });
        if (savedId.dueChanged) {
            await notifyMilestoneWindow(
                knex,
                ctx,
                jatuhTempo,
                judul,
                savedId.id,
                contract,
                picUserId,
                columns.pic,
            );
        }
        return { result: { ok: true, contract_milestone_id: savedId.id }, message: 'Milestone berhasil disimpan.' };
    } catch (err) {
        reraise(err);
    }
}

/** Simpan bobot (dan urutan) sekaligus. Milestone aktif harus berjumlah 100%. */
export async function milestoneReorderWeights(knex: Knex, ctx: ProgressCtx, params: Record<string, unknown>) {
    await assertProgressTables(knex);
    await assertGroups(knex, ctx.userId, EDITOR_GROUPS, PROGRESS_MSG.EDIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireId(params.contract_id, PROGRESS_MSG.CONTRACT_NOT_FOUND);
    const contract = await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    if (!MILESTONE_PHASE.has(contractStatus(contract))) throw errValidate(PROGRESS_MSG.MILESTONE_PHASE);
    const items = Array.isArray(params.items) ? params.items : null;
    if (!items || items.length === 0 || items.length > 200) throw errValidate(PROGRESS_MSG.ITEMS);

    const parsed: { id: string; bobot: number; urutan: number | null }[] = [];
    const seen = new Set<string>();
    for (const item of items) {
        if (!item || typeof item !== 'object') throw errValidate(PROGRESS_MSG.ITEMS);
        const row = item as Record<string, unknown>;
        const id = requireId(row.contract_milestone_id, PROGRESS_MSG.NOT_FOUND);
        if (seen.has(id)) throw errValidate(PROGRESS_MSG.ITEMS);
        seen.add(id);
        parsed.push({
            id,
            bobot: parseBobot(row.bobot ?? row.contract_milestone_bobot),
            urutan: optionalUrutan(row.urutan ?? row.contract_milestone_urutan),
        });
    }

    try {
        await knex.transaction(async (trx) => {
            for (const item of parsed) {
                const updated = await trx('contract_milestone')
                    .where({
                        instansi_id: instansiId,
                        contract_id: contractId,
                        contract_milestone_id: item.id,
                    })
                    .update({
                        contract_milestone_bobot: item.bobot,
                        contract_milestone_urutan: item.urutan,
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    });
                if (!updated) throw errValidate(PROGRESS_MSG.NOT_FOUND);
            }
            await assertActiveWeights(trx, instansiId, contractId);
            await audit(trx, ctx, configTenantId, 'contract', contractId, 'reorder_weights', null, {
                count: parsed.length,
            });
        });
        return { result: { ok: true, contract_id: contractId }, message: 'Bobot milestone berhasil disimpan.' };
    } catch (err) {
        reraise(err);
    }
}

/** Ajukan laporan progres. Laporan yang sudah diputuskan menjadi versi baru. */
export async function progressSubmit(knex: Knex, ctx: ProgressCtx, params: Record<string, unknown>) {
    await assertProgressTables(knex);
    await assertGroups(knex, ctx.userId, SUBMITTER_GROUPS, PROGRESS_MSG.SUBMIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireId(params.contract_id, PROGRESS_MSG.CONTRACT_NOT_FOUND);
    const milestoneId = requireId(params.contract_milestone_id, PROGRESS_MSG.NOT_FOUND);
    const contract = await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    if (contractStatus(contract) !== 'active') throw errValidate(PROGRESS_MSG.CONTRACT_ACTIVE);
    const periode = optionalDate(params.periode ?? params.progress_report_periode);
    if (!periode) throw errValidate(PROGRESS_MSG.PERIOD_REQUIRED);
    const klaim = parseKlaim(params.klaim ?? params.progress_report_klaim);
    const volume = optionalVolume(params.volume ?? params.progress_report_volume);
    const uraian = requireText(
        params.uraian ?? params.progress_report_uraian,
        PROGRESS_MSG.NARRATIVE_REQUIRED,
        4000,
        PROGRESS_MSG.NOTE_LONG,
    );
    const bukti = optionalText(params.bukti_url ?? params.progress_report_bukti_url, 2000, PROGRESS_MSG.URL_LONG);
    const reportId = optionalId(params.progress_report_id, PROGRESS_MSG.NOT_FOUND);

    try {
        const saved = await knex.transaction(async (trx) => {
            const milestone = (await trx('contract_milestone')
                .where({ instansi_id: instansiId, contract_id: contractId, contract_milestone_id: milestoneId })
                .forUpdate()
                .first()) as Record<string, unknown> | undefined;
            if (!milestone) throw errValidate(PROGRESS_MSG.NOT_FOUND);
            if (milestone.contract_milestone_aktif === false) throw errValidate(PROGRESS_MSG.MILESTONE_INACTIVE);
            if (requiresWeights(contract, columns.progress)) {
                await assertActiveWeights(trx, instansiId, contractId);
            }

            let mode: 'create' | 'update' | 'new_version' = 'create';
            let parent: Record<string, unknown> | undefined;
            if (reportId) {
                parent = (await trx('progress_report')
                    .where({
                        instansi_id: instansiId,
                        contract_id: contractId,
                        progress_report_id: reportId,
                    })
                    .forUpdate()
                    .first()) as Record<string, unknown> | undefined;
                if (!parent) throw errValidate(PROGRESS_MSG.NOT_FOUND);
                if (String(parent.contract_milestone_id ?? '') !== milestoneId) throw errValidate(PROGRESS_MSG.NOT_FOUND);
                mode = reportWriteMode(String(parent.progress_report_status ?? ''));
            }

            const open = (await trx('progress_report')
                .where({ instansi_id: instansiId, contract_milestone_id: milestoneId })
                .whereIn('progress_report_status', ['submitted', 'under_review', 'revision_required'])
                .modify((builder) => {
                    if (mode === 'update' && reportId) builder.whereNot('progress_report_id', reportId);
                })
                .first('progress_report_id')) as { progress_report_id?: string } | undefined;
            if (open?.progress_report_id) throw errValidate(PROGRESS_MSG.MILESTONE_WAITING);

            const verified = await verifiedSum(trx, instansiId, milestoneId);
            assertCumulativeVerifiedAtMost100(verified, klaim);
            const milestoneStatus = nextMilestoneStatus(String(milestone.contract_milestone_status ?? ''), 'submit', verified);
            const reportStatus = nextReportStatus(mode === 'new_version' ? 'draft' : String(parent?.progress_report_status ?? ''), 'submit');

            let savedId = reportId ?? '';
            let nomor = String(parent?.progress_report_nomor ?? '');
            if (mode === 'update' && reportId) {
                await trx('progress_report').where({ progress_report_id: reportId, instansi_id: instansiId }).update({
                    progress_report_periode: periode,
                    progress_report_klaim: klaim,
                    progress_report_volume: volume,
                    progress_report_uraian: uraian,
                    progress_report_bukti_url: bukti,
                    progress_report_status: reportStatus,
                    submitted_by: ctx.userId,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            } else {
                nomor = await nextReportNo(trx, instansiId, contractId, periode);
                const versi = mode === 'new_version' ? num(parent?.progress_report_versi) + 1 : 1;
                const inserted = (await trx('progress_report')
                    .insert({
                        instansi_id: instansiId,
                        contract_id: contractId,
                        contract_milestone_id: milestoneId,
                        progress_report_nomor: nomor,
                        progress_report_periode: periode,
                        progress_report_klaim: klaim,
                        progress_report_volume: volume,
                        progress_report_uraian: uraian,
                        progress_report_bukti_url: bukti,
                        progress_report_status: reportStatus,
                        progress_report_versi: versi,
                        progress_report_induk_id: mode === 'new_version' ? reportId : null,
                        submitted_by: ctx.userId,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('progress_report_id')) as unknown;
                savedId = insertedId(inserted, 'progress_report_id');
            }

            await trx('contract_milestone')
                .where({ contract_milestone_id: milestoneId, instansi_id: instansiId })
                .update({
                    contract_milestone_status: milestoneStatus,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            await audit(trx, ctx, configTenantId, 'progress_report', savedId, 'submit', parent ?? null, {
                status: reportStatus,
                klaim,
                nomor,
            });
            return { id: savedId, nomor };
        });

        const penerima = [...(await pengawasIds(knex))];
        if (columns.pic) penerima.push(String(contract.pic_user_id ?? ''));
        const kontrakLabel = String(contract.contract_nomor ?? '').trim() || 'kontrak';
        await notifyUsers(
            knex,
            penerima,
            ctx.userId,
            'Laporan progres menunggu verifikasi',
            `Laporan ${saved.nomor} pada ${kontrakLabel} menunggu verifikasi.`,
            saved.id,
        );
        return {
            result: { ok: true, progress_report_id: saved.id },
            message: 'Laporan progres berhasil diajukan.',
        };
    } catch (err) {
        reraise(err);
    }
}

/** Verifikasi laporan: menulis putusan dan memperbarui status laporan serta milestone. */
export async function progressVerify(knex: Knex, ctx: ProgressCtx, params: Record<string, unknown>) {
    await assertProgressTables(knex);
    await assertGroups(knex, ctx.userId, VERIFIER_GROUPS, PROGRESS_MSG.VERIFY_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const reportId = requireId(params.progress_report_id, PROGRESS_MSG.NOT_FOUND);
    const decision = String(params.decision ?? params.progress_verification_keputusan ?? '').trim();
    const approvedInput = optionalPercent(params.approved_progress ?? params.progress_verification_progres);
    const catatan = optionalText(params.catatan ?? params.progress_verification_catatan, 2000, PROGRESS_MSG.NOTE_LONG);
    if ((decision === 'revision_required' || decision === 'rejected') && !catatan) {
        throw errValidate(PROGRESS_MSG.NOTE_REQUIRED);
    }

    try {
        const saved = await knex.transaction(async (trx) => {
            const peek = (await trx('progress_report')
                .where({ instansi_id: instansiId, progress_report_id: reportId })
                .first()) as Record<string, unknown> | undefined;
            if (!peek) throw errValidate(PROGRESS_MSG.NOT_FOUND);
            const contractId = String(peek.contract_id ?? '');
            const contract = await fetchContract(trx, instansiId, contractId, scope, columns.pic);
            if (contractStatus(contract) !== 'active') throw errValidate(PROGRESS_MSG.VERIFY_ACTIVE);
            const milestoneId = String(peek.contract_milestone_id ?? '').trim();
            if (milestoneId) {
                const lockedMilestone = await trx('contract_milestone')
                    .where({ instansi_id: instansiId, contract_milestone_id: milestoneId })
                    .forUpdate()
                    .first();
                if (!lockedMilestone) throw errValidate(PROGRESS_MSG.NOT_FOUND);
            }
            const report = (await trx('progress_report')
                .where({ instansi_id: instansiId, progress_report_id: reportId })
                .forUpdate()
                .first()) as Record<string, unknown> | undefined;
            if (!report) throw errValidate(PROGRESS_MSG.NOT_FOUND);

            const klaim = num(report.progress_report_klaim);
            const increment = resolveApprovedIncrement(decision, klaim, approvedInput);
            const verified = milestoneId ? await verifiedSum(trx, instansiId, milestoneId) : 0;
            assertCumulativeVerifiedAtMost100(verified, increment);
            const reportStatus = nextReportStatus(String(report.progress_report_status ?? ''), decision);
            const cumulative = Math.round((verified + increment) * 100) / 100;

            await trx('progress_verification').insert({
                instansi_id: instansiId,
                contract_id: contractId,
                progress_report_id: reportId,
                progress_verification_progres: increment,
                progress_verification_keputusan: decision,
                progress_verification_catatan: catatan,
                verified_by: ctx.userId,
                verified_at: trx.fn.now(),
                created_by: ctx.userId,
                updated_by: ctx.userId,
            });
            await trx('progress_report').where({ progress_report_id: reportId, instansi_id: instansiId }).update({
                progress_report_status: reportStatus,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
            if (milestoneId) {
                const milestone = (await trx('contract_milestone')
                    .where({ instansi_id: instansiId, contract_milestone_id: milestoneId })
                    .first()) as Record<string, unknown> | undefined;
                const milestoneStatus = nextMilestoneStatus(
                    String(milestone?.contract_milestone_status ?? 'awaiting_verification'),
                    decision,
                    cumulative,
                );
                await trx('contract_milestone')
                    .where({ contract_milestone_id: milestoneId, instansi_id: instansiId })
                    .update({
                        contract_milestone_status: milestoneStatus,
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    });
            }
            await audit(trx, ctx, configTenantId, 'progress_report', reportId, 'verify', report, {
                decision,
                increment,
                status: reportStatus,
            });
            return {
                contract,
                submittedBy: String(report.submitted_by ?? ''),
                nomor: String(report.progress_report_nomor ?? ''),
                decision,
            };
        });

        if (saved.decision === 'revision_required') {
            const penerima = [saved.submittedBy, ...(await vendorUserIds(knex, String(saved.contract.vendor_id ?? '')))];
            const kontrakLabel = String(saved.contract.contract_nomor ?? '').trim() || 'kontrak';
            await notifyUsers(
                knex,
                penerima,
                ctx.userId,
                'Laporan progres perlu perbaikan',
                `Laporan ${saved.nomor} pada ${kontrakLabel} diminta diperbaiki.`,
                reportId,
            );
        }
        return { result: { ok: true, progress_report_id: reportId }, message: 'Verifikasi progres berhasil disimpan.' };
    } catch (err) {
        reraise(err);
    }
}

/** Daftar laporan progres dalam lingkup, beserta putusan terakhir. */
export async function progressList(knex: Knex, ctx: ProgressCtx, params: Record<string, unknown>) {
    await assertProgressTables(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = optionalId(params.contract_id, PROGRESS_MSG.CONTRACT_NOT_FOUND);
    const milestoneId = optionalId(params.contract_milestone_id, PROGRESS_MSG.NOT_FOUND);
    if (contractId) await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    const status = resolveReportStatusFilter(params.status ?? params.progress_report_status);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('progress_report as r')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
        })
        .leftJoin('contract_milestone as m', function joinMilestone() {
            this.on('m.contract_milestone_id', '=', 'r.contract_milestone_id').andOn('m.instansi_id', '=', 'r.instansi_id');
        })
        .where('r.instansi_id', instansiId);
    q = applyScope(q, scope, columns.pic);
    q = q.joinRaw(`LEFT JOIN LATERAL (
        SELECT
            v.progress_verification_progres,
            v.progress_verification_keputusan,
            v.progress_verification_catatan,
            v.verified_at
        FROM progress_verification v
        WHERE v.progress_report_id = r.progress_report_id
          AND v.instansi_id = r.instansi_id
        ORDER BY v.created_at DESC NULLS LAST
        LIMIT 1
    ) AS pv ON TRUE`);
    if (contractId) q = q.andWhere('r.contract_id', contractId);
    if (milestoneId) q = q.andWhere('r.contract_milestone_id', milestoneId);
    const keywordCols = ['r.progress_report_nomor', 'r.progress_report_uraian', 'm.contract_milestone_judul', 'c.contract_nomor'];
    q = applyKeywordIlike(q, keyword, keywordCols);
    if (status) q = q.andWhere('r.progress_report_status', status);

    const totalRow = (await q.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const sort = resolveReportSort(params.sort_field, params.sort_order);
    const rows = (await q
        .clone()
        .clearSelect()
        .select([
            'r.progress_report_id',
            'r.contract_id',
            'r.contract_milestone_id',
            'r.progress_report_nomor',
            'r.progress_report_periode',
            'r.progress_report_klaim',
            'r.progress_report_volume',
            'r.progress_report_uraian',
            'r.progress_report_bukti_url',
            'r.progress_report_status',
            'r.progress_report_versi',
            'r.progress_report_induk_id',
            'r.submitted_by',
            'r.created_at',
            'm.contract_milestone_judul',
            'c.contract_nomor',
            ...(columns.title ? ['c.contract_title'] : []),
            'pv.progress_verification_progres',
            'pv.progress_verification_keputusan',
            'pv.progress_verification_catatan',
            'pv.verified_at',
        ])
        .orderBy(sort.column, sort.order)
        .orderBy('r.progress_report_id', 'asc')
        .offset(offset)
        .limit(limit)) as Record<string, unknown>[];

    return listResponse(
        rows.map((row) => ({
            ...row,
            progress_report_klaim: row.progress_report_klaim == null ? null : num(row.progress_report_klaim),
            progress_verification_progres:
                row.progress_verification_progres == null ? null : num(row.progress_verification_progres),
        })),
        num(totalRow?.c),
        page,
        limit,
    );
}
