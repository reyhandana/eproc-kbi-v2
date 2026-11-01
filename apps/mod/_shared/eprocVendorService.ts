import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { loadFlags } from './eprocFlags.js';
import {
    ensureVendorOnboardingWorkflow,
    loadVendorApprovalTimeline,
    startVendorOnboarding,
    syncVendorOnboarding,
} from './eprocVendorApproval.js';
import { eprocNotify } from './eprocNotify.js';
import { getActorInstansiId } from './eprocStruktur.js';
import { isVendorActor } from './eprocTahapContext.js';
import { type EprocCtx } from './eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { generateUniqueFwUserId } from './fwUserId.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';
import { buildTypeCounts, evaluateForm } from './eprocVendorFormRules.js';
import { parsePeriodKey } from './eprocVendorRequirementRules.js';
import {
    assertDokumenDeletable,
    dokumenIsReferenced,
    forkDokumenVersion,
    pointRequirementAtVersion,
    promoteDokumenAndStartReview,
    shouldForkVersion,
    stampNewDokumenVersion,
    assertFirstActivationAllowed,
    kategoriForTypeKode,
    loadOnboardingEvaluation,
} from './eprocVendorRequirementService.js';
import { enrichVendorListRows } from './eprocVendorListEnrichment.js';
import { generateVendorPassword } from './vendorPassword.js';
import { errValidate } from './fwUserFacingErrors.js';
import {
    assertVerificationModelIs,
    evaluateComplianceDecision,
    assertVendorDeletable,
    assertVendorEditable,
    assertVendorSubmittable,
    assertVendorUpdateAllowed,
    formatVendorKode,
    isValidNpwp,
    parseOptionalDate,
    parseOptionalNumber,
    parseOptionalText,
    parseTextList,
    requireDokumenKategori,
    resolveVendorSort,
    averageSkorIndikator,
    VENDOR_MSG,
    isOnboardingStatus,
    isPgCheckViolation,
    isPgUniqueViolation,
    isVendorOwnDataActor,
    validateSelfRegistration,
    resendEligibility,
    classifyActiveEdit,
    hasCriticalIdentitasChange,
    vendorUbahMarks,
    type VendorUbahAudit,
    type VendorEditArea,
    VENDOR_REGISTER_MSG,
    mapDrtSimpleDecision,
    parseOptionalUuid,
    requireText,
    requireUuid,
    resolveTargetVendorId,
    resolveVendorId,
    resolveVendorInstansiId,
    userHasGroup,
} from './eprocVendorHelpers.js';

/** Context dispatcher modul (subset yang dipakai). */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    hashPassword: (plain: string) => Promise<string>;
};

