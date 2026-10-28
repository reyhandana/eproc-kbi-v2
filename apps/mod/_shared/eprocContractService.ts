import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import {
    CONTRACT_MSG,
    CONTRACT_TYPES,
    assertContractDateOrder,
    canActivateContractStatus,
    canUpdateContractMetaStatus,
    describeContractAktivitas,
    mapLegacyContractStatus,
    parseContractDocumentInput,
    parseContractMetaPatch,
    resolveContractSort,
    type ContractSortJoin,
} from './eprocContractHelpers.js';
import { instansiOf, isVendorActor, requireOwnVendorId, requireUuid, type TahapCtx } from './eprocTahapContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher modul contract. */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas baris yang dilihat aktor. */
type ContractScope =
    | { kind: 'tenant' }
    | { kind: 'vendor'; vendorId: string }
    | { kind: 'pic'; userId: string };

/** Kolom pelaksanaan yang mungkin belum ada bila skrip 277 belum jalan. */
type ContractColumns = {
    title: boolean;
    type: boolean;
    unit: boolean;
    pic: boolean;
    current: boolean;
    initial: boolean;
    progress: boolean;
    payment: boolean;
    garansiMulai: boolean;
    garansiSelesai: boolean;
    mataUang: boolean;
    pajak: boolean;
};

/** Grup yang melihat seluruh portofolio tenant. */
const BROAD_GROUPS = ['developer', 'tim-pengadaan', 'executive'] as const;

/** Tahun dari tanggal mulai, fallback tanggal dibuat. */
const TAHUN_SQL = 'EXTRACT(YEAR FROM COALESCE(c.contract_mulai, c.created_at))::int';

/** Level unit pengusul di pohon organisasi (Direktorat / cabang). */
const UNIT_LEVEL_SORT = 1;

/** Angka count/sum Knex (sering string). */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    const n = Number(row?.[key] ?? 0);
    return Number.isFinite(n) ? n : 0;
}

/** Pastikan tabel header ada. */
async function assertContractTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('contract'))) {
        throw errValidate(CONTRACT_MSG.NOT_AVAILABLE);
    }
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

/** Kolom header pelaksanaan yang tersedia. */
async function loadColumns(knex: Knex): Promise<ContractColumns> {
    const table = 'contract';
    const has = (name: string) => knex.schema.hasColumn(table, name);
    const [title, type, unit, pic, current, initial, progress, payment, garansiMulai, garansiSelesai, mataUang, pajak] =
        await Promise.all([
            has('contract_title'),
            has('contract_type'),
            has('owner_unit_id'),
            has('pic_user_id'),
            has('current_value'),
            has('initial_value'),
            has('progress_method'),
            has('payment_method'),
            has('contract_garansi_mulai'),
            has('contract_garansi_selesai'),
            has('contract_mata_uang'),
            has('contract_pajak_catatan'),
        ]);
    return { title, type, unit, pic, current, initial, progress, payment, garansiMulai, garansiSelesai, mataUang, pajak };
}

/**
 * Lingkup baris: vendor hanya miliknya, PIC murni hanya kontrak yang ditugaskan,
 * staf luas (pengadaan, keuangan, eksekutif, developer) melihat tenant.
 */
async function resolveScope(knex: Knex, ctx: Ctx): Promise<ContractScope> {
    if (await hasAnyGroup(knex, ctx.userId, BROAD_GROUPS)) {
        return { kind: 'tenant' };
    }
    if (await isVendorActor(knex, ctx.userId)) {
        const vendorId = await requireOwnVendorId(knex, ctx.userId, CONTRACT_MSG.VENDOR_UNLINKED);
        return { kind: 'vendor', vendorId };
    }
    if (await hasGroup(knex, ctx.userId, 'contract-owner')) {
        return { kind: 'pic', userId: ctx.userId };
    }
    return { kind: 'tenant' };
}

/** Terapkan lingkup ke query beralias `c`. */
function applyScope(q: Knex.QueryBuilder, scope: ContractScope, hasPicColumn: boolean): Knex.QueryBuilder {
    if (scope.kind === 'vendor') {
        if (!scope.vendorId) return q.whereRaw('1 = 0');
        return q.andWhere('c.vendor_id', scope.vendorId);
    }
    if (scope.kind === 'pic') {
        if (!hasPicColumn) return q.whereRaw('1 = 0');
        return q.andWhere('c.pic_user_id', scope.userId);
    }
    return q;
}

