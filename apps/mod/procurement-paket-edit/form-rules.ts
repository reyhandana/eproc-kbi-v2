import { formatRequiredFieldsMessage } from '../_shared/eprocFormValidation.js';

/** Mode simpan form Buat Paket: draf (isian minimal) atau lanjutkan (siap diajukan di detail). */
export type ProcReqSaveMode = 'draft' | 'lanjut';

/** Nilai form yang dievaluasi kelengkapannya. */
export type ProcReqFormValues = {
    proc_req_judul?: unknown;
    tahun_anggaran?: unknown;
    organisasi_id?: unknown;
    item_count?: unknown;
    /** True bila semua sumber punya qty alokasi > 0 (boleh melebihi sisa PR). */
    alokasi_valid?: unknown;
    metode_id?: unknown;
    jenis_pengadaan_id?: unknown;
    kategori?: unknown;
    proc_req_prioritas?: unknown;
    jenis_kontrak?: unknown;
    pagu?: unknown;
    hps?: unknown;
    sumber_anggaran?: unknown;
    /** User_id Ketua tim pengadaan (satu orang). */
    pic_user_id?: unknown;
    tahap_count?: unknown;
    persyaratan_count?: unknown;
    tim_count?: unknown;
    vendor_count?: unknown;
    /** satu | multi — struktur ruang lingkup. */
    struktur_lingkup?: unknown;
    /** Mode multi: true bila validateMultiLingkup lolos. */
    lingkup_ok?: unknown;
    /** Mode multi: pesan error dari validateMultiLingkup (null = OK). */
    lingkup_error?: unknown;
};

/** Satu bagian (langkah wizard) penilaian. */
export type ProcReqFormSection = {
    key: string;
    title: string;
    fields: { key: keyof ProcReqFormValues; label: string }[];
};

/** Bagian form per langkah wizard (konsolidasi → informasi → jadwal → tim → vendor → review). */
export const PROC_REQ_FORM_SECTIONS: readonly ProcReqFormSection[] = [
    {
        key: 'konsolidasi',
        title: 'Konsolidasi Item PR',
        fields: [
            { key: 'item_count', label: 'Minimal satu item PR' },
            { key: 'alokasi_valid', label: 'Jumlah alokasi lebih dari nol' },
        ],
    },
    {
        key: 'informasi',
        title: 'Informasi Paket',
        fields: [
            { key: 'proc_req_judul', label: 'Nama Kegiatan' },
            { key: 'jenis_pengadaan_id', label: 'Jenis pengadaan' },
            { key: 'proc_req_prioritas', label: 'Prioritas' },
            { key: 'metode_id', label: 'Metode pengadaan' },
            { key: 'sumber_anggaran', label: 'Sumber dana / RKAT' },
            { key: 'tahun_anggaran', label: 'Tahun anggaran' },
            { key: 'organisasi_id', label: 'Unit kerja' },
        ],
    },
    {
        key: 'jadwal',
        title: 'Jadwal & Persyaratan',
        fields: [
            { key: 'tahap_count', label: 'Jadwal tahapan' },
            { key: 'persyaratan_count', label: 'Persyaratan' },
        ],
    },
    {
        key: 'pic',
        title: 'Tim Pengadaan',
        fields: [{ key: 'pic_user_id', label: 'Ketua' }],
    },
    {
        key: 'vendor',
        title: 'Vendor',
        fields: [{ key: 'vendor_count', label: 'Vendor diundang' }],
    },
    {
        key: 'review',
        title: 'Review & Lanjutan',
        fields: [{ key: 'hps', label: 'Estimasi HPS (dari item)' }],
    },
];

/** Ringkasan kelengkapan satu bagian. */
export type ProcReqSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Field dianggap terisi: teks tidak kosong, flag true, angka/hitungan > 0. */
function isFilled(key: keyof ProcReqFormValues, value: unknown): boolean {
    if (value === null || value === undefined) {
        return false;
    }
    if (typeof value === 'boolean') {
        return value;
    }
    if (key.endsWith('_count') || key === 'pagu' || key === 'hps' || typeof value === 'number') {
        return Number(value) > 0;
    }
    return String(value).trim() !== '';
}

/** Nilai efektif field: mode multi memakai lingkup_ok untuk jenis pengadaan. */
function fieldValue(key: keyof ProcReqFormValues, values: ProcReqFormValues): unknown {
    if (key === 'jenis_pengadaan_id' && String(values.struktur_lingkup ?? '') === 'multi') {
        return values.lingkup_ok === true;
    }
    return values[key];
}

