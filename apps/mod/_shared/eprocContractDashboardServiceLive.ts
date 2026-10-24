/**
 * Agregat KPI portofolio kontrak dari database. Tanpa angka contoh.
 */

import type { Knex } from 'knex';
import { CONTRACT_MSG } from './eprocContractHelpers.js';
import {
    DUE_SOON_DAYS,
    emptyKpis,
    outstandingAmount,
    progressGap,
    toNum,
    toNumOrNull,
    type AttentionRow,
    type ContractDashboardBody,
    type ContractKpis,
    type StatusSlice,
    type VendorScoreRow,
} from './eprocContractDashboardHelpers.js';
import { isVendorActor, ownVendorId, tenantOf, type TahapCtx } from './eprocTahapContext.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher yang dipakai lingkup tenant. */
type DashCtx = {
    userId: string;
    user: Record<string, unknown>;
};

/** Batas baris: seluruh tenant, penyedia sendiri, atau PIC. */
type Scope =
    | { kind: 'tenant' }
    | { kind: 'vendor'; vendorId: string }
    | { kind: 'pic'; userId: string };

/** Grup yang melihat seluruh portofolio tenant. */
const BROAD_GROUPS = ['developer', 'tim-pengadaan', 'executive', 'keu'] as const;

/** Status tagihan yang dihitung sebagai nilai tertagih. */
const BILLED_STATUSES = ['submitted', 'under_review', 'revision_required', 'approved'] as const;

/** Status serah terima yang masih menunggu inspeksi. */
const HANDOVER_PENDING = ['submitted', 'scheduled', 'inspecting'] as const;

/** Status BAST yang masih menunggu pengesahan. */
const BAST_PENDING = ['submitted', 'awaiting_approval'] as const;

/** Status klaim garansi yang masih terbuka. */
const CLAIM_OPEN = ['submitted', 'in_progress'] as const;

/** Subquery persen terverifikasi per milestone (alias `m`). */
const VERIFIED_SQL = `(
    SELECT COALESCE(SUM(v.progress_verification_progres), 0)
    FROM progress_verification v
    INNER JOIN progress_report pr
        ON pr.progress_report_id = v.progress_report_id
       AND pr.tenant_id = v.tenant_id
    WHERE pr.contract_milestone_id = m.contract_milestone_id
      AND pr.tenant_id = m.tenant_id
      AND pr.progress_report_status = 'approved'
)`;

/** User anggota salah satu grup? */
async function memberOf(knex: Knex, userId: string, groups: readonly string[]): Promise<boolean> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) return false;
    const row = await knex('fw_group_has_users').where({ user_id: userId }).whereIn('group_id', groups).first('user_id');
    return row !== undefined;
}

/** Lingkup sama dengan hub kontrak: staf luas, lalu penyedia, lalu PIC. */
async function resolveScope(knex: Knex, userId: string): Promise<Scope> {
    if (await memberOf(knex, userId, BROAD_GROUPS)) return { kind: 'tenant' };
    if (await isVendorActor(knex, userId)) {
        return { kind: 'vendor', vendorId: (await ownVendorId(knex, userId)) ?? '' };
    }
    if (await memberOf(knex, userId, ['contract-owner'])) {
        return { kind: 'pic', userId };
    }
    return { kind: 'tenant' };
}

