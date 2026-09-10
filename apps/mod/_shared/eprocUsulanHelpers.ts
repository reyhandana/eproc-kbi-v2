import type { Knex } from 'knex';
import {
    extractExtensions,
    type EprocFlags,
} from './eprocFlags.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Mode ikatan pagu (dibaca dari ekstensi tenant_config). */
export type PlanBinding = 'strict' | 'loose' | 'multiple';

/** Status header usulan. */
export type UsulanStatus =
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

/** Pesan validasi domain usulan untuk pengguna. */
export const USULAN_MSG = {
    NOT_FOUND: 'Data usulan tidak ditemukan.',
    NOT_AVAILABLE: 'Data usulan belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    EMBEDDED_INACTIVE: 'Bentuk surat tertanam belum aktif.',
    STATUS_EDIT: 'Usulan hanya dapat diubah saat berstatus draf atau dikembalikan.',
    STATUS_SUBMIT: 'Hanya usulan berstatus draf atau dikembalikan yang dapat diajukan.',
    STATUS_MUTATE_CHILD: 'Lampiran, tim, atau undangan vendor hanya dapat diubah saat usulan masih dapat diedit.',
    JUSTIFIKASI_REQUIRED: 'Justifikasi penunjukan wajib diisi untuk metode penunjukan langsung.',
    LINGKUP_REQUIRED: 'Ruang lingkup wajib diisi sebelum pengajuan.',
    LINGKUP_NAMA_REQUIRED: 'Nama ruang lingkup wajib diisi.',
    LINGKUP_ITEM_REQUIRED: 'Setiap ruang lingkup wajib punya minimal satu rincian kebutuhan.',
    LINGKUP_ITEM_INCOMPLETE: 'Lengkapi nama, satuan, dan kuantitas rincian.',
    LINGKUP_HARGA_INVALID: 'Harga satuan tidak boleh negatif.',
    HPS_ZERO: 'Total HPS harus lebih besar dari nol.',
    METODE_REQUIRED: 'Metode pengadaan yang dipilih tidak ditemukan.',
    HPS_REQUIRED: 'Nilai HPS wajib diisi.',
    HPS_INVALID: 'Nilai HPS harus angka lebih besar atau sama dengan nol.',
    JUDUL_REQUIRED: 'Nama kegiatan wajib diisi.',
    TANGGAL_INVALID: 'Tanggal pengajuan tidak valid.',
    RENCANA_ITEM_REQUIRED: 'Item rencana wajib dipilih untuk mode ikatan ketat.',
    RENCANA_ITEM_NOT_FOUND: 'Item rencana tidak ditemukan.',
    PAGU_EXCEEDED: 'Nilai HPS melebihi sisa pagu item rencana.',
    MULTIPLE_MVP: 'Ikatan multi-item belum didukung penuh; pilih satu item rencana.',
    VENDOR_INACTIVE: 'Hanya penyedia berstatus aktif yang dapat diundang.',
    VENDOR_NOT_FOUND: 'Data penyedia tidak ditemukan.',
    DOKUMEN_REQUIRED: 'Jenis dan tautan lampiran wajib diisi.',
    TIM_REQUIRED: 'Daftar anggota tim tidak valid.',
    MATRIX_MISSING: 'Matrix approval usulan belum dikonfigurasi. Hubungi administrator.',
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

/** Patch form usulan dari baris picklist RUP — hanya field yang ada nilainya. */
export function rencanaAutofillPatch(
    opt: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
    if (!opt) {
        return {};
    }
    const patch: Record<string, unknown> = {};
    const text = (v: unknown) => String(v ?? '').trim();
    const nama = text(opt.rencana_item_nama);
    if (nama) {
        patch.usulan_judul = nama;
    }
    const uraian = text(opt.rencana_item_uraian);
    if (uraian) {
        patch.usulan_deskripsi = uraian;
    }
    const jenisId = text(opt.jenis_pengadaan_id);
    if (jenisId) {
        patch.jenis_pengadaan_id = jenisId;
    }
    const metodeId = text(opt.metode_id);
    if (metodeId) {
        patch.metode_id = metodeId;
    }
    const lokasi = text(opt.rencana_item_lokasi);
    if (lokasi) {
        patch.usulan_lokasi = lokasi;
    }
    const sumberRup = text(opt.rencana_item_sumber_anggaran);
    if (sumberRup) {
        patch.usulan_sumber_anggaran = sumberRup;
    } else {
        const tipe = text(opt.rencana_tipe).toUpperCase();
        const tahun = String(opt.rencana_tahun ?? '').trim();
        if (tipe && tahun) {
            patch.usulan_sumber_anggaran = `${tipe} Tahun ${tahun}`;
        } else if (tipe) {
            patch.usulan_sumber_anggaran = tipe;
        }
    }
    const kode = text(opt.rencana_item_kode_anggaran);
    if (kode) {
        patch.usulan_kode_anggaran = kode;
    }
    if (opt.rencana_item_pagu != null && String(opt.rencana_item_pagu).trim() !== '') {
        const pagu = Number(opt.rencana_item_pagu);
        if (Number.isFinite(pagu)) {
            patch.usulan_pagu = pagu;
        }
    }
    const kontrak = text(opt.rencana_item_jenis_kontrak);
    if (kontrak) {
        patch.usulan_jenis_kontrak = kontrak;
    }
    const pic = text(opt.rencana_item_pic);
    if (pic) {
        patch.usulan_pic = pic;
    }
    const mulai = ymdFromUnknown(opt.rencana_item_tgl_mulai_pelaksanaan);
    const selesai = ymdFromUnknown(opt.rencana_item_tgl_selesai);
    if (mulai && selesai) {
        patch.usulan_target_pelaksanaan = `${mulai} s.d. ${selesai}`;
    } else if (mulai) {
        patch.usulan_target_pelaksanaan = mulai;
    }
    return patch;
}

/** Nilai plan_binding yang diizinkan. */
export const PLAN_BINDINGS = ['strict', 'loose', 'multiple'] as const;

/** Status yang boleh diedit header/detail/anak. */
export const USULAN_EDITABLE_STATUS: readonly UsulanStatus[] = ['draft', 'dikembalikan'];

/** Status yang boleh diajukan ulang/submit. */
export const USULAN_SUBMITTABLE_STATUS: readonly UsulanStatus[] = ['draft', 'dikembalikan'];

/** Default plan_binding bila kunci absen. */
export const DEFAULT_PLAN_BINDING: PlanBinding = 'loose';

/** Gate MVP: hanya standalone_form; embedded → 422. */
export function assertStandaloneRequestForm(flags: EprocFlags): void {
    if (flags.request_form === 'embedded_in_letter') {
        throw errValidate(USULAN_MSG.EMBEDDED_INACTIVE);
    }
    if (flags.request_form !== 'standalone_form') {
        throw errValidate(USULAN_MSG.EMBEDDED_INACTIVE);
    }
}

/** Wajibkan FK prinsip/anggaran bila flag tenant aktif. */
export function assertPrakondisiRefs(
    flags: EprocFlags,
    prinsipId: string | null,
    anggaranId: string | null,
): void {
    if (flags.prinsip_enabled && !prinsipId) {
        throw errValidate(USULAN_MSG.PRINSIP_REQUIRED);
    }
    if (flags.anggaran_enabled && !anggaranId) {
        throw errValidate(USULAN_MSG.ANGGARAN_REQUIRED);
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
            throw errValidate(USULAN_MSG.PRINSIP_REQUIRED);
        }
        if (await knex.schema.hasTable('prinsip')) {
            const row = await knex('prinsip')
                .where({ prinsip_id: prinsipId, tenant_id: tenantId })
                .first();
            if (!row || String((row as { prinsip_status?: string }).prinsip_status) !== 'ditandatangani') {
                throw errValidate(USULAN_MSG.PRINSIP_NOT_SIGNED);
            }
        }
    }

    if (needAnggaran) {
        if (!anggaranId) {
            throw errValidate(USULAN_MSG.ANGGARAN_REQUIRED);
        }
        if (await knex.schema.hasTable('anggaran')) {
            const row = await knex('anggaran')
                .where({ anggaran_id: anggaranId, tenant_id: tenantId })
                .first();
            if (!row || String((row as { anggaran_status?: string }).anggaran_status) !== 'ditandatangani') {
                throw errValidate(USULAN_MSG.ANGGARAN_NOT_SIGNED);
            }
        }
    }
}

