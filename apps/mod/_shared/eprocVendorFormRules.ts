import { formatRequiredFieldsMessage } from './eprocFormValidation.js';
import { isValidNpwp } from './eprocVendorHelpers.js';
import {
    evaluateOnboarding,
    parsePeriodKey,
    resolveBerlakuTipe,
    targetKelengkapanCatalog,
    type KelengkapanCatalogRow,
    type KelengkapanDoc,
    type KelengkapanFacts,
} from './eprocVendorRequirementRules.js';

/** Mode simpan form penyedia: draf (isian minimal) atau lanjutkan (siap diajukan di detail). */
export type VendorSaveMode = 'draft' | 'lanjut';

/** Baris katalog jenis kelengkapan (berkas dan isian). */
export type VendorJenisKelengkapanRow = {
    kode: string;
    nama: string;
    kategori?: string | null;
    group_kode?: string | null;
    input_type?: string | null;
    validity_type?: string | null;
    berlaku_tipe?: string | null;
    is_onboarding_required?: boolean;
    is_counted?: boolean;
    is_critical?: boolean;
    perlu_review?: boolean;
    is_active?: boolean;
    profile_min_count?: number;
    vendor_requirement_type_id?: string;
};

/** Opsi evaluasi kelengkapan (katalog aktif dari server). */
export type EvaluateFormOptions = {
    jenisKelengkapan?: VendorJenisKelengkapanRow[];
};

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
    /** Hitungan dokumen per kode jenis kelengkapan (AKTA_PENDIRIAN, AKTA_AHU, …). */
    type_counts?: Record<string, unknown>;
    pengurus_count?: unknown;
    pajak_count?: unknown;
    keuangan_count?: unknown;
    bank_count?: unknown;
    pengalaman_count?: unknown;
    /** Berkas profil. Bila ada, periode dan nomor dibaca dari sini. */
    dokumen?: Array<Record<string, unknown>>;
    alamat_provinsi?: unknown;
    alamat_kabupaten?: unknown;
    alamat_kota?: unknown;
    /** PIC punya nama dan email atau telepon. Bila tidak diisi, hitungan PIC yang dipakai. */
    pic_ok?: unknown;
    pengurus_ok?: unknown;
};

/** Satu bagian (tab) penilaian: kunci, judul, field wajibnya, dan berlaku bila bukan perorangan. */
export type VendorFormSection = {
    key: string;
    title: string;
    badanOnly?: boolean;
    fields: { key: keyof VendorFormValues; label: string }[];
};

/** Bagian form per tab untuk penilaian kelengkapan. Urutan = strip tab `vendor-profile-edit` (`TAB_ORDER` di rowTabs.js). */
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
    {
        key: 'nib',
        title: 'NIB & KBLI',
        badanOnly: true,
        fields: [
            { key: 'nib_count', label: 'Dokumen NIB' },
            { key: 'kbli_count', label: 'KBLI' },
        ],
    },
    { key: 'akta', title: 'Akta', badanOnly: true, fields: [{ key: 'akta_count', label: 'Akta' }] },
    { key: 'izin', title: 'Izin lainnya', fields: [{ key: 'izin_count', label: 'Minimal satu izin lainnya' }] },
    { key: 'manajerial', title: 'Manajerial', badanOnly: true, fields: [{ key: 'pengurus_count', label: 'Data manajerial' }] },
    { key: 'pajak', title: 'Pajak', fields: [{ key: 'pajak_count', label: 'Minimal 3 laporan pajak' }] },
    { key: 'keuangan', title: 'Keuangan', fields: [{ key: 'keuangan_count', label: 'Minimal 3 laporan keuangan' }] },
    { key: 'pic', title: 'PIC', fields: [{ key: 'pic_count', label: 'Minimal satu PIC' }] },
    { key: 'alamat', title: 'Alamat', fields: [{ key: 'alamat_kantor', label: 'Alamat Kantor' }] },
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

/** Jumlah laporan pajak atau keuangan agar bagian itu dianggap lengkap. Kemutakhiran dicek saat verifikasi. */
const MIN_LAPORAN = 3;

