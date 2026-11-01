import type { Knex } from 'knex';
import { errValidate } from './fwUserFacingErrors.js';
import { evaluateOnboarding, targetKelengkapanCatalog, type KelengkapanDoc, type KelengkapanFacts } from './eprocVendorRequirementRules.js';

/** Pesan validasi domain vendor untuk pengguna. */
export const VENDOR_MSG = {
    NOT_FOUND: 'Data vendor tidak ditemukan.',
    /** Akun login belum punya baris vendor_user. */
    NOT_LINKED:
        'Akun Anda belum terhubung dengan data penyedia. Hubungi pengelola pengadaan.',
    NOT_AVAILABLE: 'Data vendor belum tersedia. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    DUPLICATE_USER: 'Nama pengguna sudah dipakai. Pilih nama lain.',
    DUPLICATE_NPWP: 'NPWP sudah terdaftar untuk penyedia lain di organisasi ini.',
    ALREADY_LINKED: 'Akun Anda sudah terhubung ke data penyedia.',
    OWN_DATA_DENIED: 'Anda hanya dapat mengakses data penyedia milik sendiri.',
    VERIFY_MODEL_INACTIVE:
        'Model verifikasi belum aktif untuk organisasi ini. Hubungi administrator.',
    VERIFY_MODEL_OTHER:
        'Aksi ini tidak tersedia untuk model verifikasi penyedia yang aktif. Gunakan menu sesuai konfigurasi mesin pengadaan.',
    COMPLIANCE_INCOMPLETE: 'Semua butir pemeriksaan kepatuhan harus dicentang sebelum penyedia diverifikasi.',
    STAGED_NEED_APPROVAL: 'Penyedia ini diproses lewat persetujuan bertahap. Keputusan diambil di menu Approval Vendor.',
    VERIFY_DECISION: 'Pilih keputusan verifikasi yang valid (disetujui atau ditolak).',
    VERIFY_REJECT_REASON: 'Alasan penolakan wajib diisi.',
    UPDATE_LOCKED_PAKET:
        'Profil tidak dapat diubah karena penyedia masih terkait paket yang sedang berjalan.',
    BLACKLIST_REASON: 'Alasan blacklist wajib diisi.',
    SKOR_REQUIRED: 'Isi skor indikator dan predikat penilaian.',
    SKOR_RANGE: 'Skor indikator harus antara 0 dan 100.',
    TIKET_REQUIRED: 'Judul dan deskripsi tiket wajib diisi.',
    TIKET_STATUS: 'Status tiket tidak valid.',
    PASSWORD_SHORT: 'Kata sandi minimal 6 karakter.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
    BLAST_DISABLED: 'Pemberitahuan massal vendor nonaktif untuk organisasi ini.',
    BLAST_REQUIRED: 'Judul dan isi pemberitahuan wajib diisi.',
    NPWP_INVALID: 'NPWP minimal 14 digit angka.',
    DUPLICATE_KODE: 'Kode penyedia sudah dipakai penyedia lain di organisasi ini.',
    STATUS_EDIT: 'Data penyedia sedang diverifikasi atau tidak dapat diubah pada status ini.',
    STATUS_SUBMIT: 'Hanya penyedia yang belum lengkap atau yang pengajuannya ditolak yang dapat diajukan verifikasi.',
    STATUS_HAPUS: 'Hanya penyedia yang masih onboarding yang dapat dihapus.',
    HAS_REFERENCE: 'Penyedia tidak dapat dihapus karena sudah dipakai pada data lain.',
    SUBMIT_INCOMPLETE: 'Lengkapi data sebelum mengajukan verifikasi',
    ROW_NOT_FOUND: 'Data yang dipilih tidak ditemukan.',
    TIPE_INVALID: 'Jenis data tidak valid.',
    DOKUMEN_JENIS_REQUIRED: 'Jenis atau nomor dokumen wajib diisi.',
} as const;

/** Status vendor yang diizinkan DDL. */
export const VENDOR_STATUS = ['onboarding', 'pending', 'active', 'deactivated', 'blacklisted'] as const;

/** Posisi pengajuan, terpisah dari status vendor. */
export const VENDOR_PENGAJUAN_STATUS = ['belum_diajukan', 'diajukan', 'ditolak', 'dikembalikan', 'disetujui'] as const;

/** Status paket yang dianggap "berjalan" untuk kunci vendor_update (FSD-9.1). */
export const PAKET_STATUS_BERJALAN = ['berjalan', 'evaluasi'] as const;

/** Keputusan verifikasi MVP drt_simple dari payload UI. */
export const VERIFY_DECISIONS = ['approved', 'rejected'] as const;

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    const wrapped = (data as { result?: unknown } | null)?.result;
    return Array.isArray(wrapped) ? wrapped : [];
}