/** Instansi actor untuk baris tabel `vendor*`. */
async function instansiOf(
    knex: Knex,
    ctx: Omit<Ctx, 'hashPassword'>,
    params: Record<string, unknown> = {},
): Promise<string> {
    if (await isVendorActor(knex, ctx.userId)) {
        return resolveVendorInstansiId(knex, ctx.userId);
    }
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate(VENDOR_MSG.TENANT);
    }
    return instansiId;
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(VENDOR_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        const msg = String((err as { constraint?: string; detail?: string })?.constraint ?? '');
        const detail = String((err as { detail?: string })?.detail ?? '');
        if (msg.includes('npwp') || detail.toLowerCase().includes('npwp')) {
            throw errValidate(VENDOR_MSG.DUPLICATE_NPWP);
        }
        if (msg.includes('kode') || detail.toLowerCase().includes('vendor_kode')) {
            throw errValidate(VENDOR_MSG.DUPLICATE_KODE);
        }
        if (msg.includes('username') || detail.toLowerCase().includes('username')) {
            throw errValidate(VENDOR_MSG.DUPLICATE_USER);
        }
        throw errValidate(VENDOR_MSG.CHECK_FAILED);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(VENDOR_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    entity: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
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

/** Notifikasi opsional ke user PIC — gagal diam (jangan gagalkan transaksi utama setelah commit). */
async function notifySafe(
    knex: Knex,
    params: {
        user_id: string;
        judul: string;
        pesan?: string;
        entity_id?: string;
    },
): Promise<void> {
    try {
        if (!(await knex.schema.hasTable('fw_notifikasi'))) {
            return;
        }
        await eprocNotify(knex, {
            user_id: params.user_id,
            jenis: 'info',
            judul: params.judul,
            pesan: params.pesan ?? null,
            module_id: 'vendor',
            entity_type: 'vendor',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** PIC utama vendor (user_id) bila ada. */
async function primaryVendorUserId(knex: Knex, vendorId: string): Promise<string | null> {
    const row = await knex('vendor_user')
        .where({ vendor_id: vendorId })
        .orderByRaw('vendor_user_utama DESC NULLS LAST')
        .orderBy('created_at', 'asc')
        .first();
    if (!row) {
        return null;
    }
    const uid = String((row as { user_id?: unknown }).user_id ?? '').trim();
    return uid === '' ? null : uid;
}

/** Tulis baris vendor_riwayat. */
async function writeRiwayat(
    knex: Knex,
    opts: {
        tenantId: string;
        vendorId: string;
        kejadian: string;
        catatan?: string | null;
        userId: string;
        paketId?: string | null;
    },
): Promise<void> {
    await knex('vendor_riwayat').insert({
        vendor_riwayat_id: randomUUID(),
        instansi_id: opts.tenantId,
        vendor_id: opts.vendorId,
        paket_id: opts.paketId ?? null,
        vendor_riwayat_kejadian: opts.kejadian,
        vendor_riwayat_catatan: opts.catatan ?? null,
        created_by: opts.userId,
        updated_by: opts.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
}

/** Meta JSON untuk fw_users baru — sertakan instansi_id sesi. */
function metaJsonForNewUser(tenantId: string, extra?: Record<string, unknown> | null): string {
    const base: Record<string, unknown> = { instansi_id: tenantId, ...(extra ?? {}) };
    return JSON.stringify(base);
}

/** Teks boolean dari payload (true/1/"true"). */
function parseBool(value: unknown): boolean {
    return value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true';
}

/** Kolom teks vendor yang dikelola form Identitas (kunci payload = nama kolom). */
const IDENTITAS_TEXT_COLS = [
    'vendor_fax',
    'vendor_wa',
    'vendor_web',
    'vendor_provinsi',
    'vendor_kabupaten',
    'vendor_kecamatan',
    'vendor_kode_pos',
    'vendor_npwp_nama',
    'vendor_npwp_alamat',
    'vendor_logo_url',
    'vendor_kop_url',
] as const;

/** Kolom daftar teks (array Postgres) pada vendor. */
const IDENTITAS_LIST_COLS = ['vendor_currency', 'vendor_jenis', 'vendor_klasifikasi_usaha'] as const;

/**
 * Bentuk patch kolom vendor dari payload (hanya kunci yang dikirim).
 * Validasi NPWP/tipe di sini; kode vendor kosong dibiarkan (diisi otomatis saat insert).
 */
function identitasPatch(params: Record<string, unknown>): Record<string, unknown> {
    const patch: Record<string, unknown> = {};
    if (params.vendor_nama !== undefined) {
        patch.vendor_nama = requireText(params.vendor_nama, 'Nama penyedia wajib diisi.');
    }
    if (params.vendor_npwp !== undefined) {
        const npwp = String(params.vendor_npwp ?? '').trim();
        if (!isValidNpwp(npwp)) {
            throw errValidate(VENDOR_MSG.NPWP_INVALID);
        }
        patch.vendor_npwp = npwp === '' ? null : npwp;
    }
    if (params.vendor_alamat !== undefined) {
        patch.vendor_alamat = parseOptionalText(params.vendor_alamat);
    }
    if (params.vendor_kategori !== undefined) {
        patch.vendor_kategori = parseTextList(params.vendor_kategori);
    }
    if (params.vendor_kode !== undefined) {
        // Kode kosong tidak menghapus kode yang ada (kode otomatis dibuat saat insert).
        const kode = parseOptionalText(params.vendor_kode);
        if (kode !== null) {
            patch.vendor_kode = kode;
        }
    }
    if (params.vendor_tipe !== undefined) {
        const tipe = String(params.vendor_tipe ?? '').trim().toLowerCase();
        if (tipe !== 'badan' && tipe !== 'perorangan') {
            throw errValidate(VENDOR_MSG.TIPE_INVALID);
        }
        patch.vendor_tipe = tipe;
    }
    if (params.vendor_email !== undefined) {
        patch.vendor_email = requireText(params.vendor_email, 'Email wajib diisi.');
    }
    if (params.vendor_telp !== undefined) {
        patch.vendor_telp = requireText(params.vendor_telp, 'Telepon wajib diisi.');
    }
    for (const col of IDENTITAS_TEXT_COLS) {
        if (params[col] !== undefined) {
            patch[col] = parseOptionalText(params[col]);
        }
    }
    for (const col of IDENTITAS_LIST_COLS) {
        if (params[col] !== undefined) {
            patch[col] = parseTextList(params[col]);
        }
    }
    if (params.vendor_kantor_pusat !== undefined) {
        patch.vendor_kantor_pusat = parseBool(params.vendor_kantor_pusat);
    }
    if (params.vendor_pkp !== undefined) {
        patch.vendor_pkp = parseBool(params.vendor_pkp);
    }
    for (const col of ['vendor_latitude', 'vendor_longitude'] as const) {
        if (params[col] !== undefined) {
            const raw = params[col];
            const n = raw === null || String(raw).trim() === '' ? null : Number(raw);
            if (n !== null && !Number.isFinite(n)) {
                throw errValidate(VENDOR_MSG.CHECK_FAILED);
            }
            patch[col] = n;
        }
    }
    return patch;
}

/** Kode vendor berikutnya VND-{urut} per tenant (angka akhir tertinggi + 1, dikunci per tenant). */
async function nextVendorKode(trx: Knex, instansiId: string): Promise<string> {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`vendor_kode:${instansiId}`]);
    const res = (await trx.raw(
        `SELECT COALESCE(MAX(CAST(substring(vendor_kode FROM '[0-9]+$') AS integer)), 0) AS maks
           FROM vendor
          WHERE instansi_id = ? AND vendor_kode LIKE 'VND-%' AND vendor_kode ~ '[0-9]+$'`,
        [instansiId],
    )) as { rows: { maks: number | string }[] };
    return formatVendorKode(Number(res.rows[0]?.maks ?? 0) + 1);
}

/** Ringkasan buka modul. */
export async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    await assertTable(knex, 'vendor');
    const instansiId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;

    let countQ = knex('vendor').where({ instansi_id: instansiId });
    if (ownData && ownVendorId) {
        countQ = countQ.andWhere({ vendor_id: ownVendorId });
    } else if (ownData) {
        return {
            total_vendor: 0,
            own_vendor_id: null,
            is_own_data: true,
        };
    }
    const row = await countQ.count({ c: '*' }).first();
    return {
        total_vendor: countNum(row as Record<string, unknown> | undefined),
        own_vendor_id: ownVendorId,
        is_own_data: ownData,
    };
}

/** Daftar vendor (internal — bukan group vendor murni): filter, urut server, ringkasan kartu. */
export async function vendorList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
    }

    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = String(params.vendor_status ?? params.status ?? '').trim();
    const kategori = String(params.kategori ?? '').trim();
    const hasKode = await knex.schema.hasColumn('vendor', 'vendor_kode');
    const hasEmail = await knex.schema.hasColumn('vendor', 'vendor_email');

    const flags = await loadFlags(knex, tenantId);
    // Operasional + pending menunggu verifikasi (drt_simple / compliance_review); staged → antrian vendor-approval.
    const LIST_STATUSES = ['active', 'deactivated', 'blacklisted'] as const;
    let q = knex('vendor as v')
        .where('v.instansi_id', instansiId)
        .whereIn('v.vendor_status', [...LIST_STATUSES]);
    if (kategori !== '') {
        q = q.whereRaw('? = ANY(v.vendor_kategori)', [kategori]);
    }
    const kwCols = ['v.vendor_nama', 'v.vendor_npwp', 'v.vendor_alamat'];
    if (hasKode) kwCols.push('v.vendor_kode');
    if (hasEmail) kwCols.push('v.vendor_email');
    q = applyKeywordIlike(q, keyword, kwCols);

    // Hitungan per status untuk kartu ringkasan (tanpa filter status; subset managed).
    const countsRaw = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('v.vendor_status')
        .select('v.vendor_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {
        active: 0,
        deactivated: 0,
        blacklisted: 0,
    };
    for (const r of countsRaw) {
        statusCounts[String(r.vendor_status)] = countNum(r);
    }

    // Filter status operasional dalam subset managed.
    if (status !== '') {
        if (status === 'active' || status === 'blacklisted' || status === 'deactivated') {
            q = q.andWhere('v.vendor_status', status);
        } else if (status === 'nonaktif') {
            q = q.andWhere('v.vendor_status', 'deactivated');
        }
        // draft/rejected tetap di usulan / profil penyedia.
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveVendorSort(params.sort_field, params.sort_order);
    let ordered = q.clone();
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('v.vendor_id', 'asc')
        : ordered.orderBy('v.vendor_nama', 'asc');
    const rowsRaw = (await ordered
        .limit(limit)
        .offset(offset)
        .select(
            'v.*',
            // PIC utama: nama + email untuk kolom kontak daftar.
            knex.raw(`(SELECT u.nama FROM vendor_user vu JOIN fw_users u ON u.user_id = vu.user_id
                        WHERE vu.vendor_id = v.vendor_id
                        ORDER BY vu.vendor_user_utama DESC NULLS LAST, vu.created_at ASC LIMIT 1) AS pic_nama`),
        )) as Record<string, unknown>[];

    /** Kelengkapan profil (%) dan total pengadaan aktif diikuti per baris halaman ini. */
    const rows = await enrichVendorListRows(knex, instansiId, rowsRaw);

    // Opsi kategori yang dipakai vendor tenant (untuk filter).
    const katRows = (await knex('vendor')
        .where({ instansi_id: instansiId })
        .whereNotNull('vendor_kategori')
        .select(knex.raw('DISTINCT unnest(vendor_kategori) AS kategori'))
        .orderBy('kategori', 'asc')) as Record<string, unknown>[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            kategori_options: katRows.map((r) => String(r.kategori)),
            // Model verifikasi aktif tenant: menentukan tombol verifikasi di daftar/detail.
            verification_model: flags.verification_model,
            includes_pending_review: false,
        },
    };
}

/** Dokumen penyedia plus nama jenis katalog bila kolomnya ada. */
async function loadVendorDokumen(knex: Knex, vendorId: string): Promise<unknown[]> {
    if (!(await knex.schema.hasTable('vendor_dokumen'))) return [];
    const q = knex('vendor_dokumen as d').where('d.vendor_id', vendorId).orderBy('d.created_at', 'desc');
    if (
        (await knex.schema.hasColumn('vendor_dokumen', 'requirement_type_id')) &&
        (await knex.schema.hasTable('vendor_requirement_type'))
    ) {
        return q
            .leftJoin('vendor_requirement_type as t', 't.vendor_requirement_type_id', 'd.requirement_type_id')
            .select('d.*', 't.nama as jenis_nama', 't.kode as jenis_kode');
    }
    return q.select('d.*');
}

/** Jenis kelengkapan aktif, termasuk isian, agar panel memakai flag katalog yang sama dengan server. */
async function loadJenisKelengkapan(knex: Knex, instansiId: string): Promise<Record<string, unknown>[]> {
    if (!instansiId || !(await knex.schema.hasTable('vendor_requirement_type'))) return [];
    const cols = [
        't.vendor_requirement_type_id',
        't.kode',
        't.nama',
        't.is_repeatable',
        't.input_type',
        't.validity_type',
        't.is_onboarding_required',
        't.is_counted',
        't.is_critical',
        't.perlu_review',
        't.is_active',
        'g.nama as group_nama',
        'g.kode as group_kode',
    ];
    if (await knex.schema.hasColumn('vendor_requirement_type', 'berlaku_tipe')) cols.push('t.berlaku_tipe');
    if (await knex.schema.hasColumn('vendor_requirement_type', 'profile_min_count')) cols.push('t.profile_min_count');
    const rows = (await knex('vendor_requirement_type as t')
        .leftJoin('vendor_requirement_group as g', 'g.vendor_requirement_group_id', 't.vendor_requirement_group_id')
        .where({ 't.instansi_id': instansiId, 't.is_active': true })
        .orderBy('g.sort_order', 'asc')
        .orderBy('t.nama', 'asc')
        .select(cols)) as {
        kode: string;
        vendor_requirement_type_id: string;
        nama: string;
        is_repeatable: boolean;
        input_type: string;
        is_onboarding_required: boolean;
        group_nama: string | null;
    }[];
    return rows.map((row) => ({ ...row, kategori: kategoriForTypeKode(row.kode) }));
}

/** Keputusan tinjauan pada versi dokumen penyedia ini. */
async function loadDokumenReview(knex: Knex, vendorId: string): Promise<unknown[]> {
    if (!(await knex.schema.hasTable('vendor_dokumen_review')) || !(await knex.schema.hasTable('vendor_dokumen'))) return [];
    return knex('vendor_dokumen_review as r')
        .join('vendor_dokumen as d', 'd.vendor_dokumen_id', 'r.vendor_dokumen_id')
        .leftJoin('fw_users as u', 'u.user_id', 'r.reviewer_user_id')
        .where('d.vendor_id', vendorId)
        .orderBy('r.decided_at', 'desc')
        .select('r.vendor_dokumen_review_id', 'r.vendor_dokumen_id', 'r.keputusan', 'r.catatan', 'r.decided_at', 'u.nama as reviewer_nama');
}

/** Detail vendor + relasi tab. */
export async function vendorGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const requested = parseOptionalUuid(params.vendor_id);
    const vendorId = resolveTargetVendorId({
        isOwnData: ownData,
        ownVendorId,
        requestedVendorId: requested,
        required: true,
    });

    let vendor = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!vendor) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }
    // Onboarding bertahap: bentuk antrian WME bila belum ada; sinkron keputusan terminal saat dibuka.
    if (String((vendor as { vendor_status?: unknown }).vendor_status) === 'pending') {
        await ensureVendorOnboardingWorkflow(knex, ctx as unknown as EprocCtx, tenantId, vendor as Record<string, unknown>);
        if (await knex.schema.hasTable('approval_instance')) {
            vendor = (await syncVendorOnboarding(knex, ctx as unknown as EprocCtx, tenantId, vendor as Record<string, unknown>)) as typeof vendor;
        }
    }
    const flagsNow = await loadFlags(knex, tenantId);
    const approval = (await knex.schema.hasTable('approval_instance'))
        ? await loadVendorApprovalTimeline(knex, tenantId, vendorId)
        : null;

    const detail = (await knex.schema.hasTable('vendor_detail'))
        ? await knex('vendor_detail').where({ vendor_id: vendorId }).first()
        : null;
    const dokumen = await loadVendorDokumen(knex, vendorId);
    const jenisKelengkapan = await loadJenisKelengkapan(knex, String((vendor as { instansi_id?: string }).instansi_id ?? tenantId));
    const dokumenReview = await loadDokumenReview(knex, vendorId);
    const verifikasi = (await knex.schema.hasTable('vendor_verifikasi'))
        ? await knex('vendor_verifikasi').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const blacklist = (await knex.schema.hasTable('vendor_blacklist'))
        ? await knex('vendor_blacklist').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const skor = (await knex.schema.hasTable('vendor_skor'))
        ? await knex('vendor_skor').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const tiket = (await knex.schema.hasTable('vendor_tiket'))
        ? await knex('vendor_tiket').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const riwayat = (await knex.schema.hasTable('vendor_riwayat'))
        ? await knex('vendor_riwayat').where({ vendor_id: vendorId }).orderBy('created_at', 'desc').limit(50)
        : [];
    const users = (await knex.schema.hasTable('vendor_user'))
        ? await knex('vendor_user as vu')
              .leftJoin('fw_users as u', 'u.user_id', 'vu.user_id')
              .where('vu.vendor_id', vendorId)
              .select(
                  'vu.vendor_user_id',
                  'vu.user_id',
                  'vu.vendor_user_peran',
                  'vu.vendor_user_utama',
                  'u.username',
                  'u.nama',
                  'u.email',
                  'u.no_hp',
                  'u.active',
              )
        : [];

    // Tab terstruktur hasil form entry (tabel baru; kosong bila skrip 136 belum dijalankan).
    const childRows = async (table: string, order: string): Promise<unknown[]> =>
        (await knex.schema.hasTable(table))
            ? await knex(table).where({ vendor_id: vendorId }).orderBy(order, 'asc')
            : [];
    const alamat = await childRows('vendor_alamat', 'vendor_alamat_tipe');
    const pengurus = await childRows('vendor_pengurus', 'created_at');
    const bank = await childRows('vendor_bank', 'created_at');
    const pengalaman = (await knex.schema.hasTable('vendor_pengalaman'))
        ? await knex('vendor_pengalaman').where({ vendor_id: vendorId }).orderBy('tgl_akhir', 'desc')
        : [];
    const statusNow = String((vendor as { vendor_status?: unknown }).vendor_status ?? '');
    let editable = false;
    try {
        assertVendorEditable(statusNow, !ownData, ownData);
        editable = true;
    } catch {
        editable = false;
    }

    return {
        vendor,
        editable,
        is_own_data: ownData,
        verification_model: flagsNow.verification_model,
        approval,
        alamat,
        pengurus,
        bank,
        pengalaman,
        detail: detail ?? null,
        dokumen,
        kbli_rows: await resolveKbliRows(knex, tenantId, (detail as { vendor_kbli?: unknown } | null)?.vendor_kbli),
        jenis_kelengkapan: jenisKelengkapan,
        dokumen_review: dokumenReview,
        verifikasi,
        blacklist,
        skor,
        tiket,
        riwayat,
        users,
    };
}

/** Lengkapi kode KBLI penyedia dengan nama dari master `md_kbli` (untuk tampilan NIB). */
async function resolveKbliRows(knex: Knex, tenantId: string, codes: unknown): Promise<{ kbli_kode: string; kbli_nama: string | null }[]> {
    const list = (Array.isArray(codes) ? codes : []).map((x) => String(x ?? '').trim()).filter(Boolean);
    if (!list.length) return [];
    if (!(await knex.schema.hasTable('md_kbli'))) {
        return list.map((kbli_kode) => ({ kbli_kode, kbli_nama: null }));
    }
    const rows = (await knex('md_kbli')
        .where({ instansi_id: tenantId })
        .whereIn('kbli_kode', list)
        .select('kbli_kode', 'kbli_nama')) as { kbli_kode: string; kbli_nama: string }[];
    const byKode = new Map(rows.map((r) => [String(r.kbli_kode), String(r.kbli_nama ?? '')]));
    return list.map((kbli_kode) => ({
        kbli_kode,
        kbli_nama: byKode.get(kbli_kode) || null,
    }));
}

