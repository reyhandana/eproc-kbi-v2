import { MASTER_DATA_MSG, parseBoolean, parseOptionalUuid, requireText } from '../_shared/eprocMdHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Tipe langkah alur yang diizinkan DDL. */
export const ALUR_STEP = ['Level', 'All Level', 'Organisasi', 'Jabatan', 'Pilihan'] as const;

/** Aksi setelah langkah selesai. */
export const ALUR_AKSI = ['next', 'finish', 'loop'] as const;

/** Pesan validasi modul alur untuk pengguna. */
export const ALUR_MSG = {
    NAMA_REQUIRED: 'Nama alur wajib diisi.',
    ALUR_REQUIRED: 'Alur belum dipilih.',
    LEVEL_REQUIRED: 'Langkah belum dipilih.',
    DESKRIPSI_MIN: 'Deskripsi tugas minimal 3 karakter.',
    STEP_INVALID: 'Tipe langkah tidak valid.',
    AKSI_INVALID: 'Aksi langkah tidak valid.',
    REF_LEVEL: 'Pilih level penerima untuk langkah ini.',
    REF_ORGANISASI: 'Pilih unit organisasi penerima untuk langkah ini.',
    REF_JABATAN: 'Pilih jabatan penerima untuk langkah ini.',
    REF_PILIHAN: 'Isi kode pilihan pengguna untuk langkah ini.',
    URUTAN_INVALID: 'Daftar urutan langkah tidak sesuai dengan alur ini.',
    FLAG_INVALID: 'Flag alur tidak valid.',
    DEFAULT_TANPA_PAKAI: 'Jenis dokumen bawaan harus juga dipilih sebagai pemakai alur.',
    FLAG_KOSONG_JENIS_DOKUMEN: 'Isi minimal satu flag alur sebelum memilih jenis dokumen.',
    NILAI_INVALID: 'Nilai minimum dan maksimum harus berupa angka nol atau lebih.',
    NILAI_MIN_MAX: 'Nilai minimum harus lebih kecil dari nilai maksimum.',
    NILAI_TUMPANG_TINDIH:
        'Rentang nilai bertabrakan dengan alur lain yang memakai flag dan instansi yang sama. Ubah rentang salah satu alur.',
} as const;

/** Payload langkah yang sudah dinormalisasi (referensi tak relevan di-NULL-kan). */
export type LevelPayload = {
    alur_level_deskripsi: string;
    alur_step: (typeof ALUR_STEP)[number];
    organisasi_level_id: string | null;
    organisasi_id: string | null;
    jabatan_id: string | null;
    pilihan_flag: string | null;
    approval: number;
    edit_all: number;
    tembusan: number;
    sign: number;
    alur_aksi: (typeof ALUR_AKSI)[number];
    alur_keterangan: string | null;
    alur_level_active: number;
};

/** Boolean form → 0/1. */
function flag01(value: unknown, fallback = false): number {
    return parseBoolean(value, fallback) ? 1 : 0;
}

/** UUID wajib bila tidak kosong; pesan khusus per tipe langkah. */
function requireRef(value: unknown, message: string): string {
    const id = parseOptionalUuid(value);
    if (!id) {
        throw errValidate(message);
    }
    return id;
}

/** Validasi + normalisasi payload langkah; hanya referensi sesuai tipe yang disimpan. */
export function parseLevelPayload(params: Record<string, unknown>): LevelPayload {
    const step = String(params.alur_step ?? '').trim();
    if (!(ALUR_STEP as readonly string[]).includes(step)) {
        throw errValidate(ALUR_MSG.STEP_INVALID);
    }
    const aksi = String(params.alur_aksi ?? 'next').trim();
    if (!(ALUR_AKSI as readonly string[]).includes(aksi)) {
        throw errValidate(ALUR_MSG.AKSI_INVALID);
    }
    const deskripsi = requireText(params.alur_level_deskripsi, ALUR_MSG.DESKRIPSI_MIN);
    if (deskripsi.length < 3) {
        throw errValidate(ALUR_MSG.DESKRIPSI_MIN);
    }

    const ref = {
        organisasi_level_id: null as string | null,
        organisasi_id: null as string | null,
        jabatan_id: null as string | null,
        pilihan_flag: null as string | null,
    };
    if (step === 'Level' || step === 'All Level') {
        ref.organisasi_level_id = requireRef(params.organisasi_level_id, ALUR_MSG.REF_LEVEL);
    } else if (step === 'Organisasi') {
        ref.organisasi_id = requireRef(params.organisasi_id, ALUR_MSG.REF_ORGANISASI);
    } else if (step === 'Jabatan') {
        ref.jabatan_id = requireRef(params.jabatan_id, ALUR_MSG.REF_JABATAN);
    } else {
        ref.pilihan_flag = requireText(params.pilihan_flag, ALUR_MSG.REF_PILIHAN).slice(0, 64);
    }

    const ket = String(params.alur_keterangan ?? '').trim();
    return {
        alur_level_deskripsi: deskripsi.slice(0, 255),
        alur_step: step as LevelPayload['alur_step'],
        ...ref,
        approval: flag01(params.approval),
        edit_all: flag01(params.edit_all),
        tembusan: flag01(params.tembusan),
        sign: flag01(params.sign),
        alur_aksi: aksi as LevelPayload['alur_aksi'],
        alur_keterangan: ket === '' ? null : ket.slice(0, 100),
        alur_level_active: flag01(params.alur_level_active, true),
    };
}

