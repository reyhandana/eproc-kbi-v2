import type { Knex } from 'knex';
import {
    extractExtensions,
    type EprocFlags,
} from './eprocFlags.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Mode ikatan pagu (dibaca dari ekstensi tenant_config). */
export type PlanBinding = 'strict' | 'loose' | 'multiple';

/** Status header request. */
export type RequestStatus =
    | 'draft'
    | 'dikirim'
    | 'pending'
    | 'disetujui'
    | 'ditolak'
    | 'dikembalikan';

/** Hasil validasi pagu sebelum submit. */
export type PaguCheckResult = {
    /** Lolos (strict) atau diizinkan (loose). */
    ok: boolean;
    /** Blokir keras (422). */
    block: boolean;
    /** Peringatan non-blokir (loose). */
    warning?: string;
    /** Apakah saldo harus direservasi pada submit. */
    shouldReserve: boolean;
};

/** Pesan validasi domain request untuk pengguna. */
export const REQUEST_MSG = {
    NOT_FOUND: 'Data request tidak ditemukan.',
    NOT_AVAILABLE: 'Data request belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    EMBEDDED_INACTIVE: 'Bentuk surat tertanam belum aktif.',
    STATUS_EDIT: 'Request hanya dapat diubah saat berstatus draf atau dikembalikan.',
    STATUS_HAPUS: 'Hanya request berstatus draf, dikembalikan, atau ditolak yang dapat dihapus.',
    STATUS_SUBMIT: 'Hanya request berstatus draf atau dikembalikan yang dapat diajukan.',
    STATUS_MUTATE_CHILD: 'Lampiran, tim, atau undangan vendor hanya dapat diubah saat request masih dapat diedit.',
    JUSTIFIKASI_REQUIRED: 'Justifikasi penunjukan wajib diisi untuk metode penunjukan langsung.',
    LINGKUP_REQUIRED: 'Ruang lingkup wajib diisi sebelum pengajuan.',
    LINGKUP_NAMA_REQUIRED: 'Nama ruang lingkup wajib diisi.',
    LINGKUP_ITEM_REQUIRED: 'Setiap ruang lingkup wajib punya minimal satu rincian kebutuhan.',
    LINGKUP_ITEM_INCOMPLETE: 'Lengkapi nama, satuan, jumlah, dan harga satuan pada setiap rincian kebutuhan.',
    LINGKUP_HARGA_INVALID: 'Harga satuan tidak boleh negatif.',
    HPS_ZERO: 'Total estimasi (HPS) harus lebih besar dari nol. Isi harga satuan pada rincian kebutuhan.',
    METODE_REQUIRED: 'Metode pengadaan yang dipilih tidak ditemukan.',
    HPS_REQUIRED: 'Nilai HPS wajib diisi.',
    HPS_INVALID: 'Nilai HPS harus angka lebih besar atau sama dengan nol.',
    JUDUL_REQUIRED: 'Nama kegiatan wajib diisi.',
    TANGGAL_INVALID: 'Tanggal pengajuan tidak valid.',
    RENCANA_ITEM_REQUIRED: 'Item plan wajib dipilih untuk mode ikatan ketat.',
    RENCANA_ITEM_NOT_FOUND: 'Item plan tidak ditemukan.',
    PAGU_EXCEEDED: 'Nilai HPS melebihi sisa pagu item plan.',
    MULTIPLE_MVP: 'Ikatan multi-item belum didukung penuh; pilih satu item plan.',
    VENDOR_INACTIVE: 'Hanya penyedia berstatus aktif yang dapat diundang.',
    VENDOR_NOT_FOUND: 'Data penyedia tidak ditemukan.',
    CALON_VENDOR_NAMA: 'Nama calon vendor wajib diisi.',
    CALON_VENDOR_TERDAFTAR: 'Pilih vendor yang sudah terdaftar di sistem.',
    DOKUMEN_REQUIRED: 'Jenis dan tautan lampiran wajib diisi.',
    TIM_REQUIRED: 'Daftar anggota tim tidak valid.',
    MATRIX_MISSING:
        'Alur kerja persetujuan request belum dikonfigurasi atau belum dipublikasikan. Hubungi administrator.',
    PRINSIP_REQUIRED: 'Izin prinsip wajib dipilih untuk organisasi ini.',
    ANGGARAN_REQUIRED: 'Persetujuan anggaran wajib dipilih untuk organisasi ini.',
    PRINSIP_NOT_SIGNED: 'Izin prinsip belum ditandatangani atau tidak ditemukan.',
    ANGGARAN_NOT_SIGNED: 'Persetujuan anggaran belum ditandatangani atau tidak ditemukan.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
    LUMPSUM_LINGKUP: 'Kontrak lumpsum hanya memakai satu ruang lingkup.',
    LUMPSUM_ITEM: 'Kontrak lumpsum hanya memakai satu baris kebutuhan.',
    UNIT_NOT_FOUND: 'Unit kerja tidak ditemukan.',
} as const;