/** Keterangan kolom identitas yang masih draf atau sudah diajukan, dari jejak audit. */
async function loadVendorUbah(knex: Knex, vendorId: string, current: Record<string, unknown>): Promise<Record<string, string>> {
    if (!(await knex.schema.hasTable('audit_log'))) return {};
    const rows = (await knex('audit_log')
        .where({ audit_log_tipe_entitas: 'vendor', audit_log_id_entitas: vendorId })
        .whereIn('audit_log_aksi', ['insert', 'update', 'submit', 'verify', 'finalize'])
        .orderBy('audit_log_waktu', 'asc')
        .select('audit_log_aksi', 'audit_log_waktu', 'audit_log_sebelum', 'audit_log_sesudah')) as Record<string, unknown>[];
    const audits: VendorUbahAudit[] = rows.map((row) => ({
        aksi: String(row.audit_log_aksi ?? ''),
        waktu: row.audit_log_waktu instanceof Date ? row.audit_log_waktu.toISOString() : String(row.audit_log_waktu ?? ''),
        sebelum: row.audit_log_sebelum,
        sesudah: row.audit_log_sesudah,
    }));
    return vendorUbahMarks(audits, current);
}

/** Evaluasi kelengkapan profil dari bundle `vendorGet` (SSOT `evaluateForm` + katalog jenis). */
export function evaluateKelengkapanFromVendorBundle(bundle: Record<string, unknown>) {
    const v = (bundle.vendor ?? {}) as Record<string, unknown>;
    const d = (bundle.detail ?? {}) as Record<string, unknown>;
    const dokumen = (bundle.dokumen ?? []) as Record<string, unknown>[];
    const jenisKelengkapan = (bundle.jenis_kelengkapan ?? []) as Record<string, unknown>[];
    const countKat = (kat: string): number =>
        dokumen.filter((x) => String(x.vendor_dokumen_kategori ?? 'izin').toLowerCase() === kat).length;
    const kantor = ((bundle.alamat ?? []) as Record<string, unknown>[]).find(
        (a) => a.vendor_alamat_tipe === 'kantor',
    );
    return evaluateForm(
        {
            vendor_nama: v.vendor_nama,
            vendor_npwp: v.vendor_npwp,
            vendor_kategori: v.vendor_kategori,
            vendor_email: v.vendor_email,
            vendor_telp: v.vendor_telp,
            vendor_bidang_usaha: d.vendor_bidang_usaha,
            perorangan: String(v.vendor_tipe ?? 'badan') === 'perorangan',
            alamat_kantor: kantor?.jalan ?? null,
            alamat_provinsi: kantor?.provinsi ?? null,
            alamat_kabupaten: kantor?.kabupaten ?? null,
            alamat_kota: kantor?.kota ?? null,
            pic_ok: ((bundle.users ?? []) as Record<string, unknown>[]).some(
                (user) =>
                    String(user.nama ?? '').trim() &&
                    (String(user.email ?? '').trim() || String(user.no_hp ?? '').trim()),
            ),
            pengurus_ok: ((bundle.pengurus ?? []) as Record<string, unknown>[]).some((row) =>
                String(row.nama ?? '').trim(),
            ),
            dokumen,
            pic_count: (bundle.users ?? []).length,
            nib_count: countKat('nib'),
            kbli_count: Array.isArray(d.vendor_kbli) ? d.vendor_kbli.length : 0,
            izin_count: countKat('izin'),
            akta_count: countKat('akta'),
            type_counts: buildTypeCounts(dokumen, jenisKelengkapan),
            pengurus_count: (bundle.pengurus ?? []).length,
            pajak_count: countKat('pajak'),
            keuangan_count: countKat('keuangan'),
            bank_count: (bundle.bank ?? []).length,
            pengalaman_count: (bundle.pengalaman ?? []).length,
        },
        { jenisKelengkapan },
    );
}

/**
 * Profil milik akun login untuk portal penyedia (`vendor-profile`, termasuk dokumen kelengkapan).
 * Selalu lewat `vendor_user` — bukan jalur staf yang butuh `vendor_id` di payload.
 * Bila akun belum terhubung: kembalikan penanda kosong (bukan 422 generik).
 */
export async function penyediaProfil(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const ownVendorId = await resolveVendorId(knex, ctx.userId);
    if (!ownVendorId) {
        return {
            belum_terhubung: true,
            pesan: VENDOR_MSG.NOT_LINKED,
            vendor: null,
            detail: null,
            dokumen: [],
            alamat: [],
            pengurus: [],
            bank: [],
            pengalaman: [],
            users: [],
            verifikasi: [],
            kbli_rows: [],
            kelengkapan: { sections: [], filled: 0, total: 0, percent: 0 },
            verifikasi_terakhir: null,
            alasan_koreksi: '',
            perlu_verifikasi_ulang: false,
            boleh_ubah: false,
            boleh_ajukan: false,
            editable: false,
            is_own_data: true,
        };
    }

    const bundle = (await vendorGet(knex, ctx, { vendor_id: ownVendorId })) as Record<string, any>;
    const v = (bundle.vendor ?? {}) as Record<string, any>;
    const d = (bundle.detail ?? {}) as Record<string, any>;
    const kelengkapan = evaluateKelengkapanFromVendorBundle(bundle);
    const verifikasi = (bundle.verifikasi ?? []) as Record<string, any>[];
    const terakhir = verifikasi[0] ?? null;
    const status = String(v.vendor_status ?? '');
    const alasanKoreksi =
        terakhir && ((String(v.vendor_pengajuan_status ?? '') === 'ditolak' && terakhir.vendor_verifikasi_status === 'rejected') || (isOnboardingStatus(status) && terakhir.vendor_verifikasi_status === 'correction'))
            ? String(terakhir.vendor_verifikasi_alasan ?? '')
            : '';
    const kbliRows = await resolveKbliRows(knex, await instansiOf(knex, ctx, params), d.vendor_kbli);
    const ubah = await loadVendorUbah(knex, ownVendorId, v);
    return {
        ...bundle,
        belum_terhubung: false,
        pesan: null,
        kelengkapan,
        kbli_rows: kbliRows,
        ubah,
        verifikasi_terakhir: terakhir,
        alasan_koreksi: alasanKoreksi,
        // Pernah terverifikasi lalu kembali Draft karena data kritis berubah.
        perlu_verifikasi_ulang: isOnboardingStatus(status) && verifikasi.some((x) => x.vendor_verifikasi_status === 'approved'),
        boleh_ubah: Boolean(bundle.editable),
        boleh_ajukan: isOnboardingStatus(status) || status === 'rejected' || (status === 'pending' && ['ditolak', 'dikembalikan'].includes(String(v.vendor_pengajuan_status ?? ''))),
    };
}

/** Kembalikan penyedia Aktif ke Draft karena data kritis berubah: riwayat + audit + notifikasi tim pengadaan (gagal-diam). */
async function demoteForReverification(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    instansiId: string,
    vendorId: string,
    alasan: string,
): Promise<void> {
    await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
        vendor_status: 'pending',
        approved_by: null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
        ...(await knex.schema.hasColumn('vendor', 'vendor_pengajuan_status') ? { vendor_pengajuan_status: 'diajukan' } : {}),
    });
    await writeRiwayat(knex, {
        tenantId,
        vendorId,
        kejadian: 'verifikasi_ulang',
        catatan: `Perubahan data kritis (${alasan}) — masuk proses verifikasi`,
        userId: ctx.userId,
    });
    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'reverify', { vendor_status: 'active' }, { vendor_status: 'pending', alasan });
    await notifyTimPengadaan(knex, vendorId, alasan);
}

