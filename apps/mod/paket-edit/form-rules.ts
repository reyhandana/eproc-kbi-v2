/** Mode simpan form paket: draf (isian minimal) atau lanjutkan (siap diumumkan di detail). */
export type PaketSaveMode = 'draft' | 'lanjut';

/** Nilai form yang dievaluasi kelengkapannya (hitungan baris dihitung oleh form). */
export type PaketFormValues = {
    paket_judul?: unknown;
    paket_pic_user_id?: unknown;
    proc_req_count?: unknown;
    item_count?: unknown;
    metode_id?: unknown;
    jenis_pengadaan_id?: unknown;
    kategori?: unknown;
    jenis_kontrak?: unknown;
    paket_pagu?: unknown;
    hps?: unknown;
    sumber_anggaran?: unknown;
    tgl_mulai?: unknown;
    tahap_count?: unknown;
    persyaratan_count?: unknown;
    tim_count?: unknown;
    vendor_count?: unknown;
};

/** Satu bagian (tab) penilaian: kunci, judul, dan field wajibnya. */
export type PaketFormSection = {
    key: string;
    title: string;
    fields: { key: keyof PaketFormValues; label: string }[];
};

/** Bagian form per tab untuk penilaian kelengkapan (jumlah field total = 16). */
export const PAKET_FORM_SECTIONS: readonly PaketFormSection[] = [
    {
        key: 'informasi',
        title: 'Informasi',
        fields: [
            { key: 'paket_judul', label: 'Judul Paket' },
            { key: 'paket_pic_user_id', label: 'Penanggung Jawab' },
        ],
    },
    {
        key: 'sumber',
        title: 'Sumber & Item',
        fields: [
            { key: 'proc_req_count', label: 'Procurement Request sumber' },
            { key: 'item_count', label: 'Minimal satu item' },
        ],
    },
    {
        key: 'klasifikasi',
        title: 'Klasifikasi',
        fields: [
            { key: 'metode_id', label: 'Metode Pengadaan' },
            { key: 'jenis_pengadaan_id', label: 'Jenis Pengadaan' },
            { key: 'kategori', label: 'Kategori' },
            { key: 'jenis_kontrak', label: 'Jenis Kontrak' },
        ],
    },
    {
        key: 'anggaran',
        title: 'Anggaran',
        fields: [
            { key: 'paket_pagu', label: 'Pagu' },
            { key: 'hps', label: 'HPS (dari item)' },
            { key: 'sumber_anggaran', label: 'Sumber Anggaran' },
        ],
    },
    {
        key: 'jadwal',
        title: 'Jadwal',
        fields: [
            { key: 'tgl_mulai', label: 'Tanggal Mulai' },
            { key: 'tahap_count', label: 'Tahapan' },
        ],
    },
    { key: 'persyaratan', title: 'Persyaratan', fields: [{ key: 'persyaratan_count', label: 'Persyaratan' }] },
    {
        key: 'tim',
        title: 'Tim & Penyedia',
        fields: [
            { key: 'tim_count', label: 'Anggota tim' },
            { key: 'vendor_count', label: 'Penyedia diundang' },
        ],
    },
];

/** Ringkasan kelengkapan satu bagian. */
export type PaketSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Field dianggap terisi: teks tidak kosong, angka/hitungan > 0. */
function isFilled(key: keyof PaketFormValues, value: unknown): boolean {
    if (value === null || value === undefined) {
        return false;
    }
    if (key.endsWith('_count') || key === 'paket_pagu' || key === 'hps' || typeof value === 'number') {
        return Number(value) > 0;
    }
    return String(value).trim() !== '';
}

/** Evaluasi kelengkapan per tab + persen total. */
export function evaluateForm(values: PaketFormValues): {
    sections: PaketSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = PAKET_FORM_SECTIONS.map((s) => {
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
    return { sections, filled, total, percent: total === 0 ? 0 : Math.round((filled / total) * 100) };
}

/** Validasi sebelum simpan; pesan untuk pengguna atau null bila lolos. */
export function validateForSave(values: PaketFormValues, mode: PaketSaveMode): string | null {
    if (!isFilled('paket_judul', values.paket_judul)) {
        return 'Judul paket wajib diisi.';
    }
    if (!isFilled('proc_req_count', values.proc_req_count)) {
        return 'Pilih minimal satu Procurement Request yang sudah disetujui (tab Sumber & Item).';
    }
    if (mode === 'draft') {
        return null;
    }
    if (!isFilled('metode_id', values.metode_id)) {
        return 'Metode pengadaan belum terisi dari Procurement Request sumber.';
    }
    if (!isFilled('hps', values.hps)) {
        return 'Total HPS harus lebih besar dari nol. Isi harga satuan pada item.';
    }
    if (!isFilled('tahap_count', values.tahap_count)) {
        return 'Paket belum memiliki tahapan. Simpan draft terlebih dahulu agar tahapan terbentuk.';
    }
    return null;
}
