import { isValidNpwp } from './eprocVendorHelpers.js';

/** Mode simpan form penyedia: draf (isian minimal) atau lanjutkan (siap diajukan di detail). */
export type VendorSaveMode = 'draft' | 'lanjut';

/** Nilai form yang dievaluasi kelengkapannya (hitungan baris anak dihitung oleh form). */
export type VendorFormValues = {
    vendor_nama?: unknown;
    vendor_npwp?: unknown;
    vendor_kategori?: unknown;
    vendor_email?: unknown;
    vendor_telp?: unknown;
    vendor_bidang_usaha?: unknown;
    /** Perorangan: tab NIB/Akta/Manajerial tidak berlaku. */
    perorangan?: unknown;
    alamat_kantor?: unknown;
    pic_count?: unknown;
    nib_count?: unknown;
    kbli_count?: unknown;
    izin_count?: unknown;
    akta_count?: unknown;
    pengurus_count?: unknown;
    pajak_count?: unknown;
    keuangan_count?: unknown;
    bank_count?: unknown;
    pengalaman_count?: unknown;
};

/** Satu bagian (tab) penilaian: kunci, judul, field wajibnya, dan berlaku bila bukan perorangan. */
export type VendorFormSection = {
    key: string;
    title: string;
    badanOnly?: boolean;
    fields: { key: keyof VendorFormValues; label: string }[];
};

/** Bagian form per tab untuk penilaian kelengkapan. Identitas = satu slot. */
export const VENDOR_FORM_SECTIONS: readonly VendorFormSection[] = [
    {
        key: 'identitas',
        title: 'Identitas',
        fields: [
            { key: 'vendor_nama', label: 'Nama Penyedia' },
            { key: 'vendor_npwp', label: 'NPWP' },
            { key: 'vendor_kategori', label: 'Kategori' },
            { key: 'vendor_email', label: 'Email' },
            { key: 'vendor_telp', label: 'Telepon' },
            { key: 'vendor_bidang_usaha', label: 'Bidang Usaha' },
        ],
    },
    { key: 'pic', title: 'PIC', fields: [{ key: 'pic_count', label: 'Minimal satu PIC' }] },
    { key: 'alamat', title: 'Alamat', fields: [{ key: 'alamat_kantor', label: 'Alamat Kantor' }] },
    {
        key: 'nib',
        title: 'NIB & KBLI',
        badanOnly: true,
        fields: [
            { key: 'nib_count', label: 'Dokumen NIB' },
            { key: 'kbli_count', label: 'KBLI' },
        ],
    },
    { key: 'izin', title: 'Izin lainnya', fields: [{ key: 'izin_count', label: 'Minimal satu izin lainnya' }] },
    { key: 'akta', title: 'Akta', badanOnly: true, fields: [{ key: 'akta_count', label: 'Akta' }] },
    { key: 'manajerial', title: 'Manajerial', badanOnly: true, fields: [{ key: 'pengurus_count', label: 'Data manajerial' }] },
    { key: 'pajak', title: 'Pajak', fields: [{ key: 'pajak_count', label: 'Laporan pajak' }] },
    { key: 'keuangan', title: 'Keuangan', fields: [{ key: 'keuangan_count', label: 'Laporan keuangan' }] },
    { key: 'pembayaran', title: 'Pembayaran', fields: [{ key: 'bank_count', label: 'Rekening bank' }] },
    { key: 'pengalaman', title: 'Pengalaman', fields: [{ key: 'pengalaman_count', label: 'Pengalaman kerja' }] },
];

/** Ringkasan kelengkapan satu bagian. */
export type VendorSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Field dianggap terisi: teks tidak kosong, daftar tidak kosong, angka hitungan > 0. */
function isFilled(key: keyof VendorFormValues, value: unknown): boolean {
    if (value === null || value === undefined) {
        return false;
    }
    if (Array.isArray(value)) {
        return value.length > 0;
    }
    if (typeof value === 'boolean') {
        return value;
    }
    if (key.endsWith('_count') || typeof value === 'number') {
        return Number(value) > 0;
    }
    return String(value).trim() !== '';
}

/** Tab yang berlaku (perorangan menyembunyikan NIB, Akta, Manajerial). */
export function visibleSections(perorangan: unknown): VendorFormSection[] {
    return VENDOR_FORM_SECTIONS.filter((s) => !(s.badanOnly && perorangan === true));
}

/** Identitas = 1 slot. Terisi hanya bila setiap field wajib terisi dan NPWP valid. */
function identitySlot(values: VendorFormValues): { filled: number; missing: string[] } {
    const section = VENDOR_FORM_SECTIONS.find((s) => s.key === 'identitas');
    const missing: string[] = [];
    for (const field of section?.fields ?? []) {
        const value = values[field.key];
        if (field.key === 'vendor_npwp') {
            if (!isFilled(field.key, value) || !isValidNpwp(value)) missing.push(field.label);
            continue;
        }
        if (!isFilled(field.key, value)) missing.push(field.label);
    }
    return { filled: missing.length === 0 ? 1 : 0, missing };
}

/** Evaluasi kelengkapan per tab + persen total. */
export function evaluateForm(values: VendorFormValues): {
    sections: VendorSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    let filled = 0;
    let total = 0;
    const sections = visibleSections(values.perorangan).map((s) => {
        if (s.key === 'identitas') {
            const slot = identitySlot(values);
            filled += slot.filled;
            total += 1;
            return {
                key: s.key,
                title: s.title,
                filled: slot.filled,
                total: 1,
                complete: slot.missing.length === 0,
                missing: slot.missing,
            };
        }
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
export function validateForSave(values: VendorFormValues, mode: VendorSaveMode): string | null {
    if (!isFilled('vendor_nama', values.vendor_nama)) {
        return 'Nama penyedia wajib diisi.';
    }
    if (!isValidNpwp(values.vendor_npwp)) {
        return 'NPWP tidak valid. Isi 15 atau 16 digit angka.';
    }
    if (mode === 'draft') {
        return null;
    }
    if (!isFilled('vendor_npwp', values.vendor_npwp)) {
        return 'NPWP wajib diisi.';
    }
    if (!isFilled('vendor_kategori', values.vendor_kategori)) {
        return 'Pilih minimal satu kategori penyedia.';
    }
    if (!isFilled('alamat_kantor', values.alamat_kantor)) {
        return 'Alamat kantor wajib diisi.';
    }
    return null;
}