/** Beri tahu anggota grup tim-pengadaan bahwa penyedia memperbarui data kritis (gagal-diam). */
async function notifyTimPengadaan(knex: Knex, vendorId: string, alasan: string): Promise<void> {
    try {
        const vendor = (await knex('vendor').where({ vendor_id: vendorId }).first('vendor_nama')) as { vendor_nama?: string } | undefined;
        const users = (await knex('fw_group_has_users').where({ group_id: 'tim-pengadaan' }).limit(20).select('user_id')) as { user_id: string }[];
        for (const u of users) {
            await notifySafe(knex, {
                user_id: u.user_id,
                judul: 'Penyedia memperbarui data kritis',
                pesan: `${vendor?.vendor_nama ?? 'Penyedia'} mengubah ${alasan} dan perlu diverifikasi ulang.`,
                entity_id: vendorId,
            });
        }
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/**
 * Jalankan mutasi data penyedia dengan kebijakan hibrid: bila yang mengubah adalah penyedia sendiri yang Aktif dan
 * area termasuk kritis, status menjadi Proses Verifikasi setelah mutasi sukses.
 */
/** Mode simpan dari action: penyedia = workflow, pengadaan = langsung. */
function saveModeOf(params: Record<string, unknown>): 'workflow' | 'langsung' | null {
    const mode = String(params.save_mode ?? '');
    if (mode === 'workflow' || mode === 'langsung') return mode;
    return null;
}

/** Versi dokumen milik penyedia (menunggu tinjauan) atau pengadaan (langsung disetujui). */
function versionOwnedByVendor(ownData: boolean, params: Record<string, unknown>): boolean {
    if (saveModeOf(params) === 'langsung') return false;
    return ownData;
}

export async function withVendorEditPolicy<T>(
    knex: Knex,
    ctx: Ctx,
    area: VendorEditArea,
    params: Record<string, unknown>,
    fn: () => Promise<T>,
): Promise<T> {
    const mode = saveModeOf(params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    // Akun lain (tim pengadaan) tidak menurunkan status. Akun penyedia sendiri tetap masuk proses verifikasi bila areanya kritis.
    if (!ownData) {
        return fn();
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = await resolveVendorId(knex, ctx.userId);
    const before = vendorId
        ? ((await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first('vendor_status')) as { vendor_status?: string } | undefined)
        : undefined;
    const result = await fn();
    if (vendorId && before?.vendor_status === 'active' && classifyActiveEdit(area, { purpose: String(params.purpose ?? '') }) === 'verifikasi_ulang') {
        await demoteForReverification(knex, ctx, tenantId, instansiId, vendorId, area);
        if (result !== null && typeof result === 'object') {
            const out = result as Record<string, unknown>;
            out.message = `${String(out.message ?? 'Tersimpan.')} Karena data kritis berubah, penyedia masuk proses verifikasi.`;
            if (out.result !== null && typeof out.result === 'object') {
                (out.result as Record<string, unknown>).vendor_status = 'pending';
            }
        }
    }
    return result;
}

/** Unggah berkas penyedia (logo, KOP, dokumen legalitas, lampiran) → URL `/storage/vendor/…` untuk diisi ke form. */
export async function vendorFileUpload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { vendorId } = await loadEditableVendor(knex, ctx, params);
    const info = validateVendorUpload(params.purpose, params.file_name, params.file);
    const url = await saveVendorFile(vendorId, info.purpose, info.ext, params.file as Buffer);
    return {
        result: { ok: true, url, nama: String(params.file_name ?? ''), ukuran: (params.file as Buffer).length },
        message: 'Berkas diunggah.',
    };
}

/** Registrasi: trx fw_users + group vendor + vendor (+ detail) + vendor_user. */
export async function vendorInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_user');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);

    // Entry oleh admin/tim pengadaan: tanpa akun, status draft (akun PIC ditambah di tab PIC).
    if (String(params.username ?? '').trim() === '') {
        return vendorEntryInsert(knex, ctx, params, tenantId, instansiId);
    }

    const username = requireText(params.username, 'Nama pengguna wajib diisi.');
    const password = String(params.password ?? '');
    if (password.length < 6) {
        throw errValidate(VENDOR_MSG.PASSWORD_SHORT);
    }
    const nama = requireText(params.nama ?? params.pic_nama, 'Nama PIC wajib diisi.');
    const vendorNama = requireText(params.vendor_nama, 'Nama penyedia wajib diisi.');
    const email = String(params.email ?? '').trim() || null;
    const noHp = String(params.no_hp ?? '').trim() || null;
    const npwp = String(params.vendor_npwp ?? '').trim() || null;
    const alamat = String(params.vendor_alamat ?? '').trim() || null;
    const kategoriRaw = params.vendor_kategori;
    const kategori = Array.isArray(kategoriRaw)
        ? kategoriRaw.map((x) => String(x).trim()).filter(Boolean)
        : typeof kategoriRaw === 'string' && kategoriRaw.trim() !== ''
          ? kategoriRaw.split(',').map((s) => s.trim()).filter(Boolean)
          : null;

    const taken = await knex('fw_users').where({ username }).first();
    if (taken !== undefined) {
        throw errValidate(VENDOR_MSG.DUPLICATE_USER);
    }

    const groupExists = await knex('fw_groups').where({ group_id: 'vendor' }).first();
    if (!groupExists) {
        throw errValidate('Grup vendor belum tersedia. Hubungi administrator.');
    }

    const hashed = await ctx.hashPassword(password);
    const newUserId = await generateUniqueFwUserId(knex, { length: 40 });
    const vendorId = randomUUID();
    const vendorUserId = randomUUID();
    const now = knex.fn.now();

    try {
        await knex.transaction(async (trx) => {
            await trx('fw_users').insert({
                user_id: newUserId,
                username,
                password: hashed,
                nama,
                email,
                no_hp: noHp,
                meta: metaJsonForNewUser(tenantId),
                active: 1,
                isadmin: 0,
                created_at: now,
                updated_at: now,
            });

            await trx('fw_group_has_users').insert({
                group_id: 'vendor',
                user_id: newUserId,
                created_at: now,
                updated_at: now,
            });

            const row: Record<string, unknown> = {
                vendor_id: vendorId,
                instansi_id: instansiId,
                vendor_nama: vendorNama,
                vendor_npwp: npwp,
                vendor_alamat: alamat,
                vendor_kategori: kategori,
                vendor_status: 'onboarding',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            };
            if (await trx.schema.hasColumn('vendor', 'vendor_pengajuan_status')) {
                row.vendor_pengajuan_status = 'belum_diajukan';
            }
            await trx('vendor').insert(row);

            if (await trx.schema.hasTable('vendor_detail')) {
                const nib = String(params.vendor_nib ?? '').trim() || null;
                const bidang = String(params.vendor_bidang_usaha ?? '').trim() || null;
                const rekening = String(params.vendor_rekening_bank ?? '').trim() || null;
                if (nib || bidang || rekening) {
                    await trx('vendor_detail').insert({
                        vendor_id: vendorId,
                        instansi_id: instansiId,
                        vendor_nib: nib,
                        vendor_bidang_usaha: bidang,
                        vendor_rekening_bank: rekening,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                        created_at: now,
                        updated_at: now,
                    });
                }
            }

            await trx('vendor_user').insert({
                vendor_user_id: vendorUserId,
                instansi_id: instansiId,
                vendor_id: vendorId,
                user_id: newUserId,
                vendor_user_peran: 'pic',
                vendor_user_utama: true,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });

            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'registrasi',
                catatan: `Registrasi penyedia oleh ${ctx.userId}`,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'insert', null, {
        vendor_id: vendorId,
        user_id: newUserId,
    });

    return {
        result: { ok: true, vendor_id: vendorId, user_id: newUserId },
        message: 'Registrasi penyedia berhasil.',
    };
}

/**
 * Registrasi mandiri dari halaman login (tanpa sesi): akun login (username = email, password acak) hanya di grup
 * `vendor` + penyedia berstatus Draft + PIC utama + riwayat. Password asli hanya dikembalikan sekali ke pemanggil.
 */
export async function vendorSelfRegister(
    knex: Knex,
    params: {
        tenantId: string;
        hashPassword: (plain: string) => Promise<string>;
        payload: Record<string, unknown>;
        /** Kirim-ulang kredensial hanya boleh bila email dapat dikirim (password baru tidak pernah ditampilkan di layar). */
        allowResend?: boolean;
    },
): Promise<{ email: string; password: string; vendor_id: string; vendor_nama: string; resent: boolean }> {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_user');
    const input = validateSelfRegistration(params.payload);
    const tenantId = params.tenantId;
    const preferInstansi = String(params.payload.instansi_id ?? '').trim();
    let instansiId = preferInstansi;
    if (!instansiId) {
        const row = (await knex('instansi').where({ instansi_id: tenantId }).orderBy('instansi_id', 'asc').first('instansi_id')) as
            | { instansi_id?: string }
            | undefined;
        instansiId = String(row?.instansi_id ?? '').trim();
    }
    if (!instansiId) {
        throw errValidate(VENDOR_MSG.TENANT);
    }

    const groupExists = await knex('fw_groups').where({ group_id: 'vendor' }).first();
    if (!groupExists) {
        throw errValidate(VENDOR_REGISTER_MSG.DISABLED);
    }
    // Email dianggap terpakai bila cocok dengan username ATAU kolom email akun mana pun (tanpa membedakan huruf).
    const taken = (await knex('fw_users')
        .whereRaw('lower(username) = ? OR lower(email) = ?', [input.email, input.email])
        .first('user_id', 'username', 'last_login', 'updated_at')) as
        | { user_id: string; username: string; last_login: unknown; updated_at: Date | string | null }
        | undefined;
    if (taken !== undefined) {
        // Akun hasil registrasi mandiri yang belum pernah masuk dan masih Draft → kirim ulang kredensial (akun/penyedia lama dipakai).
        const link = (await knex('vendor_user as vu')
            .join('vendor as v', 'v.vendor_id', 'vu.vendor_id')
            .where({ 'vu.user_id': taken.user_id, 'v.instansi_id': instansiId })
            .first('v.vendor_id', 'v.vendor_nama', 'v.vendor_status')) as
            | { vendor_id: string; vendor_nama: string; vendor_status: string }
            | undefined;
        const eligibility =
            link === undefined || params.allowResend !== true
                ? 'tolak'
                : resendEligibility({
                      usernameIsEmail: String(taken.username).toLowerCase() === input.email,
                      lastLogin: taken.last_login,
                      vendorStatus: link.vendor_status,
                      updatedAt: taken.updated_at,
                  });
        if (eligibility === 'cooldown') {
            throw errValidate(VENDOR_REGISTER_MSG.RESEND_COOLDOWN);
        }
        if (eligibility === 'tolak' || link === undefined) {
            throw errValidate(VENDOR_REGISTER_MSG.EMAIL_TAKEN);
        }
        const newPassword = generateVendorPassword();
        await knex('fw_users').where({ user_id: taken.user_id }).update({
            password: await params.hashPassword(newPassword),
            updated_at: knex.fn.now(),
        });
        await writeRiwayat(knex, {
            tenantId,
            vendorId: link.vendor_id,
            kejadian: 'registrasi',
            catatan: 'Kredensial dikirim ulang (registrasi ulang dengan email yang sama)',
            userId: taken.user_id,
        });
        return { email: input.email, password: newPassword, vendor_id: link.vendor_id, vendor_nama: link.vendor_nama, resent: true };
    }

    const password = generateVendorPassword();
    const hashed = await params.hashPassword(password);
    const userId = await generateUniqueFwUserId(knex, { length: 40 });
    const vendorId = randomUUID();
    const vendorNama = input.tipe === 'badan' ? (input.perusahaanNama as string) : input.pjNama;
    const now = knex.fn.now();

    try {
        await knex.transaction(async (trx) => {
            await trx('fw_users').insert({
                user_id: userId,
                username: input.email,
                password: hashed,
                nama: input.pjNama,
                email: input.email,
                no_hp: input.pjTelp,
                meta: metaJsonForNewUser(tenantId),
                active: 1,
                isadmin: 0,
                created_at: now,
                updated_at: now,
            });
            await trx('fw_group_has_users').insert({ group_id: 'vendor', user_id: userId, created_at: now, updated_at: now });
            const regVendor: Record<string, unknown> = {
                vendor_id: vendorId,
                instansi_id: instansiId,
                vendor_kode: await nextVendorKode(trx, instansiId),
                vendor_nama: vendorNama,
                vendor_tipe: input.tipe,
                vendor_alamat: input.perusahaanAlamat,
                vendor_telp: input.tipe === 'badan' ? input.perusahaanTelp : input.pjTelp,
                vendor_email: input.email,
                vendor_status: 'onboarding',
                created_by: userId,
                updated_by: userId,
                created_at: now,
                updated_at: now,
            };
            if (await trx.schema.hasColumn('vendor', 'vendor_sumber')) {
                regVendor.vendor_sumber = 'registrasi';
            }
            if (await trx.schema.hasColumn('vendor', 'vendor_pengajuan_status')) {
                regVendor.vendor_pengajuan_status = 'belum_diajukan';
            }
            await trx('vendor').insert(regVendor);
            await trx('vendor_user').insert({
                vendor_user_id: randomUUID(),
                instansi_id: instansiId,
                vendor_id: vendorId,
                user_id: userId,
                vendor_user_peran: 'pic',
                vendor_user_utama: true,
                created_by: userId,
                updated_by: userId,
                created_at: now,
                updated_at: now,
            });
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'registrasi',
                catatan: 'Registrasi mandiri dari halaman login',
                userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    // Jejak audit tanpa password.
    if (await knex.schema.hasTable('audit_log')) {
        await writeAudit(knex, { tenantId, entity: 'vendor', id: vendorId, action: 'self_register', before: null, after: { vendor_id: vendorId, user_id: userId, tipe: input.tipe }, userId });
    }
    return { email: input.email, password, vendor_id: vendorId, vendor_nama: vendorNama, resent: false };
}

/** Ubah profil/dokumen — kunci bila paket berjalan. */
export async function vendorUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const requested = parseOptionalUuid(params.vendor_id);
    const vendorId = resolveTargetVendorId({
        isOwnData: ownData,
        ownVendorId,
        requestedVendorId: requested,
        required: true,
    });

    const existing = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    await assertVendorUpdateAllowed(knex, vendorId);
    assertVendorEditable(existing.vendor_status, !ownData, ownData);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
        ...identitasPatch(params),
    };
    // Akun penyedia sendiri yang mengubah identitas wajib masuk proses verifikasi, meski action-nya staff.
    const saveMode = saveModeOf(params);
    let demoteAlasan: string | null = null;
    if (ownData && String(existing.vendor_status) === 'active') {
        const det = (await knex.schema.hasTable('vendor_detail'))
            ? ((await knex('vendor_detail').where({ vendor_id: vendorId }).first()) as Record<string, unknown> | undefined)
            : undefined;
        const sorted = (v: unknown): string => JSON.stringify((Array.isArray(v) ? v.map((x) => String(x).trim()) : []).sort());
        const kbliChanged = params.vendor_kbli !== undefined && sorted(params.vendor_kbli) !== sorted(det?.vendor_kbli);
        const identitasChanged = hasCriticalIdentitasChange({ ...(det ?? {}), ...(existing as Record<string, unknown>) }, params);
        if (classifyActiveEdit('identitas', { changedCritical: identitasChanged || kbliChanged || params.vendor_pengurus !== undefined }) === 'verifikasi_ulang') {
            demoteAlasan = kbliChanged ? 'KBLI' : 'identitas/legalitas';
            patch.vendor_status = 'pending';
            if (await knex.schema.hasColumn('vendor', 'vendor_pengajuan_status')) {
                patch.vendor_pengajuan_status = 'diajukan';
            }
            patch.approved_by = null;
        }
    }
    try {
        await knex.transaction(async (trx) => {
            await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update(patch);

            if (await trx.schema.hasTable('vendor_detail')) {
                const detailPatch: Record<string, unknown> = {
                    updated_by: ctx.userId,
                    updated_at: knex.fn.now(),
                };
                let hasDetail = false;
                for (const key of [
                    'vendor_nib',
                    'vendor_akta_url',
                    'vendor_rekening_bank',
                    'vendor_bidang_usaha',
                    'vendor_wilayah_layanan',
                ] as const) {
                    if (params[key] !== undefined) {
                        hasDetail = true;
                        const v = String(params[key] ?? '').trim();
                        detailPatch[key] = v === '' ? null : v;
                    }
                }
                if (params.vendor_pengurus !== undefined) {
                    hasDetail = true;
                    detailPatch.vendor_pengurus = params.vendor_pengurus;
                }
                if (params.vendor_kbli !== undefined) {
                    hasDetail = true;
                    const kbli = params.vendor_kbli;
                    detailPatch.vendor_kbli = Array.isArray(kbli)
                        ? kbli.map((x) => String(x).trim()).filter(Boolean)
                        : null;
                }
                if (hasDetail) {
                    const exists = await trx('vendor_detail').where({ vendor_id: vendorId }).first();
                    if (exists) {
                        await trx('vendor_detail').where({ vendor_id: vendorId }).update(detailPatch);
                    } else {
                        await trx('vendor_detail').insert({
                            vendor_id: vendorId,
                            instansi_id: instansiId,
                            created_by: ctx.userId,
                            ...detailPatch,
                            created_at: knex.fn.now(),
                        });
                    }
                }
            }

            // Dokumen baru opsional (satu baris)
            if (
                params.vendor_dokumen_jenis &&
                params.vendor_dokumen_url &&
                (await trx.schema.hasTable('vendor_dokumen'))
            ) {
                await trx('vendor_dokumen').insert({
                    vendor_dokumen_id: randomUUID(),
                    instansi_id: instansiId,
                    vendor_id: vendorId,
                    vendor_dokumen_jenis: requireText(params.vendor_dokumen_jenis),
                    vendor_dokumen_url: requireText(params.vendor_dokumen_url),
                    vendor_dokumen_berlaku_sampai: params.vendor_dokumen_berlaku_sampai || null,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: knex.fn.now(),
                    updated_at: knex.fn.now(),
                });
            }

            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'update_profil',
                catatan: 'Pembaruan profil/dokumen',
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'update', existing, { ...patch, save_mode: saveMode });

    if (demoteAlasan !== null) {
        await writeRiwayat(knex, {
            tenantId,
            vendorId,
            kejadian: 'verifikasi_ulang',
            catatan: `Perubahan data kritis (${demoteAlasan}) — masuk proses verifikasi`,
            userId: ctx.userId,
        });
        await notifyTimPengadaan(knex, vendorId, demoteAlasan);
        return {
            result: { ok: true, vendor_id: vendorId, vendor_status: 'pending' },
            message: 'Profil diperbarui. Karena data kritis berubah, penyedia masuk proses verifikasi.',
        };
    }

    return { result: { ok: true, vendor_id: vendorId }, message: 'Profil penyedia diperbarui.' };
}

/** Keputusan verifikasi — MVP hanya drt_simple. */
export async function vendorVerify(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_verifikasi');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id);
    const decision = requireText(params.decision ?? params.vendor_verifikasi_status, VENDOR_MSG.VERIFY_DECISION);
    const alasan = String(params.vendor_verifikasi_alasan ?? params.alasan ?? '').trim();

    const flags = await loadFlags(knex, tenantId);
    assertVerificationModelIs(flags.verification_model, 'drt_simple');

    const mapped = mapDrtSimpleDecision(decision);
    if (mapped.verifikasiStatus === 'rejected' && alasan === '') {
        throw errValidate(VENDOR_MSG.VERIFY_REJECT_REASON);
    }

    const existing = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }
    if (mapped.vendorStatus === 'active' && String((existing as { vendor_status?: unknown }).vendor_status) !== 'active') {
        await assertFirstActivationAllowed(knex, {
            instansiId,
            vendorId,
            minimum: flags.vendor_activation_min_percent,
        });
    }

    const verifikasiId = randomUUID();
    try {
        await knex.transaction(async (trx) => {
            const nextStatus = mapped.vendorStatus === 'active' ? 'active' : 'pending';
            await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
                vendor_status: nextStatus,
                approved_by: nextStatus === 'active' ? ctx.userId : null,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
                ...(await trx.schema.hasColumn('vendor', 'vendor_pengajuan_status')
                    ? { vendor_pengajuan_status: nextStatus === 'active' ? 'disetujui' : 'ditolak' }
                    : {}),
            });
            await trx('vendor_verifikasi').insert({
                vendor_verifikasi_id: verifikasiId,
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_verifikasi_model: 'drt_simple',
                vendor_verifikasi_status: mapped.verifikasiStatus,
                vendor_verifikasi_alasan: alasan === '' ? null : alasan,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                approved_by: mapped.verifikasiStatus === 'approved' ? ctx.userId : null,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'verifikasi',
                catatan: `${mapped.verifikasiStatus}${alasan ? `: ${alasan}` : ''}`,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'verify', existing, {
        status: mapped.vendorStatus,
    });

    const pic = await primaryVendorUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul:
                mapped.vendorStatus === 'active'
                    ? 'Verifikasi penyedia disetujui'
                    : 'Verifikasi penyedia ditolak',
            pesan: alasan || undefined,
            entity_id: vendorId,
        });
    }

    return {
        result: { ok: true, vendor_id: vendorId, vendor_status: mapped.vendorStatus },
        message:
            mapped.vendorStatus === 'active'
                ? 'Penyedia berhasil diverifikasi.'
                : 'Verifikasi ditolak.',
    };
}

/** Review kepatuhan: checklist + keputusan; setuju → penyedia terverifikasi (aktif), tolak wajib alasan. */
export async function vendorComplianceVerify(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_verifikasi');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id);
    const flags = await loadFlags(knex, tenantId);
    assertVerificationModelIs(flags.verification_model, 'compliance_review');
    const result = evaluateComplianceDecision(
        requireText(params.decision, VENDOR_MSG.VERIFY_DECISION),
        params.checklist,
        params.alasan ?? params.catatan,
    );

    const existing = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }
    if (String((existing as { vendor_status?: unknown }).vendor_status) !== 'pending') {
        throw errValidate('Hanya penyedia berstatus Proses Verifikasi yang dapat direview.');
    }
    if (result.vendorStatus === 'active') {
        await assertFirstActivationAllowed(knex, {
            instansiId,
            vendorId,
            minimum: flags.vendor_activation_min_percent,
        });
    }
    try {
        await knex.transaction(async (trx) => {
            await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
                vendor_status: result.vendorStatus,
                approved_by: result.vendorStatus === 'active' ? ctx.userId : null,
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            });
            await trx('vendor_verifikasi').insert({
                vendor_verifikasi_id: randomUUID(),
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_verifikasi_model: 'compliance_review',
                vendor_verifikasi_status: result.verifikasiStatus,
                vendor_verifikasi_alasan: result.catatan,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                approved_by: result.verifikasiStatus === 'approved' ? ctx.userId : null,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'verifikasi',
                catatan: `Review kepatuhan ${result.verifikasiStatus}: ${result.catatan}`,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }
    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'verify', existing, { status: result.vendorStatus, model: 'compliance_review' });

    const pic = await primaryVendorUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul: result.vendorStatus === 'active' ? 'Verifikasi kepatuhan disetujui' : 'Verifikasi kepatuhan ditolak',
            pesan: result.verifikasiStatus === 'rejected' ? result.catatan : undefined,
            entity_id: vendorId,
        });
    }
    return {
        result: { ok: true, vendor_id: vendorId, vendor_status: result.vendorStatus },
        message: result.vendorStatus === 'active' ? 'Penyedia terverifikasi.' : 'Verifikasi kepatuhan ditolak.',
    };
}

/** Blacklist MVP direct. */
export async function vendorBlacklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_blacklist');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id);
    const alasan = requireText(params.vendor_blacklist_alasan ?? params.alasan, VENDOR_MSG.BLACKLIST_REASON);
    const mulai = String(params.vendor_blacklist_mulai ?? '').trim() || new Date().toISOString().slice(0, 10);
    const selesai = String(params.vendor_blacklist_selesai ?? '').trim() || null;
    const hasJenis = await knex.schema.hasColumn('vendor_blacklist', 'vendor_blacklist_jenis');

    const existing = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const blacklistId = randomUUID();
    try {
        await knex.transaction(async (trx) => {
            await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
                vendor_status: 'blacklisted',
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            });
            await trx('vendor_blacklist').insert({
                vendor_blacklist_id: blacklistId,
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_blacklist_alasan: alasan,
                vendor_blacklist_mulai: mulai,
                vendor_blacklist_selesai: selesai,
                vendor_blacklist_status: 'active',
                ...(hasJenis ? { vendor_blacklist_jenis: selesai ? 'sementara' : 'permanen' } : {}),
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'blacklist',
                catatan: alasan,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'blacklist', existing, { alasan });

    const pic = await primaryVendorUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul: 'Penyedia masuk daftar hitam',
            pesan: alasan,
            entity_id: vendorId,
        });
    }

    return {
        result: { ok: true, vendor_id: vendorId, vendor_blacklist_id: blacklistId },
        message: 'Penyedia berhasil di-blacklist.',
    };
}