/** Penyedia tidak mengubah header pelaksanaan. */
function assertMutable(scope: ContractScope): void {
    if (scope.kind === 'vendor') throw errRbac(CONTRACT_MSG.VENDOR_MUTATE);
}

/** Pesan bila baris ada di tenant tetapi di luar lingkup aktor. */
function outOfScopeError(scope: ContractScope): Error {
    if (scope.kind === 'vendor') return errRbac(CONTRACT_MSG.OWN_ONLY);
    if (scope.kind === 'pic') return errRbac(CONTRACT_MSG.PIC_ONLY);
    return errValidate(CONTRACT_MSG.NOT_FOUND);
}

/** Header satu kontrak dalam lingkup, atau galat bila tidak berhak / tidak ada. */
async function fetchScopedContract(
    knex: Knex,
    instansiId: string,
    contractId: string,
    scope: ContractScope,
    hasPicColumn: boolean,
): Promise<Record<string, unknown>> {
    let q = knex('contract as c').where({ 'c.instansi_id': instansiId, 'c.contract_id': contractId });
    q = applyScope(q, scope, hasPicColumn);
    const row = (await q.select('c.*').first()) as Record<string, unknown> | undefined;
    if (row) return row;
    const exists = await knex('contract').where({ instansi_id: instansiId, contract_id: contractId }).first('contract_id');
    if (exists) throw outOfScopeError(scope);
    throw errValidate(CONTRACT_MSG.NOT_FOUND);
}

/** Tanggal efektif: nilai patch bila dikirim, selain itu nilai tersimpan. */
function effectiveDate(patch: Record<string, string | null>, key: string, row: Record<string, unknown>): string | null {
    if (Object.prototype.hasOwnProperty.call(patch, key)) return patch[key] ?? null;
    const raw = row[key];
    if (raw == null || raw === '') return null;
    return String(raw).slice(0, 10);
}

/** Meta boot modul: jumlah dalam lingkup + tanda filter own-data. */
export async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    let total = 0;
    if (await knex.schema.hasTable('contract')) {
        let q = knex('contract as c').where('c.instansi_id', instansiId);
        q = applyScope(q, scope, columns.pic);
        const countRow = (await q.count({ c: '*' }).first()) as Record<string, unknown> | undefined;
        total = countNum(countRow);
    }
    return {
        total_contract: total,
        vendor_scope: scope.kind === 'vendor',
        pic_scope: scope.kind === 'pic',
    };
}