/** Field dianggap terisi: teks tidak kosong, daftar tidak kosong, angka hitungan > 0 (laporan pajak/keuangan minimal 3). */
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
    if (key === 'pajak_count' || key === 'keuangan_count') {
        return Number(value) >= MIN_LAPORAN;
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

/** Hitungan dokumen per kode jenis kelengkapan (selaras join `jenis_kode` / `requirement_type_id`). */
export function buildTypeCounts(
    dokumen: Array<{ requirement_type_id?: unknown; jenis_kode?: unknown }>,
    jenis: VendorJenisKelengkapanRow[],
): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of jenis) {
        const kode = String(t.kode ?? '').trim();
        if (!kode) continue;
        const typeId = String(t.vendor_requirement_type_id ?? '').trim();
        const n = dokumen.filter((d) => {
            if (typeId && String(d.requirement_type_id ?? '') === typeId) return true;
            return String(d.jenis_kode ?? '').trim() === kode;
        }).length;
        out[kode] = n;
    }
    return out;
}

/** Kode isian profil yang tetap dipakai bila katalog berkas belum memuatnya. */
const FORM_CODES = new Set(['IDENTITAS', 'PIC', 'ALAMAT', 'MANAJERIAL', 'PEMBAYARAN', 'PENGALAMAN', 'NPWP']);

/** Susun katalog dari jenis server. Form yang belum dikirim tetap memakai target. */
function catalogFromJenis(jenis?: VendorJenisKelengkapanRow[]): KelengkapanCatalogRow[] {
    const target = targetKelengkapanCatalog();
    if (!jenis?.length) return target;
    const byKode = new Map(target.map((row) => [row.kode, row]));
    const mapped = jenis.map((row) => {
        const kode = String(row.kode ?? '').trim().toUpperCase();
        const base = byKode.get(kode);
        const kategori = String(row.kategori ?? '');
        const groupKode =
            String(row.group_kode ?? '').trim() ||
            base?.groupKode ||
            (kategori === 'pajak' ? 'PAJAK' : kategori === 'keuangan' ? 'KEUANGAN' : 'LEGAL');
        return {
            kode,
            nama: String(row.nama || base?.nama || kode),
            groupKode,
            inputType: String(row.input_type || base?.inputType || 'form_file'),
            validityType: String(row.validity_type || base?.validityType || (kategori === 'pajak' || kategori === 'keuangan' ? 'PERIOD' : 'NONE')),
            berlakuTipe: resolveBerlakuTipe(kode, row.berlaku_tipe ?? base?.berlakuTipe),
            onboarding: row.is_onboarding_required ?? base?.onboarding ?? false,
            counted: row.is_counted ?? base?.counted ?? true,
            critical: row.is_critical ?? base?.critical ?? false,
            perluReview: row.perlu_review ?? base?.perluReview ?? true,
            active: row.is_active !== false,
            profileMinCount: Number(row.profile_min_count ?? base?.profileMinCount ?? 0) || 0,
        } satisfies KelengkapanCatalogRow;
    });
    const codes = new Set(mapped.map((row) => row.kode));
    const forms = target.filter((row) => FORM_CODES.has(row.kode) && row.inputType === 'form' && !codes.has(row.kode));
    return [...forms, ...mapped.filter((row) => row.kode)];
}

/** Teks terisi. */
function textOf(value: unknown): string {
    return String(value ?? '').trim();
}

/** Kategori penyedia terisi (satu nilai atau daftar). */
function hasKategori(value: unknown): boolean {
    if (Array.isArray(value)) return value.some((item) => textOf(item) !== '');
    return textOf(value) !== '';
}

/** Satu berkas dari payload form. */
function docFromRow(row: Record<string, unknown>): KelengkapanDoc {
    const keterangan = row.vendor_dokumen_keterangan ?? row.keterangan;
    return {
        kode: textOf(row.jenis_kode ?? row.kode).toUpperCase(),
        kategori: textOf(row.vendor_dokumen_kategori ?? row.kategori).toLowerCase(),
        periodKey: parsePeriodKey(row.period_key) ?? parsePeriodKey(keterangan),
        nomor: textOf(row.vendor_dokumen_nomor ?? row.nomor) || null,
        hasFile: textOf(row.vendor_dokumen_url ?? row.url) !== '',
        reviewStatus: textOf(row.review_status) || 'draft',
        berlakuSampai: textOf(row.vendor_dokumen_berlaku_sampai) || null,
        approvedVersion: row.review_status === 'approved' || row.approved_version === true,
        hasRequirementType: textOf(row.requirement_type_id) !== '',
    };
}

