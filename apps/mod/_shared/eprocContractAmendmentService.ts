import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import {
    AMENDMENT_MSG,
    applyApprovedAmendment,
    canAmendContractStatus,
    nextAmendmentStatus,
    parseAmendmentDecision,
    parseAmendmentSubmit,
    readAmendmentSchedule,
    type AmendmentHistory,
    type AmendmentScheduleRow,
} from './eprocContractAmendmentHelpers.js';
import { mapLegacyContractStatus } from './eprocContractHelpers.js';
import type { Ctx } from './eprocContractService.js';
import { instansiOf, isVendorActor, requireOwnVendorId, requireUuid, type TahapCtx } from './eprocTahapContext.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';

/** Batas baris yang dilihat aktor, selaras hub kontrak. */
type AmendmentScope =
    | { kind: 'tenant' }
    | { kind: 'vendor'; vendorId: string }
    | { kind: 'pic'; userId: string };

/** Kolom header yang dipakai saat menerapkan addendum. */
type AmendmentColumns = {
    current: boolean;
    selesai: boolean;
    pic: boolean;
};

/** Grup yang melihat seluruh portofolio tenant. */
const BROAD_GROUPS = ['developer', 'tim-pengadaan', 'executive'] as const;

/** Grup yang boleh mengajukan addendum. */
const SUBMIT_GROUPS = ['developer', 'tim-pengadaan', 'contract-owner'] as const;

/** Grup yang boleh menyetujui atau menolak addendum. */
const APPROVE_GROUPS = ['developer', 'tim-pengadaan'] as const;

/** Kolom wajib pada tabel addendum. */
const AMENDMENT_COLUMNS = [
    'contract_amendment_nomor',
    'contract_amendment_alasan',
    'contract_amendment_efektif',
    'contract_amendment_delta',
    'contract_amendment_status',
    'contract_amendment_url',
    'contract_amendment_jadwal',
    'contract_amendment_nilai_awal',
    'contract_amendment_nilai_saat',
    'contract_amendment_dampak',
] as const;