/** Daftar kontrak paginasi + ringkasan status (tanpa filter status). */
export async function contractList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const tahunRaw = String(params.tahun ?? '').trim();
    const statusRaw = String(params.status ?? params.contract_status ?? '').trim();
    const typeRaw = String(params.contract_type ?? '').trim().toLowerCase();
    const unitRaw = String(params.owner_unit_id ?? params.unit_id ?? '').trim();
    const vendorRaw = String(params.vendor_id ?? '').trim();

    const hasVendor = await knex.schema.hasTable('vendor');
    const hasOrg = columns.unit && (await knex.schema.hasTable('organisasi'));
    const hasPicUser = columns.pic && (await knex.schema.hasTable('fw_users'));

    let q = knex('contract as c').where('c.instansi_id', instansiId);
    q = applyScope(q, scope, columns.pic);
    if (hasVendor) q = q.leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id');
    if (hasOrg) q = q.leftJoin('organisasi as org', 'org.organisasi_id', 'c.owner_unit_id');
    if (hasPicUser) q = q.leftJoin('fw_users as pic', 'pic.user_id', 'c.pic_user_id');

    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) {
            throw errValidate(CONTRACT_MSG.YEAR_INVALID);
        }
        q = q.whereRaw(`${TAHUN_SQL} = ?`, [tahun]);
    }
    if (unitRaw !== '' && columns.unit) {
        q = q.andWhere('c.owner_unit_id', requireUuid(unitRaw, CONTRACT_MSG.UNIT_INVALID));
    }
    if (vendorRaw !== '' && scope.kind !== 'vendor') {
        q = q.andWhere('c.vendor_id', requireUuid(vendorRaw, CONTRACT_MSG.VENDOR_INVALID));
    }
    if (typeRaw !== '' && columns.type) {
        if (!(CONTRACT_TYPES as readonly string[]).includes(typeRaw)) {
            throw errValidate(CONTRACT_MSG.TYPE_INVALID);
        }
        q = q.andWhere('c.contract_type', typeRaw);
    }

    const keywordCols = ['c.contract_nomor'];
    if (columns.title) keywordCols.push('c.contract_title');
    if (hasVendor) keywordCols.push('v.vendor_nama');
    q = applyKeywordIlike(q, keyword, keywordCols);

    const nilaiSql = columns.current ? 'COALESCE(c.current_value, c.contract_nilai)' : 'c.contract_nilai';
    const nilaiRow = (await q.clone().clearSelect().clearOrder().select(knex.raw(`sum(${nilaiSql}) as s`)).first()) as
        | Record<string, unknown>
        | undefined;
    const totalNilai = countNum(nilaiRow, 's');
    const countsRaw = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('c.contract_status')
        .select('c.contract_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const row of countsRaw) {
        statusCounts[String(row.contract_status ?? '')] = countNum(row);
    }

    if (statusRaw !== '') {
        q = q.andWhere('c.contract_status', mapLegacyContractStatus(statusRaw));
    }

    const countRow = (await q.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as
        | Record<string, unknown>
        | undefined;
    const total = countNum(countRow);

    const sortJoin: ContractSortJoin = {
        hasTitle: columns.title,
        hasVendor,
        hasUnit: hasOrg,
        hasType: columns.type,
        hasCurrentValue: columns.current,
    };
    const sort = resolveContractSort(params.sort_field, params.sort_order, sortJoin);
    let ordered = q.clone();
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('c.contract_id', 'asc')
        : ordered.orderBy('c.updated_at', 'desc');

    const selectCols: (string | Knex.Raw)[] = ['c.*'];
    if (hasVendor) selectCols.push('v.vendor_nama');
    if (hasOrg) selectCols.push('org.organisasi_nama as unit_nama');
    if (hasPicUser) selectCols.push('pic.nama as pic_nama');
    const rows = (await ordered.clone().limit(limit).offset(offset).select(selectCols)) as Record<string, unknown>[];

    const tahunRows = (await applyScope(knex('contract as c').where('c.instansi_id', instansiId), scope, columns.pic)
        .select(knex.raw(`${TAHUN_SQL} as tahun`))
        .groupByRaw(TAHUN_SQL)
        .orderByRaw(`${TAHUN_SQL} desc`)) as Record<string, unknown>[];
    const tahunOptions = tahunRows.map((row) => Number(row.tahun)).filter((n) => Number.isFinite(n));

    let vendorOptions: Record<string, unknown>[] = [];
    if (hasVendor && scope.kind !== 'vendor') {
        vendorOptions = (await applyScope(
            knex('contract as c').leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id').where('c.instansi_id', instansiId),
            scope,
            columns.pic,
        )
            .whereNotNull('c.vendor_id')
            .groupBy('c.vendor_id', 'v.vendor_nama')
            .orderBy('v.vendor_nama', 'asc')
            .select('c.vendor_id', 'v.vendor_nama')) as Record<string, unknown>[];
    }

    let unitOptions: Record<string, unknown>[] = [];
    if (hasOrg) {
        unitOptions = (await applyScope(
            knex('contract as c')
                .leftJoin('organisasi as org', 'org.organisasi_id', 'c.owner_unit_id')
                .where('c.instansi_id', instansiId),
            scope,
            columns.pic,
        )
            .whereNotNull('c.owner_unit_id')
            .groupBy('org.organisasi_id', 'org.organisasi_nama')
            .orderBy('org.organisasi_nama', 'asc')
            .select('org.organisasi_id', 'org.organisasi_nama')) as Record<string, unknown>[];
    }

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            total_nilai: totalNilai,
            tahun_options: tahunOptions,
            vendor_options: vendorOptions,
            unit_options: unitOptions,
            vendor_scope: scope.kind === 'vendor',
            pic_scope: scope.kind === 'pic',
        },
    };
}

