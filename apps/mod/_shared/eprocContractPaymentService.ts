import { getActorInstansiId } from './eprocStruktur.js';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { mapLegacyContractStatus } from './eprocContractHelpers.js';
import {
    PAYMENT_MSG,
    assertExternalTransactionBind,
    assertPaidWithinApproved,
    assertTermTotalsMatchCurrentValue,
    assertTermTotalsWithinCurrentValue,
    deriveTermStatus,
    nextInvoiceStatus,
    nextPaymentStatus,
    resolvePaymentSort,
    resolvePaymentStatusFilter,
    assertInvoiceRequirementsMet,
    requirementIndicator,
    resolveRequirementType,
    resolveTermSort,
    resolveTermStatusFilter,
    resolveTermType,
    softRequirementGap,
    sumScheduleTermAmounts,
    type ApprovalGate,
    type RequirementCheckInput,
    type TermAmountInput,
} from './eprocContractPaymentHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { type EprocCtx } from './eprocTenant.js';
import { isVendorActor, requireOwnVendorId } from './eprocTahapContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';

/** Konteks pemanggil handler modul pembayaran. */
export type PaymentCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas baris yang dilihat aktor. */
type PaymentScope =
    | { kind: 'tenant' }
    | { kind: 'vendor'; vendorId: string }
    | { kind: 'pic'; userId: string };

/** Kolom header yang dipakai bila skrip pelaksanaan sudah jalan. */
type PaymentColumns = {
    title: boolean;
    pic: boolean;
    current: boolean;
};

/** Grup yang melihat seluruh kontrak tenant. */
const BROAD_GROUPS = ['developer', 'tim-pengadaan', 'executive'] as const;

/** Grup yang boleh mengatur termin dan syarat. */
const EDITOR_GROUPS = ['developer', 'tim-pengadaan', 'contract-owner'] as const;

/** Grup yang boleh mengajukan tagihan. */
const SUBMITTER_GROUPS = ['developer', 'vendor'] as const;

/** Grup yang boleh memutuskan tagihan dan menerima sinkron bayar. */
const FINANCE_GROUPS = ['developer', 'tim-pengadaan'] as const;

/** Status kontrak yang masih boleh diubah jadwalnya. */
const TERM_PHASE = new Set(['draft', 'pending_approval', 'active', 'suspended']);

/** Tagihan yang masih memakai jatah nilai termin. */
const OPEN_INVOICE = ['draft', 'submitted', 'under_review', 'revision_required', 'approved'] as const;

/** Tagihan yang masih membuat termin berstatus tertagih, termasuk yang diminta diperbaiki. */
const ACTIVE_INVOICE = ['submitted', 'under_review', 'revision_required', 'approved'] as const;

/** Toleransi sen. */
const MONEY_TOLERANCE = 0.01;

/** Angka dari count/sum Postgres. */
function num(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Bulatkan uang ke dua desimal. */
function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Instansi actor untuk baris kontrak/pembayaran (`instansi_id`). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate(PAYMENT_MSG.TENANT);
    }
    return instansiId;
}

/** Pastikan tabel pembayaran pelaksanaan ada. */
async function assertPaymentTables(knex: Knex): Promise<void> {
    const names = ['contract', 'contract_payment_term', 'payment_term_requirement', 'payment_request', 'payment_transaction'] as const;
    for (const name of names) {
        if (!(await knex.schema.hasTable(name))) throw errValidate(PAYMENT_MSG.NOT_AVAILABLE);
    }
}

/** Kolom header yang relevan. */
async function loadColumns(knex: Knex): Promise<PaymentColumns> {
    const [title, pic, current] = await Promise.all([
        knex.schema.hasColumn('contract', 'contract_title'),
        knex.schema.hasColumn('contract', 'pic_user_id'),
        knex.schema.hasColumn('contract', 'current_value'),
    ]);
    return { title, pic, current };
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
async function resolveScope(knex: Knex, ctx: PaymentCtx): Promise<PaymentScope> {
    if (await hasAnyGroup(knex, ctx.userId, BROAD_GROUPS)) return { kind: 'tenant' };
    if (await hasGroup(knex, ctx.userId, 'contract-owner')) return { kind: 'pic', userId: ctx.userId };
    if (await isVendorActor(knex, ctx.userId)) {
        const vendorId = await requireOwnVendorId(knex, ctx.userId, PAYMENT_MSG.VENDOR_UNLINKED);
        return { kind: 'vendor', vendorId };
    }
    return { kind: 'tenant' };
}

/** Terapkan lingkup ke query beralias `c`. */
function applyScope(q: Knex.QueryBuilder, scope: PaymentScope, hasPic: boolean): Knex.QueryBuilder {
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
function outOfScopeError(scope: PaymentScope): Error {
    if (scope.kind === 'vendor') return errRbac(PAYMENT_MSG.OWN_ONLY);
    if (scope.kind === 'pic') return errRbac(PAYMENT_MSG.PIC_ONLY);
    return errValidate(PAYMENT_MSG.CONTRACT_NOT_FOUND);
}

/** Header kontrak dalam lingkup aktor. */
async function fetchContract(
    knex: Knex,
    instansiId: string,
    contractId: string,
    scope: PaymentScope,
    hasPic: boolean,
): Promise<Record<string, unknown>> {
    let q = knex('contract as c').where({ 'c.instansi_id': instansiId, 'c.contract_id': contractId });
    q = applyScope(q, scope, hasPic);
    const row = (await q.first()) as Record<string, unknown> | undefined;
    if (row) return row;
    const exists = await knex('contract').where({ instansi_id: instansiId, contract_id: contractId }).first('contract_id');
    if (exists) throw outOfScopeError(scope);
    throw errValidate(PAYMENT_MSG.CONTRACT_NOT_FOUND);
}

/** Status kanonik header kontrak. */
function contractStatus(row: Record<string, unknown>): string {
    return mapLegacyContractStatus(String(row.contract_status ?? ''));
}

/** Nilai berjalan, atau nilai penutupan bila kolom pelaksanaan kosong. */
function currentValueOf(row: Record<string, unknown>, hasCurrent: boolean): number {
    const raw = hasCurrent ? row.current_value ?? row.contract_nilai : row.contract_nilai;
    const parsed = Number(raw ?? 0);
    if (!Number.isFinite(parsed) || parsed < 0) throw errValidate(PAYMENT_MSG.TERM_VALUE);
    return round2(parsed);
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
        throw errValidate(PAYMENT_MSG.DATE_INVALID);
    }
    return text;
}

/** Waktu pembayaran atau kosong. */
function optionalTimestamp(value: unknown): string | null {
    if (value == null || String(value).trim() === '') return null;
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) throw errValidate(PAYMENT_MSG.DATE_INVALID);
    return date.toISOString();
}