/** Tanggal kalender `YYYY-MM-DD` dari Date atau string ISO. */
function ymdFromUnknown(val: unknown): string {
    if (val == null || val === '') {
        return '';
    }
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
        const y = val.getFullYear();
        const m = String(val.getMonth() + 1).padStart(2, '0');
        const d = String(val.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    const m = String(val).trim().match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
}

/** Patch form request dari baris picklist RUP — hanya field yang ada nilainya. */
export function planAutofillPatch(
    opt: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
    if (!opt) {
        return {};
    }
    const patch: Record<string, unknown> = {};
    const text = (v: unknown) => String(v ?? '').trim();
    const nama = text(opt.plan_item_nama);
    if (nama) {
        patch.request_judul = nama;
    }
    const uraian = text(opt.plan_item_uraian);
    if (uraian) {
        patch.request_deskripsi = uraian;
    }
    const jenisId = text(opt.jenis_pengadaan_id);
    if (jenisId) {
        patch.jenis_pengadaan_id = jenisId;
    }
    const metodeId = text(opt.metode_id);
    if (metodeId) {
        patch.metode_id = metodeId;
    }
    const lokasi = text(opt.plan_item_lokasi);
    if (lokasi) {
        patch.request_lokasi = lokasi;
    }
    // Sumber anggaran = teks bebas (selaras plan); bukan klasifikasi CAPEX/OPEX.
    const sumberRup = text(opt.plan_item_sumber_anggaran);
    if (sumberRup) {
        patch.request_sumber_anggaran = sumberRup;
    } else {
        const tipe = text(opt.plan_tipe).toUpperCase();
        const tahun = String(opt.plan_tahun ?? '').trim();
        if (tipe && tahun) {
            patch.request_sumber_anggaran = `${tipe} Tahun ${tahun}`;
        } else if (tipe) {
            patch.request_sumber_anggaran = tipe;
        }
    }
    if (opt.plan_item_pagu != null && String(opt.plan_item_pagu).trim() !== '') {
        const pagu = Number(opt.plan_item_pagu);
        if (Number.isFinite(pagu)) {
            patch.request_pagu = pagu;
        }
    }
    const mulai = ymdFromUnknown(opt.plan_item_tgl_mulai_pelaksanaan);
    const selesai = ymdFromUnknown(opt.plan_item_tgl_selesai);
    if (mulai && selesai) {
        patch.request_target_pelaksanaan = `${mulai} s.d. ${selesai}`;
    } else if (mulai) {
        patch.request_target_pelaksanaan = mulai;
    }
    return patch;
}

/** Label opsi Select paket RUP: nama (kode) · tahun · saldo. */
export function formatPlanItemPicklistLabel(
    row: Record<string, unknown>,
    formatMoney: (n: number) => string,
): string {
    const nama = String(row.plan_item_nama ?? '').trim() || 'Paket RUP';
    const kode = String(row.plan_item_kode ?? '').trim();
    const tahunRaw = row.plan_tahun;
    const tahun =
        tahunRaw == null || String(tahunRaw).trim() === '' ? '' : String(tahunRaw);
    const head = kode ? `${nama} (${kode})` : nama;
    const tahunBit = tahun ? ` · ${tahun}` : '';
    const saldo = Number(row.plan_item_saldo);
    const saldoBit = Number.isFinite(saldo) ? ` · saldo ${formatMoney(saldo)}` : '';
    return `${head}${tahunBit}${saldoBit}`;
}

/** Qty dan harga satuan rincian → number atau null (bukan string InputNumber). */
export function normalizeLingkupItemNumbers(item: {
    request_lingkup_item_qty?: unknown;
    request_lingkup_item_harga_satuan?: unknown;
}): { request_lingkup_item_qty: number | null; request_lingkup_item_harga_satuan: number | null } {
    /** Kosong → null; selain itu Number bila hingga. */
    function toNum(v: unknown): number | null {
        if (v === null || v === undefined || String(v).trim() === '') {
            return null;
        }
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    }
    return {
        request_lingkup_item_qty: toNum(item.request_lingkup_item_qty),
        request_lingkup_item_harga_satuan: toNum(item.request_lingkup_item_harga_satuan),
    };
}

/** Nilai plan_binding yang diizinkan. */
export const PLAN_BINDINGS = ['strict', 'loose', 'multiple'] as const;

/** Status yang boleh diedit header/detail/anak. */
export const USULAN_EDITABLE_STATUS: readonly RequestStatus[] = ['draft', 'dikembalikan'];

/** Status yang boleh diajukan ulang/submit. */
export const USULAN_SUBMITTABLE_STATUS: readonly RequestStatus[] = ['draft', 'dikembalikan'];

/** Default plan_binding bila kunci absen. */
export const DEFAULT_PLAN_BINDING: PlanBinding = 'loose';

/** Gate MVP: hanya standalone_form; embedded → 422. */
export function assertStandaloneRequestForm(flags: EprocFlags): void {
    if (flags.request_form === 'embedded_in_letter') {
        throw errValidate(REQUEST_MSG.EMBEDDED_INACTIVE);
    }
    if (flags.request_form !== 'standalone_form') {
        throw errValidate(REQUEST_MSG.EMBEDDED_INACTIVE);
    }
}

/** Wajibkan FK prinsip/anggaran bila flag tenant aktif. */
export function assertPrakondisiRefs(
    flags: EprocFlags,
    prinsipId: string | null,
    anggaranId: string | null,
): void {
    if (flags.prinsip_enabled && !prinsipId) {
        throw errValidate(REQUEST_MSG.PRINSIP_REQUIRED);
    }
    if (flags.anggaran_enabled && !anggaranId) {
        throw errValidate(REQUEST_MSG.ANGGARAN_REQUIRED);
    }
}

/** Pastikan baris prinsip/anggaran ada dan berstatus ditandatangani bila wajib/terisi. */
export async function verifyPrakondisiSigned(
    knex: Knex,
    tenantId: string,
    flags: EprocFlags,
    prinsipId: string | null,
    anggaranId: string | null,
): Promise<void> {
    const needPrinsip = flags.prinsip_enabled || Boolean(prinsipId);
    const needAnggaran = flags.anggaran_enabled || Boolean(anggaranId);

    if (needPrinsip) {
        if (!prinsipId) {
            throw errValidate(REQUEST_MSG.PRINSIP_REQUIRED);
        }
        if (await knex.schema.hasTable('prinsip')) {
            const row = await knex('prinsip')
                .where({ prinsip_id: prinsipId, instansi_id: tenantId })
                .first();
            if (!row || String((row as { prinsip_status?: string }).prinsip_status) !== 'ditandatangani') {
                throw errValidate(REQUEST_MSG.PRINSIP_NOT_SIGNED);
            }
        }
    }

    if (needAnggaran) {
        if (!anggaranId) {
            throw errValidate(REQUEST_MSG.ANGGARAN_REQUIRED);
        }
        if (await knex.schema.hasTable('anggaran')) {
            const row = await knex('anggaran')
                .where({ anggaran_id: anggaranId, instansi_id: tenantId })
                .first();
            if (!row || String((row as { anggaran_status?: string }).anggaran_status) !== 'ditandatangani') {
                throw errValidate(REQUEST_MSG.ANGGARAN_NOT_SIGNED);
            }
        }
    }
}

/** Pastikan status boleh diedit. */
export function assertEditableStatus(
    status: unknown,
    message: string = REQUEST_MSG.STATUS_EDIT,
): void {
    const s = String(status ?? '') as RequestStatus;
    if (!(USULAN_EDITABLE_STATUS as readonly string[]).includes(s)) {
        throw errValidate(message);
    }
}

/** Heuristik metode penunjukan dari kode metode. */
export function isMetodePenunjukan(metodeKode: unknown): boolean {
    const kode = String(metodeKode ?? '').trim().toLowerCase();
    if (kode === '') {
        return false;
    }
    return kode.includes('penunjukan');
}

/** Justifikasi wajib bila metode penunjukan. */
export function assertJustifikasiIfPenunjukan(metodeKode: unknown, justifikasi: unknown): void {
    if (!isMetodePenunjukan(metodeKode)) {
        return;
    }
    const text = String(justifikasi ?? '').trim();
    if (text === '') {
        throw errValidate(REQUEST_MSG.JUSTIFIKASI_REQUIRED);
    }
}

/** Parse plan_binding dari object ekstensi / JSON mentah. */
export function parsePlanBinding(raw: unknown): PlanBinding {
    let obj: unknown = raw;
    if (typeof raw === 'string') {
        try {
            obj = JSON.parse(raw) as unknown;
        } catch {
            return DEFAULT_PLAN_BINDING;
        }
    }
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
        return DEFAULT_PLAN_BINDING;
    }
    const value = (obj as Record<string, unknown>).plan_binding;
    if (typeof value === 'string' && (PLAN_BINDINGS as readonly string[]).includes(value)) {
        return value as PlanBinding;
    }
    return DEFAULT_PLAN_BINDING;
}