/** Teks wajib, trim; lempar bila kosong. */
export function requireText(value: unknown, message: string = VENDOR_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = VENDOR_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional (kosong → null). */
export function parseOptionalUuid(value: unknown): string | null {
    const text = String(value ?? '').trim();
    if (text === '') {
        return null;
    }
    return requireUuid(text);
}

/** Unique violation Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    const e = err as { code?: string };
    return e?.code === '23505';
}

/** CHECK constraint violation Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    const e = err as { code?: string };
    return e?.code === '23514';
}

/** Tautan akun login ke penyedia (`vendor_user` + instansi baris vendor). */
export type VendorActorLink = {
    vendor_id: string;
    /** Instansi pemilik data vendor (kolom `vendor.instansi_id`). */
    instansi_id: string;
    /** Tenant konfigurasi MD — dari `instansi.tenant_id` (bukan kolom vendor). */
    tenant_id: string;
    vendor_user_id: string;
};

/**
 * Tautan penyedia milik user login dari `vendor_user` (bukan `user_jabatan_id`).
 * PIC utama diutamakan; instansi dari `vendor.instansi_id` (fallback kolom tautan).
 * Null bila akun belum terhubung. Jangan percaya `vendor_id` dari klien.
 */
export async function resolveVendorActor(knex: Knex, userId: string): Promise<VendorActorLink | null> {
    const uid = String(userId ?? '').trim();
    if (uid === '') {
        return null;
    }
    if (!(await knex.schema.hasTable('vendor_user'))) {
        return null;
    }
    const hasVendor = await knex.schema.hasTable('vendor');
    let q = knex('vendor_user as vu').where('vu.user_id', uid);
    if (hasVendor) {
        q = q.leftJoin('vendor as v', 'v.vendor_id', 'vu.vendor_id');
    }
    q = hasVendor
        ? q.select(
              'vu.vendor_user_id',
              'vu.vendor_id',
              knex.raw('COALESCE(v.instansi_id, vu.instansi_id) AS instansi_id'),
          )
        : q.select('vu.vendor_user_id', 'vu.vendor_id', 'vu.instansi_id');
    const row = (await q
        .orderByRaw('vu.vendor_user_utama DESC NULLS LAST')
        .orderBy('vu.created_at', 'asc')
        .first()) as { vendor_user_id?: unknown; vendor_id?: unknown; instansi_id?: unknown } | undefined;
    if (!row) {
        return null;
    }
    const vendorId = String(row.vendor_id ?? '').trim();
    if (vendorId === '') {
        return null;
    }
    const instansiId = String(row.instansi_id ?? '').trim();
    let configTenant = '';
    if (instansiId !== '' && (await knex.schema.hasTable('instansi'))) {
        const ins = (await knex('instansi').where({ instansi_id: instansiId }).first('tenant_id')) as
            | { tenant_id?: unknown }
            | undefined;
        configTenant = String(ins?.tenant_id ?? '').trim();
    }
    return {
        vendor_id: vendorId,
        instansi_id: instansiId,
        tenant_id: configTenant,
        vendor_user_id: String(row.vendor_user_id ?? '').trim(),
    };
}

/**
 * Resolve vendor_id dari user_id lewat vendor_user.
 * Jangan percaya vendor_id dari client untuk group vendor.
 */
export async function resolveVendorId(knex: Knex, userId: string): Promise<string | null> {
    const link = await resolveVendorActor(knex, userId);
    return link?.vendor_id ?? null;
}

/** Tautan penyedia wajib (vendor_id + instansi_id); lempar bila belum terhubung. */
export async function requireVendorActor(knex: Knex, userId: string): Promise<VendorActorLink> {
    const link = await resolveVendorActor(knex, userId);
    if (!link) {
        throw errValidate(VENDOR_MSG.NOT_LINKED);
    }
    if (!link.instansi_id) {
        throw errValidate(VENDOR_MSG.TENANT);
    }
    return link;
}

/** Instansi pemilik data vendor (portal penyedia). */
export async function resolveVendorInstansiId(
    knex: Knex,
    userId: string,
    message: string = VENDOR_MSG.TENANT,
): Promise<string> {
    const link = await requireVendorActor(knex, userId);
    return link.instansi_id;
}

/** Tenant konfigurasi portal penyedia (`instansi.tenant_id` dari baris vendor). */
export async function resolveVendorTenantId(
    knex: Knex,
    userId: string,
    message: string = VENDOR_MSG.TENANT,
): Promise<string> {
    const link = await requireVendorActor(knex, userId);
    if (!link.tenant_id) {
        throw errValidate(message);
    }
    return link.tenant_id;
}

/** True bila user punya group_id target di fw_group_has_users. */
export async function userHasGroup(knex: Knex, userId: string, groupId: string): Promise<boolean> {
    const uid = String(userId ?? '').trim();
    const gid = String(groupId ?? '').trim();
    if (uid === '' || gid === '') {
        return false;
    }
    const row = await knex('fw_group_has_users').where({ user_id: uid, group_id: gid }).first();
    return row !== undefined;
}

/**
 * True bila aktor adalah group vendor (own-data) — bukan staff internal.
 * Developer / admin / tim / executive dianggap internal (boleh list semua).
 */
export async function isVendorOwnDataActor(knex: Knex, userId: string): Promise<boolean> {
    const hasVendor = await userHasGroup(knex, userId, 'vendor');
    if (!hasVendor) {
        return false;
    }
    const internalGroups = ['developer', 'admin-master-data', 'tim-pengadaan', 'executive'];
    for (const gid of internalGroups) {
        if (await userHasGroup(knex, userId, gid)) {
            return false;
        }
    }
    return true;
}

/**
 * Gate model verifikasi MVP: hanya `drt_simple` aktif.
 * Model lain → 422 pesan "model belum aktif".
 */
export function assertVerificationModelActive(model: string): void {
    const m = String(model ?? '').trim();
    if (m !== 'drt_simple') {
        throw errValidate(VENDOR_MSG.VERIFY_MODEL_INACTIVE);
    }
}

/** Petakan keputusan UI ke status vendor + status baris verifikasi. */
export function mapDrtSimpleDecision(decision: string): {
    vendorStatus: 'active' | 'rejected';
    verifikasiStatus: 'approved' | 'rejected';
} {
    const d = String(decision ?? '').trim().toLowerCase();
    if (d === 'approved' || d === 'approve' || d === 'lolos') {
        return { vendorStatus: 'active', verifikasiStatus: 'approved' };
    }
    if (d === 'rejected' || d === 'reject' || d === 'tolak') {
        return { vendorStatus: 'rejected', verifikasiStatus: 'rejected' };
    }
    throw errValidate(VENDOR_MSG.VERIFY_DECISION);
}

/**
 * Filter own-data: vendor group hanya boleh akses vendor_id miliknya.
 * Staff internal: vendorId dari params (wajib bila required).
 */
export function resolveTargetVendorId(opts: {
    isOwnData: boolean;
    ownVendorId: string | null;
    requestedVendorId: string | null;
    required?: boolean;
}): string {
    if (opts.isOwnData) {
        if (!opts.ownVendorId) {
            throw errValidate(VENDOR_MSG.NOT_LINKED);
        }
        if (
            opts.requestedVendorId &&
            opts.requestedVendorId !== opts.ownVendorId
        ) {
            throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
        }
        return opts.ownVendorId;
    }
    if (opts.requestedVendorId) {
        return opts.requestedVendorId;
    }
    if (opts.required !== false) {
        throw errValidate(VENDOR_MSG.REQUIRED_FIELD);
    }
    throw errValidate(VENDOR_MSG.REQUIRED_FIELD);
}

/**
 * Cek apakah vendor punya paket berstatus berjalan.
 * Jika tabel `paket` belum ada → lewati (anggap aman).
 * Jika kolom `paket_status` belum ada → false (jangan over-lock).
 * Status dicek: `berjalan`, `evaluasi`.
 */
export async function vendorHasPaketBerjalan(knex: Knex, vendorId: string): Promise<boolean> {
    const vid = String(vendorId ?? '').trim();
    if (vid === '') {
        return false;
    }
    if (!(await knex.schema.hasTable('paket'))) {
        return false;
    }
    const hasStatusCol = await knex.schema.hasColumn('paket', 'paket_status');
    const hasVendorCol = await knex.schema.hasColumn('paket', 'vendor_id');
    // Tanpa kolom status: jangan kunci update hanya karena ada baris paket.
    if (!hasVendorCol || !hasStatusCol) {
        return false;
    }
    const row = await knex('paket')
        .where({ vendor_id: vid })
        .whereIn('paket_status', [...PAKET_STATUS_BERJALAN])
        .first();
    return row !== undefined;
}

/** Tolak update bila ada paket berjalan (FSD-9.1). */
export async function assertVendorUpdateAllowed(knex: Knex, vendorId: string): Promise<void> {
    if (await vendorHasPaketBerjalan(knex, vendorId)) {
        throw errValidate(VENDOR_MSG.UPDATE_LOCKED_PAKET);
    }
}

/**
 * Validasi skor indikator FSD-9.4: setiap nilai numerik wajib 0–100.
 * Mengembalikan rata-rata (2 desimal) atau null bila tidak ada angka.
 */
export function averageSkorIndikator(indikator: Record<string, unknown>): number | null {
    const nums: number[] = [];
    for (const v of Object.values(indikator)) {
        const n = Number(v);
        if (!Number.isFinite(n)) {
            continue;
        }
        if (n < 0 || n > 100) {
            throw errValidate(VENDOR_MSG.SKOR_RANGE);
        }
        nums.push(n);
    }
    if (nums.length === 0) {
        return null;
    }
    const sum = nums.reduce((a, b) => a + b, 0);
    return Math.round((sum / nums.length) * 100) / 100;
}

/** Status vendor yang boleh diubah lewat form entry (pending terkunci saat sedang diajukan). */
export const VENDOR_EDITABLE_STATUS: readonly string[] = ['onboarding', 'draft', 'rejected', 'active'];

/** Status vendor yang boleh diajukan untuk verifikasi. */
export const VENDOR_SUBMITTABLE_STATUS: readonly string[] = ['onboarding', 'draft', 'rejected'];

/** Penyedia masih mengisi data, belum masuk proses verifikasi. */
export function isOnboardingStatus(status: unknown): boolean {
    const s = String(status ?? '');
    return s === 'onboarding' || s === 'draft';
}

/** Pastikan status boleh diubah; `internal` = role internal (boleh ubah vendor aktif). */
export function assertVendorEditable(status: unknown, internal: boolean, allowActiveOwn = false, pengajuan?: unknown): void {
    const s = String(status ?? '');
    const p = String(pengajuan ?? '');
    const ditolakUlang = s === 'pending' && (p === 'ditolak' || p === 'dikembalikan');
    // Penyedia Aktif boleh mengubah datanya sendiri (kebijakan hibrid: kritis → verifikasi ulang, lihat classifyActiveEdit).
    const ok = isOnboardingStatus(s) || s === 'rejected' || ditolakUlang || (s === 'active' && (internal || allowActiveOwn));
    if (!ok) {
        throw errValidate(VENDOR_MSG.STATUS_EDIT);
    }
}

/** Pastikan status boleh diajukan verifikasi. */
export function assertVendorSubmittable(status: unknown, pengajuan?: unknown): void {
    const s = String(status ?? '');
    const p = String(pengajuan ?? '');
    const ulang = s === 'pending' && (p === 'ditolak' || p === 'dikembalikan');
    if (!VENDOR_SUBMITTABLE_STATUS.includes(s) && !ulang) {
        throw errValidate(VENDOR_MSG.STATUS_SUBMIT);
    }
}

/** Pastikan status boleh dihapus (hanya onboarding / draf lama). */
export function assertVendorDeletable(status: unknown): void {
    if (!isOnboardingStatus(status)) {
        throw errValidate(VENDOR_MSG.STATUS_HAPUS);
    }
}

/** NPWP valid: minimal 15 digit angka (titik/strip/spasi diabaikan); kosong dianggap valid. */
export function isValidNpwp(value: unknown): boolean {
    const text = String(value ?? '').trim();
    if (text === '') {
        return true;
    }
    if (!/^[0-9.\-\s]+$/.test(text)) {
        return false;
    }
    const digits = text.replace(/\D/g, '');
    return digits.length >= 15;
}

/** Kode vendor: VND-{urut 4 digit}, mis. VND-0012. */
export function formatVendorKode(urut: number): string {
    return `VND-${String(urut).padStart(4, '0')}`;
}

/** Kolom urut daftar vendor yang diizinkan (kunci dari UI → kolom SQL). */
export const VENDOR_SORT_COLUMNS = {
    nama: 'v.vendor_nama',
    kode: 'v.vendor_kode',
    npwp: 'v.vendor_npwp',
    rating: 'v.vendor_rating_rata',
    status: 'v.vendor_status',
    dibuat: 'v.created_at',
} as const;

/** Urutan daftar vendor: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveVendorSort(
    field: unknown,
    order: unknown,
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(VENDOR_SORT_COLUMNS, key)) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: VENDOR_SORT_COLUMNS[key as keyof typeof VENDOR_SORT_COLUMNS], dir };
}

/** Daftar teks dari array / string "a, b" (kosong → null). */
export function parseTextList(value: unknown): string[] | null {
    if (Array.isArray(value)) {
        const out = value.map((x) => String(x).trim()).filter(Boolean);
        return out.length ? out : null;
    }
    if (typeof value === 'string' && value.trim() !== '') {
        const out = value.split(',').map((x) => x.trim()).filter(Boolean);
        return out.length ? out : null;
    }
    return null;
}

/** Teks opsional: kosong → null. */
export function parseOptionalText(value: unknown): string | null {
    const text = String(value ?? '').trim();
    return text === '' ? null : text;
}

/** Tanggal opsional `YYYY-MM-DD`; tidak valid → error. */
export function parseOptionalDate(value: unknown): string | null {
    const text = String(value ?? '').trim();
    if (text === '') {
        return null;
    }
    const m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) {
        throw errValidate(VENDOR_MSG.CHECK_FAILED);
    }
    return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Angka opsional ≥ 0; kosong → null; tidak valid → error. */
export function parseOptionalNumber(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(VENDOR_MSG.CHECK_FAILED);
    }
    return n;
}

