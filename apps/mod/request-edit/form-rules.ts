import { formatRequiredFieldsMessage } from '../_shared/eprocFormValidation.js';

/** Mode simpan form request: draf (isian minimal) atau lanjutkan (siap diajukan). */
export type RequestSaveMode = 'draft' | 'lanjut';

/** Nilai isian form request yang dievaluasi kelengkapannya. */
export type RequestFormValues = {
    request_judul?: unknown;
    request_tanggal?: unknown;
    /** Penempatan login (konteks API). */
    user_jabatan_id?: unknown;
    jabatan_id?: unknown;
    organisasi_id?: unknown;
    /** Unit Pemohon picklist → pengusul_organisasi_id. */
    pengusul_organisasi_id?: unknown;
    request_pic?: unknown;
    jenis_pengadaan_id?: unknown;
    metode_id?: unknown;
    request_kategori?: unknown;
    request_tanggal_dibutuhkan?: unknown;
    request_prioritas?: unknown;
    request_sumber_anggaran?: unknown;
    request_pagu?: unknown;
    request_lokasi?: unknown;
    request_jangka_waktu?: unknown;
    request_jenis_kontrak?: unknown;
    /** True bila ada lingkup dan tiap lingkup + rincian terisi lengkap (dihitung form). */
    lingkup_lengkap?: unknown;
    /** True bila metode penunjukan (justifikasi wajib) — legacy; lanjut selalu cek justifikasi. */
    justifikasi_wajib?: unknown;
    request_justifikasi?: unknown;
};

/** Satu bagian form: kunci, judul, dan field wajibnya. */
export type RequestFormSection = {
    key: string;
    title: string;
    fields: { key: keyof RequestFormValues; label: string }[];
};

/** Bagian form untuk penilaian kelengkapan (jumlah field total = 9). */
export const REQUEST_FORM_SECTIONS: readonly RequestFormSection[] = [
    {
        key: 'informasi',
        title: 'Informasi request',
        fields: [
            { key: 'request_judul', label: 'Nama Kegiatan' },
            { key: 'request_tanggal', label: 'Tanggal Pengajuan' },
            { key: 'pengusul_organisasi_id', label: 'Unit Pemohon' },
            { key: 'request_kategori', label: 'Kategori Kebutuhan' },
            { key: 'request_tanggal_dibutuhkan', label: 'Tanggal Dibutuhkan' },
            { key: 'request_justifikasi', label: 'Justifikasi / Alasan Permintaan' },
        ],
    },
    {
        key: 'anggaran',
        title: 'Anggaran',
        fields: [
            { key: 'request_sumber_anggaran', label: 'Sumber Anggaran' },
            { key: 'request_pagu', label: 'Pagu' },
        ],
    },
    {
        key: 'lingkup',
        title: 'Daftar kebutuhan',
        fields: [{ key: 'lingkup_lengkap', label: 'Daftar kebutuhan (nama, satuan, jumlah, harga)' }],
    },
];

/** Bobot isian pada persen kelengkapan; sisanya dicadangkan untuk lampiran. */
export const REQUEST_FORM_FIELDS_WEIGHT = 90;

/** Ringkasan kelengkapan satu bagian. */
export type RequestSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Field dianggap terisi: teks tidak kosong, angka > 0 (pagu), flag true, pilihan/tanggal ada. */
function isFilled(key: keyof RequestFormValues, value: unknown): boolean {
    if (value === null || value === undefined) {
        return false;
    }
    if (typeof value === 'boolean') {
        return value;
    }
    if (key === 'request_pagu' || typeof value === 'number') {
        return Number.isFinite(Number(value)) && Number(value) > 0;
    }
    return String(value).trim() !== '';
}

/** Evaluasi kelengkapan per bagian + persen total (maks. 90 sampai lampiran ditambahkan). */
export function evaluateForm(values: RequestFormValues): {
    sections: RequestSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = REQUEST_FORM_SECTIONS.map((s) => {
        const missing: string[] = [];
        let f = 0;
        for (const field of s.fields) {
            if (isFilled(field.key, values[field.key])) {
                f += 1;
            } else {
                missing.push(field.label);
            }
        }
        filled += f;
        total += s.fields.length;
        return { key: s.key, title: s.title, filled: f, total: s.fields.length, complete: missing.length === 0, missing };
    });
    return { sections, filled, total, percent: Math.round((filled / total) * REQUEST_FORM_FIELDS_WEIGHT) };
}

/** Validasi sebelum simpan; pesan untuk pengguna atau null bila lolos. */
export function validateForSave(values: RequestFormValues, mode: RequestSaveMode): string | null {
    if (mode === 'draft') {
        if (!isFilled('request_judul', values.request_judul)) {
            return formatRequiredFieldsMessage(['Nama Kegiatan']);
        }
        return null;
    }
    // Lanjut: kumpulkan semua isian wajib yang kosong (bukan satu per satu).
    const missing = evaluateForm(values).sections.flatMap((s) => s.missing);
    if (values.justifikasi_wajib === true && !isFilled('request_justifikasi', values.request_justifikasi)) {
        if (!missing.includes('Justifikasi / Alasan Permintaan')) {
            missing.push('Justifikasi / Alasan Permintaan');
        }
    }
    if (missing.length > 0) {
        return formatRequiredFieldsMessage(missing);
    }
    return null;
}

/** Isian satu baris rincian kebutuhan di dialog item. */
export type ItemRincianValues = {
    request_lingkup_item_nama?: unknown;
    request_lingkup_item_qty?: unknown;
    request_lingkup_item_harga_satuan?: unknown;
};

/** Validasi baris rincian sebelum masuk tabel (nama wajib, jumlah/harga angka ≥ 0 bila diisi): pesan galat untuk pengguna, atau null bila valid. */
export function validateItemRincian(item: ItemRincianValues): string | null {
    if (String(item.request_lingkup_item_nama ?? '').trim() === '') {
        return 'Nama barang/jasa wajib diisi.';
    }
    // Jumlah boleh kosong pada draf (peringatan di dialog ruang lingkup, server menolak saat diajukan); bila diisi harus angka ≥ 0.
    const q = item.request_lingkup_item_qty;
    if (q !== null && q !== undefined && q !== '' && (!Number.isFinite(Number(q)) || Number(q) < 0)) {
        return 'Jumlah tidak valid.';
    }
    const harga = item.request_lingkup_item_harga_satuan;
    if (harga !== null && harga !== undefined && harga !== '' && (!Number.isFinite(Number(harga)) || Number(harga) < 0)) {
        return 'Harga satuan tidak boleh negatif.';
    }
    return null;
}
