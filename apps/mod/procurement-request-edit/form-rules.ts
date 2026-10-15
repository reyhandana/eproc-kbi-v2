/** Mode simpan form Procurement Request: draf (isian minimal) atau lanjutkan (siap diajukan di detail). */
export type ProcReqSaveMode = 'draft' | 'lanjut';

/** Nilai form yang dievaluasi kelengkapannya (hitungan baris dihitung oleh form). */
export type ProcReqFormValues = {
    proc_req_judul?: unknown;
    tahun_anggaran?: unknown;
    organisasi_id?: unknown;
    item_count?: unknown;
    /** True bila semua sumber punya qty alokasi > 0 dan tidak melebihi sisa. */
    alokasi_valid?: unknown;
    metode_id?: unknown;
    jenis_pengadaan_id?: unknown;
    kategori?: unknown;
    jenis_kontrak?: unknown;
    pagu?: unknown;
    hps?: unknown;
    sumber_anggaran?: unknown;
    tahap_count?: unknown;
    persyaratan_count?: unknown;
    tim_count?: unknown;
    vendor_count?: unknown;
};

/** Satu bagian (tab) penilaian: kunci, judul, dan field wajibnya. */
export type ProcReqFormSection = {
    key: string;
    title: string;
    fields: { key: keyof ProcReqFormValues; label: string }[];
};

/** Bagian form per tab untuk penilaian kelengkapan (jumlah field total = 16). */
export const PROC_REQ_FORM_SECTIONS: readonly ProcReqFormSection[] = [
    {
        key: 'informasi',
        title: 'Informasi',
        fields: [
            { key: 'proc_req_judul', label: 'Judul' },
            { key: 'tahun_anggaran', label: 'Tahun Anggaran' },
            { key: 'organisasi_id', label: 'Unit' },
        ],
    },
    {
        key: 'sumber',
        title: 'Sumber & Item',
        fields: [
            { key: 'item_count', label: 'Minimal satu item' },
            { key: 'alokasi_valid', label: 'Jumlah alokasi sesuai sisa' },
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
            { key: 'pagu', label: 'Pagu' },
            { key: 'hps', label: 'HPS (dari item)' },
            { key: 'sumber_anggaran', label: 'Sumber Anggaran' },
        ],
    },
    { key: 'jadwal', title: 'Jadwal Tahapan', fields: [{ key: 'tahap_count', label: 'Tahapan' }] },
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

/** Evaluasi kelengkapan per tab + persen total. */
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
export function validateForSave(values: ProcReqFormValues, mode: ProcReqSaveMode): string | null {
    if (!isFilled('proc_req_judul', values.proc_req_judul)) {
        return 'Judul Procurement Request wajib diisi.';
    }
    // Server menyimpan draf bersama item + sumbernya, jadi minimal satu item wajib ada sejak draf.
    if (!isFilled('item_count', values.item_count)) {
        return 'Tambahkan minimal satu item dari Purchase Request atau paket RUP (tab Sumber & Item).';
    }
    if (values.alokasi_valid !== true) {
        return 'Jumlah alokasi harus lebih dari nol dan tidak melebihi sisa pada sumbernya.';
    }
    if (mode === 'draft') {
        return null;
    }
    if (!isFilled('metode_id', values.metode_id)) {
        return 'Metode pengadaan wajib dipilih.';
    }
    if (!isFilled('hps', values.hps)) {
        return 'Total HPS harus lebih besar dari nol. Isi harga satuan pada item.';
    }
    return null;
}

/** Satu sumber alokasi item (PR/RUP) dengan jumlah dialokasikan dan sisa yang boleh diambil. */
export type ItemPrSumber = { qty_alokasi?: unknown; sisa_qty?: unknown };

/** Isian satu item ProcReq yang divalidasi di dialog ubah item. */
export type ItemPrValues = { nama?: unknown; harga_satuan?: unknown; sources?: ItemPrSumber[] };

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
    let total = 0;
    for (const s of sumber) {
        const q = Number(s.qty_alokasi ?? 0);
        if (!Number.isFinite(q) || q < 0) {
            return 'Jumlah tidak valid.';
        }
        const sisa = Number(s.sisa_qty);
        if (Number.isFinite(sisa) && q > sisa + 1e-9) {
            return `Jumlah melebihi sisa yang tersedia (${sisa}).`;
        }
        total += q;
    }
    if (sumber.length > 0 && total <= 0) {
        return 'Jumlah harus lebih dari nol.';
    }
    return null;
}