/** Normalisasi array flag: trim, huruf kecil, spasi → tanda hubung, unik, maks 64 karakter. */
export function parseAlurFlags(raw: unknown): string[] {
    let list: unknown[] = [];
    if (Array.isArray(raw)) {
        list = raw;
    } else if (typeof raw === 'string' && raw.trim() !== '') {
        try {
            const parsed = JSON.parse(raw) as unknown;
            list = Array.isArray(parsed) ? parsed : raw.split(',');
        } catch {
            list = raw.split(',');
        }
    }
    const out: string[] = [];
    for (const item of list) {
        const f = String(item ?? '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, '-');
        if (f === '') continue;
        if (f.length > 64 || !/^[a-z0-9][a-z0-9_-]*$/.test(f)) {
            throw errValidate(ALUR_MSG.FLAG_INVALID);
        }
        if (!out.includes(f)) out.push(f);
    }
    return out;
}

/** Baris pilihan jenis dokumen dari payload form. */
export type JenisDokumenPick = { jenis_dokumen_id: string; as_default: boolean };

/** Parse daftar jenis dokumen terpilih; default wajib termasuk pemakai, id unik. */
export function parseJenisDokumenPicks(raw: unknown): JenisDokumenPick[] {
    if (raw == null || raw === '') return [];
    if (!Array.isArray(raw)) {
        throw errValidate(MASTER_DATA_MSG.REQUIRED_FIELD);
    }
    const seen = new Set<string>();
    const out: JenisDokumenPick[] = [];
    for (const item of raw) {
        const row = (item ?? {}) as Record<string, unknown>;
        const id = requireRef(row.jenis_dokumen_id, MASTER_DATA_MSG.REQUIRED_FIELD);
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ jenis_dokumen_id: id, as_default: parseBoolean(row.as_default, false) });
    }
    return out;
}

/** Validasi daftar id urutan: sama persis dengan himpunan id langkah alur; hasil renumber 1..n. */
export function planReorder(orderedIds: unknown, existingIds: string[]): { id: string; sort: number }[] {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
        throw errValidate(ALUR_MSG.URUTAN_INVALID);
    }
    const ids = orderedIds.map((v) => String(v ?? '').trim());
    const uniq = new Set(ids);
    const existing = new Set(existingIds);
    if (uniq.size !== ids.length || ids.length !== existing.size || ids.some((id) => !existing.has(id))) {
        throw errValidate(ALUR_MSG.URUTAN_INVALID);
    }
    return ids.map((id, i) => ({ id, sort: i + 1 }));
}

/** Rentang nilai dokumen (NULL = tanpa batas). */
export type NilaiRange = { min: number | null; max: number | null };

/** Angka opsional ≥ 0 dari isian form; kosong → null. */
function optionalNonNegative(raw: unknown): number | null {
    if (raw === null || raw === undefined || String(raw).trim() === '') {
        return null;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(ALUR_MSG.NILAI_INVALID);
    }
    return n;
}

/** Validasi rentang nilai alur: opsional, ≥ 0, dan min < max bila keduanya terisi. */
export function parseNilaiRange(minRaw: unknown, maxRaw: unknown): NilaiRange {
    const min = optionalNonNegative(minRaw);
    const max = optionalNonNegative(maxRaw);
    if (min !== null && max !== null && min >= max) {
        throw errValidate(ALUR_MSG.NILAI_MIN_MAX);
    }
    return { min, max };
}

/** Dua rentang [min, max) bertabrakan (NULL = tak terbatas); rentang kosong-kosong = tanpa rentang, tidak bertabrakan. */
export function rangesOverlap(a: NilaiRange, b: NilaiRange): boolean {
    const aNone = a.min === null && a.max === null;
    const bNone = b.min === null && b.max === null;
    if (aNone || bNone) {
        return false;
    }
    const aMin = a.min ?? Number.NEGATIVE_INFINITY;
    const aMax = a.max ?? Number.POSITIVE_INFINITY;
    const bMin = b.min ?? Number.NEGATIVE_INFINITY;
    const bMax = b.max ?? Number.POSITIVE_INFINITY;
    return aMin < bMax && bMin < aMax;
}