/** Muat plan_binding dari tenant_config (ekstensi); default loose. */
export async function loadPlanBinding(knex: Knex, tenantId: string): Promise<PlanBinding> {
    const id = String(tenantId ?? '').trim();
    if (id === '') {
        return DEFAULT_PLAN_BINDING;
    }
    try {
        const row = await knex('tenant_config').where({ instansi_id: id }).first();
        if (!row) {
            return DEFAULT_PLAN_BINDING;
        }
        const ext = extractExtensions((row as { tenant_config_json?: unknown }).tenant_config_json);
        return parsePlanBinding({ ...ext, plan_binding: ext.plan_binding });
    } catch {
        return DEFAULT_PLAN_BINDING;
    }
}

/** Ambang HPS untuk sisip anggota kepatuhan otomatis; null = off. */
export function parseTimOtomatisAmbang(raw: unknown): number | null {
    let obj: unknown = raw;
    if (typeof raw === 'string') {
        try {
            obj = JSON.parse(raw) as unknown;
        } catch {
            return null;
        }
    }
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
        return null;
    }
    const value = (obj as Record<string, unknown>).request_hps_tim_otomatis;
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        return null;
    }
    return n;
}

/** Muat ambang tim otomatis dari tenant_config. */
export async function loadTimOtomatisAmbang(knex: Knex, tenantId: string): Promise<number | null> {
    const id = String(tenantId ?? '').trim();
    if (id === '') {
        return null;
    }
    try {
        const row = await knex('tenant_config').where({ instansi_id: id }).first();
        if (!row) {
            return null;
        }
        const ext = extractExtensions((row as { tenant_config_json?: unknown }).tenant_config_json);
        return parseTimOtomatisAmbang(ext);
    } catch {
        return null;
    }
}

