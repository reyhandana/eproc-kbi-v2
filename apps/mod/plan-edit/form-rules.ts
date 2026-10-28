import { formatRequiredFieldsMessage } from '../_shared/eprocFormValidation.js';

/** Mode simpan dialog paket RUP: draf (isian minimal) atau lanjutkan (semua isian wajib). */
export type PlanSaveMode = 'draft' | 'lanjut';

/** Nilai isian form paket yang dievaluasi kelengkapannya. */
export type PlanFormValues = {
    plan_tahun?: unknown;
    organisasi_id?: unknown;
    plan_item_unit?: unknown;
    plan_item_nama?: unknown;
    plan_item_pic?: unknown;
    jenis_pengadaan_id?: unknown;
    metode_id?: unknown;
    plan_item_sumber_anggaran?: unknown;
    plan_item_pagu?: unknown;
    plan_item_tgl_mulai_pengadaan?: unknown;
    plan_item_tgl_selesai_pengadaan?: unknown;
    plan_item_tgl_target_kontrak?: unknown;
    plan_item_uraian?: unknown;
};

/** Satu bagian form: kunci, judul, dan field wajibnya. */
export type PlanFormSection = {
    key: string;
    title: string;
    fields: { key: keyof PlanFormValues; label: string }[];
};

/** Bagian form sesuai desain (jumlah field wajib total = 12). */
export const PLAN_FORM_SECTIONS: readonly PlanFormSection[] = [
    {
        key: 'informasi',
        title: 'Informasi paket',
        fields: [
            { key: 'plan_tahun', label: 'Tahun Anggaran' },
            { key: 'organisasi_id', label: 'Unit Pengusul' },
            { key: 'plan_item_nama', label: 'Nama Paket' },
            { key: 'plan_item_pic', label: 'Penanggung Jawab' },
        ],
    },
    {
        key: 'klasifikasi',
        title: 'Klasifikasi pengadaan',
        fields: [
            { key: 'jenis_pengadaan_id', label: 'Jenis Pengadaan' },
            { key: 'metode_id', label: 'Saran Metode Pengadaan' },
            { key: 'plan_item_sumber_anggaran', label: 'Sumber Anggaran' },
        ],
    },
    { key: 'anggaran', title: 'Anggaran', fields: [{ key: 'plan_item_pagu', label: 'Pagu' }] },
    {
        key: 'jadwal',
        title: 'Jadwal pengadaan',
        fields: [
            { key: 'plan_item_tgl_mulai_pengadaan', label: 'Target Mulai Pengadaan' },
            { key: 'plan_item_tgl_selesai_pengadaan', label: 'Target Selesai Pengadaan' },
            { key: 'plan_item_tgl_target_kontrak', label: 'Target Kontrak' },
        ],
    },
    { key: 'uraian', title: 'Uraian kebutuhan', fields: [{ key: 'plan_item_uraian', label: 'Uraian Singkat' }] },
];

/** Bobot isian pada persen kelengkapan; sisanya dicadangkan untuk dokumen pendukung. */
export const PLAN_FORM_FIELDS_WEIGHT = 90;

/** Ringkasan kelengkapan satu bagian. */
export type PlanSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Field dianggap terisi: teks tidak kosong, angka > 0 (pagu), tanggal/pilihan ada. */
function isFilled(key: keyof PlanFormValues, value: unknown): boolean {
    if (value === null || value === undefined) {
        return false;
    }
    if (key === 'plan_item_pagu') {
        return Number(value) > 0;
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) && value > 0;
    }
    return String(value).trim() !== '';
}

/** Evaluasi kelengkapan per bagian + persen total (maks. 90 sampai dokumen dilampirkan). */
export function evaluateForm(values: PlanFormValues): {
    sections: PlanSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = PLAN_FORM_SECTIONS.map((s) => {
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
    return { sections, filled, total, percent: Math.round((filled / total) * PLAN_FORM_FIELDS_WEIGHT) };
}

/** Validasi sebelum simpan; pesan untuk pengguna atau null bila lolos. */
export function validateForSave(values: PlanFormValues, mode: PlanSaveMode): string | null {
    if (mode === 'draft') {
        const missing: string[] = [];
        if (!isFilled('plan_tahun', values.plan_tahun)) missing.push('Tahun Anggaran');
        if (!isFilled('plan_item_nama', values.plan_item_nama)) missing.push('Nama Paket');
        const pagu = values.plan_item_pagu;
        if (pagu === null || pagu === undefined || pagu === '' || !Number.isFinite(Number(pagu)) || Number(pagu) < 0) {
            missing.push('Pagu');
        }
        if (missing.length > 0) return formatRequiredFieldsMessage(missing);
        return null;
    }
    const missing = evaluateForm(values).sections.flatMap((s) => s.missing);
    if (missing.length > 0) {
        return formatRequiredFieldsMessage(missing);
    }
    return null;
}
