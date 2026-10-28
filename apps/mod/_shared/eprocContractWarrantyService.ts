import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { mapLegacyContractStatus } from './eprocContractHelpers.js';
import {
    NEAR_END_DAYS,
    WARRANTY_MSG,
    addCalendarDays,
    assertClaimInsidePeriod,
    assertRetentionReleasable,
    claimSlaDue,
    displayWarrantyStatus,
    keepNearEndNotice,
    nextClaimStatus,
    nextRetentionOnUpsert,
    parseClaimResolve,
    parseClaimSubmit,
    parseWarrantyUpsert,
    resolveWarrantySort,
    resolveWarrantyStatusFilter,
} from './eprocContractWarrantyHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { type EprocCtx } from './eprocTenant.js';
import { getActorInstansiId } from './eprocStruktur.js';
import { isVendorActor, requireOwnVendorId } from './eprocTahapContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';

/** Konteks pemanggil handler modul garansi. */
export type WarrantyCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas baris yang dilihat aktor. */
type WarrantyScope =
    | { kind: 'tenant' }
    | { kind: 'vendor'; vendorId: string }
    | { kind: 'pic'; userId: string };

/** Kolom header yang dipakai bila skrip pelaksanaan sudah jalan. */
type WarrantyColumns = {
    title: boolean;
    pic: boolean;
};

/** Grup yang melihat seluruh kontrak tenant. */
const BROAD_GROUPS = ['developer', 'tim-pengadaan', 'executive', 'pengawas-teknis'] as const;

/** Grup yang boleh mencatat masa garansi. */
const EDITOR_GROUPS = ['developer', 'tim-pengadaan', 'contract-owner'] as const;

/** Grup yang boleh mengajukan klaim. */
const SUBMITTER_GROUPS = ['developer', 'tim-pengadaan', 'contract-owner', 'vendor'] as const;

/** Grup yang boleh menindaklanjuti klaim. */
const RESOLVER_GROUPS = ['developer', 'tim-pengadaan', 'contract-owner', 'pengawas-teknis'] as const;

/** Grup yang boleh melepas retensi. */
const RETENTION_GROUPS = ['developer', 'tim-pengadaan'] as const;

/** Status kontrak yang boleh punya masa garansi. */
const WARRANTY_PHASE = new Set(['active', 'completed', 'suspended', 'closed']);

/** Klaim yang masih menghalangi pelepasan retensi. */
const OPEN_CLAIM = ['submitted', 'in_progress'] as const;