/** Pastikan status boleh diedit. */
export function assertEditableStatus(
    status: unknown,
    message: string = USULAN_MSG.STATUS_EDIT,
): void {
    const s = String(status ?? '') as UsulanStatus;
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
        throw errValidate(USULAN_MSG.JUSTIFIKASI_REQUIRED);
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
        const row = await knex('tenant_config').where({ tenant_id: id }).first();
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
    const value = (obj as Record<string, unknown>).usulan_hps_tim_otomatis;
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
        const row = await knex('tenant_config').where({ tenant_id: id }).first();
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
    rencanaItemId: string | null;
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
            warning: USULAN_MSG.MULTIPLE_MVP,
        };
    }

    // MVP multiple: perlakukan seperti strict terhadap satu item
    const effective: PlanBinding = binding === 'multiple' ? 'strict' : binding;
    const itemId = opts.rencanaItemId ? String(opts.rencanaItemId).trim() : '';
    const saldo = opts.saldo === null || opts.saldo === undefined ? null : Number(opts.saldo);
    const hps = Number(opts.hps);

    if (effective === 'strict') {
        if (itemId === '') {
            return { ok: false, block: true, shouldReserve: false, warning: USULAN_MSG.RENCANA_ITEM_REQUIRED };
        }
        if (saldo === null || !Number.isFinite(saldo)) {
            return { ok: false, block: true, shouldReserve: false, warning: USULAN_MSG.RENCANA_ITEM_NOT_FOUND };
        }
        if (hps > saldo) {
            return { ok: false, block: true, shouldReserve: false, warning: USULAN_MSG.PAGU_EXCEEDED };
        }
        return { ok: true, block: false, shouldReserve: true };
    }

    // loose
    if (itemId === '') {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: 'Item rencana belum dipilih (mode longgar).',
        };
    }
    if (saldo === null || !Number.isFinite(saldo)) {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: 'Item rencana tidak ditemukan; pengajuan dilanjutkan tanpa reservasi pagu.',
        };
    }
    if (hps > saldo) {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: USULAN_MSG.PAGU_EXCEEDED,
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

/** Map status instance approval → status usulan. */
export function mapInstanceStatusToUsulan(instanceStatus: string): UsulanStatus | null {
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

/** Ubah error approval matrix menjadi pesan user-facing usulan. */
export function mapApprovalMatrixError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (
        msg.includes('matrix approval tidak ditemukan') ||
        msg.includes('level approval tidak ditemukan')
    ) {
        throw errValidate(USULAN_MSG.MATRIX_MISSING);
    }
    if (msg.startsWith('ERR_VALIDATE_422:')) {
        const detail = msg.replace(/^ERR_VALIDATE_422:\s*/i, '').trim();
        throw errValidate(detail || USULAN_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = USULAN_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = USULAN_MSG.REQUIRED_FIELD): string {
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

/** Tanggal opsional `YYYY-MM-DD` (kosong → null). */
export function parseOptionalDate(value: unknown): string | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const text = String(value).trim();
    const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
        throw errValidate(USULAN_MSG.TANGGAL_INVALID);
    }
    const ymd = match[1];
    const [y, m, d] = ymd.split('-').map(Number);
    const probe = new Date(Date.UTC(y, m - 1, d));
    if (
        probe.getUTCFullYear() !== y
        || probe.getUTCMonth() !== m - 1
        || probe.getUTCDate() !== d
    ) {
        throw errValidate(USULAN_MSG.TANGGAL_INVALID);
    }
    return ymd;
}

/** HPS numerik > 0 wajib (submit; dihitung dari rincian). */
export function requireHps(value: unknown): number {
    if (value === null || value === undefined || String(value).trim() === '') {
        throw errValidate(USULAN_MSG.HPS_REQUIRED);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(USULAN_MSG.HPS_INVALID);
    }
    if (n <= 0) {
        throw errValidate(USULAN_MSG.HPS_ZERO);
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
        throw errValidate(USULAN_MSG.HPS_INVALID);
    }
    return n;
}

/** Baris rincian kebutuhan untuk validasi submit. */
export type LingkupItemRow = {
    usulan_lingkup_item_nama?: unknown;
    usulan_lingkup_item_qty?: unknown;
    usulan_lingkup_item_satuan?: unknown;
    usulan_lingkup_item_harga_satuan?: unknown;
    usulan_lingkup_item_subtotal?: unknown;
};

/** Ruang lingkup + item untuk validasi submit. */
export type LingkupRow = {
    usulan_lingkup_nama?: unknown;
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
    items: Array<{ usulan_lingkup_item_subtotal?: unknown }>,
): number {
    let sum = 0;
    for (const it of items) {
        const n = Number(it.usulan_lingkup_item_subtotal);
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
        throw errValidate(USULAN_MSG.LINGKUP_REQUIRED);
    }
    const lumpsum = isJenisKontrakLumpsum(opts?.jenisKontrak);
    if (lumpsum && lingkup.length !== 1) {
        throw errValidate(USULAN_MSG.LUMPSUM_LINGKUP);
    }
    const rows: LingkupRow[] = [];
    const allItems: Array<{ usulan_lingkup_item_subtotal: number }> = [];
    for (const raw of lingkup) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
            throw errValidate(USULAN_MSG.LINGKUP_REQUIRED);
        }
        const row = raw as LingkupRow;
        const nama = String(row.usulan_lingkup_nama ?? '').trim();
        if (nama === '') {
            throw errValidate(USULAN_MSG.LINGKUP_NAMA_REQUIRED);
        }
        const itemsRaw = row.items;
        if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
            throw errValidate(USULAN_MSG.LINGKUP_ITEM_REQUIRED);
        }
        if (lumpsum && itemsRaw.length !== 1) {
            throw errValidate(USULAN_MSG.LUMPSUM_ITEM);
        }
        const items: LingkupItemRow[] = [];
        for (const itRaw of itemsRaw) {
            if (itRaw === null || typeof itRaw !== 'object' || Array.isArray(itRaw)) {
                throw errValidate(USULAN_MSG.LINGKUP_ITEM_INCOMPLETE);
            }
            const it = itRaw as LingkupItemRow;
            const itemNama = String(it.usulan_lingkup_item_nama ?? '').trim();
            const satuan = String(it.usulan_lingkup_item_satuan ?? '').trim();
            const qty = Number(it.usulan_lingkup_item_qty);
            const hargaRaw = it.usulan_lingkup_item_harga_satuan;
            const hargaEmpty =
                hargaRaw === null || hargaRaw === undefined || String(hargaRaw).trim() === '';
            if (itemNama === '' || satuan === '' || !Number.isFinite(qty) || qty <= 0 || hargaEmpty) {
                throw errValidate(USULAN_MSG.LINGKUP_ITEM_INCOMPLETE);
            }
            const harga = Number(hargaRaw);
            if (!Number.isFinite(harga) || harga < 0) {
                throw errValidate(USULAN_MSG.LINGKUP_HARGA_INVALID);
            }
            const subtotal = computeItemSubtotal(qty, harga);
            items.push(it);
            allItems.push({ usulan_lingkup_item_subtotal: subtotal });
        }
        rows.push({ usulan_lingkup_nama: nama, items });
    }
    const hps = sumLingkupHps(allItems);
    if (hps <= 0) {
        throw errValidate(USULAN_MSG.HPS_ZERO);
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