/** Urutan termin mulai dari 1. */
function requireUrutan(value: unknown): number {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 9999) throw errValidate(PAYMENT_MSG.URUTAN);
    return parsed;
}

/** Nominal opsional. */
function optionalMoney(value: unknown): number | null {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) throw errValidate(PAYMENT_MSG.TERM_AMOUNT);
    return round2(parsed);
}

/** Persentase opsional 0–100. */
function optionalPercent(value: unknown): number | null {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) throw errValidate(PAYMENT_MSG.TERM_AMOUNT);
    return round2(parsed);
}

/** Nominal wajib lebih dari nol. */
function requirePositiveMoney(value: unknown, message: string): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) throw errValidate(message);
    return round2(parsed);
}

/** Nilai satu termin terhadap nilai berjalan. */
function capOf(row: Record<string, unknown>, currentValue: number): number {
    const tipe = String(row.contract_payment_term_tipe ?? row.tipe ?? 'term');
    const nilai = row.contract_payment_term_nilai ?? row.nilai;
    const persen = row.contract_payment_term_persen ?? row.persen;
    if (tipe === 'term') {
        return sumScheduleTermAmounts([{ tipe, nilai: nilai as number | null, persen: persen as number | null }], currentValue);
    }
    if (nilai != null && String(nilai).trim() !== '') return round2(Number(nilai));
    if (persen != null && String(persen).trim() !== '') return round2((currentValue * Number(persen)) / 100);
    throw errValidate(PAYMENT_MSG.TERM_AMOUNT);
}

/** ID yang dikembalikan insert Postgres. */
function insertedId(rows: unknown, key: string): string {
    const first = Array.isArray(rows) ? rows[0] : rows;
    if (first && typeof first === 'object') return String((first as Record<string, unknown>)[key] ?? '');
    return String(first ?? '');
}

/** Ubah bentrok basis data menjadi pesan pengguna. */
function reraise(err: unknown): never {
    if (err instanceof Error && err.message.startsWith('ERR_')) throw err;
    const code = (err as { code?: string }).code;
    const constraint = String((err as { constraint?: string }).constraint ?? '');
    if (code === '23505' && constraint.includes('external')) throw errValidate(PAYMENT_MSG.EXTERNAL_BIND);
    if (code === '23505' && constraint.includes('urutan')) throw errValidate('Urutan termin ini sudah dipakai.');
    if (code === '23505' && constraint.includes('nomor')) throw errValidate('Nomor tagihan ini sudah digunakan.');
    if (code === '23505') throw errValidate('Data yang sama sudah tercatat.');
    if (code === '23514') throw errValidate(PAYMENT_MSG.TERM_AMOUNT);
    throw err;
}

/** Jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: PaymentCtx,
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
async function notifySafe(knex: Knex, userId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    const target = String(userId ?? '').trim();
    if (!target) return;
    try {
        await eprocNotify(knex, {
            user_id: target,
            jenis: 'info',
            judul,
            pesan,
            module_id: 'contract-payment',
            entity_type: 'payment_request',
            entity_id: entityId,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Kirim ke beberapa pengguna, tanpa pengirim. */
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

/** Anggota grup yang memutuskan tagihan (tim pengadaan). */
async function financeIds(knex: Knex): Promise<string[]> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) return [];
    const rows = (await knex('fw_group_has_users').where({ group_id: 'tim-pengadaan' }).select('user_id')) as { user_id?: string }[];
    return rows.map((row) => String(row.user_id ?? ''));
}

/** Akun penyedia pada kontrak. */
async function vendorUserIds(knex: Knex, vendorId: string): Promise<string[]> {
    const id = String(vendorId ?? '').trim();
    if (!id || !(await knex.schema.hasTable('vendor_user'))) return [];
    const rows = (await knex('vendor_user').where({ vendor_id: id }).select('user_id')) as { user_id?: string }[];
    return rows.map((row) => String(row.user_id ?? ''));
}

