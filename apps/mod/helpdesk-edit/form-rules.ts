/** Mode simpan: draf (judul saja) atau ajukan (isi lengkap). */
export type HelpdeskSaveMode = 'draft' | 'lanjut';

/** Isian yang dinilai kelengkapannya. */
export type HelpdeskFormValues = {
    helpdesk_tiket_judul?: unknown;
    helpdesk_kategori_id?: unknown;
    helpdesk_tiket_prioritas?: unknown;
    isi_ada?: unknown;
};

/** Satu bagian form untuk panel kelengkapan. */
export type HelpdeskFormSection = {
    key: string;
    title: string;
    fields: { key: keyof HelpdeskFormValues; label: string }[];
};

/** Bagian yang dihitung. Pengadaan dan lampiran tidak menghalangi pengajuan. */
export const HELPDESK_FORM_SECTIONS: readonly HelpdeskFormSection[] = [
    {
        key: 'informasi',
        title: 'Informasi',
        fields: [
            { key: 'helpdesk_tiket_judul', label: 'Judul' },
            { key: 'helpdesk_kategori_id', label: 'Kategori' },
            { key: 'helpdesk_tiket_prioritas', label: 'Urgensi' },
        ],
    },
    { key: 'isi', title: 'Uraian', fields: [{ key: 'isi_ada', label: 'Uraian masalah' }] },
];

/** Kelengkapan dibatasi 90 persen. Sisa bobot untuk lampiran yang tidak wajib. */
export const HELPDESK_FORM_FIELDS_WEIGHT = 90;

/** Ringkasan satu bagian. */
export type HelpdeskSectionStatus = {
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
export function evaluateForm(values: HelpdeskFormValues): {
    sections: HelpdeskSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = HELPDESK_FORM_SECTIONS.map((section) => {
        const missing: string[] = [];
        let count = 0;
        for (const field of section.fields) {
            if (isFilled(values[field.key])) count += 1;
            else missing.push(field.label);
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
    const percent = total === 0 ? 0 : Math.round((filled / total) * HELPDESK_FORM_FIELDS_WEIGHT);
    return { sections, filled, total, percent };
}

/** Pesan sebelum simpan, atau null bila lolos. */
export function validateForSave(values: HelpdeskFormValues, mode: HelpdeskSaveMode): string | null {
    if (!isFilled(values.helpdesk_tiket_judul)) return 'Judul wajib diisi.';
    if (mode === 'draft') return null;
    if (!isFilled(values.helpdesk_kategori_id)) return 'Pilih kategori tiket.';
    if (!isFilled(values.helpdesk_tiket_prioritas)) return 'Pilih tingkat urgensi.';
    if (values.isi_ada !== true) return 'Isi tiket wajib diisi sebelum diajukan.';
    return null;
}