/** Submit skor kinerja. */
export async function vendorSkorSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_skor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id);
    const predikat = String(params.vendor_skor_predikat ?? '').trim() || null;
    const paketId = parseOptionalUuid(params.paket_id);

    let indikator: Record<string, unknown> = {};
    if (params.vendor_skor_indikator !== undefined && params.vendor_skor_indikator !== null) {
        if (typeof params.vendor_skor_indikator === 'string') {
            try {
                indikator = JSON.parse(params.vendor_skor_indikator) as Record<string, unknown>;
            } catch {
                throw errValidate(VENDOR_MSG.SKOR_REQUIRED);
            }
        } else if (typeof params.vendor_skor_indikator === 'object' && !Array.isArray(params.vendor_skor_indikator)) {
            indikator = params.vendor_skor_indikator as Record<string, unknown>;
        } else {
            throw errValidate(VENDOR_MSG.SKOR_REQUIRED);
        }
    }
    if (Object.keys(indikator).length === 0 && !predikat) {
        throw errValidate(VENDOR_MSG.SKOR_REQUIRED);
    }

    const existing = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const skorId = randomUUID();
    const avg = averageSkorIndikator(indikator);

    try {
        await knex.transaction(async (trx) => {
            await trx('vendor_skor').insert({
                vendor_skor_id: skorId,
                instansi_id: instansiId,
                vendor_id: vendorId,
                paket_id: paketId,
                vendor_skor_indikator: indikator,
                vendor_skor_predikat: predikat,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
            if (avg !== null) {
                await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
                    vendor_rating_rata: avg,
                    updated_by: ctx.userId,
                    updated_at: knex.fn.now(),
                });
            }
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'skor_submit',
                catatan: predikat ?? `Skor rata-rata ${avg ?? '-'}`,
                userId: ctx.userId,
                paketId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor_skor', skorId, 'insert', null, { vendor_id: vendorId });

    return {
        result: { ok: true, vendor_skor_id: skorId, vendor_rating_rata: avg },
        message: 'Penilaian kinerja tersimpan.',
    };
}

/** Buat tiket helpdesk. */
export async function vendorTiketCreate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_tiket');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const requested = parseOptionalUuid(params.vendor_id);
    const vendorId = resolveTargetVendorId({
        isOwnData: ownData,
        ownVendorId,
        requestedVendorId: requested,
        required: true,
    });

    const judul = requireText(params.vendor_tiket_judul ?? params.judul, VENDOR_MSG.TIKET_REQUIRED);
    const deskripsi = requireText(
        params.vendor_tiket_deskripsi ?? params.deskripsi,
        VENDOR_MSG.TIKET_REQUIRED,
    );

    const vendor = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!vendor) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const tiketId = randomUUID();
    await knex('vendor_tiket').insert({
        vendor_tiket_id: tiketId,
                    instansi_id: instansiId,
        vendor_id: vendorId,
        vendor_tiket_judul: judul,
        vendor_tiket_deskripsi: deskripsi,
        vendor_tiket_status: 'open',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });

    await writeRiwayat(knex, {
        tenantId,
        vendorId,
        kejadian: 'tiket_create',
        catatan: judul,
        userId: ctx.userId,
    });

    return {
        result: { ok: true, vendor_tiket_id: tiketId },
        message: 'Tiket helpdesk dibuat.',
    };
}