/** Tabel anak yang jejak audit-nya ikut tab riwayat kontrak ini. */
const AUDIT_RELATIONS: { table: string; idCol: string; entity: string }[] = [
    { table: 'contract_document', idCol: 'contract_document_id', entity: 'contract_document' },
    { table: 'contract_amendment', idCol: 'contract_amendment_id', entity: 'contract_amendment' },
    { table: 'contract_milestone', idCol: 'contract_milestone_id', entity: 'contract_milestone' },
    { table: 'progress_report', idCol: 'progress_report_id', entity: 'progress_report' },
    { table: 'progress_verification', idCol: 'progress_verification_id', entity: 'progress_verification' },
    { table: 'contract_payment_term', idCol: 'contract_payment_term_id', entity: 'contract_payment_term' },
    { table: 'payment_term_requirement', idCol: 'payment_term_requirement_id', entity: 'payment_term_requirement' },
    { table: 'payment_request', idCol: 'payment_request_id', entity: 'payment_request' },
    { table: 'payment_transaction', idCol: 'payment_transaction_id', entity: 'payment_transaction' },
    { table: 'handover_request', idCol: 'handover_request_id', entity: 'handover_request' },
    { table: 'handover_inspection', idCol: 'handover_inspection_id', entity: 'handover_inspection' },
    { table: 'inspection_finding', idCol: 'inspection_finding_id', entity: 'inspection_finding' },
    { table: 'bast', idCol: 'bast_id', entity: 'bast' },
];

/** Dokumen pendukung kontrak (boleh kosong bila tabel belum ada). */
async function loadDokumen(knex: Knex, instansiId: string, contractId: string): Promise<Record<string, unknown>[]> {
    if (!(await knex.schema.hasTable('contract_document'))) return [];
    return (await knex('contract_document')
        .where({ instansi_id: instansiId, contract_id: contractId })
        .orderBy('contract_document_tipe', 'asc')
        .orderBy('contract_document_versi', 'desc')
        .limit(100)
        .select(
            'contract_document_id',
            'contract_document_tipe',
            'contract_document_nama',
            'contract_document_url',
            'contract_document_versi',
            'contract_document_final',
            'created_at',
        )) as Record<string, unknown>[];
}

/** ID yang dikembalikan insert Postgres. */
function insertedId(rows: unknown, key: string): string {
    const first = Array.isArray(rows) ? rows[0] : rows;
    if (first && typeof first === 'object') return String((first as Record<string, unknown>)[key] ?? '');
    return String(first ?? '');
}

/** Nomor versi berikutnya untuk jenis yang sama pada kontrak ini. */
async function nextDocumentVersion(knex: Knex, instansiId: string, contractId: string, tipe: string): Promise<number> {
    const row = (await knex('contract_document')
        .where({ instansi_id: instansiId, contract_id: contractId, contract_document_tipe: tipe })
        .max({ v: 'contract_document_versi' })
        .first()) as { v?: unknown } | undefined;
    const current = Number(row?.v ?? 0);
    return Number.isFinite(current) && current > 0 ? current + 1 : 1;
}

/** Jejak audit header plus entitas anak yang milik kontrak yang sama. */
async function loadAktivitas(
    knex: Knex,
    configTenantId: string,
    instansiId: string,
    contractId: string,
): Promise<Record<string, unknown>[]> {
    if (!(await knex.schema.hasTable('audit_log'))) return [];
    const clauses = ['(a.audit_log_tipe_entitas = ? AND a.audit_log_id_entitas = ?)'];
    const bindings: (string | number)[] = ['contract', contractId];
    for (const rel of AUDIT_RELATIONS) {
        if (!(await knex.schema.hasTable(rel.table))) continue;
        if (!(await knex.schema.hasColumn(rel.table, 'contract_id'))) continue;
        if (!(await knex.schema.hasColumn(rel.table, rel.idCol))) continue;
        clauses.push(
            `(a.audit_log_tipe_entitas = ? AND a.audit_log_id_entitas IN (SELECT ${rel.idCol} FROM ${rel.table} WHERE instansi_id = ? AND contract_id = ?))`,
        );
        bindings.push(rel.entity, instansiId, contractId);
    }
    const rows = (await knex('audit_log as a')
        .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
        .where('a.instansi_id', configTenantId)
        .whereRaw(clauses.join(' OR '), bindings)
        .orderBy('a.audit_log_waktu', 'desc')
        .limit(50)
        .select(
            'a.audit_log_aksi',
            'a.audit_log_tipe_entitas',
            'a.audit_log_waktu',
            'u.nama as aktor_nama',
        )) as Record<string, unknown>[];
    return rows.map((row) => ({
        ...describeContractAktivitas(row.audit_log_aksi, row.audit_log_tipe_entitas),
        aksi: String(row.audit_log_aksi ?? ''),
        entitas: String(row.audit_log_tipe_entitas ?? ''),
        aktor_nama: row.aktor_nama ? String(row.aktor_nama) : null,
        waktu: row.audit_log_waktu,
    }));
}