/** Kategori dokumen vendor yang dikenal (termasuk laporan pajak/keuangan). */
export const VENDOR_DOKUMEN_KATEGORI = ['nib', 'izin', 'akta', 'pajak', 'keuangan', 'ktp'] as const;

/** Kategori dokumen valid atau error. */
export function requireDokumenKategori(value: unknown): (typeof VENDOR_DOKUMEN_KATEGORI)[number] {
    const k = String(value ?? '').trim().toLowerCase();
    if (!(VENDOR_DOKUMEN_KATEGORI as readonly string[]).includes(k)) {
        throw errValidate(VENDOR_MSG.TIPE_INVALID);
    }
    return k as (typeof VENDOR_DOKUMEN_KATEGORI)[number];
}

/** Kelengkapan minimum sebelum diajukan, memakai mesin onboarding yang sama dengan panel. */
export function missingForSubmit(input: {
    nama: unknown;
    npwp: unknown;
    email?: unknown;
    telp?: unknown;
    jumlahPic: number;
    jumlahNib: number;
    perorangan: boolean;
}): string[] {
    const docs: KelengkapanDoc[] = [];
    if (input.jumlahNib >= 1) {
        docs.push({
            kode: 'NIB',
            kategori: 'nib',
            periodKey: null,
            nomor: '1234567890123',
            hasFile: true,
            reviewStatus: 'draft',
            berlakuSampai: null,
            approvedVersion: false,
            hasRequirementType: true,
        });
    }
    const facts: KelengkapanFacts = {
        vendorTipe: input.perorangan ? 'perorangan' : 'badan',
        nama: String(input.nama ?? ''),
        npwp: String(input.npwp ?? ''),
        hasKategori: false,
        email: String(input.email ?? ''),
        telp: String(input.telp ?? ''),
        hasBidang: false,
        picOk: input.jumlahPic >= 1,
        alamatOk: false,
        pengurusOk: false,
        kbliCount: 0,
        hasNib: input.jumlahNib >= 1,
        bankCount: 0,
        pengalamanCount: 0,
    };
    const result = evaluateOnboarding(targetKelengkapanCatalog(), facts, docs);
    if (!result.configured) return ['kelengkapan belum dikonfigurasi'];
    return result.missingData;
}