/** Angka dari count Postgres. */
function num(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Hari ini menurut UTC, selaras perhitungan SLA. */
function todayUtc(): string {
    return new Date().toISOString().slice(0, 10);
}

/** Tanggal kalender dari nilai driver. */
function isoDate(value: unknown): string | null {
    if (value == null || value === '') return null;
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    const text = String(value).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

/** Waktu dari nilai driver. */
function isoTime(value: unknown): string | null {
    if (value == null || value === '') return null;
    if (value instanceof Date) return value.toISOString();
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** ID yang dikembalikan insert Postgres. */
function insertedId(rows: unknown, key: string): string {
    const first = Array.isArray(rows) ? rows[0] : rows;
    if (first && typeof first === 'object') return String((first as Record<string, unknown>)[key] ?? '');
    return String(first ?? '');
}

/** Instansi actor untuk baris kontrak/garansi (`instansi_id`). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate(WARRANTY_MSG.TENANT);
    }
    return instansiId;
}

/** Pastikan tabel garansi ada. */
async function assertWarrantyTables(knex: Knex): Promise<void> {
    for (const name of ['contract', 'contract_warranty', 'warranty_claim'] as const) {
        if (!(await knex.schema.hasTable(name))) throw errValidate(WARRANTY_MSG.NOT_AVAILABLE);
    }
}

/** Kolom header yang relevan. */
async function loadColumns(knex: Knex): Promise<WarrantyColumns> {
    const [title, pic] = await Promise.all([
        knex.schema.hasColumn('contract', 'contract_title'),
        knex.schema.hasColumn('contract', 'pic_user_id'),
    ]);
    return { title, pic };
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

/** Lingkup baris menurut peran. */
async function resolveScope(knex: Knex, ctx: WarrantyCtx): Promise<WarrantyScope> {
    if (await hasAnyGroup(knex, ctx.userId, BROAD_GROUPS)) return { kind: 'tenant' };
    if (await hasGroup(knex, ctx.userId, 'contract-owner')) return { kind: 'pic', userId: ctx.userId };
    if (await isVendorActor(knex, ctx.userId)) {
        const vendorId = await requireOwnVendorId(knex, ctx.userId, WARRANTY_MSG.VENDOR_UNLINKED);
        return { kind: 'vendor', vendorId };
    }
    return { kind: 'tenant' };
}

/** Terapkan lingkup ke query beralias `c`. */
function applyScope(q: Knex.QueryBuilder, scope: WarrantyScope, hasPic: boolean): Knex.QueryBuilder {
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

/** Pesan bila kontrak ada tetapi di luar lingkup. */
function outOfScopeError(scope: WarrantyScope): Error {
    if (scope.kind === 'vendor') return errRbac(WARRANTY_MSG.OWN_ONLY);
    if (scope.kind === 'pic') return errRbac(WARRANTY_MSG.PIC_ONLY);
    return errValidate(WARRANTY_MSG.CONTRACT_NOT_FOUND);
}

/** Status kanonik header kontrak. */
function contractStatus(row: Record<string, unknown>): string {
    try {
        return mapLegacyContractStatus(String(row.contract_status ?? ''));
    } catch {
        return String(row.contract_status ?? '').trim().toLowerCase();
    }
}

/** Header kontrak dalam lingkup aktor. */
async function fetchContract(
    knex: Knex,
    instansiId: string,
    contractId: string,
    scope: WarrantyScope,
    hasPic: boolean,
): Promise<Record<string, unknown>> {
    let q = knex('contract as c').where({ 'c.instansi_id': instansiId, 'c.contract_id': contractId });
    q = applyScope(q, scope, hasPic);
    const row = (await q.first()) as Record<string, unknown> | undefined;
    if (row) return row;
    const exists = await knex('contract').where({ instansi_id: instansiId, contract_id: contractId }).first('contract_id');
    if (exists) throw outOfScopeError(scope);
    throw errValidate(WARRANTY_MSG.CONTRACT_NOT_FOUND);
}

/** Jejak audit bila tabel ada. */
async function audit(
    knex: Knex,
    ctx: WarrantyCtx,
    tenantId: string,
    entity: string,
    id: string,
    action: string,
    before: unknown,
    after: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, { tenantId, entity, id, action, before: before ?? null, after: after ?? null, userId: ctx.userId });
}

/** Notifikasi non-kritis ke PIC kontrak. */
async function notifyPic(
    knex: Knex,
    picUserId: unknown,
    judul: string,
    pesan: string,
    entityId: string,
): Promise<boolean> {
    const target = String(picUserId ?? '').trim();
    if (!target) return false;
    try {
        await eprocNotify(knex, {
            user_id: target,
            jenis: 'info',
            judul,
            pesan,
            module_id: 'contract-warranty',
            entity_type: 'contract_warranty',
            entity_id: entityId,
        });
        return true;
    } catch {
        return false;
    }
}

/** Gabung kontrak pada alias `w`. */
function joinContract(q: Knex.QueryBuilder): Knex.QueryBuilder {
    return q.join('contract as c', function joinOnContract() {
        this.on('c.contract_id', '=', 'w.contract_id').andOn('c.instansi_id', '=', 'w.instansi_id');
    });
}

/** Baris daftar yang aman untuk layar. */
function mapWarranty(row: Record<string, unknown>, today: string): Record<string, unknown> {
    const endsAt = isoDate(row.ends_at) ?? '';
    const stored = String(row.contract_warranty_status ?? 'active');
    return {
        contract_warranty_id: row.contract_warranty_id,
        contract_id: row.contract_id,
        contract_nomor: row.contract_nomor ?? null,
        contract_title: row.contract_title ?? null,
        contract_item_id: row.contract_item_id ?? null,
        judul: row.contract_warranty_judul,
        starts_at: isoDate(row.starts_at),
        ends_at: endsAt || null,
        sla_response_days: num(row.sla_response_days),
        sla_resolve_days: num(row.sla_resolve_days),
        retention_amount: row.retention_amount == null ? null : num(row.retention_amount),
        retention_status: row.retention_status,
        retention_released_at: isoTime(row.retention_released_at),
        retention_note: row.retention_note ?? null,
        status: stored,
        display_status: displayWarrantyStatus(stored, endsAt, today),
        open_claims: num(row.open_claims),
    };
}

/** Baris klaim untuk panel tindak lanjut. */
function mapClaim(row: Record<string, unknown>): Record<string, unknown> {
    return {
        warranty_claim_id: row.warranty_claim_id,
        contract_warranty_id: row.contract_warranty_id,
        judul: row.warranty_claim_judul,
        uraian: row.warranty_claim_uraian,
        status: row.warranty_claim_status,
        sla_response_due: isoDate(row.sla_response_due),
        sla_resolve_due: isoDate(row.sla_resolve_due),
        responded_at: isoTime(row.responded_at),
        resolved_at: isoTime(row.resolved_at),
        resolution_note: row.resolution_note ?? null,
        created_at: isoTime(row.created_at),
    };
}

/** Ingatkan PIC untuk masa yang mendekati tanggal selesai dan belum pernah diingatkan. */
async function notifyNearEnds(
    knex: Knex,
    instansiId: string,
    scope: WarrantyScope,
    columns: WarrantyColumns,
    today: string,
): Promise<void> {
    if (!columns.pic) return;
    let q = knex('contract_warranty as w').where('w.instansi_id', instansiId);
    q = joinContract(q);
    q = applyScope(q, scope, columns.pic);
    const rows = (await q
        .where('w.contract_warranty_status', 'active')
        .whereNull('w.near_end_notified_at')
        .whereNotNull('c.pic_user_id')
        .where('w.ends_at', '>=', today)
        .where('w.ends_at', '<=', addCalendarDays(today, NEAR_END_DAYS))
        .select('w.contract_warranty_id', 'w.contract_warranty_judul', 'w.ends_at', 'c.pic_user_id')
        .limit(20)) as Record<string, unknown>[];
    for (const row of rows) {
        const id = String(row.contract_warranty_id ?? '');
        const ends = isoDate(row.ends_at) ?? '';
        const sent = await notifyPic(
            knex,
            row.pic_user_id,
            'Masa garansi segera berakhir',
            `Masa garansi ${String(row.contract_warranty_judul ?? '')} berakhir pada ${ends}.`,
            id,
        );
        if (!sent || !id) continue;
        await knex('contract_warranty')
            .where({ instansi_id: instansiId, contract_warranty_id: id })
            .update({ near_end_notified_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    }
}

/** Ringkasan akses modul. */
export async function dataList(knex: Knex, ctx: WarrantyCtx) {
    await assertWarrantyTables(knex);
    await instansiOf(knex, ctx, {});
    const instansiId = await instansiOf(knex, ctx, {});
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    let q = knex('contract_warranty as w').where('w.instansi_id', instansiId);
    q = joinContract(q);
    q = applyScope(q, scope, columns.pic);
    const totalRow = (await q.clone().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const openRow = (await knex('warranty_claim as k')
        .join('contract_warranty as w', 'w.contract_warranty_id', 'k.contract_warranty_id')
        .join('contract as c', 'c.contract_id', 'w.contract_id')
        .where('k.instansi_id', instansiId)
        .modify((builder) => {
            applyScope(builder, scope, columns.pic);
        })
        .whereIn('k.warranty_claim_status', OPEN_CLAIM as unknown as string[])
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    return {
        warranty_total: num(totalRow?.c),
        open_claims: num(openRow?.c),
        vendor_scope: scope.kind === 'vendor',
        pic_scope: scope.kind === 'pic',
    };
}

/** Daftar masa garansi, ringkasan, dan klaim bila satu baris dipilih. */
export async function warrantyList(knex: Knex, ctx: WarrantyCtx, params: Record<string, unknown>) {
    await assertWarrantyTables(knex);
    await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const today = todayUtc();
    const contractId = String(params.contract_id ?? '').trim();
    if (contractId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(contractId)) {
        throw errValidate(WARRANTY_MSG.CONTRACT_NOT_FOUND);
    }
    if (contractId) await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    const status = resolveWarrantyStatusFilter(params.status ?? params.display_status);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const sort = resolveWarrantySort(params.sort_field, params.sort_order);
    const selectedId = String(params.contract_warranty_id ?? '').trim();

    let base = knex('contract_warranty as w').where('w.instansi_id', instansiId);
    base = joinContract(base);
    base = applyScope(base, scope, columns.pic);
    if (contractId) base = base.andWhere('w.contract_id', contractId);
    const keywordCols = ['w.contract_warranty_judul', 'c.contract_nomor'];
    if (columns.title) keywordCols.push('c.contract_title');
    base = applyKeywordIlike(base, keyword, keywordCols);

    const horizon = addCalendarDays(today, NEAR_END_DAYS);
    /** Hitung baris pada filter daftar, sebelum filter status. */
    const countOf = async (apply: (q: Knex.QueryBuilder) => void): Promise<number> => {
        const q = base.clone().clearSelect().clearOrder();
        apply(q);
        const row = (await q.count({ c: '*' }).first()) as { c?: unknown } | undefined;
        return num(row?.c);
    };
    const statusCounts = {
        active: await countOf((q) => {
            q.where('w.contract_warranty_status', 'active').andWhere('w.ends_at', '>=', today);
        }),
        expired: await countOf((q) => {
            q.where('w.contract_warranty_status', 'active').andWhere('w.ends_at', '<', today);
        }),
        closed: await countOf((q) => {
            q.where('w.contract_warranty_status', 'closed');
        }),
    };
    const nearEnd = await countOf((q) => {
        q.where('w.contract_warranty_status', 'active').andWhere('w.ends_at', '>=', today).andWhere('w.ends_at', '<=', horizon);
    });
    const retentionHeld = await countOf((q) => {
        q.where('w.retention_status', 'held');
    });

    let filtered = base.clone();
    if (status === 'closed') filtered = filtered.andWhere('w.contract_warranty_status', 'closed');
    if (status === 'expired') {
        filtered = filtered.andWhere('w.contract_warranty_status', 'active').andWhere('w.ends_at', '<', today);
    }
    if (status === 'active') {
        filtered = filtered.andWhere('w.contract_warranty_status', 'active').andWhere('w.ends_at', '>=', today);
    }

    const totalRow = (await filtered.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const openClaimsRow = (await knex('warranty_claim as k')
        .where('k.instansi_id', instansiId)
        .whereIn('k.contract_warranty_id', filtered.clone().clearSelect().clearOrder().select('w.contract_warranty_id'))
        .whereIn('k.warranty_claim_status', OPEN_CLAIM as unknown as string[])
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;

    const selectCols = [
        'w.contract_warranty_id',
        'w.contract_id',
        'w.contract_item_id',
        'w.contract_warranty_judul',
        'w.starts_at',
        'w.ends_at',
        'w.sla_response_days',
        'w.sla_resolve_days',
        'w.retention_amount',
        'w.retention_status',
        'w.retention_released_at',
        'w.retention_note',
        'w.contract_warranty_status',
        'c.contract_nomor',
        knex('warranty_claim as k')
            .whereRaw('k.contract_warranty_id = w.contract_warranty_id')
            .whereIn('k.warranty_claim_status', OPEN_CLAIM as unknown as string[])
            .count({ c: '*' })
            .as('open_claims'),
    ];
    if (columns.title) selectCols.push('c.contract_title');

    const rows = (await filtered
        .clone()
        .clearSelect()
        .select(selectCols)
        .orderBy(sort.column, sort.dir)
        .offset(offset)
        .limit(limit)) as Record<string, unknown>[];

    let claims: Record<string, unknown>[] = [];
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(selectedId)) {
        const owned = (await base.clone().where('w.contract_warranty_id', selectedId).first('w.contract_warranty_id')) as
            | Record<string, unknown>
            | undefined;
        if (owned) {
            const claimRows = (await knex('warranty_claim')
                .where({ instansi_id: instansiId, contract_warranty_id: selectedId })
                .orderBy('created_at', 'desc')
                .limit(50)) as Record<string, unknown>[];
            claims = claimRows.map(mapClaim);
        }
    }

    await notifyNearEnds(knex, instansiId, scope, columns, today);

    return {
        ...listResponse(rows.map((row) => mapWarranty(row, today)), num(totalRow?.c), page, limit),
        summary: {
            status_counts: statusCounts,
            open_claims: num(openClaimsRow?.c),
            near_end: nearEnd,
            retention_held: retentionHeld,
            claims,
        },
    };
}

/** Tambah atau ubah masa garansi. Tanggal mulai selalu dari isian, bukan dari BAST. */
export async function warrantyUpsert(knex: Knex, ctx: WarrantyCtx, params: Record<string, unknown>) {
    await assertWarrantyTables(knex);
    await assertGroups(knex, ctx.userId, EDITOR_GROUPS, WARRANTY_MSG.EDIT_DENIED);
    const draft = parseWarrantyUpsert(params);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contract = await fetchContract(knex, instansiId, draft.contractId, scope, columns.pic);
    if (!WARRANTY_PHASE.has(contractStatus(contract))) throw errValidate(WARRANTY_MSG.CONTRACT_PHASE);
    if (draft.itemId) {
        if (!(await knex.schema.hasTable('contract_item'))) throw errValidate(WARRANTY_MSG.ITEM);
        const item = await knex('contract_item')
            .where({ instansi_id: instansiId, contract_id: draft.contractId, contract_item_id: draft.itemId })
            .first('contract_item_id');
        if (!item) throw errValidate(WARRANTY_MSG.ITEM);
    }

    const saved = await knex.transaction(async (trx) => {
        const now = new Date().toISOString();
        if (!draft.id) {
            const inserted = await trx('contract_warranty')
                .insert({
                    instansi_id: instansiId,
                    contract_id: draft.contractId,
                    contract_item_id: draft.itemId,
                    contract_warranty_judul: draft.judul,
                    starts_at: draft.startsAt,
                    ends_at: draft.endsAt,
                    sla_response_days: draft.slaResponseDays,
                    sla_resolve_days: draft.slaResolveDays,
                    retention_amount: draft.retentionStatus === 'held' ? draft.retentionAmount : null,
                    retention_status: draft.retentionStatus,
                    retention_note: draft.note,
                    contract_warranty_status: 'active',
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: now,
                    updated_at: now,
                })
                .returning('contract_warranty_id');
            const id = insertedId(inserted, 'contract_warranty_id');
            await audit(trx, ctx, configTenantId, 'contract_warranty', id, 'warranty_upsert', null, { ...draft, id });
            return { id, previousEnds: null as string | null, notified: false };
        }

        const current = (await trx('contract_warranty')
            .where({ instansi_id: instansiId, contract_warranty_id: draft.id, contract_id: draft.contractId })
            .first()) as Record<string, unknown> | undefined;
        if (!current) throw errValidate(WARRANTY_MSG.NOT_FOUND);
        const retentionStatus = nextRetentionOnUpsert(String(current.retention_status ?? 'none'), draft.retentionStatus);
        const previousEnds = isoDate(current.ends_at);
        const notified = keepNearEndNotice(previousEnds, draft.endsAt, current.near_end_notified_at != null);
        await trx('contract_warranty').where({ contract_warranty_id: draft.id }).update({
            contract_item_id: draft.itemId,
            contract_warranty_judul: draft.judul,
            starts_at: draft.startsAt,
            ends_at: draft.endsAt,
            sla_response_days: draft.slaResponseDays,
            sla_resolve_days: draft.slaResolveDays,
            retention_amount: retentionStatus === 'held' ? draft.retentionAmount : current.retention_amount,
            retention_status: retentionStatus,
            retention_note: retentionStatus === 'released' ? current.retention_note : draft.note,
            near_end_notified_at: notified ? current.near_end_notified_at : null,
            updated_by: ctx.userId,
            updated_at: now,
        });
        await audit(trx, ctx, configTenantId, 'contract_warranty', draft.id, 'warranty_upsert', current, { ...draft, retentionStatus });
        return { id: draft.id, previousEnds, notified };
    });

    if (columns.pic) {
        const ends = draft.endsAt;
        const today = todayUtc();
        if (ends >= today && ends <= addCalendarDays(today, NEAR_END_DAYS) && !saved.notified) {
            const sent = await notifyPic(
                knex,
                contract.pic_user_id,
                'Masa garansi segera berakhir',
                `Masa garansi ${draft.judul} berakhir pada ${ends}.`,
                saved.id,
            );
            if (sent) {
                await knex('contract_warranty')
                    .where({ contract_warranty_id: saved.id })
                    .update({ near_end_notified_at: new Date().toISOString() });
            }
        }
    }

    return { result: { ok: true, contract_warranty_id: saved.id }, message: 'Masa garansi disimpan.' };
}

/** Ajukan klaim di dalam jendela tanggal yang tersimpan. */
export async function claimSubmit(knex: Knex, ctx: WarrantyCtx, params: Record<string, unknown>) {
    await assertWarrantyTables(knex);
    await assertGroups(knex, ctx.userId, SUBMITTER_GROUPS, WARRANTY_MSG.CLAIM_DENIED);
    const draft = parseClaimSubmit(params);
    const warrantyId = String(params.contract_warranty_id ?? '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(warrantyId)) throw errValidate(WARRANTY_MSG.ID);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const today = todayUtc();

    const warranty = (await joinContract(knex('contract_warranty as w').where({ 'w.instansi_id': instansiId, 'w.contract_warranty_id': warrantyId }))
        .modify((builder) => {
            applyScope(builder, scope, columns.pic);
        })
        .first('w.*', 'c.pic_user_id', 'c.vendor_id', 'c.contract_status')) as Record<string, unknown> | undefined;
    if (!warranty) throw errValidate(WARRANTY_MSG.NOT_FOUND);
    if (!WARRANTY_PHASE.has(contractStatus(warranty))) throw errValidate(WARRANTY_MSG.CONTRACT_PHASE);
    assertClaimInsidePeriod(
        today,
        isoDate(warranty.starts_at) ?? '',
        isoDate(warranty.ends_at) ?? '',
        String(warranty.contract_warranty_status ?? ''),
    );
    const sla = claimSlaDue(today, num(warranty.sla_response_days) || 3, num(warranty.sla_resolve_days) || 14);
    const now = new Date().toISOString();
    const inserted = await knex('warranty_claim')
        .insert({
            instansi_id: instansiId,
            contract_warranty_id: warrantyId,
            contract_id: warranty.contract_id,
            warranty_claim_judul: draft.judul,
            warranty_claim_uraian: draft.uraian,
            warranty_claim_status: 'submitted',
            assigned_vendor_id: warranty.vendor_id ?? null,
            sla_response_due: sla.responseDue,
            sla_resolve_due: sla.resolveDue,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        })
        .returning('warranty_claim_id');
    const id = insertedId(inserted, 'warranty_claim_id');
    await audit(knex, ctx, configTenantId, 'warranty_claim', id, 'claim_submit', null, { ...draft, sla });
    if (columns.pic) {
        await notifyPic(knex, warranty.pic_user_id, 'Klaim garansi baru', `Klaim ${draft.judul} menunggu tindak lanjut.`, warrantyId);
    }
    return { result: { ok: true, warranty_claim_id: id }, message: 'Klaim dicatat.' };
}

/** Tindak lanjut klaim: ditangani, selesai, atau ditolak. */
export async function claimResolve(knex: Knex, ctx: WarrantyCtx, params: Record<string, unknown>) {
    await assertWarrantyTables(knex);
    await assertGroups(knex, ctx.userId, RESOLVER_GROUPS, WARRANTY_MSG.RESOLVE_DENIED);
    const decision = parseClaimResolve(params);
    const claimId = String(params.warranty_claim_id ?? '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(claimId)) throw errValidate(WARRANTY_MSG.ID);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const claim = (await knex('warranty_claim as k')
        .join('contract_warranty as w', 'w.contract_warranty_id', 'k.contract_warranty_id')
        .join('contract as c', 'c.contract_id', 'w.contract_id')
        .where({ 'k.instansi_id': instansiId, 'k.warranty_claim_id': claimId })
        .modify((builder) => {
            applyScope(builder, scope, columns.pic);
        })
        .first('k.*')) as Record<string, unknown> | undefined;
    if (!claim) throw errValidate(WARRANTY_MSG.CLAIM_NOT_FOUND);
    const status = nextClaimStatus(String(claim.warranty_claim_status ?? ''), decision.decision);
    const now = new Date().toISOString();
    await knex('warranty_claim').where({ warranty_claim_id: claimId }).update({
        warranty_claim_status: status,
        responded_at: claim.responded_at ?? now,
        resolved_at: status === 'resolved' || status === 'rejected' ? now : null,
        resolution_note: decision.catatan,
        updated_by: ctx.userId,
        updated_at: now,
    });
    await audit(knex, ctx, configTenantId, 'warranty_claim', claimId, 'claim_resolve', claim, { status, catatan: decision.catatan });
    return { result: { ok: true, warranty_claim_id: claimId, status }, message: 'Tindak lanjut klaim disimpan.' };
}

/** Lepas retensi setelah tidak ada klaim terbuka. */
export async function retentionRelease(knex: Knex, ctx: WarrantyCtx, params: Record<string, unknown>) {
    await assertWarrantyTables(knex);
    await assertGroups(knex, ctx.userId, RETENTION_GROUPS, WARRANTY_MSG.RETENTION_DENIED);
    const warrantyId = String(params.contract_warranty_id ?? '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(warrantyId)) throw errValidate(WARRANTY_MSG.ID);
    const note = String(params.retention_note ?? params.catatan ?? '').trim();
    if (note.length > 2000) throw errValidate(WARRANTY_MSG.NOTE_LONG);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const warranty = (await joinContract(knex('contract_warranty as w').where({ 'w.instansi_id': instansiId, 'w.contract_warranty_id': warrantyId }))
        .modify((builder) => {
            applyScope(builder, scope, columns.pic);
        })
        .first('w.*')) as Record<string, unknown> | undefined;
    if (!warranty) throw errValidate(WARRANTY_MSG.NOT_FOUND);
    const openRow = (await knex('warranty_claim')
        .where({ instansi_id: instansiId, contract_warranty_id: warrantyId })
        .whereIn('warranty_claim_status', OPEN_CLAIM as unknown as string[])
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    assertRetentionReleasable(String(warranty.retention_status ?? ''), num(openRow?.c));
    const now = new Date().toISOString();
    await knex('contract_warranty').where({ contract_warranty_id: warrantyId }).update({
        retention_status: 'released',
        retention_released_at: now,
        retention_released_by: ctx.userId,
        retention_note: note || warranty.retention_note,
        updated_by: ctx.userId,
        updated_at: now,
    });
    await audit(knex, ctx, configTenantId, 'contract_warranty', warrantyId, 'retention_release', warranty, {
        retention_status: 'released',
        note,
    });
    return { result: { ok: true, contract_warranty_id: warrantyId }, message: 'Retensi dilepas.' };
}