/** Angka uang dari numeric Postgres. */
function num(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Tanggal kalender dari nilai DATE driver. */
function isoDay(value: unknown): string | null {
    if (value == null || value === '') return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${value.getFullYear()}-${month}-${day}`;
    }
    const text = String(value).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

/** Id yang dikembalikan INSERT … RETURNING. */
function insertedId(rows: unknown, key: string): string {
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (row && typeof row === 'object' && key in (row as Record<string, unknown>)) {
        return String((row as Record<string, unknown>)[key]);
    }
    if (typeof row === 'string' && row) return row;
    throw errValidate(AMENDMENT_MSG.NOT_AVAILABLE);
}

/** Pelanggaran unik nomor addendum. */
function isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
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

/** Tolak bila aktor tidak punya grup yang diminta. */
async function assertGroups(knex: Knex, userId: string, groups: readonly string[], message: string): Promise<void> {
    if (!(await hasAnyGroup(knex, userId, groups))) throw errRbac(message);
}

/** Pastikan tabel header ada. */
async function assertContractTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('contract'))) throw errValidate(AMENDMENT_MSG.NOT_AVAILABLE);
}

/** Pastikan tabel addendum dan kolomnya sudah ada. */
async function assertAmendmentTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('contract_amendment'))) throw errValidate(AMENDMENT_MSG.NOT_AVAILABLE);
    for (const column of AMENDMENT_COLUMNS) {
        if (!(await knex.schema.hasColumn('contract_amendment', column))) throw errValidate(AMENDMENT_MSG.NOT_AVAILABLE);
    }
}

/** Kolom header yang relevan untuk nilai dan tanggal selesai. */
async function loadColumns(knex: Knex): Promise<AmendmentColumns> {
    const [current, selesai, pic] = await Promise.all([
        knex.schema.hasColumn('contract', 'current_value'),
        knex.schema.hasColumn('contract', 'contract_selesai'),
        knex.schema.hasColumn('contract', 'pic_user_id'),
    ]);
    return { current, selesai, pic };
}

/** Lingkup baris: vendor hanya miliknya, PIC murni hanya kontrak yang ditugaskan. */
async function resolveScope(knex: Knex, ctx: Ctx): Promise<AmendmentScope> {
    if (await hasAnyGroup(knex, ctx.userId, BROAD_GROUPS)) return { kind: 'tenant' };
    if (await isVendorActor(knex, ctx.userId)) {
        const vendorId = await requireOwnVendorId(knex, ctx.userId, AMENDMENT_MSG.VENDOR_UNLINKED);
        return { kind: 'vendor', vendorId };
    }
    if (await hasGroup(knex, ctx.userId, 'contract-owner')) return { kind: 'pic', userId: ctx.userId };
    return { kind: 'tenant' };
}

/** Terapkan lingkup ke query beralias `c`. */
function applyScope(q: Knex.QueryBuilder, scope: AmendmentScope, hasPic: boolean): Knex.QueryBuilder {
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
function outOfScopeError(scope: AmendmentScope): Error {
    if (scope.kind === 'vendor') return errRbac(AMENDMENT_MSG.VENDOR);
    if (scope.kind === 'pic') return errRbac('Anda hanya dapat melihat kontrak yang menjadi tanggung jawab Anda.');
    return errValidate(AMENDMENT_MSG.NOT_FOUND);
}

/** Header satu kontrak dalam lingkup. `lock` menahan baris sampai transaksi selesai. */
async function fetchScopedContract(
    knex: Knex,
    instansiId: string,
    contractId: string,
    scope: AmendmentScope,
    hasPic: boolean,
    lock: boolean,
): Promise<Record<string, unknown>> {
    let q = knex('contract as c').where({ 'c.instansi_id': instansiId, 'c.contract_id': contractId });
    q = applyScope(q, scope, hasPic);
    if (lock) q = q.forUpdate();
    const row = (await q.select('c.*').first()) as Record<string, unknown> | undefined;
    if (row) return row;
    const exists = await knex('contract').where({ instansi_id: instansiId, contract_id: contractId }).first('contract_id');
    if (exists) throw outOfScopeError(scope);
    throw errValidate(AMENDMENT_MSG.NOT_FOUND);
}

/** Nilai berjalan yang dipakai sebagai dasar delta. Tidak menulis nilai awal. */
function readCurrentValue(row: Record<string, unknown>, hasCurrent: boolean): { initial: number; current: number } {
    const initial = row.initial_value != null && row.initial_value !== ''
        ? num(row.initial_value)
        : num(row.contract_nilai ?? row.current_value);
    const current = hasCurrent && row.current_value != null && row.current_value !== ''
        ? num(row.current_value)
        : num(row.contract_nilai ?? initial);
    if (!hasCurrent) throw errValidate(AMENDMENT_MSG.VALUE_UNAVAILABLE);
    return { initial, current };
}

/** Nomor AMD-tahun-urut bila pengguna tidak mengisi. */
async function nextAmendmentNumber(knex: Knex, instansiId: string, contractId: string): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `AMD-${year}-`;
    const rows = (await knex('contract_amendment')
        .where({ instansi_id: instansiId, contract_id: contractId })
        .where('contract_amendment_nomor', 'like', `${prefix}%`)
        .select('contract_amendment_nomor')) as { contract_amendment_nomor?: string }[];
    let max = 0;
    for (const row of rows) {
        const seq = Number(String(row.contract_amendment_nomor ?? '').slice(prefix.length));
        if (Number.isInteger(seq) && seq > max) max = seq;
    }
    return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

/** Id baris anak kontrak. Kosong bila tabel belum ada — tidak pernah dihapus di sini. */
async function loadHistoryRows(knex: Knex, table: string, idCol: string, instansiId: string, contractId: string): Promise<Record<string, unknown>[]> {
    if (!(await knex.schema.hasTable(table))) return [];
    if (!(await knex.schema.hasColumn(table, 'contract_id'))) return [];
    if (!(await knex.schema.hasColumn(table, idCol))) return [];
    return (await knex(table).where({ instansi_id: instansiId, contract_id: contractId }).select(idCol)) as Record<string, unknown>[];
}

/** Jadwal milestone atau termin yang boleh digeser tanggalnya. */
async function loadSchedule(
    knex: Knex,
    table: string,
    idCol: string,
    dueCol: string,
    instansiId: string,
    contractId: string,
): Promise<AmendmentScheduleRow[]> {
    if (!(await knex.schema.hasTable(table))) return [];
    const rows = (await knex(table).where({ instansi_id: instansiId, contract_id: contractId }).select(idCol, dueCol)) as Record<string, unknown>[];
    return rows.map((row) => ({ id: String(row[idCol]), due: isoDay(row[dueCol]) }));
}

/** Jumlah pembayaran berstatus lunas. Tagihan yang belum lunas tidak mengurangi ruang nilai. */
async function sumPaid(knex: Knex, instansiId: string, contractId: string): Promise<number> {
    if (!(await knex.schema.hasTable('payment_transaction'))) return 0;
    const row = (await knex('payment_transaction')
        .where({ instansi_id: instansiId, contract_id: contractId, payment_transaction_status: 'paid' })
        .sum({ total: 'payment_transaction_nilai' })
        .first()) as { total?: unknown } | undefined;
    return num(row?.total);
}

/** Kunci transaksi agar dua nomor addendum tidak bentrok. */
async function lockAmendmentSeries(knex: Knex, instansiId: string, contractId: string): Promise<void> {
    await knex.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`contract-amendment:${instansiId}:${contractId}`]);
}

/** Daftar addendum satu kontrak. Kosong bila tabel belum ada. */
export async function amendmentList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    if (!(await knex.schema.hasTable('contract_amendment'))) return [];
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, AMENDMENT_MSG.NOT_FOUND);
    await fetchScopedContract(knex, instansiId, contractId, scope, columns.pic, false);
    return knex('contract_amendment')
        .where({ instansi_id: instansiId, contract_id: contractId })
        .orderBy('created_at', 'desc')
        .limit(100);
}

/** Ajukan addendum. Nilai berjalan belum berubah sampai disetujui. */
export async function amendmentSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    await assertAmendmentTable(knex);
    await assertGroups(knex, ctx.userId, SUBMIT_GROUPS, AMENDMENT_MSG.SUBMIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    if (scope.kind === 'vendor') throw errRbac(AMENDMENT_MSG.VENDOR);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, AMENDMENT_MSG.NOT_FOUND);
    const input = parseAmendmentSubmit(params);

    const savedId = await knex.transaction(async (trx) => {
        await lockAmendmentSeries(trx, instansiId, contractId);
        const row = await fetchScopedContract(trx, instansiId, contractId, scope, columns.pic, true);
        const status = mapLegacyContractStatus(String(row.contract_status ?? ''));
        if (!canAmendContractStatus(status)) throw errValidate(AMENDMENT_MSG.CONTRACT_PHASE);
        const nilai = readCurrentValue(row, columns.current);
        const nomor = input.nomor ?? await nextAmendmentNumber(trx, instansiId, contractId);
        const jadwal = {
            end_date: input.selesai,
            milestones: input.milestones,
            terms: input.terms,
        };
        try {
            const inserted = await trx('contract_amendment').insert({
                instansi_id: instansiId,
                contract_id: contractId,
                contract_amendment_nomor: nomor,
                contract_amendment_alasan: input.alasan,
                contract_amendment_efektif: input.efektif,
                contract_amendment_delta: input.delta,
                contract_amendment_status: 'submitted',
                contract_amendment_url: input.url,
                contract_amendment_jadwal: trx.raw('?::jsonb', [JSON.stringify(jadwal)]),
                contract_amendment_nilai_awal: nilai.initial,
                contract_amendment_nilai_saat: nilai.current,
                created_by: ctx.userId,
                updated_by: ctx.userId,
            }).returning('contract_amendment_id');
            const id = insertedId(inserted, 'contract_amendment_id');
            if (await trx.schema.hasTable('audit_log')) {
                await writeAudit(trx, {
                    tenantId: configTenantId,
                    entity: 'contract_amendment',
                    id,
                    action: 'submit',
                    before: null,
                    after: {
                        contract_id: contractId,
                        nomor,
                        delta: input.delta,
                        initial_value: nilai.initial,
                        current_value: nilai.current,
                    },
                    userId: ctx.userId,
                });
            }
            return id;
        } catch (error) {
            if (isUniqueViolation(error)) throw errValidate(AMENDMENT_MSG.NOMOR_USED);
            throw error;
        }
    });

    return {
        result: { ok: true, contract_id: contractId, contract_amendment_id: savedId },
        message: 'Addendum diajukan.',
    };
}

/** Setujui atau tolak. Persetujuan menggeser nilai berjalan tanpa menghapus histori. */
export async function amendmentApprove(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    await assertAmendmentTable(knex);
    await assertGroups(knex, ctx.userId, APPROVE_GROUPS, AMENDMENT_MSG.DECIDE_DENIED);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    if (scope.kind === 'vendor') throw errRbac(AMENDMENT_MSG.VENDOR);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, AMENDMENT_MSG.NOT_FOUND);
    const amendmentId = requireUuid(params.contract_amendment_id ?? params.amendment_id, AMENDMENT_MSG.NOT_FOUND);
    const decision = parseAmendmentDecision(params.keputusan ?? params.decision);

    const outcome = await knex.transaction(async (trx) => {
        await fetchScopedContract(trx, instansiId, contractId, scope, columns.pic, true);
        const amendment = (await trx('contract_amendment')
            .where({ instansi_id: instansiId, contract_id: contractId, contract_amendment_id: amendmentId })
            .forUpdate()
            .first()) as Record<string, unknown> | undefined;
        if (!amendment) throw errValidate(AMENDMENT_MSG.NOT_FOUND);
        const nextStatus = nextAmendmentStatus(String(amendment.contract_amendment_status ?? ''), decision);

        if (decision === 'reject') {
            await trx('contract_amendment')
                .where({ instansi_id: instansiId, contract_amendment_id: amendmentId })
                .update({
                    contract_amendment_status: nextStatus,
                    decided_by: ctx.userId,
                    decided_at: trx.fn.now(),
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            if (await trx.schema.hasTable('audit_log')) {
                await writeAudit(trx, {
                    tenantId: configTenantId,
                    entity: 'contract_amendment',
                    id: amendmentId,
                    action: 'reject',
                    before: { status: amendment.contract_amendment_status },
                    after: { status: nextStatus, contract_id: contractId },
                    userId: ctx.userId,
                });
            }
            return { status: nextStatus, initial_value: null as number | null, current_value: null as number | null, dampak: null };
        }

        const row = await fetchScopedContract(trx, instansiId, contractId, scope, columns.pic, true);
        const status = mapLegacyContractStatus(String(row.contract_status ?? ''));
        if (!canAmendContractStatus(status)) throw errValidate(AMENDMENT_MSG.CONTRACT_PHASE);
        const nilai = readCurrentValue(row, columns.current);
        const schedule = readAmendmentSchedule(amendment.contract_amendment_jadwal);
        const payments = await loadHistoryRows(trx, 'payment_transaction', 'payment_transaction_id', instansiId, contractId);
        const progress = await loadHistoryRows(trx, 'progress_report', 'progress_report_id', instansiId, contractId);
        const invoices = await loadHistoryRows(trx, 'payment_request', 'payment_request_id', instansiId, contractId);
        const bast = await loadHistoryRows(trx, 'bast', 'bast_id', instansiId, contractId);
        const versions = await loadHistoryRows(trx, 'contract_version', 'contract_version_id', instansiId, contractId);
        const history: AmendmentHistory = { payments, progress, invoices, bast, versions };
        const milestones = await loadSchedule(trx, 'contract_milestone', 'contract_milestone_id', 'contract_milestone_jatuh_tempo', instansiId, contractId);
        const terms = await loadSchedule(trx, 'contract_payment_term', 'contract_payment_term_id', 'contract_payment_term_jatuh_tempo', instansiId, contractId);
        const paidAmount = await sumPaid(trx, instansiId, contractId);
        const effect = applyApprovedAmendment({
            initialValue: nilai.initial,
            currentValue: nilai.current,
            endDate: isoDay(row.contract_selesai),
            milestones,
            terms,
            history,
        }, {
            valueDelta: num(amendment.contract_amendment_delta),
            endDate: schedule.endDate,
            milestoneDue: schedule.milestones,
            termDue: schedule.terms,
            paidAmount,
        });

        const contractPatch: Record<string, unknown> = {
            current_value: effect.currentValue,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        };
        if (columns.selesai && schedule.endDate) contractPatch.contract_selesai = effect.endDate;
        await trx('contract').where({ instansi_id: instansiId, contract_id: contractId }).update(contractPatch);

        for (const item of effect.milestones) {
            const before = milestones.find((rowDue) => rowDue.id === item.id);
            if (!before || before.due === item.due) continue;
            await trx('contract_milestone')
                .where({ instansi_id: instansiId, contract_id: contractId, contract_milestone_id: item.id })
                .update({
                    contract_milestone_jatuh_tempo: item.due,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
        }
        for (const item of effect.terms) {
            const before = terms.find((rowDue) => rowDue.id === item.id);
            if (!before || before.due === item.due) continue;
            await trx('contract_payment_term')
                .where({ instansi_id: instansiId, contract_id: contractId, contract_payment_term_id: item.id })
                .update({
                    contract_payment_term_jatuh_tempo: item.due,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
        }

        const dampak = {
            value_delta: effect.impact.valueDelta,
            initial_value: effect.initialValue,
            current_value: effect.currentValue,
            milestones_touched: effect.impact.milestonesTouched,
            terms_touched: effect.impact.termsTouched,
            payment_count: effect.impact.paymentCount,
            progress_count: effect.impact.progressCount,
            invoice_count: effect.impact.invoiceCount,
            bast_count: effect.impact.bastCount,
            version_count: effect.impact.versionCount,
        };
        await trx('contract_amendment')
            .where({ instansi_id: instansiId, contract_amendment_id: amendmentId })
            .update({
                contract_amendment_status: nextStatus,
                contract_amendment_dampak: trx.raw('?::jsonb', [JSON.stringify(dampak)]),
                decided_by: ctx.userId,
                decided_at: trx.fn.now(),
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        if (await trx.schema.hasTable('audit_log')) {
            await writeAudit(trx, {
                tenantId: configTenantId,
                entity: 'contract_amendment',
                id: amendmentId,
                action: 'approve',
                before: { status: 'submitted', current_value: nilai.current, initial_value: nilai.initial },
                after: dampak,
                userId: ctx.userId,
            });
            await writeAudit(trx, {
                tenantId: configTenantId,
                entity: 'contract',
                id: contractId,
                action: 'amend',
                before: { initial_value: nilai.initial, current_value: nilai.current },
                after: { initial_value: effect.initialValue, current_value: effect.currentValue },
                userId: ctx.userId,
            });
        }
        return { status: nextStatus, initial_value: effect.initialValue, current_value: effect.currentValue, dampak };
    });

    return {
        result: {
            ok: true,
            contract_id: contractId,
            contract_amendment_id: amendmentId,
            status: outcome.status,
            initial_value: outcome.initial_value,
            current_value: outcome.current_value,
            dampak: outcome.dampak,
        },
        message: decision === 'approve'
            ? 'Addendum disetujui. Nilai berjalan diperbarui.'
            : 'Addendum ditolak.',
    };
}