/** Ringkas PO/SPK dan agreement penutupan, bila tabelnya ada. */
async function loadPenutupan(knex: Knex, instansiId: string, contractId: string) {
    let poSpk: Record<string, unknown> | null = null;
    let agreement: Record<string, unknown> | null = null;
    if (await knex.schema.hasTable('po_spk')) {
        poSpk = ((await knex('po_spk')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .orderBy('created_at', 'desc')
            .first('po_spk_id', 'po_spk_nominal', 'po_spk_status')) as Record<string, unknown> | undefined) ?? null;
    }
    if (await knex.schema.hasTable('agreement')) {
        agreement = ((await knex('agreement')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .orderBy('created_at', 'desc')
            .first('agreement_id', 'agreement_tanggal_tanda_tangan', 'agreement_url')) as Record<string, unknown> | undefined) ?? null;
    }
    return { po_spk: poSpk, agreement };
}

/** Detail hub: header, KPI stub, dokumen, aktivitas, ringkasan penutupan. */
export async function contractGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, CONTRACT_MSG.NOT_FOUND);
    const row = await fetchScopedContract(knex, instansiId, contractId, scope, columns.pic);

    if (await knex.schema.hasTable('vendor') && row.vendor_id) {
        const vendor = (await knex('vendor').where({ vendor_id: row.vendor_id }).first('vendor_nama')) as
            | { vendor_nama?: string }
            | undefined;
        row.vendor_nama = vendor?.vendor_nama ?? null;
    }
    if (columns.unit && row.owner_unit_id && (await knex.schema.hasTable('organisasi'))) {
        const unit = (await knex('organisasi').where({ organisasi_id: row.owner_unit_id }).first('organisasi_nama')) as
            | { organisasi_nama?: string }
            | undefined;
        row.unit_nama = unit?.organisasi_nama ?? null;
    }
    if (columns.pic && row.pic_user_id && (await knex.schema.hasTable('fw_users'))) {
        const pic = (await knex('fw_users').where({ user_id: row.pic_user_id }).first('nama')) as { nama?: string } | undefined;
        row.pic_nama = pic?.nama ?? null;
    }

    const dokumen = await loadDokumen(knex, instansiId, contractId);
    const aktivitas = await loadAktivitas(knex, configTenantId, instansiId, contractId);
    const penutupan = await loadPenutupan(knex, instansiId, contractId);

    return {
        ...row,
        kpi: {
            progress_verified: 0,
            nilai_tertagih: 0,
            nilai_disetujui: 0,
            nilai_dibayar: 0,
        },
        dokumen,
        aktivitas,
        penutupan,
    };
}