/** Samakan status termin dengan tagihan dan uang yang sudah lunas. */
async function syncTermFromFacts(trx: Knex, instansiId: string, termId: string): Promise<void> {
    const term = (await trx('contract_payment_term')
        .where({ instansi_id: instansiId, contract_payment_term_id: termId })
        .forUpdate()
        .first()) as Record<string, unknown> | undefined;
    if (!term) return;
    const approvedRow = (await trx('payment_request')
        .where({ instansi_id: instansiId, contract_payment_term_id: termId, payment_request_status: 'approved' })
        .sum({ s: 'payment_request_disetujui' })
        .first()) as { s?: unknown } | undefined;
    const paidRow = (await trx('payment_transaction as p')
        .join('payment_request as r', 'r.payment_request_id', 'p.payment_request_id')
        .where('p.instansi_id', instansiId)
        .where('r.instansi_id', instansiId)
        .where('r.contract_payment_term_id', termId)
        .where('p.payment_transaction_status', 'paid')
        .sum({ s: 'p.payment_transaction_nilai' })
        .first()) as { s?: unknown } | undefined;
    const activeRow = (await trx('payment_request')
        .where({ instansi_id: instansiId, contract_payment_term_id: termId })
        .whereIn('payment_request_status', ACTIVE_INVOICE as unknown as string[])
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    const current = String(term.contract_payment_term_status ?? 'scheduled');
    const paid = round2(num(paidRow?.s));
    const open = num(activeRow?.c) > 0;
    let next = deriveTermStatus({
        current,
        approvedAmount: num(approvedRow?.s),
        paidAmount: paid,
        hasActiveInvoice: open,
    });
    if (!open && paid <= MONEY_TOLERANCE && current === 'invoiced') next = 'eligible';
    if (next === current) return;
    await trx('contract_payment_term')
        .where({ instansi_id: instansiId, contract_payment_term_id: termId })
        .update({ contract_payment_term_status: next, updated_at: trx.fn.now() });
}

/** Proyeksi jadwal setelah simpan satu baris, untuk rekonsiliasi nilai. */
function projectTerms(
    rows: Record<string, unknown>[],
    savedId: string,
    incoming: TermAmountInput & { id: string },
): TermAmountInput[] {
    const projected: TermAmountInput[] = [];
    let seen = false;
    for (const row of rows) {
        const id = String(row.contract_payment_term_id ?? '');
        if (id === savedId) {
            seen = true;
            projected.push(incoming);
            continue;
        }
        projected.push({
            tipe: String(row.contract_payment_term_tipe ?? 'term'),
            nilai: row.contract_payment_term_nilai as number | null,
            persen: row.contract_payment_term_persen as number | null,
        });
    }
    if (!seen) projected.push(incoming);
    return projected;
}

/** Status milestone yang cukup untuk mencairkan termin. */
const MILESTONE_DONE = new Set(['verified', 'completed']);

/** Bukti pemenuhan syarat pada satu kontrak. */
type LinkedEvidence = {
    bastById: Map<string, string>;
    anyBastApproved: boolean;
    progressById: Map<string, string>;
    anyProgressApproved: boolean;
    milestoneById: Map<string, string>;
    anyMilestoneDone: boolean;
    documentIds: Set<string>;
};

/** Bendera permintaan yang dikirim sebagai boolean, angka, atau teks. */
function flagOn(value: unknown): boolean {
    return value === true || value === 1 || value === '1' || value === 'true';
}

/** Ambil status BAST, progres, milestone, dan dokumen pada satu kontrak. */
async function loadLinkedEvidence(
    knex: Knex,
    instansiId: string,
    contractId: string,
    rows: readonly Record<string, unknown>[],
): Promise<LinkedEvidence> {
    const evidence: LinkedEvidence = {
        bastById: new Map(),
        anyBastApproved: false,
        progressById: new Map(),
        anyProgressApproved: false,
        milestoneById: new Map(),
        anyMilestoneDone: false,
        documentIds: new Set(),
    };
    const types = new Set(rows.map((row) => String(row.payment_term_requirement_tipe ?? row.tipe ?? '')));
    if (types.has('bast') && (await knex.schema.hasTable('bast'))) {
        const hasJenis = await knex.schema.hasColumn('bast', 'bast_jenis');
        const selectCols = ['bast_id', 'bast_status'];
        if (hasJenis) selectCols.push('bast_jenis');
        const found = (await knex('bast')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .select(selectCols)) as Record<string, unknown>[];
        for (const row of found) {
            const id = String(row.bast_id ?? '');
            const status = String(row.bast_status ?? '').trim().toLowerCase();
            if (id) evidence.bastById.set(id, status);
            const jenis = String(row.bast_jenis ?? '').trim();
            const execution = !hasJenis || jenis === '' || jenis === 'execution';
            if (execution && status === 'approved') evidence.anyBastApproved = true;
        }
    }
    if (types.has('progress') && (await knex.schema.hasTable('progress_report'))) {
        const found = (await knex('progress_report')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .select('progress_report_id', 'progress_report_status')) as Record<string, unknown>[];
        for (const row of found) {
            const id = String(row.progress_report_id ?? '');
            const status = String(row.progress_report_status ?? '').trim().toLowerCase();
            if (id) evidence.progressById.set(id, status);
            if (status === 'approved') evidence.anyProgressApproved = true;
        }
    }
    if (types.has('milestone') && (await knex.schema.hasTable('contract_milestone'))) {
        const found = (await knex('contract_milestone')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .select('contract_milestone_id', 'contract_milestone_status')) as Record<string, unknown>[];
        for (const row of found) {
            const id = String(row.contract_milestone_id ?? '');
            const status = String(row.contract_milestone_status ?? '').trim().toLowerCase();
            if (id) evidence.milestoneById.set(id, status);
            if (MILESTONE_DONE.has(status)) evidence.anyMilestoneDone = true;
        }
    }
    if (types.has('document') && (await knex.schema.hasTable('contract_document'))) {
        const found = (await knex('contract_document')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .select('contract_document_id')) as Record<string, unknown>[];
        for (const row of found) {
            const id = String(row.contract_document_id ?? '');
            if (id) evidence.documentIds.add(id);
        }
    }
    return evidence;
}

/** Susun masukan pemeriksaan dari baris syarat dan bukti tertaut. */
function toRequirementChecks(
    rows: readonly Record<string, unknown>[],
    linked: LinkedEvidence,
): RequirementCheckInput[] {
    return rows.map((row) => {
        const tipe = String(row.payment_term_requirement_tipe ?? row.tipe ?? '');
        const refRaw = row.payment_term_requirement_ref_id ?? row.ref_id;
        const refId = refRaw == null || String(refRaw).trim() === '' ? '' : String(refRaw);
        const stored = row.payment_term_requirement_status ?? row.status;
        let evidence: string | null = null;
        if (tipe === 'bast') {
            if (refId) evidence = linked.bastById.get(refId) ?? null;
            else if (linked.anyBastApproved) evidence = 'approved';
        } else if (tipe === 'progress') {
            if (refId) evidence = linked.progressById.get(refId) ?? null;
            else if (linked.anyProgressApproved) evidence = 'approved';
        } else if (tipe === 'milestone') {
            if (refId) evidence = linked.milestoneById.get(refId) ?? null;
            else if (linked.anyMilestoneDone) evidence = 'completed';
        } else if (tipe === 'document' && refId && linked.documentIds.has(refId)) {
            evidence = 'present';
        }
        return {
            tipe,
            status: stored == null ? null : String(stored),
            evidence_status: evidence,
        };
    });
}

/** Lengkapi baris syarat dengan indikator terpenuhi untuk daftar. */
async function decorateRequirements(
    knex: Knex,
    instansiId: string,
    rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
    const groups = new Map<string, Record<string, unknown>[]>();
    for (const row of rows) {
        const contractId = String(row.contract_id ?? '');
        const list = groups.get(contractId) ?? [];
        list.push(row);
        groups.set(contractId, list);
    }
    const indicators = new Map<Record<string, unknown>, { met: boolean; label: string }>();
    const emptyLinked: LinkedEvidence = {
        bastById: new Map(),
        anyBastApproved: false,
        progressById: new Map(),
        anyProgressApproved: false,
        milestoneById: new Map(),
        anyMilestoneDone: false,
        documentIds: new Set(),
    };
    for (const [contractId, list] of groups) {
        const linked = contractId ? await loadLinkedEvidence(knex, instansiId, contractId, list) : emptyLinked;
        const checks = toRequirementChecks(list, linked);
        list.forEach((row, index) => {
            const check = checks[index];
            if (check) indicators.set(row, requirementIndicator(check));
        });
    }
    return rows.map((row) => {
        const indicator = indicators.get(row);
        return {
            ...row,
            requirement_met: indicator?.met ?? false,
            requirement_label: indicator?.label ?? 'Syarat belum terpenuhi',
        };
    });
}

/** Keputusan tagihan ke peristiwa matriks. */
function decisionEvent(raw: unknown): string {
    const text = String(raw ?? '').trim();
    if (text === 'revision_required') return 'revision';
    if (text === 'approve' || text === 'revision' || text === 'reject' || text === 'cancel') return text;
    throw errValidate(PAYMENT_MSG.DECISION_UNKNOWN);
}

/** Ringkasan akses modul. */
export async function dataList(knex: Knex, ctx: PaymentCtx) {
    await assertPaymentTables(knex);
    const configTenantId = await instansiOf(knex, ctx, {});
    const instansiId = await instansiOf(knex, ctx, {});
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    let q = knex('contract_payment_term as t')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 't.contract_id').andOn('c.instansi_id', '=', 't.instansi_id');
        })
        .where('t.instansi_id', instansiId);
    q = applyScope(q, scope, columns.pic);
    const totalRow = (await q.clone().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const openRow = (await q.clone().whereIn('t.contract_payment_term_status', ['eligible', 'invoiced', 'partially_paid']).count({ c: '*' }).first()) as { c?: unknown } | undefined;
    return {
        term_total: num(totalRow?.c),
        open_terms: num(openRow?.c),
        vendor_scope: scope.kind === 'vendor',
        pic_scope: scope.kind === 'pic',
    };
}