/** Tindak lanjut / tutup tiket. */
export async function vendorTiketResolve(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_tiket');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const tiketId = requireUuid(params.vendor_tiket_id);
    const statusRaw = String(params.vendor_tiket_status ?? 'resolved').trim().toLowerCase();
    const allowed = ['in_progress', 'resolved', 'closed'];
    if (!allowed.includes(statusRaw)) {
        throw errValidate(VENDOR_MSG.TIKET_STATUS);
    }
    const catatan = String(params.catatan ?? '').trim() || null;

    const tiket = await knex('vendor_tiket')
        .where({ vendor_tiket_id: tiketId, instansi_id: instansiId })
        .first();
    if (!tiket) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const vendorId = String((tiket as { vendor_id: string }).vendor_id);

    await knex('vendor_tiket').where({ vendor_tiket_id: tiketId }).update({
        vendor_tiket_status: statusRaw,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
        approved_by: statusRaw === 'resolved' || statusRaw === 'closed' ? ctx.userId : null,
    });

    await writeRiwayat(knex, {
        tenantId,
        vendorId,
        kejadian: 'tiket_resolve',
        catatan: catatan ?? `Status → ${statusRaw}`,
        userId: ctx.userId,
    });

    const pic = await primaryVendorUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul: `Tiket helpdesk: ${statusRaw}`,
            pesan: catatan ?? undefined,
            entity_id: vendorId,
        });
    }

    return {
        result: { ok: true, vendor_tiket_id: tiketId, vendor_tiket_status: statusRaw },
        message: 'Tiket diperbarui.',
    };
}

/** Kirim pemberitahuan massal ke PIC vendor aktif (atau daftar terpilih). */
export async function vendorBlastSend(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    if (!flags.blast_vendor_enabled) {
        throw errValidate(VENDOR_MSG.BLAST_DISABLED);
    }
    const judul = requireText(params.vendor_blast_judul, VENDOR_MSG.BLAST_REQUIRED);
    const pesan = requireText(params.vendor_blast_pesan, VENDOR_MSG.BLAST_REQUIRED);

    let q = knex('vendor_user as vu')
        .join('vendor as v', 'v.vendor_id', 'vu.vendor_id')
        .where({ 'v.instansi_id': instansiId, 'vu.vendor_user_utama': true })
        .andWhere('v.vendor_status', 'active')
        .select('vu.user_id', 'v.vendor_id');

    const ids = Array.isArray(params.vendor_ids) ? params.vendor_ids.map((x) => String(x)) : [];
    if (ids.length) {
        q = q.whereIn('v.vendor_id', ids);
    }

    const targets = await q;
    let sent = 0;
    for (const row of targets as { user_id?: string; vendor_id?: string }[]) {
        const uid = String(row.user_id ?? '').trim();
        if (!uid) continue;
        await notifySafe(knex, {
            user_id: uid,
            judul,
            pesan,
            entity_id: row.vendor_id ?? undefined,
        });
        sent += 1;
    }

    const blastId = randomUUID();
    if (await knex.schema.hasTable('vendor_blast')) {
        await knex('vendor_blast').insert({
            vendor_blast_id: blastId,
                    instansi_id: instansiId,
            vendor_blast_judul: judul,
            vendor_blast_pesan: pesan,
            vendor_blast_jumlah: sent,
            created_by: ctx.userId,
        });
    }

    return {
        result: { ok: true, vendor_blast_id: blastId, sent },
        message: sent > 0 ? `Pemberitahuan terkirim ke ${sent} penyedia.` : 'Tidak ada penerima aktif.',
    };
}

// ============================================================
// FORM ENTRY BERTAB (vendor-edit): entry admin, anak per tab, ajukan, hapus
// ============================================================

/** Hasil pemuatan vendor yang boleh diubah oleh pemanggil. */
type EditableVendor = {
    instansiId: string;
    tenantId: string;
    vendorId: string;
    vendor: Record<string, unknown>;
    ownData: boolean;
};

/**
 * Muat vendor target untuk mutasi: vendor_id dari klien tidak dipercaya untuk group vendor,
 * paket berjalan mengunci, dan status harus boleh diubah (pending terkunci).
 */
async function loadEditableVendor(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<EditableVendor> {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const vendorId = resolveTargetVendorId({
        isOwnData: ownData,
        ownVendorId,
        requestedVendorId: parseOptionalUuid(params.vendor_id),
        required: true,
    });
    const vendor = (await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!vendor) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }
    await assertVendorUpdateAllowed(knex, vendorId);
    // Penyedia Aktif boleh mengubah datanya sendiri; kebijakan hibrid diterapkan oleh withVendorEditPolicy.
    assertVendorEditable(vendor.vendor_status, !ownData, ownData);
    return { tenantId, instansiId, vendorId, vendor, ownData };
}