/** Aktifkan header dari draft / menunggu persetujuan. */
export async function contractActivate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    assertMutable(scope);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, CONTRACT_MSG.NOT_FOUND);

    await knex.transaction(async (trx) => {
        const row = await fetchScopedContract(trx, instansiId, contractId, scope, columns.pic);
        const status = mapLegacyContractStatus(String(row.contract_status ?? ''));
        if (!canActivateContractStatus(status)) throw errValidate(CONTRACT_MSG.ACTIVATE_DENIED);
        await trx('contract').where({ instansi_id: instansiId, contract_id: contractId }).update({
            contract_status: 'active',
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        if (await trx.schema.hasTable('audit_log')) {
            await writeAudit(trx, {
                tenantId: configTenantId,
                entity: 'contract',
                id: contractId,
                action: 'activate',
                before: { contract_status: row.contract_status },
                after: { contract_status: 'active' },
                userId: ctx.userId,
            });
        }
    });

    return { result: { ok: true, contract_id: contractId, contract_status: 'active' }, message: 'Kontrak diaktifkan.' };
}

/** Ubah meta header yang diizinkan status (judul, jenis, unit, PIC, metode, periode). */
export async function contractUpdateMeta(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    assertMutable(scope);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, CONTRACT_MSG.NOT_FOUND);
    const patch = parseContractMetaPatch(params);

    const ready: Record<string, boolean> = {
        contract_title: columns.title,
        contract_type: columns.type,
        owner_unit_id: columns.unit,
        pic_user_id: columns.pic,
        progress_method: columns.progress,
        payment_method: columns.payment,
        contract_mulai: true,
        contract_selesai: true,
        contract_garansi_mulai: columns.garansiMulai,
        contract_garansi_selesai: columns.garansiSelesai,
        contract_mata_uang: columns.mataUang,
        contract_pajak_catatan: columns.pajak,
    };
    const dbPatch: Record<string, string | null> = {};
    for (const [key, value] of Object.entries(patch)) {
        if (ready[key]) dbPatch[key] = value;
    }
    if (Object.keys(dbPatch).length === 0) throw errValidate(CONTRACT_MSG.META_UNAVAILABLE);

    await knex.transaction(async (trx) => {
        const row = await fetchScopedContract(trx, instansiId, contractId, scope, columns.pic);
        const status = mapLegacyContractStatus(String(row.contract_status ?? ''));
        if (!canUpdateContractMetaStatus(status)) throw errValidate(CONTRACT_MSG.META_DENIED);
        if (Object.prototype.hasOwnProperty.call(dbPatch, 'contract_mulai') || Object.prototype.hasOwnProperty.call(dbPatch, 'contract_selesai')) {
            assertContractDateOrder(
                effectiveDate(dbPatch, 'contract_mulai', row),
                effectiveDate(dbPatch, 'contract_selesai', row),
                CONTRACT_MSG.PERIODE_ORDER,
            );
        }
        if (
            columns.garansiMulai
            && columns.garansiSelesai
            && (Object.prototype.hasOwnProperty.call(dbPatch, 'contract_garansi_mulai')
                || Object.prototype.hasOwnProperty.call(dbPatch, 'contract_garansi_selesai'))
        ) {
            assertContractDateOrder(
                effectiveDate(dbPatch, 'contract_garansi_mulai', row),
                effectiveDate(dbPatch, 'contract_garansi_selesai', row),
                CONTRACT_MSG.GARANSI_ORDER,
            );
        }
        await trx('contract')
            .where({ instansi_id: instansiId, contract_id: contractId })
            .update({
                ...dbPatch,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        if (await trx.schema.hasTable('audit_log')) {
            await writeAudit(trx, {
                tenantId: configTenantId,
                entity: 'contract',
                id: contractId,
                action: 'update_meta',
                before: row,
                after: dbPatch,
                userId: ctx.userId,
            });
        }
    });

    return { result: { ok: true, contract_id: contractId }, message: 'Data kontrak disimpan.' };
}

/** Daftar meta dokumen satu kontrak dalam lingkup aktor. */
export async function documentList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, CONTRACT_MSG.NOT_FOUND);
    await fetchScopedContract(knex, instansiId, contractId, scope, columns.pic);
    return loadDokumen(knex, instansiId, contractId);
}