/** Berkas sintetis dari hitungan jenis bila daftar berkas tidak dikirim. */
function docsFromCounts(values: VendorFormValues): KelengkapanDoc[] {
    const out: KelengkapanDoc[] = [];
    for (const [kode, raw] of Object.entries(values.type_counts ?? {})) {
        if (Number(raw) <= 0) continue;
        const upper = kode.toUpperCase();
        out.push({
            kode: upper,
            kategori: upper === 'NIB' ? 'nib' : upper.startsWith('AKTA') ? 'akta' : upper === 'KTP' ? 'ktp' : '',
            periodKey: null,
            nomor: upper === 'NIB' ? '1234567890123' : '1',
            hasFile: true,
            reviewStatus: 'draft',
            berlakuSampai: null,
            approvedVersion: false,
            hasRequirementType: true,
        });
    }
    return out;
}

/** Fakta isian untuk mesin kelengkapan. */
function factsFromValues(values: VendorFormValues, docs: KelengkapanDoc[]): KelengkapanFacts {
    const jalan = textOf(values.alamat_kantor);
    const provinsi = textOf(values.alamat_provinsi);
    const wilayah = textOf(values.alamat_kabupaten) || textOf(values.alamat_kota);
    const hasNib = docs.some((doc) => (doc.kode === 'NIB' || doc.kategori === 'nib') && /^\d{13}$/.test(String(doc.nomor ?? '')) && doc.hasFile);
    return {
        vendorTipe: values.perorangan === true ? 'perorangan' : 'badan',
        nama: textOf(values.vendor_nama),
        npwp: textOf(values.vendor_npwp),
        hasKategori: hasKategori(values.vendor_kategori),
        email: textOf(values.vendor_email),
        telp: textOf(values.vendor_telp),
        hasBidang: textOf(values.vendor_bidang_usaha) !== '',
        picOk: values.pic_ok === undefined ? Number(values.pic_count ?? 0) > 0 : values.pic_ok === true,
        alamatOk: Boolean(jalan && provinsi && wilayah),
        pengurusOk: values.pengurus_ok === undefined ? Number(values.pengurus_count ?? 0) > 0 : values.pengurus_ok === true,
        kbliCount: Math.max(0, Number(values.kbli_count ?? 0) || 0),
        hasNib: hasNib || Number(values.nib_count ?? 0) > 0,
        bankCount: Math.max(0, Number(values.bank_count ?? 0) || 0),
        pengalamanCount: Math.max(0, Number(values.pengalaman_count ?? 0) || 0),
        today: new Date().toISOString().slice(0, 10),
    };
}

/** Hasil evaluasi form, termasuk persen data dan persen terverifikasi. */
export type VendorFormEvaluation = {
    sections: VendorSectionStatus[];
    filled: number;
    total: number;
    percent: number | null;
    verifiedPercent: number | null;
    configured: boolean;
    canSubmit: boolean;
};

/** Evaluasi kelengkapan memakai mesin onboarding yang sama dengan aktivasi. */
export function evaluateForm(values: VendorFormValues, options?: EvaluateFormOptions): VendorFormEvaluation {
    const docs = Array.isArray(values.dokumen) ? values.dokumen.map((row) => docFromRow(row)) : docsFromCounts(values);
    const result = evaluateOnboarding(catalogFromJenis(options?.jenisKelengkapan), factsFromValues(values, docs), docs);
    return {
        sections: result.sections.map((section) => ({
            key: section.key,
            title: section.title,
            filled: section.filled,
            total: section.total,
            complete: section.complete,
            missing: section.missing,
        })),
        filled: result.filled,
        total: result.total,
        percent: result.dataPercent,
        verifiedPercent: result.verifiedPercent,
        configured: result.configured,
        canSubmit: result.canSubmit,
    };
}

/** Validasi sebelum simpan. Nama wajib. Isian yang terisi dicek formatnya. Tab lain tidak menghalangi pindah. */
export function validateForSave(values: VendorFormValues, mode: VendorSaveMode): string | null {
    void mode;
    if (!isFilled('vendor_nama', values.vendor_nama)) {
        return 'Nama penyedia wajib diisi.';
    }
    if (textOf(values.vendor_npwp) !== '' && !isValidNpwp(values.vendor_npwp)) {
        return 'NPWP minimal 15 digit angka.';
    }
    const email = textOf(values.vendor_email);
    if (email !== '' && !email.includes('@')) {
        return formatRequiredFieldsMessage(['Email']);
    }
    return null;
}

/** Pindah tab dan selesai tidak menahan kelengkapan unit. Simpan tetap menuntut nama. */
export function validateTabStep(
    tabId: string,
    values: VendorFormValues,
    phase: 'step' | 'finish',
    options?: EvaluateFormOptions,
): string | null {
    void tabId;
    void phase;
    void options;
    return validateForSave(values, 'draft');
}