/** Pastikan model verifikasi aktif tenant sama dengan model yang dibutuhkan aksi ini. */
export function assertVerificationModelIs(model: string, expected: 'drt_simple' | 'compliance_review' | 'staged_onboarding'): void {
    const m = String(model ?? '').trim();
    if (m === expected) {
        return;
    }
    throw errValidate(m === 'staged_onboarding' ? VENDOR_MSG.STAGED_NEED_APPROVAL : VENDOR_MSG.VERIFY_MODEL_OTHER);
}

/** Butir pemeriksaan kepatuhan (model review kepatuhan): kunci + label tampilan. */
export const COMPLIANCE_CHECKS = [
    { key: 'dokumen_lengkap', label: 'Dokumen legalitas lengkap dan masih berlaku' },
    { key: 'npwp_nib_sesuai', label: 'NPWP dan NIB sesuai dengan data penyedia' },
    { key: 'bebas_blacklist', label: 'Tidak terdaftar dalam daftar hitam' },
    { key: 'pengurus_valid', label: 'Data pengurus dan alamat dapat dipertanggungjawabkan' },
] as const;

/**
 * Keputusan review kepatuhan: setuju wajib semua butir dicentang; tolak wajib alasan.
 * Mengembalikan status vendor/verifikasi + catatan yang disimpan di riwayat.
 */