/** Terapkan lingkup pada query beralias `c`. */
function applyScope(q: Knex.QueryBuilder, scope: Scope, hasPic: boolean): Knex.QueryBuilder {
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

/** Query kontrak dalam lingkup. */
function scopedContracts(knex: Knex, tenantId: string, scope: Scope, hasPic: boolean): Knex.QueryBuilder {
    return applyScope(knex('contract as c').where('c.tenant_id', tenantId), scope, hasPic);
}

/** Gabung tabel anak ke kontrak dalam lingkup. */
function joinScoped(
    q: Knex.QueryBuilder,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
    childAlias: string,
): Knex.QueryBuilder {
    return applyScope(
        q
            .join('contract as c', `${childAlias}.contract_id`, 'c.contract_id')
            .where(`${childAlias}.tenant_id`, tenantId)
            .where('c.tenant_id', tenantId),
        scope,
        hasPic,
    );
}

/** Hitung kartu header: aktif, terlambat, jatuh tempo, nilai, rencana waktu. */
async function loadHeader(
    knex: Knex,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
    valueSql: string,
): Promise<Pick<ContractKpis, 'active' | 'late' | 'due_soon' | 'completed' | 'active_value' | 'progress_plan' | 'late_days_avg'>> {
    const row = (await scopedContracts(knex, tenantId, scope, hasPic)
        .select(
            knex.raw(`COUNT(*) FILTER (WHERE c.contract_status = 'active')::int AS active`),
            knex.raw(
                `COUNT(*) FILTER (WHERE c.contract_status = 'active' AND c.contract_selesai < CURRENT_DATE)::int AS late`,
            ),
            knex.raw(
                `COUNT(*) FILTER (WHERE c.contract_status = 'active' AND c.contract_selesai >= CURRENT_DATE AND c.contract_selesai <= CURRENT_DATE + ${Number(DUE_SOON_DAYS)}::int)::int AS due_soon`,
            ),
            knex.raw(`COUNT(*) FILTER (WHERE c.contract_status IN ('completed', 'closed'))::int AS completed`),
            knex.raw(`COALESCE(SUM(${valueSql}) FILTER (WHERE c.contract_status = 'active'), 0)::float AS active_value`),
            knex.raw(
                `AVG((CURRENT_DATE - c.contract_selesai)) FILTER (WHERE c.contract_status = 'active' AND c.contract_selesai < CURRENT_DATE)::float AS late_days`,
            ),
            knex.raw(
                `AVG(LEAST(100, GREATEST(0, ((CURRENT_DATE - c.contract_mulai)::numeric / NULLIF((c.contract_selesai - c.contract_mulai)::numeric, 0) * 100)))) FILTER (WHERE c.contract_status = 'active' AND c.contract_mulai IS NOT NULL AND c.contract_selesai > c.contract_mulai)::float AS progress_plan`,
            ),
        )
        .first()) as Record<string, unknown> | undefined;
    return {
        active: toNum(row?.active),
        late: toNum(row?.late),
        due_soon: toNum(row?.due_soon),
        completed: toNum(row?.completed),
        active_value: toNum(row?.active_value),
        progress_plan: toNumOrNull(row?.progress_plan),
        late_days_avg: toNumOrNull(row?.late_days),
    };
}

/** Jumlah kontrak per status header. */
async function loadByStatus(knex: Knex, tenantId: string, scope: Scope, hasPic: boolean): Promise<StatusSlice[]> {
    const rows = (await scopedContracts(knex, tenantId, scope, hasPic)
        .groupBy('c.contract_status')
        .select('c.contract_status')
        .count({ cnt: '*' })
        .orderBy('cnt', 'desc')) as Record<string, unknown>[];
    return rows.map((row) => ({
        status: String(row.contract_status ?? ''),
        count: toNum(row.cnt),
    }));
}

/** Rata-rata progres resmi kontrak aktif (bobot milestone bila ada). */
async function loadActual(
    knex: Knex,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
): Promise<number | null> {
    if (!(await knex.schema.hasTable('contract_milestone'))) return null;
    const verified =
        (await knex.schema.hasTable('progress_report')) && (await knex.schema.hasTable('progress_verification'))
            ? VERIFIED_SQL
            : '0';
    const perContract = joinScoped(
        knex('contract_milestone as m').where('m.contract_milestone_aktif', true).where('c.contract_status', 'active'),
        tenantId,
        scope,
        hasPic,
        'm',
    )
        .groupBy('m.contract_id')
        .select(
            knex.raw(
                `CASE WHEN SUM(m.contract_milestone_bobot) > 0
                    THEN SUM(m.contract_milestone_bobot * ${verified}) / NULLIF(SUM(m.contract_milestone_bobot), 0)
                    ELSE AVG(${verified}) END AS actual`,
            ),
        );
    const row = (await knex.from(perContract.as('per_contract')).avg({ actual: 'actual' }).first()) as
        | Record<string, unknown>
        | undefined;
    return toNumOrNull(row?.actual);
}

/** Milestone selesai, terlambat, dan menunggu verifikasi. */
async function loadMilestones(
    knex: Knex,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
): Promise<Pick<ContractKpis, 'milestones_done' | 'milestones_late' | 'milestones_awaiting'>> {
    if (!(await knex.schema.hasTable('contract_milestone'))) {
        return { milestones_done: 0, milestones_late: 0, milestones_awaiting: 0 };
    }
    const row = (await joinScoped(
        knex('contract_milestone as m').where('m.contract_milestone_aktif', true),
        tenantId,
        scope,
        hasPic,
        'm',
    )
        .select(
            knex.raw(
                `COUNT(*) FILTER (WHERE m.contract_milestone_status IN ('completed', 'verified'))::int AS done`,
            ),
            knex.raw(
                `COUNT(*) FILTER (WHERE m.contract_milestone_jatuh_tempo < CURRENT_DATE AND m.contract_milestone_status NOT IN ('completed', 'verified'))::int AS late`,
            ),
            knex.raw(
                `COUNT(*) FILTER (WHERE m.contract_milestone_status = 'awaiting_verification')::int AS awaiting`,
            ),
        )
        .first()) as Record<string, unknown> | undefined;
    return {
        milestones_done: toNum(row?.done),
        milestones_late: toNum(row?.late),
        milestones_awaiting: toNum(row?.awaiting),
    };
}

/** Nilai addendum yang sudah disetujui. */
async function loadAmendment(knex: Knex, tenantId: string, scope: Scope, hasPic: boolean): Promise<number> {
    if (!(await knex.schema.hasTable('contract_amendment'))) return 0;
    const row = (await joinScoped(
        knex('contract_amendment as a').where('a.contract_amendment_status', 'approved'),
        tenantId,
        scope,
        hasPic,
        'a',
    )
        .sum({ total: 'a.contract_amendment_delta' })
        .first()) as Record<string, unknown> | undefined;
    return toNum(row?.total);
}

/** Tagihan, persetujuan, pembayaran, termin jatuh tempo, dan invoice tertahan. */
async function loadPayments(
    knex: Knex,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
): Promise<Pick<ContractKpis, 'billed' | 'approved' | 'paid' | 'outstanding' | 'terms_due' | 'invoices_held'>> {
    let billed = 0;
    let approved = 0;
    let held = 0;
    if (await knex.schema.hasTable('payment_request')) {
        const row = (await joinScoped(knex('payment_request as r'), tenantId, scope, hasPic, 'r')
            .select(
                knex.raw(
                    `COALESCE(SUM(r.payment_request_klaim) FILTER (WHERE r.payment_request_status IN (${BILLED_STATUSES.map(() => '?').join(',')})), 0)::float AS billed`,
                    [...BILLED_STATUSES],
                ),
                knex.raw(
                    `COALESCE(SUM(r.payment_request_disetujui) FILTER (WHERE r.payment_request_status = 'approved'), 0)::float AS approved`,
                ),
                knex.raw(
                    `COUNT(*) FILTER (WHERE r.payment_request_status = 'revision_required')::int AS held`,
                ),
            )
            .first()) as Record<string, unknown> | undefined;
        billed = toNum(row?.billed);
        approved = toNum(row?.approved);
        held = toNum(row?.held);
    }
    let paid = 0;
    if (await knex.schema.hasTable('payment_transaction')) {
        const row = (await joinScoped(
            knex('payment_transaction as t').where('t.payment_transaction_status', 'paid'),
            tenantId,
            scope,
            hasPic,
            't',
        )
            .sum({ total: 't.payment_transaction_nilai' })
            .first()) as Record<string, unknown> | undefined;
        paid = toNum(row?.total);
    }
    let termsDue = 0;
    if (await knex.schema.hasTable('contract_payment_term')) {
        const row = (await joinScoped(
            knex('contract_payment_term as p')
                .whereRaw('p.contract_payment_term_jatuh_tempo <= CURRENT_DATE')
                .whereNot('p.contract_payment_term_status', 'paid'),
            tenantId,
            scope,
            hasPic,
            'p',
        )
            .count({ c: '*' })
            .first()) as Record<string, unknown> | undefined;
        termsDue = toNum(row?.c);
        const hold = (await joinScoped(
            knex('contract_payment_term as p').where('p.contract_payment_term_status', 'on_hold'),
            tenantId,
            scope,
            hasPic,
            'p',
        )
            .count({ c: '*' })
            .first()) as Record<string, unknown> | undefined;
        held += toNum(hold?.c);
    }
    return {
        billed,
        approved,
        paid,
        outstanding: outstandingAmount(approved, paid),
        terms_due: termsDue,
        invoices_held: held,
    };
}

/** Permohonan serah terima dan BAST yang belum selesai. */
async function loadBast(
    knex: Knex,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
): Promise<Pick<ContractKpis, 'bast_pending_inspection' | 'bast_pending_approval'>> {
    let inspection = 0;
    if (await knex.schema.hasTable('handover_request')) {
        const row = (await joinScoped(
            knex('handover_request as h').whereIn('h.handover_request_status', [...HANDOVER_PENDING]),
            tenantId,
            scope,
            hasPic,
            'h',
        )
            .count({ c: '*' })
            .first()) as Record<string, unknown> | undefined;
        inspection = toNum(row?.c);
    }
    let approval = 0;
    if (await knex.schema.hasTable('bast')) {
        const row = (await joinScoped(
            knex('bast as b').whereIn('b.bast_status', [...BAST_PENDING]),
            tenantId,
            scope,
            hasPic,
            'b',
        )
            .count({ c: '*' })
            .first()) as Record<string, unknown> | undefined;
        approval = toNum(row?.c);
    }
    return { bast_pending_inspection: inspection, bast_pending_approval: approval };
}

/** Klaim garansi yang belum selesai. */
async function loadWarranty(knex: Knex, tenantId: string, scope: Scope, hasPic: boolean): Promise<number> {
    if (!(await knex.schema.hasTable('warranty_claim'))) return 0;
    const row = (await joinScoped(
        knex('warranty_claim as w').whereIn('w.warranty_claim_status', [...CLAIM_OPEN]),
        tenantId,
        scope,
        hasPic,
        'w',
    )
        .count({ c: '*' })
        .first()) as Record<string, unknown> | undefined;
    return toNum(row?.c);
}

/** Rata-rata nilai final dan penyedia di bawah ambang. */
async function loadVendorScores(
    knex: Knex,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
): Promise<{ kpis: Pick<ContractKpis, 'vendor_average' | 'vendor_finalized' | 'vendor_below_passing'>; rows: VendorScoreRow[] }> {
    if (!(await knex.schema.hasTable('vendor_performance_review'))) {
        return { kpis: { vendor_average: null, vendor_finalized: 0, vendor_below_passing: 0 }, rows: [] };
    }
    const summary = (await joinScoped(
        knex('vendor_performance_review as r').where('r.review_status', 'finalized'),
        tenantId,
        scope,
        hasPic,
        'r',
    )
        .select(
            knex.raw(`AVG(r.total_score)::float AS average`),
            knex.raw(`COUNT(*)::int AS finalized`),
            knex.raw(`COUNT(*) FILTER (WHERE r.total_score < r.nilai_lulus)::int AS below`),
        )
        .first()) as Record<string, unknown> | undefined;
    let rows: VendorScoreRow[] = [];
    if (await knex.schema.hasTable('vendor')) {
        const listed = (await joinScoped(
            knex('vendor_performance_review as r')
                .join('vendor as v', 'v.vendor_id', 'r.vendor_id')
                .where('r.review_status', 'finalized'),
            tenantId,
            scope,
            hasPic,
            'r',
        )
            .groupBy('v.vendor_id', 'v.vendor_nama')
            .select('v.vendor_nama')
            .avg({ average: 'r.total_score' })
            .count({ finalized: '*' })
            .orderBy('average', 'desc')
            .limit(5)) as Record<string, unknown>[];
        rows = listed.map((row) => ({
            vendor_nama: String(row.vendor_nama ?? ''),
            average: toNumOrNull(row.average),
            finalized: toNum(row.finalized),
        }));
    }
    return {
        kpis: {
            vendor_average: toNumOrNull(summary?.average),
            vendor_finalized: toNum(summary?.finalized),
            vendor_below_passing: toNum(summary?.below),
        },
        rows,
    };
}

/** Kontrak aktif yang terlambat atau mendekati tanggal selesai. */
async function loadAttention(
    knex: Knex,
    tenantId: string,
    scope: Scope,
    hasPic: boolean,
    hasTitle: boolean,
): Promise<AttentionRow[]> {
    const hasVendor = await knex.schema.hasTable('vendor');
    let q = scopedContracts(knex, tenantId, scope, hasPic)
        .where('c.contract_status', 'active')
        .whereNotNull('c.contract_selesai')
        .whereRaw('c.contract_selesai <= CURRENT_DATE + ?::int', [DUE_SOON_DAYS])
        .orderBy('c.contract_selesai', 'asc')
        .limit(8);
    if (hasVendor) q = q.leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id');
    const titleSql = hasTitle ? 'c.contract_title' : 'c.contract_nomor';
    const rows = (await q.select(
        'c.contract_id',
        'c.contract_nomor',
        knex.raw(`${titleSql} AS contract_title`),
        knex.raw(hasVendor ? 'v.vendor_nama' : `'' AS vendor_nama`),
        knex.raw(
            `CASE WHEN c.contract_selesai < CURRENT_DATE THEN 'Terlambat' ELSE 'Hampir jatuh tempo' END AS alasan`,
        ),
    )) as Record<string, unknown>[];
    return rows.map((row) => ({
        contract_id: String(row.contract_id ?? ''),
        contract_nomor: String(row.contract_nomor ?? ''),
        contract_title: String(row.contract_title ?? ''),
        vendor_nama: String(row.vendor_nama ?? ''),
        alasan: String(row.alasan ?? ''),
        module_id: 'contract',
    }));
}

/** Ringkasan live portofolio kontrak untuk tenant dan lingkup pengguna. */
export async function getContractDashboardSummaryLive(
    knex: Knex,
    ctx: DashCtx,
    _params: Record<string, unknown>,
): Promise<ContractDashboardBody> {
    if (!(await knex.schema.hasTable('contract'))) {
        throw errValidate(CONTRACT_MSG.NOT_AVAILABLE);
    }
    const tenantId = tenantOf(ctx as unknown as TahapCtx);
    const hasPic = await knex.schema.hasColumn('contract', 'pic_user_id');
    const hasTitle = await knex.schema.hasColumn('contract', 'contract_title');
    const hasCurrent = await knex.schema.hasColumn('contract', 'current_value');
    const valueSql = hasCurrent ? 'COALESCE(c.current_value, c.contract_nilai, 0)' : 'COALESCE(c.contract_nilai, 0)';
    const scope = await resolveScope(knex, ctx.userId);

    const header = await loadHeader(knex, tenantId, scope, hasPic, valueSql);
    const byStatus = await loadByStatus(knex, tenantId, scope, hasPic);
    const actual = await loadActual(knex, tenantId, scope, hasPic);
    const milestones = await loadMilestones(knex, tenantId, scope, hasPic);
    const amendmentValue = await loadAmendment(knex, tenantId, scope, hasPic);
    const payments = await loadPayments(knex, tenantId, scope, hasPic);
    const bast = await loadBast(knex, tenantId, scope, hasPic);
    const warrantyOpen = await loadWarranty(knex, tenantId, scope, hasPic);
    const vendors = await loadVendorScores(knex, tenantId, scope, hasPic);
    const attention = await loadAttention(knex, tenantId, scope, hasPic, hasTitle);

    const kpis: ContractKpis = {
        ...emptyKpis(),
        ...header,
        ...milestones,
        ...payments,
        ...bast,
        ...vendors.kpis,
        amendment_value: amendmentValue,
        progress_actual: actual,
        progress_gap: progressGap(header.progress_plan, actual),
        warranty_open: warrantyOpen,
    };
    return {
        kpis,
        by_status: byStatus,
        attention,
        vendor_scores: vendors.rows,
    };
}