/** Evaluasi kelengkapan per langkah + persen total. */
export function evaluateForm(values: ProcReqFormValues): {
    sections: ProcReqSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = PROC_REQ_FORM_SECTIONS.map((s) => {
        const missing: string[] = [];
        let f = 0;
        for (const field of s.fields) {
            const label =
                field.key === 'jenis_pengadaan_id' && String(values.struktur_lingkup ?? '') === 'multi'
                    ? 'Ruang lingkup lengkap'
                    : field.label;
            if (isFilled(field.key, fieldValue(field.key, values))) {
                f += 1;
            } else {
                missing.push(label);
            }
        }
        filled += f;
        total += s.fields.length;
        return { key: s.key, title: s.title, filled: f, total: s.fields.length, complete: missing.length === 0, missing };
    });
    return { sections, filled, total, percent: total === 0 ? 0 : Math.round((filled / total) * 100) };
}

/** Validasi sebelum pindah dari langkah informasi. */
export function validateStepInformasi(values: ProcReqFormValues): string | null {
    if (!isFilled('proc_req_judul', values.proc_req_judul)) {
        return formatRequiredFieldsMessage(['Nama Kegiatan']);
    }
    if (String(values.struktur_lingkup ?? '') === 'multi') {
        const err = values.lingkup_error;
        if (typeof err === 'string' && err.trim() !== '') {
            return err;
        }
    } else if (!isFilled('jenis_pengadaan_id', values.jenis_pengadaan_id)) {
        return 'Jenis pengadaan wajib dipilih (Barang, Jasa, atau konstruksi).';
    }
    if (!isFilled('proc_req_prioritas', values.proc_req_prioritas)) {
        return 'Prioritas wajib dipilih.';
    }
    if (!isFilled('metode_id', values.metode_id)) {
        return 'Metode pengadaan wajib dipilih.';
    }
    if (!isFilled('sumber_anggaran', values.sumber_anggaran)) {
        return 'Sumber dana / RKAT wajib diisi.';
    }
    return null;
}

/** Validasi sebelum pindah dari langkah konsolidasi. */
export function validateStepKonsolidasi(values: ProcReqFormValues): string | null {
    if (!isFilled('item_count', values.item_count)) {
        return 'Pilih minimal satu item Purchase Request.';
    }
    if (values.alokasi_valid !== true) {
        return 'Jumlah alokasi harus lebih dari nol.';
    }
    return null;
}

/** Validasi sebelum simpan; pesan untuk pengguna atau null bila lolos. */
export function validateForSave(values: ProcReqFormValues, mode: ProcReqSaveMode): string | null {
    const step1 = validateStepKonsolidasi(values);
    if (step1) return step1;
    const step2 = validateStepInformasi(values);
    if (step2) return step2;
    if (mode === 'draft') {
        return null;
    }
    if (!isFilled('hps', values.hps)) {
        return 'Total estimasi harus lebih besar dari nol. Pastikan harga satuan item terisi.';
    }
    return null;
}

/** Satu sumber alokasi item (PR) dengan jumlah dialokasikan dan sisa yang boleh diambil. */
export type ItemPrSumber = { qty_alokasi?: unknown; sisa_qty?: unknown };

/** Isian satu item ProcReq yang divalidasi di dialog ubah/tambah item. */
export type ItemPrValues = {
    nama?: unknown;
    harga_satuan?: unknown;
    /** Qty langsung untuk item tambahan (tanpa sumber PR). */
    qty?: unknown;
    sources?: ItemPrSumber[];
};

/** Validasi item ProcReq sebelum kembali ke tabel: pesan galat untuk pengguna, atau null bila valid. */
export function validateItemPr(item: ItemPrValues): string | null {
    if (String(item.nama ?? '').trim() === '') {
        return 'Nama item wajib diisi.';
    }
    const harga = item.harga_satuan;
    if (harga !== null && harga !== undefined && harga !== '' && (!Number.isFinite(Number(harga)) || Number(harga) < 0)) {
        return 'Harga satuan tidak boleh negatif.';
    }
    const sumber = item.sources ?? [];
    if (sumber.length === 0) {
        const q = Number(item.qty ?? 0);
        if (!Number.isFinite(q) || q <= 0) {
            return 'Jumlah harus lebih dari nol.';
        }
        return null;
    }
    let total = 0;
    for (const s of sumber) {
        const q = Number(s.qty_alokasi ?? 0);
        if (!Number.isFinite(q) || q < 0) {
            return 'Jumlah tidak valid.';
        }
        // Pengadaan boleh melebihi sisa/diminta PR; yang penting qty > 0 dan PR tertutup (≥ diminta).
        total += q;
    }
    if (total <= 0) {
        return 'Jumlah harus lebih dari nol.';
    }
    return null;
}