export function evaluateComplianceDecision(
    decision: unknown,
    checklist: unknown,
    alasan: unknown,
): {
    vendorStatus: 'active' | 'rejected';
    verifikasiStatus: 'approved' | 'rejected';
    catatan: string;
} {
    const mapped = mapDrtSimpleDecision(String(decision ?? ''));
    const text = String(alasan ?? '').trim();
    const checks = checklist && typeof checklist === 'object' ? (checklist as Record<string, unknown>) : {};
    if (mapped.verifikasiStatus === 'approved') {
        if (!COMPLIANCE_CHECKS.every((c) => checks[c.key] === true)) {
            throw errValidate(VENDOR_MSG.COMPLIANCE_INCOMPLETE);
        }
        return { ...mapped, catatan: text === '' ? 'Pemeriksaan kepatuhan lengkap.' : `Pemeriksaan kepatuhan lengkap. ${text}` };
    }
    if (text === '') {
        throw errValidate(VENDOR_MSG.VERIFY_REJECT_REASON);
    }
    return { ...mapped, catatan: text };
}

/** Petakan hasil approval bertahap ke status vendor + status baris verifikasi (null bila belum terminal). */
export function mapOnboardingDecision(instanceStatus: unknown): {
    vendorStatus: 'active' | 'pending';
    verifikasiStatus: 'approved' | 'rejected' | 'correction';
    pengajuan: 'disetujui' | 'ditolak' | 'dikembalikan';
} | null {
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui') return { vendorStatus: 'active', verifikasiStatus: 'approved', pengajuan: 'disetujui' };
    if (s === 'ditolak') return { vendorStatus: 'pending', verifikasiStatus: 'rejected', pengajuan: 'ditolak' };
    if (s === 'dikembalikan') return { vendorStatus: 'pending', verifikasiStatus: 'correction', pengajuan: 'dikembalikan' };
    return null;
}