/** Entry vendor oleh admin/tim pengadaan: draft tanpa akun; kode otomatis bila kosong. */
async function vendorEntryInsert(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    tenantId: string,
    instansiId: string,
) {
    const patch = identitasPatch(params);
    if (patch.vendor_nama === undefined) {
        throw errValidate('Nama penyedia wajib diisi.');
    }
    const vendorId = randomUUID();
    const now = knex.fn.now();
    try {
        await knex.transaction(async (trx) => {
            const kode = (patch.vendor_kode as string | null | undefined) ?? (await nextVendorKode(trx, instansiId));
            const row: Record<string, unknown> = {
                vendor_status: 'onboarding',
                ...patch,
                vendor_id: vendorId,
                instansi_id: instansiId,
                vendor_kode: kode,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            };
            if (await trx.schema.hasColumn('vendor', 'vendor_sumber')) {
                row.vendor_sumber = 'admin';
            }
            if (await trx.schema.hasColumn('vendor', 'vendor_pengajuan_status')) {
                row.vendor_pengajuan_status = 'belum_diajukan';
            }
            await trx('vendor').insert(row);
            if (await trx.schema.hasTable('vendor_detail')) {
                await trx('vendor_detail').insert({
                    vendor_id: vendorId,
                    instansi_id: instansiId,
                    vendor_bidang_usaha: parseOptionalText(params.vendor_bidang_usaha),
                    vendor_wilayah_layanan: parseOptionalText(params.vendor_wilayah_layanan),
                    vendor_kbli: parseTextList(params.vendor_kbli),
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: now,
                    updated_at: now,
                });
            }
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'entry',
                catatan: `Data penyedia dibuat oleh ${ctx.userId}`,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }
    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'insert', null, { vendor_id: vendorId, ...patch });
    return { result: { ok: true, vendor_id: vendorId }, message: 'Draft penyedia dibuat.' };
}

/** Simpan alamat kantor/gudang (upsert per tipe); blok tanpa jalan dihapus. */
export async function vendorAlamatSave(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_alamat');
    const { tenantId, instansiId, vendorId } = await loadEditableVendor(knex, ctx, params);
    const input = (params.alamat ?? {}) as Record<string, Record<string, unknown> | undefined>;
    await knex.transaction(async (trx) => {
        for (const tipe of ['kantor', 'gudang'] as const) {
            const row = input[tipe];
            if (row === undefined) {
                continue;
            }
            const jalan = parseOptionalText(row.jalan);
            if (jalan === null) {
                await trx('vendor_alamat').where({ vendor_id: vendorId, vendor_alamat_tipe: tipe }).del();
                continue;
            }
            const data = {
                jalan,
                blok: parseOptionalText(row.blok),
                kota: parseOptionalText(row.kota),
                kabupaten: parseOptionalText(row.kabupaten),
                provinsi: parseOptionalText(row.provinsi),
                negara: parseOptionalText(row.negara) ?? 'ID',
                kode_pos: parseOptionalText(row.kode_pos),
                gedung_lantai_ruang: parseOptionalText(row.gedung_lantai_ruang),
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            };
            const exists = await trx('vendor_alamat').where({ vendor_id: vendorId, vendor_alamat_tipe: tipe }).first();
            if (exists) {
                await trx('vendor_alamat').where({ vendor_id: vendorId, vendor_alamat_tipe: tipe }).update(data);
            } else {
                await trx('vendor_alamat').insert({
                    vendor_alamat_id: randomUUID(),
                    instansi_id: instansiId,
                    vendor_id: vendorId,
                    vendor_alamat_tipe: tipe,
                    created_by: ctx.userId,
                    created_at: trx.fn.now(),
                    ...data,
                });
            }
        }
    });
    await audit(knex, ctx, tenantId, 'vendor_alamat', vendorId, 'save', null, input);
    return { result: { ok: true, vendor_id: vendorId }, message: 'Alamat disimpan.' };
}

/** Jenis kolom anak untuk pembentuk baris generik. */
type ChildFieldKind = 'text' | 'date' | 'number' | 'bool' | 'json' | 'int';

/** Definisi tabel anak: nama, PK, entitas audit, dan kolom yang dapat diisi. */
type ChildSpec = {
    table: string;
    pk: string;
    entity: string;
    /** Kolom wajib (teks) saat insert. */
    required: string[];
    fields: Record<string, ChildFieldKind>;
};

/** Spesifikasi anak tab Manajerial, Pembayaran, dan Pengalaman. */
const CHILD_SPECS: Record<'pengurus' | 'bank' | 'pengalaman', ChildSpec> = {
    pengurus: {
        table: 'vendor_pengurus',
        pk: 'vendor_pengurus_id',
        entity: 'vendor_pengurus',
        required: ['nama'],
        fields: {
            nama: 'text',
            jenis_kepemilikan: 'text',
            kewarganegaraan: 'text',
            no_identitas: 'text',
            npwp: 'text',
            jabatan: 'text',
            alamat: 'text',
            saham: 'number',
            is_owner: 'bool',
            lampiran_url: 'text',
        },
    },
    bank: {
        table: 'vendor_bank',
        pk: 'vendor_bank_id',
        entity: 'vendor_bank',
        required: ['nomor_rekening', 'nama_bank', 'pemilik'],
        fields: { nomor_rekening: 'text', nama_bank: 'text', pemilik: 'text', cabang: 'text' },
    },
    pengalaman: {
        table: 'vendor_pengalaman',
        pk: 'vendor_pengalaman_id',
        entity: 'vendor_pengalaman',
        required: ['nama_kontrak'],
        fields: {
            nama_kontrak: 'text',
            no_spk: 'text',
            tgl_mulai: 'date',
            tgl_akhir: 'date',
            tgl_serah_terima: 'date',
            nilai: 'number',
            kategori: 'text',
            tahun_selesai: 'int',
            alamat: 'text',
            negara: 'text',
            provinsi: 'text',
            kabupaten: 'text',
            instansi: 'text',
            uraian: 'text',
            ruang_lingkup: 'text',
            klasifikasi: 'json',
            lampiran_url: 'text',
        },
    },
};

/** Ubah satu nilai payload menurut jenis kolom. */
function coerceChild(kind: ChildFieldKind, value: unknown): unknown {
    switch (kind) {
        case 'date':
            return parseOptionalDate(value);
        case 'number':
            return parseOptionalNumber(value);
        case 'int': {
            const n = parseOptionalNumber(value);
            return n === null ? null : Math.trunc(n);
        }
        case 'bool':
            return parseBool(value);
        case 'json':
            return value === undefined || value === null || value === '' ? null : JSON.stringify(value);
        default:
            return parseOptionalText(value);
    }
}

/** Baris anak dari payload; `partial` hanya memuat kunci yang dikirim (untuk ubah). */
function buildChildData(spec: ChildSpec, params: Record<string, unknown>, partial: boolean): Record<string, unknown> {
    const data: Record<string, unknown> = {};
    for (const [key, kind] of Object.entries(spec.fields)) {
        if (partial && params[key] === undefined) {
            continue;
        }
        data[key] = coerceChild(kind, params[key]);
    }
    for (const key of spec.required) {
        if (!partial || params[key] !== undefined) {
            if (data[key] === null || data[key] === undefined) {
                throw errValidate(VENDOR_MSG.REQUIRED_FIELD);
            }
        }
    }
    return data;
}

/** Tambah baris anak (manajerial/bank/pengalaman). */
async function childInsert(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    kind: keyof typeof CHILD_SPECS,
    okMessage: string,
) {
    const spec = CHILD_SPECS[kind];
    await assertTable(knex, spec.table);
    const { tenantId, instansiId, vendorId } = await loadEditableVendor(knex, ctx, params);
    const data = buildChildData(spec, params, false);
    const id = randomUUID();
    await knex(spec.table).insert({
        [spec.pk]: id,
                    instansi_id: instansiId,
        vendor_id: vendorId,
        ...data,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, spec.entity, id, 'insert', null, data);
    return { result: { ok: true, [spec.pk]: id }, message: okMessage };
}

/** Ubah baris anak; baris harus milik vendor target. */
async function childUpdate(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    kind: keyof typeof CHILD_SPECS,
    okMessage: string,
) {
    const spec = CHILD_SPECS[kind];
    await assertTable(knex, spec.table);
    const { tenantId, instansiId, vendorId } = await loadEditableVendor(knex, ctx, params);
    const id = requireUuid(params[spec.pk]);
    const before = await knex(spec.table).where({ [spec.pk]: id, vendor_id: vendorId }).first();
    if (!before) {
        throw errValidate(VENDOR_MSG.ROW_NOT_FOUND);
    }
    const data = buildChildData(spec, params, true);
    await knex(spec.table)
        .where({ [spec.pk]: id, vendor_id: vendorId })
        .update({ ...data, updated_by: ctx.userId, updated_at: knex.fn.now() });
    await audit(knex, ctx, tenantId, spec.entity, id, 'update', before, data);
    return { result: { ok: true, [spec.pk]: id }, message: okMessage };
}

/** Hapus baris anak milik vendor target. */
async function childDelete(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    kind: keyof typeof CHILD_SPECS,
    okMessage: string,
) {
    const spec = CHILD_SPECS[kind];
    await assertTable(knex, spec.table);
    const { tenantId, instansiId, vendorId } = await loadEditableVendor(knex, ctx, params);
    const id = requireUuid(params[spec.pk]);
    const before = await knex(spec.table).where({ [spec.pk]: id, vendor_id: vendorId }).first();
    if (!before) {
        throw errValidate(VENDOR_MSG.ROW_NOT_FOUND);
    }
    await knex(spec.table).where({ [spec.pk]: id, vendor_id: vendorId }).del();
    await audit(knex, ctx, tenantId, spec.entity, id, 'delete', before, null);
    return { result: { ok: true }, message: okMessage };
}

/** Manajerial: tambah / ubah / hapus. */
export const vendorPengurusInsert = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childInsert(k, c, p, 'pengurus', 'Data manajerial ditambahkan.');
export const vendorPengurusUpdate = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childUpdate(k, c, p, 'pengurus', 'Data manajerial diperbarui.');
export const vendorPengurusDelete = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childDelete(k, c, p, 'pengurus', 'Data manajerial dihapus.');
/** Pembayaran (rekening bank): tambah / ubah / hapus. */
export const vendorBankInsert = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childInsert(k, c, p, 'bank', 'Rekening ditambahkan.');
export const vendorBankUpdate = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childUpdate(k, c, p, 'bank', 'Rekening diperbarui.');
export const vendorBankDelete = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childDelete(k, c, p, 'bank', 'Rekening dihapus.');
/** Pengalaman: tambah / ubah / hapus. */
export const vendorPengalamanInsert = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childInsert(k, c, p, 'pengalaman', 'Pengalaman ditambahkan.');
export const vendorPengalamanUpdate = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childUpdate(k, c, p, 'pengalaman', 'Pengalaman diperbarui.');
export const vendorPengalamanDelete = (k: Knex, c: Ctx, p: Record<string, unknown>) =>
    childDelete(k, c, p, 'pengalaman', 'Pengalaman dihapus.');

/** Kolom dokumen (NIB / izin / akta) yang diisi dari payload. */
function dokumenData(params: Record<string, unknown>, partial: boolean): Record<string, unknown> {
    const map: Record<string, ChildFieldKind> = {
        vendor_dokumen_jenis: 'text',
        vendor_dokumen_nomor: 'text',
        vendor_dokumen_pemberi: 'text',
        vendor_dokumen_tgl_dibuat: 'date',
        vendor_dokumen_tgl_terbit: 'date',
        vendor_dokumen_berlaku_sampai: 'date',
        vendor_dokumen_tempat: 'text',
        vendor_dokumen_keterangan: 'text',
        vendor_dokumen_url: 'text',
    };
    const data: Record<string, unknown> = {};
    for (const [key, kind] of Object.entries(map)) {
        if (partial && params[key] === undefined) {
            continue;
        }
        data[key] = coerceChild(kind, params[key]);
    }
    return data;
}

/** Tambah dokumen (NIB / izin / akta); jenis atau nomor wajib ada salah satu. */
export async function vendorDokumenInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_dokumen');
    const { tenantId, instansiId, vendorId, ownData } = await loadEditableVendor(knex, ctx, params);
    const asVendor = versionOwnedByVendor(ownData, params);
    const data = dokumenData(params, false);
    const periodKey = parsePeriodKey(params.period_key) ?? parsePeriodKey(data.vendor_dokumen_keterangan);
    if (String(params.period_key ?? '').trim() !== '' && !parsePeriodKey(params.period_key)) {
        throw errValidate('Periode harus berformat tahun-bulan, contoh 2026-01.');
    }
    if (periodKey && (await knex.schema.hasColumn('vendor_dokumen', 'period_key'))) {
        data.period_key = periodKey;
    }
    let kategori = '';
    let typeId: string | null = null;
    const requestedType = String(params.requirement_type_id ?? '').trim();
    if (requestedType && (await knex.schema.hasTable('vendor_requirement_type'))) {
        const type = (await knex('vendor_requirement_type')
            .where({ vendor_requirement_type_id: requestedType, instansi_id: instansiId, is_active: true })
            .first('vendor_requirement_type_id', 'kode', 'nama', 'input_type', 'is_repeatable')) as
            | { vendor_requirement_type_id: string; kode: string; nama: string; input_type: string; is_repeatable: boolean }
            | undefined;
        if (!type) throw errValidate('Jenis kelengkapan tidak ditemukan.');
        if (type.input_type === 'form') throw errValidate('Data ini diisi pada identitas penyedia.');
        const mapped = kategoriForTypeKode(type.kode);
        if (!mapped) throw errValidate('Jenis kelengkapan belum dapat disimpan sebagai berkas.');
        kategori = mapped;
        typeId = type.vendor_requirement_type_id;
        if (!type.is_repeatable && (await knex.schema.hasColumn('vendor_dokumen', 'requirement_type_id'))) {
            const ada = await knex('vendor_dokumen').where({ vendor_id: vendorId, requirement_type_id: typeId }).first('vendor_dokumen_id');
            if (ada) throw errValidate('Jenis kelengkapan ini sudah ada. Ubah data yang ada untuk menyimpan versi baru.');
        }
        if (!data.vendor_dokumen_jenis) data.vendor_dokumen_jenis = String(type.nama).slice(0, 64);
    } else {
        kategori = requireDokumenKategori(params.vendor_dokumen_kategori);
    }
    if (!data.vendor_dokumen_jenis && !data.vendor_dokumen_nomor) {
        throw errValidate(VENDOR_MSG.DOKUMEN_JENIS_REQUIRED);
    }
    data.vendor_dokumen_jenis = data.vendor_dokumen_jenis ?? kategori.toUpperCase();
    const id = randomUUID();
    const row: Record<string, unknown> = {
        vendor_dokumen_id: id,
        instansi_id: instansiId,
        vendor_id: vendorId,
        vendor_dokumen_kategori: kategori,
        ...data,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    };
    await stampNewDokumenVersion(knex, row, { instansiId, vendorId, kategori, ownData: asVendor, typeId });
    await knex('vendor_dokumen').insert(row);
    await pointRequirementAtVersion(knex, row);
    await audit(knex, ctx, tenantId, 'vendor_dokumen', id, asVendor ? 'insert' : 'versi_baru', null, { kategori, ...data, review_status: row.review_status });
    return { result: { ok: true, vendor_dokumen_id: id }, message: 'Dokumen ditambahkan.' };
}

/** Ubah dokumen milik vendor target. */
export async function vendorDokumenUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_dokumen');
    const { tenantId, instansiId, vendorId, ownData } = await loadEditableVendor(knex, ctx, params);
    const asVendor = versionOwnedByVendor(ownData, params);
    const id = requireUuid(params.vendor_dokumen_id);
    const before = (await knex('vendor_dokumen').where({ vendor_dokumen_id: id, vendor_id: vendorId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!before) {
        throw errValidate(VENDOR_MSG.ROW_NOT_FOUND);
    }
    const data = dokumenData(params, true);
    const periodOnUpdate = parsePeriodKey(params.period_key);
    if (String(params.period_key ?? '').trim() !== '' && !periodOnUpdate) {
        throw errValidate('Periode harus berformat tahun-bulan, contoh 2026-01.');
    }
    if (periodOnUpdate && (await knex.schema.hasColumn('vendor_dokumen', 'period_key'))) {
        data.period_key = periodOnUpdate;
    }
    const versioned = await knex.schema.hasColumn('vendor_dokumen', 'review_status');
    const referenced = versioned && (await dokumenIsReferenced(knex, id));
    if (versioned && shouldForkVersion(before.review_status, referenced)) {
        const nextId = await forkDokumenVersion(knex, before, data, asVendor, ctx.userId);
        await audit(knex, ctx, tenantId, 'vendor_dokumen', nextId, 'versi_baru', before, data);
        return { result: { ok: true, vendor_dokumen_id: nextId }, message: 'Versi dokumen baru disimpan.' };
    }
    await knex('vendor_dokumen')
        .where({ vendor_dokumen_id: id, vendor_id: vendorId })
        .update({ ...data, updated_by: ctx.userId, updated_at: knex.fn.now() });
    await audit(knex, ctx, tenantId, 'vendor_dokumen', id, 'update', before, data);
    return { result: { ok: true, vendor_dokumen_id: id }, message: 'Dokumen diperbarui.' };
}

/** Hapus dokumen milik vendor target. */
export async function vendorDokumenDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_dokumen');
    const { tenantId, instansiId, vendorId } = await loadEditableVendor(knex, ctx, params);
    const id = requireUuid(params.vendor_dokumen_id);
    const before = (await knex('vendor_dokumen').where({ vendor_dokumen_id: id, vendor_id: vendorId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!before) {
        throw errValidate(VENDOR_MSG.ROW_NOT_FOUND);
    }
    if (await knex.schema.hasColumn('vendor_dokumen', 'review_status')) {
        await assertDokumenDeletable(knex, before);
    }
    await knex('vendor_dokumen').where({ vendor_dokumen_id: id, vendor_id: vendorId }).del();
    await audit(knex, ctx, tenantId, 'vendor_dokumen', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Dokumen dihapus.' };
}

/** Tambah akun PIC: fw_users + grup vendor + vendor_user (PIC pertama = utama). */
export async function vendorPicInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const { tenantId, instansiId, vendorId } = await loadEditableVendor(knex, ctx, params);
    const username = requireText(params.username ?? params.email, 'Nama pengguna atau email wajib diisi.');
    const password = String(params.password ?? '');
    if (password.length < 6) {
        throw errValidate(VENDOR_MSG.PASSWORD_SHORT);
    }
    const nama = requireText(params.nama, 'Nama PIC wajib diisi.');
    if ((await knex('fw_users').where({ username }).first()) !== undefined) {
        throw errValidate(VENDOR_MSG.DUPLICATE_USER);
    }
    if (!(await knex('fw_groups').where({ group_id: 'vendor' }).first())) {
        throw errValidate('Grup vendor belum tersedia. Hubungi administrator.');
    }
    const hashed = await ctx.hashPassword(password);
    const newUserId = await generateUniqueFwUserId(knex, { length: 40 });
    const now = knex.fn.now();
    try {
        await knex.transaction(async (trx) => {
            await trx('fw_users').insert({
                user_id: newUserId,
                username,
                password: hashed,
                nama,
                email: parseOptionalText(params.email),
                no_hp: parseOptionalText(params.no_hp),
                meta: metaJsonForNewUser(tenantId),
                active: params.active === false || params.active === 0 ? 0 : 1,
                isadmin: 0,
                created_at: now,
                updated_at: now,
            });
            await trx('fw_group_has_users').insert({
                group_id: 'vendor',
                user_id: newUserId,
                created_at: now,
                updated_at: now,
            });
            const existing = await trx('vendor_user').where({ vendor_id: vendorId }).count({ c: '*' }).first();
            await trx('vendor_user').insert({
                vendor_user_id: randomUUID(),
                instansi_id: instansiId,
                vendor_id: vendorId,
                user_id: newUserId,
                vendor_user_peran: 'pic',
                vendor_user_utama: countNum(existing as Record<string, unknown> | undefined) === 0,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }
    await audit(knex, ctx, tenantId, 'vendor_user', vendorId, 'pic_insert', null, { user_id: newUserId });
    return { result: { ok: true, user_id: newUserId }, message: 'PIC ditambahkan.' };
}

/** Ubah PIC (nama, email, HP, aktif, kata sandi baru opsional); PIC harus milik vendor target. */
export async function vendorPicUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const { tenantId, instansiId, vendorId } = await loadEditableVendor(knex, ctx, params);
    const userId = requireText(params.user_id, VENDOR_MSG.ROW_NOT_FOUND);
    const link = await knex('vendor_user').where({ vendor_id: vendorId, user_id: userId }).first();
    if (!link) {
        throw errValidate(VENDOR_MSG.ROW_NOT_FOUND);
    }
    const patch: Record<string, unknown> = { updated_at: knex.fn.now() };
    if (params.nama !== undefined) patch.nama = requireText(params.nama, 'Nama PIC wajib diisi.');
    if (params.email !== undefined) patch.email = parseOptionalText(params.email);
    if (params.no_hp !== undefined) patch.no_hp = parseOptionalText(params.no_hp);
    if (params.active !== undefined) patch.active = parseBool(params.active) ? 1 : 0;
    const password = String(params.password ?? '');
    if (password !== '') {
        if (password.length < 6) {
            throw errValidate(VENDOR_MSG.PASSWORD_SHORT);
        }
        patch.password = await ctx.hashPassword(password);
    }
    await knex('fw_users').where({ user_id: userId }).update(patch);
    await audit(knex, ctx, tenantId, 'vendor_user', vendorId, 'pic_update', null, { user_id: userId, ...patch, password: undefined });
    return { result: { ok: true }, message: 'PIC diperbarui.' };
}

/** Lepas PIC dari vendor dan nonaktifkan akunnya; PIC terakhir hanya boleh dilepas saat draft. */
export async function vendorPicDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const { tenantId, instansiId, vendorId, vendor } = await loadEditableVendor(knex, ctx, params);
    const userId = requireText(params.user_id, VENDOR_MSG.ROW_NOT_FOUND);
    const links = await knex('vendor_user').where({ vendor_id: vendorId }).select('user_id', 'vendor_user_utama');
    const link = (links as { user_id: string; vendor_user_utama: boolean }[]).find((l) => l.user_id === userId);
    if (!link) {
        throw errValidate(VENDOR_MSG.ROW_NOT_FOUND);
    }
    if (links.length <= 1 && !isOnboardingStatus(vendor.vendor_status)) {
        throw errValidate('Penyedia harus memiliki minimal satu PIC.');
    }
    await knex.transaction(async (trx) => {
        await trx('vendor_user').where({ vendor_id: vendorId, user_id: userId }).del();
        await trx('fw_users').where({ user_id: userId }).update({ active: 0, updated_at: trx.fn.now() });
        // PIC utama dilepas → promosikan PIC tertua yang tersisa.
        if (link.vendor_user_utama) {
            const next = await trx('vendor_user').where({ vendor_id: vendorId }).orderBy('created_at', 'asc').first();
            if (next) {
                await trx('vendor_user')
                    .where({ vendor_user_id: (next as { vendor_user_id: string }).vendor_user_id })
                    .update({ vendor_user_utama: true });
            }
        }
    });
    await audit(knex, ctx, tenantId, 'vendor_user', vendorId, 'pic_delete', { user_id: userId }, null);
    return { result: { ok: true }, message: 'PIC dilepas.' };
}

/** Picklist KBLI dari master (kode + nama); cari kode/nama, maks. 50 baris. */
export async function vendorKbliPicklist(knex: Knex, ctx: Omit<Ctx, 'hashPassword'>, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable('md_kbli'))) {
        return [];
    }
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('md_kbli').where({ instansi_id: tenantId });
    q = applyKeywordIlike(q, keyword, ['kbli_kode', 'kbli_nama']);
    const tahun = Number(params.tahun);
    if (Number.isInteger(tahun) && tahun > 0) {
        q = q.andWhere({ kbli_tahun: tahun });
    }
    return q.orderBy('kbli_kode', 'asc').limit(50).select('kbli_kode', 'kbli_nama', 'kbli_tahun');
}

/** Ajukan verifikasi: cek kelengkapan minimum → status pending + baris verifikasi pending. */
export async function vendorSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { tenantId, instansiId, vendorId, vendor } = await loadEditableVendor(knex, ctx, params);
    const alreadyActive = String(vendor.vendor_status ?? '') === 'active';
    if (!alreadyActive) assertVendorSubmittable(vendor.vendor_status, vendor.vendor_pengajuan_status);
    const kelengkapan = await loadOnboardingEvaluation(knex, { instansiId, vendorId });
    if (!kelengkapan.canSubmit && !alreadyActive) {
        const detail = kelengkapan.configured ? kelengkapan.missingData.join(', ') : 'kelengkapan belum dikonfigurasi';
        throw errValidate(`${VENDOR_MSG.SUBMIT_INCOMPLETE}: ${detail}.`);
    }
    const model = (await loadFlags(knex, tenantId)).verification_model;
    await knex.transaction(async (trx) => {
        const pengajuanAda = await trx.schema.hasColumn('vendor', 'vendor_pengajuan_status');
        await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
            vendor_status: 'pending',
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
            ...(pengajuanAda ? { vendor_pengajuan_status: 'diajukan' } : {}),
        });
        if (!alreadyActive) {
            if (await trx.schema.hasTable('vendor_verifikasi')) {
                await trx('vendor_verifikasi').insert({
                    vendor_verifikasi_id: randomUUID(),
                    instansi_id: instansiId,
                    vendor_id: vendorId,
                    vendor_verifikasi_model: model,
                    vendor_verifikasi_status: model === 'staged_onboarding' ? 'in_review' : 'pending',
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: trx.fn.now(),
                    updated_at: trx.fn.now(),
                });
            }
            // Onboarding bertahap: bentuk tugas approval dari alur master (flag vendor_onboarding).
            if (model === 'staged_onboarding') {
                await startVendorOnboarding(trx, ctx as unknown as EprocCtx, vendor as Record<string, unknown>);
            }
        }
        await promoteDokumenAndStartReview(trx, ctx as unknown as EprocCtx, { instansiId, vendorId });
        await writeRiwayat(trx, {
            tenantId,
            vendorId,
            kejadian: 'ajukan_verifikasi',
            catatan: alreadyActive ? 'Revisi kelengkapan diajukan untuk verifikasi' : model === 'staged_onboarding' ? 'Diajukan untuk persetujuan bertahap' : 'Diajukan untuk verifikasi',
            userId: ctx.userId,
        });
    });
    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'submit', vendor, {
        vendor_status: 'pending',
    });
    return {
        result: { ok: true, vendor_id: vendorId, vendor_status: 'pending' },
        message: alreadyActive ? 'Kelengkapan diajukan untuk ditinjau.' : 'Penyedia diajukan untuk verifikasi.',
    };
}

/** Hapus vendor draft; ditolak bila sudah dipakai data lain (relasi RESTRICT). */
export async function vendorDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id);
    const vendor = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!vendor) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }
    assertVendorDeletable((vendor as { vendor_status?: unknown }).vendor_status);
    try {
        await knex.transaction(async (trx) => {
            const pics = await trx('vendor_user').where({ vendor_id: vendorId }).select('user_id');
            for (const row of pics as { user_id: string }[]) {
                await trx('fw_users').where({ user_id: row.user_id }).update({ active: 0, updated_at: trx.fn.now() });
            }
            await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).del();
        });
    } catch (err) {
        if ((err as { code?: string })?.code === '23503') {
            throw errValidate(VENDOR_MSG.HAS_REFERENCE);
        }
        throw err;
    }
    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'delete', vendor, null);
    return { result: { ok: true }, message: 'Penyedia dihapus.' };
}

/** Re-export helper untuk tes / konsumen modul. */
export { resolveVendorId, userHasGroup };