/** Daftar termin, syarat pada halaman ini, dan ringkasan uang bila satu kontrak. */
export async function termList(knex: Knex, ctx: PaymentCtx, params: Record<string, unknown>) {
    await assertPaymentTables(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = optionalId(params.contract_id, PAYMENT_MSG.CONTRACT_NOT_FOUND);
    let contract: Record<string, unknown> | null = null;
    if (contractId) contract = await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    const status = resolveTermStatusFilter(params.status ?? params.contract_payment_term_status);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const sort = resolveTermSort(params.sort_field, params.sort_order);

    let q = knex('contract_payment_term as t')
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 't.contract_id').andOn('c.instansi_id', '=', 't.instansi_id');
        })
        .where('t.instansi_id', instansiId);
    q = applyScope(q, scope, columns.pic);
    if (contractId) q = q.andWhere('t.contract_id', contractId);
    const keywordCols = ['c.contract_nomor'];
    if (columns.title) keywordCols.push('c.contract_title');
    q = applyKeywordIlike(q, keyword, keywordCols);

    const countRows = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('t.contract_payment_term_status')
        .select('t.contract_payment_term_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const row of countRows) statusCounts[String(row.contract_payment_term_status ?? '')] = num(row.c);
    if (status) q = q.andWhere('t.contract_payment_term_status', status);

    const totalRow = (await q.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const selectCols = [
        't.contract_payment_term_id',
        't.contract_id',
        't.contract_payment_term_urutan',
        't.contract_payment_term_tipe',
        't.contract_payment_term_persen',
        't.contract_payment_term_nilai',
        't.contract_payment_term_jatuh_tempo',
        't.contract_payment_term_status',
        'c.contract_nomor',
        'c.contract_nilai',
    ];
    if (columns.title) selectCols.push('c.contract_title');
    if (columns.current) selectCols.push('c.current_value');
    const rows = (await q.clone().clearSelect().select(selectCols).orderBy(sort.column, sort.order).offset(offset).limit(limit)) as Record<string, unknown>[];
    const ids = rows.map((row) => String(row.contract_payment_term_id));
    const rawRequirements = ids.length
        ? ((await knex('payment_term_requirement')
            .where({ instansi_id: instansiId })
            .whereIn('contract_payment_term_id', ids)
            .orderBy('created_at', 'asc')) as Record<string, unknown>[])
        : [];
    const requirements = await decorateRequirements(knex, instansiId, rawRequirements);
    const byTerm = new Map<string, Record<string, unknown>[]>();
    for (const req of requirements) {
        const key = String(req.contract_payment_term_id);
        const list = byTerm.get(key) ?? [];
        list.push(req);
        byTerm.set(key, list);
    }

    let summary: Record<string, unknown> = {
        status_counts: statusCounts,
        term_total: Object.values(statusCounts).reduce((sum, value) => sum + value, 0),
    };
    if (contract && contractId) {
        const currentValue = currentValueOf(contract, columns.current);
        const claimedRow = (await knex('payment_request')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .whereIn('payment_request_status', ['submitted', 'under_review', 'approved'])
            .sum({ s: 'payment_request_klaim' })
            .first()) as { s?: unknown } | undefined;
        const approvedRow = (await knex('payment_request')
            .where({ instansi_id: instansiId, contract_id: contractId, payment_request_status: 'approved' })
            .sum({ s: 'payment_request_disetujui' })
            .first()) as { s?: unknown } | undefined;
        const paidRow = (await knex('payment_transaction')
            .where({ instansi_id: instansiId, contract_id: contractId, payment_transaction_status: 'paid' })
            .sum({ s: 'payment_transaction_nilai' })
            .first()) as { s?: unknown } | undefined;
        const invoices = (await knex('payment_request')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .orderBy('created_at', 'desc')
            .limit(100)) as Record<string, unknown>[];
        const nilaiDisetujui = round2(num(approvedRow?.s));
        const nilaiDibayar = round2(num(paidRow?.s));
        summary = {
            ...summary,
            current_value: currentValue,
            nilai_tertagih: round2(num(claimedRow?.s)),
            nilai_disetujui: nilaiDisetujui,
            nilai_dibayar: nilaiDibayar,
            outstanding: round2(nilaiDisetujui - nilaiDibayar),
            invoices,
        };
    }

    return {
        ...listResponse(
            rows.map((row) => ({
                ...row,
                contract_payment_term_nilai: row.contract_payment_term_nilai == null ? null : num(row.contract_payment_term_nilai),
                contract_payment_term_persen: row.contract_payment_term_persen == null ? null : num(row.contract_payment_term_persen),
                requirements: byTerm.get(String(row.contract_payment_term_id)) ?? [],
            })),
            num(totalRow?.c),
            page,
            limit,
        ),
        summary,
    };
}

/** Tambah atau ubah satu termin. Total jenis termin tidak boleh melebihi nilai berjalan. */
export async function termUpsert(knex: Knex, ctx: PaymentCtx, params: Record<string, unknown>) {
    await assertPaymentTables(knex);
    await assertGroups(knex, ctx.userId, EDITOR_GROUPS, PAYMENT_MSG.EDIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireId(params.contract_id, PAYMENT_MSG.CONTRACT_NOT_FOUND);
    const contract = await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    if (!TERM_PHASE.has(contractStatus(contract))) throw errValidate(PAYMENT_MSG.TERM_PHASE);
    const tipe = resolveTermType(params.tipe ?? params.contract_payment_term_tipe);
    const nilai = optionalMoney(params.nilai ?? params.contract_payment_term_nilai);
    const persen = optionalPercent(params.persen ?? params.contract_payment_term_persen);
    if (nilai == null && persen == null) throw errValidate(PAYMENT_MSG.TERM_AMOUNT);
    const urutan = requireUrutan(params.urutan ?? params.contract_payment_term_urutan);
    const jatuhTempo = optionalDate(params.jatuh_tempo ?? params.contract_payment_term_jatuh_tempo);
    const termId = optionalId(params.contract_payment_term_id, PAYMENT_MSG.TERM_NOT_FOUND);
    const reconcile = params.reconcile === true || params.reconcile === 'true' || params.reconcile === 1;
    const currentValue = currentValueOf(contract, columns.current);
    const requestedStatus = String(params.status ?? params.contract_payment_term_status ?? '').trim();

    try {
        const savedId = await knex.transaction(async (trx) => {
            let status = 'scheduled';
            if (termId) {
                const existing = (await trx('contract_payment_term')
                    .where({ instansi_id: instansiId, contract_id: contractId, contract_payment_term_id: termId })
                    .forUpdate()
                    .first()) as Record<string, unknown> | undefined;
                if (!existing) throw errValidate(PAYMENT_MSG.TERM_NOT_FOUND);
                const current = String(existing.contract_payment_term_status ?? 'scheduled');
                const editable = new Set(['scheduled', 'eligible', 'on_hold']);
                if (!editable.has(current)) throw errValidate(PAYMENT_MSG.TERM_STATUS);
                status = current;
                if (requestedStatus) {
                    if (!editable.has(requestedStatus)) throw errValidate(PAYMENT_MSG.TERM_STATUS);
                    status = requestedStatus;
                }
            } else if (requestedStatus && requestedStatus !== 'scheduled') {
                if (requestedStatus === 'eligible') status = 'eligible';
                else if (requestedStatus === 'on_hold') status = 'on_hold';
                else throw errValidate(PAYMENT_MSG.TERM_STATUS);
            }

            const payload = {
                contract_payment_term_urutan: urutan,
                contract_payment_term_tipe: tipe,
                contract_payment_term_persen: persen,
                contract_payment_term_nilai: nilai,
                contract_payment_term_jatuh_tempo: jatuhTempo,
                contract_payment_term_status: status,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            };
            let id = termId ?? '';
            if (!termId) {
                const inserted = await trx('contract_payment_term')
                    .insert({
                        ...payload,
                        instansi_id: instansiId,
                        contract_id: contractId,
                        created_by: ctx.userId,
                    })
                    .returning('contract_payment_term_id');
                id = insertedId(inserted, 'contract_payment_term_id');
            } else {
                await trx('contract_payment_term').where({ instansi_id: instansiId, contract_payment_term_id: termId }).update(payload);
            }

            const siblings = (await trx('contract_payment_term')
                .where({ instansi_id: instansiId, contract_id: contractId })
                .select('contract_payment_term_id', 'contract_payment_term_tipe', 'contract_payment_term_nilai', 'contract_payment_term_persen')) as Record<string, unknown>[];
            const projected = projectTerms(siblings, id, { id, tipe, nilai, persen });
            assertTermTotalsWithinCurrentValue(projected, currentValue);
            if (reconcile) assertTermTotalsMatchCurrentValue(projected, currentValue);
            await audit(trx, ctx, configTenantId, 'contract_payment_term', id, 'upsert', null, { urutan, tipe, nilai, persen, status });
            return id;
        });
        return { result: { ok: true, contract_payment_term_id: savedId }, message: 'Termin berhasil disimpan.' };
    } catch (err) {
        reraise(err);
    }
}

/** Tambah atau ubah syarat. Pemenuhan BAST dan progres dikunci saat tagihan disetujui. */
export async function requirementUpsert(knex: Knex, ctx: PaymentCtx, params: Record<string, unknown>) {
    await assertPaymentTables(knex);
    await assertGroups(knex, ctx.userId, EDITOR_GROUPS, PAYMENT_MSG.EDIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const termId = requireId(params.contract_payment_term_id, PAYMENT_MSG.TERM_NOT_FOUND);
    const tipe = resolveRequirementType(params.tipe ?? params.payment_term_requirement_tipe);
    const refId = optionalId(params.ref_id ?? params.payment_term_requirement_ref_id, PAYMENT_MSG.NOT_FOUND);
    const status = optionalText(params.status ?? params.payment_term_requirement_status, 32, PAYMENT_MSG.NOTE_LONG);
    const catatan = optionalText(params.catatan ?? params.payment_term_requirement_catatan, 2000, PAYMENT_MSG.NOTE_LONG);
    const requirementId = optionalId(params.payment_term_requirement_id, PAYMENT_MSG.NOT_FOUND);

    const term = (await knex('contract_payment_term')
        .where({ instansi_id: instansiId, contract_payment_term_id: termId })
        .first()) as Record<string, unknown> | undefined;
    if (!term) throw errValidate(PAYMENT_MSG.TERM_NOT_FOUND);
    await fetchContract(knex, instansiId, String(term.contract_id), scope, columns.pic);

    try {
        const savedId = await knex.transaction(async (trx) => {
            if (!requirementId) {
                const inserted = await trx('payment_term_requirement')
                    .insert({
                        instansi_id: instansiId,
                        contract_id: term.contract_id,
                        contract_payment_term_id: termId,
                        payment_term_requirement_tipe: tipe,
                        payment_term_requirement_ref_id: refId,
                        payment_term_requirement_status: status,
                        payment_term_requirement_catatan: catatan,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('payment_term_requirement_id');
                const id = insertedId(inserted, 'payment_term_requirement_id');
                await audit(trx, ctx, configTenantId, 'payment_term_requirement', id, 'upsert', null, { tipe, status });
                return id;
            }
            const updated = await trx('payment_term_requirement')
                .where({ instansi_id: instansiId, payment_term_requirement_id: requirementId, contract_payment_term_id: termId })
                .update({
                    payment_term_requirement_tipe: tipe,
                    payment_term_requirement_ref_id: refId,
                    payment_term_requirement_status: status,
                    payment_term_requirement_catatan: catatan,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            if (!updated) throw errValidate(PAYMENT_MSG.NOT_FOUND);
            await audit(trx, ctx, configTenantId, 'payment_term_requirement', requirementId, 'upsert', null, { tipe, status });
            return requirementId;
        });
        return { result: { ok: true, payment_term_requirement_id: savedId }, message: 'Syarat pencairan berhasil disimpan.' };
    } catch (err) {
        reraise(err);
    }
}

/** Ajukan tagihan pada satu termin. */
export async function invoiceSubmit(knex: Knex, ctx: PaymentCtx, params: Record<string, unknown>) {
    await assertPaymentTables(knex);
    await assertGroups(knex, ctx.userId, SUBMITTER_GROUPS, PAYMENT_MSG.SUBMIT_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireId(params.contract_id, PAYMENT_MSG.CONTRACT_NOT_FOUND);
    const termId = requireId(params.contract_payment_term_id, PAYMENT_MSG.TERM_NOT_FOUND);
    const contract = await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    if (contractStatus(contract) !== 'active') throw errValidate(PAYMENT_MSG.CONTRACT_ACTIVE);
    const nomor = requireText(params.nomor ?? params.payment_request_nomor, PAYMENT_MSG.INVOICE_NO, 100, 'Nomor tagihan terlalu panjang.');
    const tanggal = optionalDate(params.tanggal ?? params.payment_request_tanggal);
    if (!tanggal) throw errValidate(PAYMENT_MSG.INVOICE_DATE);
    const klaim = requirePositiveMoney(params.klaim ?? params.payment_request_klaim, PAYMENT_MSG.CLAIM_REQUIRED);
    const requestId = optionalId(params.payment_request_id, PAYMENT_MSG.INVOICE_NOT_FOUND);
    const currentValue = currentValueOf(contract, columns.current);

    try {
        const saved = await knex.transaction(async (trx) => {
            const term = (await trx('contract_payment_term')
                .where({ instansi_id: instansiId, contract_id: contractId, contract_payment_term_id: termId })
                .forUpdate()
                .first()) as Record<string, unknown> | undefined;
            if (!term) throw errValidate(PAYMENT_MSG.TERM_NOT_FOUND);
            const termStatus = String(term.contract_payment_term_status ?? '');
            if (termStatus === 'on_hold' || termStatus === 'paid') throw errValidate(PAYMENT_MSG.TERM_STATUS);
            const cap = capOf(term, currentValue);
            let usedQuery = trx('payment_request')
                .where({ instansi_id: instansiId, contract_payment_term_id: termId })
                .whereIn('payment_request_status', OPEN_INVOICE as unknown as string[]);
            if (requestId) usedQuery = usedQuery.whereNot('payment_request_id', requestId);
            const usedRow = (await usedQuery.sum({ s: 'payment_request_klaim' }).first()) as { s?: unknown } | undefined;
            if (klaim - (cap - num(usedRow?.s)) > MONEY_TOLERANCE) throw errValidate(PAYMENT_MSG.CLAIM_OVER);

            const reqs = (await trx('payment_term_requirement')
                .where({ instansi_id: instansiId, contract_payment_term_id: termId })
                .select('payment_term_requirement_tipe', 'payment_term_requirement_status')) as Record<string, unknown>[];
            const softNote = softRequirementGap(reqs.map((row) => ({
                tipe: String(row.payment_term_requirement_tipe ?? ''),
                status: row.payment_term_requirement_status == null ? null : String(row.payment_term_requirement_status),
            })));

            let id = requestId ?? '';
            if (!requestId) {
                const inserted = await trx('payment_request')
                    .insert({
                        instansi_id: instansiId,
                        contract_id: contractId,
                        contract_payment_term_id: termId,
                        payment_request_nomor: nomor,
                        payment_request_tanggal: tanggal,
                        payment_request_klaim: klaim,
                        payment_request_status: nextInvoiceStatus('', 'submit'),
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('payment_request_id');
                id = insertedId(inserted, 'payment_request_id');
            } else {
                const existing = (await trx('payment_request')
                    .where({ instansi_id: instansiId, contract_id: contractId, payment_request_id: requestId })
                    .forUpdate()
                    .first()) as Record<string, unknown> | undefined;
                if (!existing) throw errValidate(PAYMENT_MSG.INVOICE_NOT_FOUND);
                const next = nextInvoiceStatus(String(existing.payment_request_status ?? ''), 'submit');
                await trx('payment_request').where({ payment_request_id: requestId, instansi_id: instansiId }).update({
                    contract_payment_term_id: termId,
                    payment_request_nomor: nomor,
                    payment_request_tanggal: tanggal,
                    payment_request_klaim: klaim,
                    payment_request_status: next,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            }
            await syncTermFromFacts(trx, instansiId, termId);
            await audit(trx, ctx, configTenantId, 'payment_request', id, 'submit', null, { nomor, klaim, soft_note: softNote });
            return { id, softNote };
        });
        const finance = await financeIds(knex);
        const note = saved.softNote ? ` ${saved.softNote}` : '';
        await notifyUsers(knex, finance, ctx.userId, 'Tagihan baru', `Tagihan ${nomor} menunggu verifikasi.${note}`, saved.id);
        return {
            result: { ok: true, payment_request_id: saved.id, soft_note: saved.softNote },
            message: saved.softNote ? `Tagihan berhasil diajukan. ${saved.softNote}` : 'Tagihan berhasil diajukan.',
        };
    } catch (err) {
        reraise(err);
    }
}

/** Putuskan tagihan. Menyetujui gagal bila syarat belum terpenuhi, kecuali pengecualian bercatatan. */
export async function invoiceDecide(knex: Knex, ctx: PaymentCtx, params: Record<string, unknown>) {
    await assertPaymentTables(knex);
    await assertGroups(knex, ctx.userId, FINANCE_GROUPS, PAYMENT_MSG.DECIDE_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const requestId = requireId(params.payment_request_id, PAYMENT_MSG.INVOICE_NOT_FOUND);
    const event = decisionEvent(params.decision ?? params.event);
    const catatan = optionalText(params.catatan, 2000, PAYMENT_MSG.NOTE_LONG);

    try {
        const saved = await knex.transaction(async (trx) => {
            const existing = (await trx('payment_request')
                .where({ instansi_id: instansiId, payment_request_id: requestId })
                .forUpdate()
                .first()) as Record<string, unknown> | undefined;
            if (!existing) throw errValidate(PAYMENT_MSG.INVOICE_NOT_FOUND);
            const contract = await fetchContract(knex, instansiId, String(existing.contract_id), scope, columns.pic);
            const next = nextInvoiceStatus(String(existing.payment_request_status ?? ''), event);
            let approved: number | null = existing.payment_request_disetujui == null ? null : num(existing.payment_request_disetujui);
            if (event === 'approve') {
                approved = requirePositiveMoney(params.approved_amount ?? params.payment_request_disetujui, 'Nilai yang disetujui wajib diisi.');
                const klaim = num(existing.payment_request_klaim);
                if (approved - klaim > MONEY_TOLERANCE) throw errValidate(PAYMENT_MSG.APPROVED_AMOUNT);
                const termId = String(existing.contract_payment_term_id ?? '');
                if (termId) {
                    const term = (await trx('contract_payment_term')
                        .where({ instansi_id: instansiId, contract_payment_term_id: termId })
                        .first()) as Record<string, unknown> | undefined;
                    if (!term) throw errValidate(PAYMENT_MSG.TERM_NOT_FOUND);
                    const cap = capOf(term, currentValueOf(contract, columns.current));
                    const others = (await trx('payment_request')
                        .where({ instansi_id: instansiId, contract_payment_term_id: termId, payment_request_status: 'approved' })
                        .whereNot('payment_request_id', requestId)
                        .sum({ s: 'payment_request_disetujui' })
                        .first()) as { s?: unknown } | undefined;
                    if (approved + num(others?.s) - cap > MONEY_TOLERANCE) throw errValidate(PAYMENT_MSG.APPROVED_AMOUNT);
                }
            }
            if (event === 'reject' || event === 'cancel' || event === 'revision') approved = null;
            const termId = existing.contract_payment_term_id ? String(existing.contract_payment_term_id) : '';
            const reqs = termId
                ? ((await trx('payment_term_requirement')
                    .where({ instansi_id: instansiId, contract_payment_term_id: termId })
                    .select(
                        'payment_term_requirement_tipe',
                        'payment_term_requirement_status',
                        'payment_term_requirement_ref_id',
                        'contract_id',
                    )) as Record<string, unknown>[])
                : [];
            const checks = await toRequirementChecks(
                reqs,
                await loadLinkedEvidence(trx, instansiId, String(existing.contract_id ?? ''), reqs),
            );
            let gate: ApprovalGate = { unmet: [], overridden: false };
            if (event === 'approve') {
                gate = assertInvoiceRequirementsMet(checks, {
                    override: flagOn(params.override ?? params.requirement_override),
                    note: catatan,
                });
            }
            const softNote = event === 'approve'
                ? ''
                : softRequirementGap(checks.map((row) => ({ tipe: row.tipe, status: row.status })));
            await trx('payment_request').where({ instansi_id: instansiId, payment_request_id: requestId }).update({
                payment_request_status: next,
                payment_request_disetujui: approved,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
            if (termId) await syncTermFromFacts(trx, instansiId, termId);
            await audit(trx, ctx, configTenantId, 'payment_request', requestId, event, existing, {
                status: next,
                approved,
                catatan,
                soft_note: softNote,
                requirement_unmet: gate.unmet,
                requirement_override: gate.overridden,
            });
            return {
                id: requestId,
                status: next,
                softNote,
                gate,
                contract,
                createdBy: String(existing.created_by ?? ''),
                nomor: String(existing.payment_request_nomor ?? ''),
            };
        });
        const note = saved.softNote ? ` ${saved.softNote}` : '';
        if (event === 'revision' || event === 'reject') {
            const targets = [saved.createdBy, ...(await vendorUserIds(knex, String(saved.contract.vendor_id ?? '')))];
            await notifyUsers(knex, targets, ctx.userId, 'Tagihan perlu tindak lanjut', `Tagihan ${saved.nomor} berstatus ${saved.status}.${note}`, saved.id);
        }
        const message = event === 'approve'
            ? (saved.gate.overridden
                ? `Tagihan disetujui dengan pengecualian. Syarat yang belum terpenuhi: ${saved.gate.unmet.join(', ')}.`
                : 'Tagihan disetujui.')
            : 'Keputusan tagihan berhasil disimpan.';
        return {
            result: {
                ok: true,
                payment_request_id: saved.id,
                status: saved.status,
                soft_note: saved.softNote,
                requirement_override: saved.gate.overridden,
            },
            message,
        };
    } catch (err) {
        reraise(err);
    }
}

/**
 * Catat atau perbarui pembayaran dari keuangan (`payment_sync`).
 *
 * Kontrak payload integrasi (POST `/api/m/contract-payment/payment/sync`, body `data`):
 * - `payment_request_id` (wajib, UUID) — tagihan yang sudah `approved`
 * - `external_transaction_id` (wajib, string ≤128) — ID unik di ERP/keuangan per tenant
 * - `paid_amount` (wajib, number) — alias legacy: `payment_transaction_nilai`
 * - `paid_at` (opsional, ISO-8601 / timestamp) — alias: `payment_transaction_dibayar_pada`
 * - `status` (opsional) — `pending` | `processing` | `paid` | `failed` | `reversed`; alias: `payment_transaction_status`
 *
 * Respons sukses: `{ ok: true, payment_transaction_id, status }`. Upsert by `(instansi_id, external_transaction_id)`;
 * ID eksternal yang sudah terikat tagihan lain → ditolak. Detail: `docs/modules/contract-payment/SPEC.md` §Integrasi keuangan.
 */
export async function paymentSync(knex: Knex, ctx: PaymentCtx, params: Record<string, unknown>) {
    await assertPaymentTables(knex);
    await assertGroups(knex, ctx.userId, FINANCE_GROUPS, PAYMENT_MSG.SYNC_DENIED);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const requestId = requireId(params.payment_request_id, PAYMENT_MSG.INVOICE_NOT_FOUND);
    const externalId = requireText(params.external_transaction_id, PAYMENT_MSG.EXTERNAL_REQUIRED, 128, 'ID transaksi eksternal terlalu panjang.');
    const amount = optionalMoney(params.paid_amount ?? params.payment_transaction_nilai);
    if (amount == null) throw errValidate(PAYMENT_MSG.PAID_AMOUNT);
    const paidAt = optionalTimestamp(params.paid_at ?? params.payment_transaction_dibayar_pada);
    const incomingStatus = String(params.status ?? params.payment_transaction_status ?? '').trim();

    try {
        const saved = await knex.transaction(async (trx) => {
            await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`pay:${instansiId}:${externalId}`]);
            const request = (await trx('payment_request')
                .where({ instansi_id: instansiId, payment_request_id: requestId })
                .forUpdate()
                .first()) as Record<string, unknown> | undefined;
            if (!request) throw errValidate(PAYMENT_MSG.INVOICE_NOT_FOUND);
            await fetchContract(knex, instansiId, String(request.contract_id), scope, columns.pic);
            if (String(request.payment_request_status ?? '') !== 'approved') throw errValidate(PAYMENT_MSG.APPROVE_FIRST);

            const existing = (await trx('payment_transaction')
                .where({ instansi_id: instansiId, external_transaction_id: externalId })
                .forUpdate()
                .first()) as Record<string, unknown> | undefined;
            assertExternalTransactionBind(existing ? String(existing.payment_request_id ?? '') : null, requestId);
            const status = nextPaymentStatus(existing ? String(existing.payment_transaction_status ?? '') : '', incomingStatus);
            const paidRow = (await trx('payment_transaction')
                .where({ instansi_id: instansiId, payment_request_id: requestId, payment_transaction_status: 'paid' })
                .whereNot('external_transaction_id', externalId)
                .sum({ s: 'payment_transaction_nilai' })
                .first()) as { s?: unknown } | undefined;
            assertPaidWithinApproved(num(paidRow?.s), amount, num(request.payment_request_disetujui), status);

            let id = existing ? String(existing.payment_transaction_id) : '';
            if (!existing) {
                const inserted = await trx('payment_transaction')
                    .insert({
                        instansi_id: instansiId,
                        contract_id: request.contract_id,
                        payment_request_id: requestId,
                        external_transaction_id: externalId,
                        payment_transaction_nilai: amount,
                        payment_transaction_dibayar_pada: paidAt,
                        payment_transaction_status: status,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('payment_transaction_id');
                id = insertedId(inserted, 'payment_transaction_id');
            } else {
                await trx('payment_transaction')
                    .where({ instansi_id: instansiId, payment_transaction_id: id })
                    .update({
                        payment_transaction_nilai: amount,
                        payment_transaction_dibayar_pada: paidAt,
                        payment_transaction_status: status,
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    });
            }
            const termId = request.contract_payment_term_id ? String(request.contract_payment_term_id) : '';
            if (termId) await syncTermFromFacts(trx, instansiId, termId);
            await audit(trx, ctx, configTenantId, 'payment_transaction', id, 'sync', existing ?? null, {
                external_transaction_id: externalId,
                amount,
                status,
            });
            return { id, status };
        });
        return {
            result: { ok: true, payment_transaction_id: saved.id, status: saved.status },
            message: 'Pembayaran berhasil disinkronkan.',
        };
    } catch (err) {
        reraise(err);
    }
}

/** Daftar transaksi pembayaran dalam lingkup. */
export async function paymentList(knex: Knex, ctx: PaymentCtx, params: Record<string, unknown>) {
    await assertPaymentTables(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = optionalId(params.contract_id, PAYMENT_MSG.CONTRACT_NOT_FOUND);
    if (contractId) await fetchContract(knex, instansiId, contractId, scope, columns.pic);
    const requestId = optionalId(params.payment_request_id, PAYMENT_MSG.INVOICE_NOT_FOUND);
    const status = resolvePaymentStatusFilter(params.status ?? params.payment_transaction_status);
    const { page, limit, offset } = parsePageLimit(params);
    const sort = resolvePaymentSort(params.sort_field, params.sort_order);

    let q = knex('payment_transaction as p')
        .join('payment_request as r', function joinRequest() {
            this.on('r.payment_request_id', '=', 'p.payment_request_id').andOn('r.instansi_id', '=', 'p.instansi_id');
        })
        .join('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'p.contract_id').andOn('c.instansi_id', '=', 'p.instansi_id');
        })
        .where('p.instansi_id', instansiId);
    q = applyScope(q, scope, columns.pic);
    if (contractId) q = q.andWhere('p.contract_id', contractId);
    if (requestId) q = q.andWhere('p.payment_request_id', requestId);
    if (status) q = q.andWhere('p.payment_transaction_status', status);
    const totalRow = (await q.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const rows = (await q
        .clone()
        .clearSelect()
        .select(
            'p.payment_transaction_id',
            'p.contract_id',
            'p.payment_request_id',
            'p.external_transaction_id',
            'p.payment_transaction_nilai',
            'p.payment_transaction_dibayar_pada',
            'p.payment_transaction_status',
            'r.payment_request_nomor',
            'r.payment_request_status',
            'r.contract_payment_term_id',
            'c.contract_nomor',
        )
        .orderBy(sort.column, sort.order)
        .offset(offset)
        .limit(limit)) as Record<string, unknown>[];
    return listResponse(
        rows.map((row) => ({ ...row, payment_transaction_nilai: num(row.payment_transaction_nilai) })),
        num(totalRow?.c),
        page,
        limit,
    );
}
