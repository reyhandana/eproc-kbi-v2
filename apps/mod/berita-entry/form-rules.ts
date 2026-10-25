/** Mode simpan: draf (judul saja) atau terbit (isi dan sasaran wajib). */
export type BeritaSaveMode = 'draft' | 'lanjut';

/** Isian yang dinilai kelengkapannya. */
export type BeritaFormValues = {
    berita_judul?: unknown;
    berita_jenis?: unknown;
    berita_kategori_id?: unknown;
    berita_ringkasan?: unknown;
    isi_ada?: unknown;
    sampul_ada?: unknown;
    audiens_ada?: unknown;
};

/** Satu bagian form untuk panel kelengkapan. */
export type BeritaFormSection = {
    key: string;
    title: string;
    fields: { key: keyof BeritaFormValues; label: string }[];
};

/** Bagian yang dihitung pada persen kelengkapan. */
export const BERITA_FORM_SECTIONS: readonly BeritaFormSection[] = [
    {
        key: 'informasi',
        title: 'Informasi',
        fields: [
            { key: 'berita_judul', label: 'Judul' },
            { key: 'berita_jenis', label: 'Jenis' },
            { key: 'berita_kategori_id', label: 'Kategori' },
            { key: 'berita_ringkasan', label: 'Ringkasan' },
        ],
    },
    { key: 'isi', title: 'Isi', fields: [{ key: 'isi_ada', label: 'Isi tulisan' }] },
    { key: 'audiens', title: 'Tujuan pembaca', fields: [{ key: 'audiens_ada', label: 'Minimal satu sasaran' }] },
    { key: 'sampul', title: 'Sampul', fields: [{ key: 'sampul_ada', label: 'Gambar sampul' }] },
];

/** Bobot isian. Sampul tetap dihitung, tetapi tidak menghalangi terbit. */
export const BERITA_FORM_FIELDS_WEIGHT = 100;

/** Ringkasan satu bagian. */
export type BeritaSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Field terisi: teks tidak kosong, atau tanda boolean true. */
function isFilled(value: unknown): boolean {
    if (value === null || value === undefined) return false;
    if (typeof value === 'boolean') return value;
    return String(value).trim() !== '';
}

/** Evaluasi kelengkapan per bagian dan persen total. */
export function evaluateForm(values: BeritaFormValues): {
    sections: BeritaSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = BERITA_FORM_SECTIONS.map((section) => {
        const missing: string[] = [];
        let count = 0;
        for (const field of section.fields) {
            if (isFilled(values[field.key])) {
                count += 1;
            } else {
                missing.push(field.label);
            }
        }
        filled += count;
        total += section.fields.length;
        return {
            key: section.key,
            title: section.title,
            filled: count,
            total: section.fields.length,
            complete: missing.length === 0,
            missing,
        };
    });
    const percent = total === 0 ? 0 : Math.round((filled / total) * BERITA_FORM_FIELDS_WEIGHT);
    return { sections, filled, total, percent };
}

/** Pesan sebelum simpan, atau null bila lolos. */
export function validateForSave(values: BeritaFormValues, mode: BeritaSaveMode): string | null {
    if (!isFilled(values.berita_judul)) {
        return 'Judul wajib diisi.';
    }
    if (mode === 'draft') {
        return null;
    }
    if (!isFilled(values.berita_jenis)) {
        return 'Jenis tulisan wajib dipilih.';
    }
    if (!isFilled(values.berita_kategori_id)) {
        return 'Kategori wajib dipilih.';
    }
    if (values.isi_ada !== true) {
        return 'Isi tulisan wajib diisi sebelum diterbitkan.';
    }
    if (values.audiens_ada !== true) {
        return 'Pilih minimal satu tujuan pembaca sebelum diterbitkan.';
    }
    return null;
}
