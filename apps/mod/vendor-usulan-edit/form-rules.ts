/** Nilai form usulan vendor (identitas + PIC teks + justifikasi). */
export type UsulanFormValues = {
    vendor_tipe?: string;
    vendor_nama?: string;
    vendor_npwp?: string;
    vendor_email?: string;
    vendor_telp?: string;
    vendor_alamat?: string;
    vendor_kategori?: string[];
    vendor_pic_nama?: string;
    vendor_pic_telp?: string;
    vendor_pic_email?: string;
    vendor_usulan_justifikasi?: string;
};

/** Mode simpan: draft minimal | lanjut (nama + justifikasi). */
export type UsulanSaveMode = 'draft' | 'lanjut';

/** Bagian form untuk checklist kelengkapan. */
export const USULAN_FORM_SECTIONS = [
    { id: 'identitas', label: 'Identitas', fields: ['vendor_tipe', 'vendor_nama'] as const },
    { id: 'justifikasi', label: 'Justifikasi', fields: ['vendor_usulan_justifikasi'] as const },
    { id: 'pic', label: 'Kontak PIC', fields: ['vendor_pic_nama'] as const },
] as const;

/** Apakah field terisi (teks non-kosong atau array non-kosong). */
function filled(v: unknown): boolean {
    if (Array.isArray(v)) return v.length > 0;
    return String(v ?? '').trim() !== '';
}

/** Hitung kelengkapan form usulan. */
export function evaluateForm(values: UsulanFormValues): {
    percent: number;
    sections: { id: string; label: string; filled: number; total: number; missing: string[] }[];
} {
    const sections = USULAN_FORM_SECTIONS.map((sec) => {
        const missing: string[] = [];
        let n = 0;
        for (const f of sec.fields) {
            if (filled(values[f])) n += 1;
            else missing.push(f);
        }
        return {
            id: sec.id,
            label: sec.label,
            filled: n,
            total: sec.fields.length,
            missing,
        };
    });
    const filledAll = sections.reduce((a, s) => a + s.filled, 0);
    const totalAll = sections.reduce((a, s) => a + s.total, 0);
    const percent = totalAll === 0 ? 0 : Math.min(100, Math.round((filledAll / totalAll) * 100));
    return { percent, sections };
}

/** Validasi sebelum simpan. Draft: nama; lanjut: + justifikasi. */
export function validateForSave(values: UsulanFormValues, mode: UsulanSaveMode): string | null {
    if (!filled(values.vendor_nama)) {
        return 'Nama penyedia wajib diisi.';
    }
    const tipe = String(values.vendor_tipe ?? '').trim();
    if (tipe !== '' && tipe !== 'badan' && tipe !== 'perorangan') {
        return 'Jenis penyedia tidak valid.';
    }
    if (mode === 'lanjut' && !filled(values.vendor_usulan_justifikasi)) {
        return 'Justifikasi usulan wajib diisi.';
    }
    return null;
}