/** Tipe vendor pada registrasi mandiri. */
export type VendorRegisterTipe = 'badan' | 'perorangan';

/** Isian registrasi mandiri per tipe (kunci payload) — Badan Usaha memuat data perusahaan, Perorangan tidak. */
export const VENDOR_REGISTER_FIELDS: Record<VendorRegisterTipe, readonly { key: string; label: string }[]> = {
    badan: [
        { key: 'pj_nama', label: 'Nama penanggung jawab' },
        { key: 'pj_telp', label: 'No. telepon penanggung jawab' },
        { key: 'perusahaan_nama', label: 'Nama perusahaan' },
        { key: 'perusahaan_alamat', label: 'Alamat perusahaan' },
        { key: 'perusahaan_telp', label: 'No. telepon perusahaan' },
        { key: 'email', label: 'Alamat email' },
    ],
    perorangan: [
        { key: 'pj_nama', label: 'Nama penanggung jawab' },
        { key: 'pj_telp', label: 'No. telepon penanggung jawab' },
        { key: 'email', label: 'Alamat email' },
    ],
};

/** Pesan registrasi mandiri untuk pengguna. */
export const VENDOR_REGISTER_MSG = {
    TIPE: 'Pilih tipe vendor (Badan Usaha atau Perorangan).',
    EMAIL: 'Alamat email tidak valid.',
    TELP: 'No. telepon harus 8–16 digit angka (boleh diawali +).',
    CONSENT: 'Anda harus menyetujui vendor policy dan terms & conditions.',
    EMAIL_TAKEN: 'Email ini sudah terdaftar. Silakan masuk dengan akun yang ada atau gunakan email lain.',
    RESEND_COOLDOWN: 'Kredensial baru saja dikirim ke email ini. Tunggu beberapa menit sebelum meminta kirim ulang.',
    RESEND_MAIL_FAILED: 'Email ini sudah pernah mendaftar tetapi kredensial belum dapat dikirim ulang. Coba lagi nanti atau hubungi administrator.',
    DISABLED: 'Registrasi vendor sedang tidak tersedia.',
    BOT: 'Permintaan tidak dapat diproses.',
} as const;

/** Data registrasi mandiri yang sudah dibersihkan. */
export type VendorRegisterInput = {
    tipe: VendorRegisterTipe;
    pjNama: string;
    pjTelp: string;
    email: string;
    perusahaanNama: string | null;
    perusahaanAlamat: string | null;
    perusahaanTelp: string | null;
};

/** Email sederhana: satu @, domain bertitik, tanpa spasi. */
export function isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 128;
}

/** Telepon 8–16 digit (boleh diawali +, spasi/tanda hubung diabaikan). */
export function isValidPhone(value: string): boolean {
    return /^\+?\d{8,16}$/.test(value.replace(/[\s-]/g, ''));
}