/**
 * Validasi ikatan pagu saat submit.
 * - plan_type=none → skip
 * - strict: wajib item + HPS ≤ saldo; reserve
 * - loose: izinkan tanpa item / HPS > saldo (peringatan); reserve hanya bila item + HPS ≤ saldo
 * - multiple (MVP): sama strict terhadap satu item (atau pesan multi belum penuh bila payload multi)
 */
export function validatePaguBinding(opts: {
    planType: string;
    planBinding: PlanBinding;
    hps: number;
    planItemId: string | null;
    saldo: number | null;
    /** Payload multi-item (MVP: tolak bila >1). */
    multipleItemIds?: string[];
}): PaguCheckResult {
    const planType = String(opts.planType ?? '').trim().toLowerCase();
    if (planType === 'none' || planType === '') {
        return { ok: true, block: false, shouldReserve: false };
    }

    const binding = opts.planBinding;
    const multi = (opts.multipleItemIds ?? []).map((x) => String(x ?? '').trim()).filter(Boolean);
    if (binding === 'multiple' && multi.length > 1) {
        return {
            ok: false,
            block: true,
            shouldReserve: false,
            warning: REQUEST_MSG.MULTIPLE_MVP,
        };
    }

    // MVP multiple: perlakukan seperti strict terhadap satu item
    const effective: PlanBinding = binding === 'multiple' ? 'strict' : binding;
    const itemId = opts.planItemId ? String(opts.planItemId).trim() : '';
    const saldo = opts.saldo === null || opts.saldo === undefined ? null : Number(opts.saldo);
    const hps = Number(opts.hps);

    if (effective === 'strict') {
        if (itemId === '') {
            return { ok: false, block: true, shouldReserve: false, warning: REQUEST_MSG.RENCANA_ITEM_REQUIRED };
        }
        if (saldo === null || !Number.isFinite(saldo)) {
            return { ok: false, block: true, shouldReserve: false, warning: REQUEST_MSG.RENCANA_ITEM_NOT_FOUND };
        }
        if (hps > saldo) {
            return { ok: false, block: true, shouldReserve: false, warning: REQUEST_MSG.PAGU_EXCEEDED };
        }
        return { ok: true, block: false, shouldReserve: true };
    }

    // loose
    if (itemId === '') {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: 'Item plan belum dipilih (mode longgar).',
        };
    }
    if (saldo === null || !Number.isFinite(saldo)) {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: 'Item plan tidak ditemukan; pengajuan dilanjutkan tanpa reservasi pagu.',
        };
    }
    if (hps > saldo) {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: REQUEST_MSG.PAGU_EXCEEDED,
        };
    }
    return { ok: true, block: false, shouldReserve: true };
}