/** Catat atau perbarui meta dokumen (tautan, jenis, versi). Dokumen final terkunci. */
export async function documentUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertContractTable(knex);
    if (!(await knex.schema.hasTable('contract_document'))) throw errValidate(CONTRACT_MSG.DOC_UNAVAILABLE);
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const scope = await resolveScope(knex, ctx);
    const columns = await loadColumns(knex);
    const contractId = requireUuid(params.contract_id, CONTRACT_MSG.NOT_FOUND);
    const input = parseContractDocumentInput(params);
    if (scope.kind === 'vendor' && input.final) throw errRbac(CONTRACT_MSG.DOC_FINAL_STAFF);
    const documentId = params.contract_document_id == null || String(params.contract_document_id).trim() === ''
        ? ''
        : requireUuid(params.contract_document_id, CONTRACT_MSG.DOC_NOT_FOUND);

    const savedId = await knex.transaction(async (trx) => {
        await fetchScopedContract(trx, instansiId, contractId, scope, columns.pic);
        const versi = input.versi ?? await nextDocumentVersion(trx, instansiId, contractId, input.tipe);
        if (!documentId) {
            const inserted = (await trx('contract_document')
                .insert({
                    instansi_id: instansiId,
                    contract_id: contractId,
                    contract_document_tipe: input.tipe,
                    contract_document_nama: input.nama,
                    contract_document_url: input.url,
                    contract_document_versi: versi,
                    contract_document_final: input.final,
                    uploaded_by: ctx.userId,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                })
                .returning('contract_document_id')) as unknown;
            const id = insertedId(inserted, 'contract_document_id');
            if (await trx.schema.hasTable('audit_log')) {
                await writeAudit(trx, {
                    tenantId: configTenantId,
                    entity: 'contract_document',
                    id,
                    action: 'upsert',
                    before: null,
                    after: { contract_id: contractId, ...input, versi },
                    userId: ctx.userId,
                });
            }
            return id;
        }

        const existing = (await trx('contract_document')
            .where({ instansi_id: instansiId, contract_id: contractId, contract_document_id: documentId })
            .forUpdate()
            .first()) as Record<string, unknown> | undefined;
        if (!existing) throw errValidate(CONTRACT_MSG.DOC_NOT_FOUND);
        if (existing.contract_document_final === true || existing.contract_document_final === 't') {
            throw errValidate(CONTRACT_MSG.DOC_FINAL);
        }
        await trx('contract_document')
            .where({ instansi_id: instansiId, contract_document_id: documentId })
            .update({
                contract_document_tipe: input.tipe,
                contract_document_nama: input.nama,
                contract_document_url: input.url,
                contract_document_versi: versi,
                contract_document_final: input.final,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        if (await trx.schema.hasTable('audit_log')) {
            await writeAudit(trx, {
                tenantId: configTenantId,
                entity: 'contract_document',
                id: documentId,
                action: 'upsert',
                before: {
                    tipe: existing.contract_document_tipe,
                    nama: existing.contract_document_nama,
                    url: existing.contract_document_url,
                    versi: existing.contract_document_versi,
                    final: existing.contract_document_final,
                },
                after: { contract_id: contractId, ...input, versi },
                userId: ctx.userId,
            });
        }
        return documentId;
    });

    return {
        result: { ok: true, contract_id: contractId, contract_document_id: savedId },
        message: 'Dokumen berhasil disimpan.',
    };
}

/** Picklist penyedia aktif di tenant (filter daftar / dialog). */
export async function contractVendorPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('vendor'))) return [];
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('vendor').where({ instansi_id: instansiId });
    if (await knex.schema.hasColumn('vendor', 'vendor_status')) {
        q = q.andWhere({ vendor_status: 'active' });
    }
    q = applyKeywordIlike(q, keyword, ['vendor_nama']);
    return q.clone().orderBy('vendor_nama', 'asc').limit(200).select('vendor_id', 'vendor_nama');
}

/** Picklist pengguna aktif untuk penanggung jawab kontrak. */
export async function contractPicPicklist(knex: Knex, _ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('fw_users'))) return [];
    const keyword = String(params.keyword ?? '').trim();
    const includeId = String(params.include_id ?? params.pic_user_id ?? '').trim();
    let q = knex('fw_users').where('active', 1);
    q = applyKeywordIlike(q, keyword, ['nama', 'username', 'user_id']);
    const rows = (await q.clone().orderBy('nama', 'asc').limit(50).select('user_id', 'nama', 'username')) as Array<{
        user_id: string;
        nama: string | null;
        username: string | null;
    }>;
    if (includeId && !rows.some((row) => row.user_id === includeId)) {
        const extra = (await knex('fw_users')
            .where({ user_id: includeId })
            .first('user_id', 'nama', 'username')) as
            | { user_id: string; nama: string | null; username: string | null }
            | undefined;
        if (extra) rows.unshift(extra);
    }
    return rows;
}

/** Picklist unit organisasi level pengusul. */
export async function contractUnitPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('organisasi'))) return [];
    const instansiId = await instansiOf(knex, ctx as TahapCtx, params);
    const configTenantId = await instansiOf(knex, ctx as TahapCtx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('organisasi').where({ instansi_id: instansiId });
    if (await knex.schema.hasColumn('organisasi', 'active')) {
        q = q.andWhere({ active: 1 });
    }
    if (await knex.schema.hasColumn('organisasi', 'level_sort')) {
        q = q.andWhere({ level_sort: UNIT_LEVEL_SORT });
    }
    q = applyKeywordIlike(q, keyword, ['organisasi_nama', 'organisasi_kode']);
    return q.clone().orderBy('organisasi_nama', 'asc').limit(200).select('organisasi_id', 'organisasi_kode', 'organisasi_nama');
}