/** Validasi + normalisasi registrasi mandiri; pesan ramah pengguna bila tidak valid. */
export function validateSelfRegistration(payload: Record<string, unknown>): VendorRegisterInput {
    const tipeRaw = String(payload.tipe ?? '').trim().toLowerCase();
    if (tipeRaw !== 'badan' && tipeRaw !== 'perorangan') {
        throw errValidate(VENDOR_REGISTER_MSG.TIPE);
    }
    const tipe = tipeRaw as VendorRegisterTipe;
    const val = (k: string): string => String(payload[k] ?? '').trim();
    for (const f of VENDOR_REGISTER_FIELDS[tipe]) {
        if (val(f.key) === '') {
            throw errValidate(`${f.label} wajib diisi.`);
        }
    }
    const email = val('email').toLowerCase();
    if (!isValidEmail(email)) {
        throw errValidate(VENDOR_REGISTER_MSG.EMAIL);
    }
    if (!isValidPhone(val('pj_telp')) || (tipe === 'badan' && !isValidPhone(val('perusahaan_telp')))) {
        throw errValidate(VENDOR_REGISTER_MSG.TELP);
    }
    if (payload.setuju_policy !== true || payload.setuju_terms !== true) {
        throw errValidate(VENDOR_REGISTER_MSG.CONSENT);
    }
    return {
        tipe,
        pjNama: val('pj_nama').slice(0, 255),
        pjTelp: val('pj_telp').replace(/[\s-]/g, ''),
        email,
        perusahaanNama: tipe === 'badan' ? val('perusahaan_nama').slice(0, 255) : null,
        perusahaanAlamat: tipe === 'badan' ? val('perusahaan_alamat') : null,
        perusahaanTelp: tipe === 'badan' ? val('perusahaan_telp').replace(/[\s-]/g, '') : null,
    };
}

/** Jeda minimum antar kirim-ulang kredensial untuk satu akun (menit). */
export const RESEND_COOLDOWN_MINUTES = 10;

/**
 * Registrasi ulang dengan email yang sama boleh berupa "kirim ulang kredensial" hanya bila akunnya hasil registrasi
 * mandiri (username = email), belum pernah dipakai masuk, penyedianya masih Draft, dan sudah lewat jeda.
 * Mengembalikan 'ok' | 'cooldown' | 'tolak' (tidak memenuhi syarat → email dianggap sudah terpakai).
 */
export function resendEligibility(input: {
    usernameIsEmail: boolean;
    lastLogin: unknown;
    vendorStatus: string | null;
    updatedAt: Date | string | null;
    now?: Date;
}): 'ok' | 'cooldown' | 'tolak' {
    if (!input.usernameIsEmail || input.lastLogin !== null && input.lastLogin !== undefined || !isOnboardingStatus(input.vendorStatus)) {
        return 'tolak';
    }
    const now = input.now ?? new Date();
    const updated = input.updatedAt ? new Date(input.updatedAt) : null;
    if (updated !== null && now.getTime() - updated.getTime() < RESEND_COOLDOWN_MINUTES * 60 * 1000) {
        return 'cooldown';
    }
    return 'ok';
}

/** Area data penyedia yang dapat diubah (dasar kebijakan edit penyedia Aktif). */
export type VendorEditArea = 'identitas' | 'alamat' | 'pic' | 'dokumen' | 'pengurus' | 'bank' | 'pengalaman' | 'file';

/** Kunci identitas kritis: perubahan NILAI-nya memicu verifikasi ulang. */
export const VENDOR_CRITICAL_IDENTITAS_KEYS = [
    'vendor_nama',
    'vendor_npwp',
    'vendor_tipe',
    'vendor_npwp_nama',
    'vendor_npwp_alamat',
    'vendor_pkp',
    'vendor_nib',
    'vendor_akta_url',
] as const;

/**
 * Kebijakan hibrid edit penyedia Aktif: `langsung` (tetap Aktif) atau `verifikasi_ulang` (masuk Proses Verifikasi).
 * Kritis: pengurus dan identitas kritis yang berubah. Dokumen kelengkapan berversi tidak menurunkan status penyedia.
 */
export function classifyActiveEdit(
    area: VendorEditArea,
    detail: { changedCritical?: boolean; purpose?: string } = {},
): 'langsung' | 'verifikasi_ulang' {
    if (area === 'pengurus') return 'verifikasi_ulang';
    if (area === 'identitas') return detail.changedCritical ? 'verifikasi_ulang' : 'langsung';
    // Dokumen kelengkapan berversi: penyedia tetap aktif; versi baru yang menunggu review.
    if (area === 'dokumen' || area === 'file') return 'langsung';
    return 'langsung';
}

/** Normalisasi nilai untuk membandingkan identitas (null/kosong sama; NPWP hanya digit; boolean/angka jadi teks). */
function normIdentitas(key: string, v: unknown): string {
    if (key === 'vendor_pkp') {
        if (v === true || v === 1 || v === '1' || v === 'true') return '1';
        return '0';
    }
    if (v === null || v === undefined) return '';
    if (key === 'vendor_npwp') return String(v).replace(/\D/g, '');
    if (typeof v === 'boolean') return v ? '1' : '0';
    return typeof v === 'object' ? JSON.stringify(v) : String(v).trim();
}