/** Hitung saldo setelah reservasi HPS. */
export function computeSaldoAfterReserve(saldo: number, hps: number): number {
    return Number(saldo) - Number(hps);
}

/** Hitung saldo setelah melepas reservasi. */
export function computeSaldoAfterRelease(saldo: number, hps: number): number {
    return Number(saldo) + Number(hps);
}

/** Map status instance approval → status request. */
export function mapInstanceStatusToRequest(instanceStatus: string): RequestStatus | null {
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui') {
        return 'disetujui';
    }
    if (s === 'ditolak') {
        return 'ditolak';
    }
    if (s === 'dikembalikan') {
        return 'dikembalikan';
    }
    return null;
}

/** Ubah error WME / sisa pesan matrix lama menjadi pesan user-facing request. */
export function mapApprovalMatrixError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (
        msg.includes('matrix approval tidak ditemukan') ||
        msg.includes('level approval tidak ditemukan') ||
        msg.includes('belum dikonfigurasi') ||
        msg.includes('belum dipublikasikan')
    ) {
        throw errValidate(REQUEST_MSG.MATRIX_MISSING);
    }
    if (msg.startsWith('ERR_VALIDATE_422:')) {
        const detail = msg.replace(/^ERR_VALIDATE_422:\s*/i, '').trim();
        throw errValidate(detail || REQUEST_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Pola UUID PostgreSQL (128-bit hex); tidak memakai cek variant RFC agar seed domain tetap valid. */
export const PG_UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = REQUEST_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib (format 8-4-4-4-12). */
export function requireUuid(value: unknown, message: string = REQUEST_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    if (!PG_UUID_RE.test(text)) {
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

/** Tanggal opsional `YYYY-MM-DD` (kosong → null). */
export function parseOptionalDate(value: unknown): string | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const text = String(value).trim();
    const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
        throw errValidate(REQUEST_MSG.TANGGAL_INVALID);
    }
    const ymd = match[1];
    const [y, m, d] = ymd.split('-').map(Number);
    const probe = new Date(Date.UTC(y, m - 1, d));
    if (
        probe.getUTCFullYear() !== y
        || probe.getUTCMonth() !== m - 1
        || probe.getUTCDate() !== d
    ) {
        throw errValidate(REQUEST_MSG.TANGGAL_INVALID);
    }
    return ymd;
}

/** HPS numerik > 0 wajib (submit; dihitung dari rincian). */
export function requireHps(value: unknown): number {
    if (value === null || value === undefined || String(value).trim() === '') {
        throw errValidate(REQUEST_MSG.HPS_REQUIRED);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(REQUEST_MSG.HPS_INVALID);
    }
    if (n <= 0) {
        throw errValidate(REQUEST_MSG.HPS_ZERO);
    }
    return n;
}

/** HPS opsional (null bila kosong). */
export function parseOptionalHps(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(REQUEST_MSG.HPS_INVALID);
    }
    return n;
}

/** Baris rincian kebutuhan untuk validasi submit. */
export type LingkupItemRow = {
    request_lingkup_item_nama?: unknown;
    request_lingkup_item_qty?: unknown;
    request_lingkup_item_satuan?: unknown;
    request_lingkup_item_harga_satuan?: unknown;
    request_lingkup_item_subtotal?: unknown;
};

/** Ruang lingkup + item untuk validasi submit. */
export type LingkupRow = {
    request_lingkup_nama?: unknown;
    items?: LingkupItemRow[] | unknown;
};

/** Bulatkan uang ke 2 desimal. */
export function roundMoney2(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Subtotal baris: qty × harga satuan; 0 bila salah satu bukan angka. */
export function computeItemSubtotal(qty: unknown, hargaSatuan: unknown): number {
    const q = Number(qty);
    const h = Number(hargaSatuan);
    if (!Number.isFinite(q) || !Number.isFinite(h)) {
        return 0;
    }
    return roundMoney2(q * h);
}

/** Jumlah HPS dari subtotal tersimpan. */
export function sumLingkupHps(
    items: Array<{ request_lingkup_item_subtotal?: unknown }>,
): number {
    let sum = 0;
    for (const it of items) {
        const n = Number(it.request_lingkup_item_subtotal);
        if (Number.isFinite(n)) {
            sum += n;
        }
    }
    return roundMoney2(sum);
}

/** Validasi kelengkapan lingkup + rincian saat submit. */
export function assertLingkupForSubmit(
    lingkup: unknown,
    opts?: { jenisKontrak?: unknown },
): LingkupRow[] {
    if (!Array.isArray(lingkup) || lingkup.length === 0) {
        throw errValidate(REQUEST_MSG.LINGKUP_REQUIRED);
    }
    const lumpsum = isJenisKontrakLumpsum(opts?.jenisKontrak);
    if (lumpsum && lingkup.length !== 1) {
        throw errValidate(REQUEST_MSG.LUMPSUM_LINGKUP);
    }
    const rows: LingkupRow[] = [];
    const allItems: Array<{ request_lingkup_item_subtotal: number }> = [];
    for (const raw of lingkup) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
            throw errValidate(REQUEST_MSG.LINGKUP_REQUIRED);
        }
        const row = raw as LingkupRow;
        const nama = String(row.request_lingkup_nama ?? '').trim();
        if (nama === '') {
            throw errValidate(REQUEST_MSG.LINGKUP_NAMA_REQUIRED);
        }
        const itemsRaw = row.items;
        if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
            throw errValidate(REQUEST_MSG.LINGKUP_ITEM_REQUIRED);
        }
        if (lumpsum && itemsRaw.length !== 1) {
            throw errValidate(REQUEST_MSG.LUMPSUM_ITEM);
        }
        const items: LingkupItemRow[] = [];
        for (const itRaw of itemsRaw) {
            if (itRaw === null || typeof itRaw !== 'object' || Array.isArray(itRaw)) {
                throw errValidate(REQUEST_MSG.LINGKUP_ITEM_INCOMPLETE);
            }
            const it = itRaw as LingkupItemRow;
            const itemNama = String(it.request_lingkup_item_nama ?? '').trim();
            const satuan = String(it.request_lingkup_item_satuan ?? '').trim();
            const qty = Number(it.request_lingkup_item_qty);
            const hargaRaw = it.request_lingkup_item_harga_satuan;
            const hargaEmpty =
                hargaRaw === null || hargaRaw === undefined || String(hargaRaw).trim() === '';
            // Sebutkan field yang kurang agar tidak bertentangan dengan kelengkapan UI.
            const missingItem: string[] = [];
            if (itemNama === '') missingItem.push('nama');
            if (satuan === '') missingItem.push('satuan');
            if (!Number.isFinite(qty) || qty <= 0) missingItem.push('jumlah');
            if (hargaEmpty) missingItem.push('harga satuan');
            if (missingItem.length > 0) {
                throw errValidate(
                    `Lengkapi isian yang wajib pada rincian kebutuhan: ${missingItem.join(', ')}.`,
                );
            }
            const harga = Number(hargaRaw);
            if (!Number.isFinite(harga) || harga < 0) {
                throw errValidate(REQUEST_MSG.LINGKUP_HARGA_INVALID);
            }
            const subtotal = computeItemSubtotal(qty, harga);
            items.push(it);
            allItems.push({ request_lingkup_item_subtotal: subtotal });
        }
        rows.push({ request_lingkup_nama: nama, items });
    }
    const hps = sumLingkupHps(allItems);
    if (hps <= 0) {
        throw errValidate(REQUEST_MSG.HPS_ZERO);
    }
    return rows;
}

