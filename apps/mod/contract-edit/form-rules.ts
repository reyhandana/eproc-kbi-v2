/** Mode simpan form kontrak: draf (judul saja) atau lanjutkan (isian setup lengkap). */
export type ContractSaveMode = 'draft' | 'lanjut';

/** Nilai isian form setup kontrak yang dievaluasi kelengkapannya. */
export type ContractFormValues = {
    contract_title?: unknown;
    contract_type?: unknown;
    owner_unit_id?: unknown;
    progress_method?: unknown;
    payment_method?: unknown;
    pic_user_id?: unknown;
    /** Nilai berjalan atau nilai awal, angka rupiah. */
    nilai?: unknown;
    contract_mulai?: unknown;
    contract_selesai?: unknown;
    contract_garansi_mulai?: unknown;
    contract_garansi_selesai?: unknown;
    contract_mata_uang?: unknown;
};

/** Satu bagian form: kunci, judul, dan field yang dihitung kelengkapannya. */
export type ContractFormSection = {
    key: string;
    title: string;
    fields: { key: keyof ContractFormValues; label: string }[];
};

/** Bagian form untuk penilaian kelengkapan (9 isian). */
export const CONTRACT_FORM_SECTIONS: readonly ContractFormSection[] = [
    {
        key: 'informasi',
        title: 'Informasi kontrak',
        fields: [
            { key: 'contract_title', label: 'Judul' },
            { key: 'contract_type', label: 'Jenis' },
            { key: 'owner_unit_id', label: 'Unit' },
        ],
    },
    {
        key: 'metode',
        title: 'Metode pelaksanaan',
        fields: [
            { key: 'progress_method', label: 'Metode progres' },
            { key: 'payment_method', label: 'Metode pembayaran' },
        ],
    },
    {
        key: 'pic',
        title: 'Penanggung jawab',
        fields: [{ key: 'pic_user_id', label: 'Penanggung jawab' }],
    },
    {
        key: 'nilai',
        title: 'Nilai',
        fields: [{ key: 'nilai', label: 'Nilai kontrak' }],
    },
    {
        key: 'periode',
        title: 'Periode',
        fields: [
            { key: 'contract_mulai', label: 'Tanggal mulai' },
            { key: 'contract_selesai', label: 'Tanggal selesai' },
        ],
    },
];

/** Bobot isian pada persen kelengkapan; sisanya dicadangkan untuk dokumen di profil. */
export const CONTRACT_FORM_FIELDS_WEIGHT = 90;

/** Ringkasan kelengkapan satu bagian. */
export type ContractSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Tanggal kalender menjadi YYYY-MM-DD, atau string kosong bila tidak valid. */
function toIsoDate(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${value.getFullYear()}-${month}-${day}`;
    }
    const text = String(value ?? '').trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

/** Field dianggap terisi: teks tidak kosong, nilai > 0, atau tanggal kalender valid. */
function isFilled(key: keyof ContractFormValues, value: unknown): boolean {
    if (value === null || value === undefined) return false;
    if (key === 'nilai' || typeof value === 'number') {
        return Number.isFinite(Number(value)) && Number(value) > 0;
    }
    if (key === 'contract_mulai' || key === 'contract_selesai' || key === 'contract_garansi_mulai' || key === 'contract_garansi_selesai') {
        return toIsoDate(value) !== '';
    }
    return String(value).trim() !== '';
}

/** Pesan bila tanggal selesai lebih awal dari tanggal mulai; null bila urutan sah atau salah satu kosong. */
function dateOrderMessage(start: unknown, end: unknown, message: string): string | null {
    const a = toIsoDate(start);
    const b = toIsoDate(end);
    if (a && b && b < a) return message;
    return null;
}

/** Evaluasi kelengkapan per bagian + persen total (maks. 90 sampai dokumen dilengkapi di profil). */
export function evaluateForm(values: ContractFormValues): {
    sections: ContractSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = CONTRACT_FORM_SECTIONS.map((section) => {
        const missing: string[] = [];
        let sectionFilled = 0;
        for (const field of section.fields) {
            if (isFilled(field.key, values[field.key])) {
                sectionFilled += 1;
            } else {
                missing.push(field.label);
            }
        }
        filled += sectionFilled;
        total += section.fields.length;
        return {
            key: section.key,
            title: section.title,
            filled: sectionFilled,
            total: section.fields.length,
            complete: missing.length === 0,
            missing,
        };
    });
    const percent = total === 0 ? 0 : Math.round((filled / total) * CONTRACT_FORM_FIELDS_WEIGHT);
    return { sections, filled, total, percent };
}

/** Validasi sebelum simpan; pesan untuk pengguna atau null bila lolos. */
export function validateForSave(values: ContractFormValues, mode: ContractSaveMode): string | null {
    if (!isFilled('contract_title', values.contract_title)) {
        return 'Judul kontrak wajib diisi.';
    }
    if (String(values.contract_title ?? '').trim().length > 255) {
        return 'Judul kontrak terlalu panjang.';
    }
    const currency = String(values.contract_mata_uang ?? '').trim();
    if (currency && !/^[A-Za-z]{3}$/.test(currency)) {
        return 'Mata uang harus tiga huruf, misalnya IDR.';
    }
    const periode = dateOrderMessage(
        values.contract_mulai,
        values.contract_selesai,
        'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
    );
    if (periode) return periode;
    const garansi = dateOrderMessage(
        values.contract_garansi_mulai,
        values.contract_garansi_selesai,
        'Akhir garansi tidak boleh lebih awal dari awal garansi.',
    );
    if (garansi) return garansi;
    if (mode === 'draft') return null;
    if (!isFilled('contract_type', values.contract_type)) return 'Jenis kontrak wajib dipilih.';
    if (!isFilled('owner_unit_id', values.owner_unit_id)) return 'Unit wajib dipilih.';
    if (!isFilled('progress_method', values.progress_method)) return 'Metode progres wajib dipilih.';
    if (!isFilled('payment_method', values.payment_method)) return 'Metode pembayaran wajib dipilih.';
    if (!isFilled('pic_user_id', values.pic_user_id)) return 'Penanggung jawab wajib dipilih.';
    if (!isFilled('nilai', values.nilai)) return 'Nilai kontrak belum tersedia.';
    if (!isFilled('contract_mulai', values.contract_mulai)) return 'Tanggal mulai wajib diisi.';
    if (!isFilled('contract_selesai', values.contract_selesai)) return 'Tanggal selesai wajib diisi.';
    return null;
}