/** Apakah ada kunci identitas kritis yang DIKIRIM dan nilainya berbeda dari data tersimpan. */
export function hasCriticalIdentitasChange(existing: Record<string, unknown>, incoming: Record<string, unknown>): boolean {
    return VENDOR_CRITICAL_IDENTITAS_KEYS.some(
        (k) => incoming[k] !== undefined && normIdentitas(k, incoming[k]) !== normIdentitas(k, existing[k]),
    );
}

/** Kolom identitas yang keterangannya tampil di profil bila nilainya berubah. */
export const VENDOR_UBAH_FIELDS = [
    'vendor_nama',
    'vendor_tipe',
    'vendor_npwp',
    'vendor_npwp_nama',
    'vendor_pkp',
    'vendor_kategori',
    'vendor_klasifikasi_usaha',
    'vendor_email',
    'vendor_telp',
    'vendor_wa',
    'vendor_web',
    'vendor_logo_url',
] as const;

/** Keterangan perubahan di profil: masih draf, atau sudah diajukan. */
export type VendorUbahMark = 'diubah' | 'peninjauan';

/** Jejak audit penyedia yang dipakai membedakan draf dan peninjauan. */
export type VendorUbahAudit = {
    aksi: string;
    waktu: string;
    sebelum: unknown;
    sesudah: unknown;
};

/** Objek JSON audit; string JSON diurai, selain objek diabaikan. */
function asAuditRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value === 'string') {
        try {
            return asAuditRecord(JSON.parse(value) as unknown);
        } catch {
            return null;
        }
    }
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
    return null;
}

/** Keputusan verifikasi yang mengesahkan nilai saat ini sebagai dasar pembanding. */
function verifyActivates(sesudah: Record<string, unknown> | null): boolean {
    if (!sesudah) return false;
    return String(sesudah.status ?? sesudah.vendor_status ?? '') === 'active';
}

/**
 * Kolom identitas yang nilainya berbeda dari data terakhir yang sah.
 * Simpan draf → `diubah`. Ajukan setelah perubahan itu → `peninjauan`.
 */
export function vendorUbahMarks(audits: VendorUbahAudit[], current: Record<string, unknown>): Record<string, VendorUbahMark> {
    const rows = [...audits].sort((a, b) => String(a.waktu).localeCompare(String(b.waktu)));
    const official: Record<string, string> = {};
    const dirtyAt: Record<string, string> = {};
    let submittedAt = '';

    const applyOfficial = (rec: Record<string, unknown> | null): void => {
        if (!rec) return;
        for (const key of VENDOR_UBAH_FIELDS) {
            if (rec[key] !== undefined) official[key] = normIdentitas(key, rec[key]);
        }
    };

    /** Setelah penyedia disetujui aktif: baseline resmi + hapus jejak draf/peninjauan identitas. */
    const resetMarksAfterActivation = (baseline: Record<string, unknown> | null): void => {
        applyOfficial(baseline);
        for (const key of VENDOR_UBAH_FIELDS) delete dirtyAt[key];
        submittedAt = '';
    };

    for (const row of rows) {
        const sebelum = asAuditRecord(row.sebelum);
        const sesudah = asAuditRecord(row.sesudah);
        if (row.aksi === 'insert') {
            applyOfficial(sesudah);
            continue;
        }
        if (row.aksi === 'verify' || row.aksi === 'finalize') {
            if (verifyActivates(sesudah)) {
                resetMarksAfterActivation(sebelum);
            } else {
                submittedAt = '';
            }
            continue;
        }
        if (row.aksi === 'submit') {
            submittedAt = row.waktu;
            continue;
        }
        if (row.aksi !== 'update' || !sesudah) continue;
        for (const key of VENDOR_UBAH_FIELDS) {
            if (sesudah[key] === undefined) continue;
            const next = normIdentitas(key, sesudah[key]);
            const prev = sebelum && sebelum[key] !== undefined ? normIdentitas(key, sebelum[key]) : (official[key] ?? '');
            if (next === prev) continue;
            // Nilai yang beda dari data terakhir disetujui tetap ditandai, termasuk simpan lewat akun staf.
            dirtyAt[key] = row.waktu;
        }
    }

    const marks: Record<string, VendorUbahMark> = {};
    for (const key of VENDOR_UBAH_FIELDS) {
        if (!dirtyAt[key]) continue;
        if (official[key] !== undefined && normIdentitas(key, current[key]) === official[key]) continue;
        marks[key] = submittedAt !== '' && submittedAt >= dirtyAt[key] ? 'peninjauan' : 'diubah';
    }
    return marks;
}