/** True bila jenis kontrak lumsum (kode master `lumsum` atau legacy `Lumpsum`). */
export function isJenisKontrakLumpsum(value: unknown): boolean {
    const s = String(value ?? '').trim().toLowerCase();
    return s === 'lumsum' || s === 'lumpsum';
}

/** Lumpsum: sisakan lingkup pertama dan baris pertama saja. */
export function clampLingkupListForJenisKontrak(
    lingkup: unknown,
    jenisKontrak: unknown,
): unknown[] {
    const list = Array.isArray(lingkup) ? [...lingkup] : [];
    if (!isJenisKontrakLumpsum(jenisKontrak) || list.length === 0) {
        return list;
    }
    const first = list[0];
    if (first === null || typeof first !== 'object' || Array.isArray(first)) {
        return list.slice(0, 1);
    }
    const row = first as Record<string, unknown>;
    const items = Array.isArray(row.items) ? row.items.slice(0, 1) : [];
    return [{ ...row, items }];
}

/** Unique / CHECK Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}

/** Unique violation Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}

/** Status request yang boleh dihapus. */
export const REQUEST_DELETABLE_STATUS: readonly RequestStatus[] = ['draft', 'dikembalikan', 'ditolak'];

/** Pastikan status request boleh dihapus. */
export function assertRequestDeletable(status: unknown): void {
    const s = String(status ?? '');
    if (!(REQUEST_DELETABLE_STATUS as readonly string[]).includes(s)) {
        throw errValidate(REQUEST_MSG.STATUS_HAPUS);
    }
}

/** Nomor request: PR-{tahun}-{urut 4 digit}, mis. PR-2026-0018. */
export function formatRequestKode(tahun: number, urut: number): string {
    return `PR-${tahun}-${String(urut).padStart(4, '0')}`;
}

/** Kolom urut daftar request yang diizinkan (kunci dari UI → kolom SQL). */
export const REQUEST_SORT_COLUMNS = {
    nomor: 'r.request_nomor',
    judul: 'r.request_judul',
    unit: 'org.organisasi_nama',
    jenis: 'jp.jenis_pengadaan_nama',
    tanggal: 'r.request_tanggal',
    hps: 'r.request_hps',
    status: 'r.request_status',
} as const;

/** Urutan daftar request: kunci whitelist + arah; tidak dikenal → null (pakai urutan default). */
export function resolveRequestSort(
    field: unknown,
    order: unknown,
    joins: { hasJenis: boolean; hasUnit: boolean },
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(REQUEST_SORT_COLUMNS, key)) {
        return null;
    }
    if (key === 'jenis' && !joins.hasJenis) {
        return null;
    }
    if (key === 'unit' && !joins.hasUnit) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: REQUEST_SORT_COLUMNS[key as keyof typeof REQUEST_SORT_COLUMNS], dir };
}
