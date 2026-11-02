/** Jenis kelengkapan yang masuk hitungan persen terverifikasi. */
export type CountedRequirement = {
    kode: string;
    weight: number;
    counted: boolean;
    critical: boolean;
    /** Berlaku untuk tipe penyedia ini (perorangan menyembunyikan sebagian). */
    applicable: boolean;
    /** Ada versi disetujui yang masih berlaku. */
    approvedUsable: boolean;
};

/** Hasil persen terverifikasi berbobot. */
export type VerifiedCompletion = {
    percent: number;
    criticalMissing: string[];
};

/** Pembilang/penyebut hanya jenis counted dan applicable. Pending tidak menaikkan pembilang. */
export function verifiedCompletion(items: CountedRequirement[]): VerifiedCompletion {
    let num = 0;
    let den = 0;
    const criticalMissing: string[] = [];
    for (const item of items) {
        if (!item.applicable) continue;
        if (item.critical && !item.approvedUsable) criticalMissing.push(item.kode);
        if (!item.counted) continue;
        const weight = Number(item.weight);
        const w = Number.isFinite(weight) && weight > 0 ? weight : 0;
        den += w;
        if (item.approvedUsable) num += w;
    }
    const percent = den === 0 ? 0 : Math.round((num / den) * 100);
    return { percent, criticalMissing };
}

/** Aktivasi ditolak sampai setiap butir wajib (bukan bagian profil opsional) disetujui. */
export function aktivasiDitahanWajib(result: Pick<OnboardingEvaluation, 'configured' | 'verifiedPercent' | 'sections'>): string | null {
    if (!result.configured || result.verifiedPercent == null) {
        return 'Kelengkapan wajib belum dikonfigurasi.';
    }
    const belum = result.sections.filter((section) => !section.profileOnly && !section.verified).map((section) => section.title);
    if (belum.length > 0) {
        return `Kelengkapan wajib belum disetujui: ${belum.join(', ')}.`;
    }
    if (result.verifiedPercent < 100) {
        return 'Kelengkapan wajib belum seluruhnya disetujui.';
    }
    return null;
}

/** Aktivasi pertama ditolak bila di bawah ambang atau item kritis belum disetujui. */
export function activationBlocked(percent: number, minimum: number, criticalMissing: string[]): string | null {
    const min = Number.isFinite(minimum) ? minimum : 90;
    if (criticalMissing.length > 0) {
        return 'Item kritis belum disetujui.';
    }
    if (percent < min) {
        return `Kelengkapan terverifikasi ${percent}% belum mencapai ambang ${min}%.`;
    }
    return null;
}

/** Satu sumber mapping untuk satu persyaratan. */
export type MapSource = {
    kode: string;
    operator: 'all' | 'any' | 'conditional';
    selected: boolean;
};

/**
 * Pemenuhan sumber profil.
 * `all` menuntut setiap sumber terpilih. `any` menuntut salah satu.
 * `conditional` disimpan dan pada irisan ini dianggap opsional.
 */
export function profileSourcesSatisfied(sources: MapSource[]): boolean {
    const all = sources.filter((s) => s.operator === 'all');
    const any = sources.filter((s) => s.operator === 'any');
    if (all.some((s) => !s.selected)) return false;
    if (any.length > 0 && !any.some((s) => s.selected)) return false;
    return true;
}

/** Keputusan review per versi. Revisi dan tolak wajib catatan. */
export function assertReviewDecision(decision: string, notes: string): 'approve' | 'revision' | 'reject' {
    const d = String(decision ?? '').trim();
    if (d !== 'approve' && d !== 'revision' && d !== 'reject') {
        throw new Error('Keputusan tidak dikenal.');
    }
    if ((d === 'revision' || d === 'reject') && notes.trim() === '') {
        throw new Error('Catatan wajib diisi.');
    }
    return d;
}

/** Status versi setelah keputusan. */
export function reviewStatusFor(decision: 'approve' | 'revision' | 'reject'): 'approved' | 'revision_required' | 'rejected' {
    if (decision === 'approve') return 'approved';
    if (decision === 'revision') return 'revision_required';
    return 'rejected';
}

/** Tipe penyedia pada profil. */
export type VendorTipeKelengkapan = 'perorangan' | 'badan';

/** Untuk siapa satu jenis masuk penyebut onboarding. */
export type BerlakuTipeKelengkapan = 'perorangan' | 'badan' | 'semua';

/** Baris katalog `vendor_requirement_type` yang dibaca mesin. */
export type KelengkapanCatalogRow = {
    kode: string;
    nama: string;
    groupKode: string;
    inputType: string;
    validityType: string;
    berlakuTipe: BerlakuTipeKelengkapan;
    onboarding: boolean;
    counted: boolean;
    critical: boolean;
    perluReview: boolean;
    active: boolean;
    /** Minimum baris/data profil (bank, pengalaman, …) bila dihitung kelengkapan data tanpa onboarding. */
    profileMinCount?: number;
};

/** Satu berkas atau jejak versi pada profil. */
export type KelengkapanDoc = {
    kode: string;
    kategori: string;
    periodKey: string | null;
    nomor: string | null;
    hasFile: boolean;
    reviewStatus: string;
    berlakuSampai: string | null;
    approvedVersion: boolean;
    /** Kosong pada baris akta lama yang belum punya jenis. */
    hasRequirementType: boolean;
};

/** Fakta isian profil di luar berkas. */
export type KelengkapanFacts = {
    vendorTipe: VendorTipeKelengkapan;
    nama: string;
    npwp: string;
    hasKategori: boolean;
    email: string;
    telp: string;
    hasBidang: boolean;
    picOk: boolean;
    alamatOk: boolean;
    pengurusOk: boolean;
    kbliCount: number;
    hasNib: boolean;
    /** Rekening bank (profil); masuk persen data, bukan onboarding kepatuhan. */
    bankCount: number;
    /** Baris pengalaman (profil); masuk persen data, bukan onboarding kepatuhan. */
    pengalamanCount: number;
    today?: string;
};

/** Satu unit penyebut yang ditampilkan di panel. */
export type KelengkapanUnit = {
    key: string;
    title: string;
    filled: number;
    total: number;
    verifiedFilled: number;
    complete: boolean;
    verified: boolean;
    critical: boolean;
    missing: string[];
    /** Bagian hanya untuk persen profil, bukan syarat ajuan/kepatuhan. */
    profileOnly?: boolean;
};

/** Hasil satu evaluasi onboarding. */
export type OnboardingEvaluation = {
    configured: boolean;
    dataPercent: number | null;
    verifiedPercent: number | null;
    filled: number;
    verifiedFilled: number;
    total: number;
    sections: KelengkapanUnit[];
    missingData: string[];
    criticalMissing: string[];
    canSubmit: boolean;
};

/** Cadangan bila katalog belum mengisi profile_min_count untuk kolam periode. */
const PERIOD_SLOTS_FALLBACK = 3;

/** Urutan tampilan unit agar panel mengikuti tab profil. */
const SECTION_ORDER = ['identitas', 'ktp', 'nib', 'kbli', 'akta', 'akta_ahu', 'akta_perubahan', 'izin', 'manajerial', 'pajak', 'keuangan', 'pic', 'alamat', 'pembayaran', 'pengalaman'];

/** Digit angka NPWP, tanpa tanda baca. */
export function npwpDigits(value: unknown): string {
    return String(value ?? '').replace(/\D/g, '');
}

/** NPWP terisi sah bila minimal 15 digit. Kosong bukan sah. */
export function npwpLengkap(value: unknown): boolean {
    return npwpDigits(value).length >= 15;
}

/** Kunci bulan `YYYY-MM`, atau null bila bukan periode. */
export function parsePeriodKey(value: unknown): string | null {
    const text = String(value ?? '').trim();
    const match = text.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
    return match ? `${match[1]}-${match[2]}` : null;
}

/** Kunci instance repository: periode memakai bulan, berkas berulang memakai id dokumen. */
export function requirementInstanceKey(validityType: string, repeatable: boolean, docId: string, periodKey: string | null): string | null {
    if (validityType === 'PERIOD') return parsePeriodKey(periodKey);
    if (repeatable && docId) return docId;
    return null;
}

/** Jenis masuk penyebut untuk tipe penyedia ini. NPWP tidak menambah slot kedua. PIC hanya untuk badan usaha. */
export function jenisMasukPenyebut(row: KelengkapanCatalogRow, vendorTipe: VendorTipeKelengkapan): boolean {
    if (!row.active || !row.counted || !row.onboarding) return false;
    if (row.kode === 'NPWP') return false;
    if (row.kode === 'PIC' && vendorTipe === 'perorangan') return false;
    if (row.berlakuTipe === 'semua') return true;
    return row.berlakuTipe === vendorTipe;
}

/** Satu baris katalog target. */
function catalogRow(
    kode: string,
    nama: string,
    groupKode: string,
    inputType: string,
    validityType: string,
    berlakuTipe: BerlakuTipeKelengkapan,
    onboarding: boolean,
    critical: boolean,
    perluReview: boolean,
    profileMinCount = 0,
): KelengkapanCatalogRow {
    return {
        kode,
        nama,
        groupKode,
        inputType,
        validityType,
        berlakuTipe,
        onboarding,
        counted: true,
        critical,
        perluReview,
        active: true,
        profileMinCount,
    };
}

/** Katalog target setelah seed kelengkapan. Dipakai tes dan form sebelum daftar jenis termuat. */
export function targetKelengkapanCatalog(): KelengkapanCatalogRow[] {
    return [
        catalogRow('IDENTITAS', 'Identitas', 'PROFIL', 'form', 'NONE', 'semua', true, true, false),
        catalogRow('PIC', 'PIC', 'PROFIL', 'form', 'NONE', 'badan', true, false, false),
        catalogRow('ALAMAT', 'Alamat', 'PROFIL', 'form', 'NONE', 'semua', true, false, false),
        catalogRow('KTP', 'KTP', 'PROFIL', 'form_file', 'NONE', 'perorangan', true, true, true),
        catalogRow('NIB', 'NIB', 'LEGAL', 'form_file', 'EXPIRY_DATE', 'badan', true, true, true),
        catalogRow('KBLI', 'KBLI', 'LEGAL', 'form', 'NONE', 'badan', true, false, false),
        catalogRow('AKTA_PENDIRIAN', 'Akta Pendirian', 'LEGAL', 'form_file', 'NONE', 'badan', true, true, true),
        catalogRow('AKTA_PERUBAHAN', 'Akta Perubahan', 'LEGAL', 'form_file', 'NONE', 'badan', false, false, true),
        catalogRow('AKTA_AHU', 'Pengesahan/Penerimaan AHU', 'LEGAL', 'form_file', 'NONE', 'badan', false, false, true),
        catalogRow('MANAJERIAL', 'Manajerial', 'LEGAL', 'form', 'NONE', 'badan', true, false, false),
        catalogRow('IZIN', 'Izin Usaha', 'LEGAL', 'form_file', 'EXPIRY_DATE', 'semua', true, false, true),
        catalogRow('LAP_PAJAK', 'Laporan Pajak', 'PAJAK', 'form_file', 'PERIOD', 'badan', true, false, true, 3),
        catalogRow('LAP_KEUANGAN', 'Laporan Keuangan', 'KEUANGAN', 'form_file', 'PERIOD', 'badan', true, false, true, 3),
        catalogRow('LAP_KEUANGAN_AUDIT', 'Laporan Keuangan Audited', 'KEUANGAN', 'form_file', 'PERIOD', 'badan', true, false, true, 3),
        catalogRow('LAP_KEUANGAN_NONAUDIT', 'Laporan Keuangan Non-Audited', 'KEUANGAN', 'form_file', 'PERIOD', 'badan', true, false, true, 3),
        catalogRow('PEMBAYARAN', 'Pembayaran', 'PEMBAYARAN', 'form', 'NONE', 'semua', false, false, false, 1),
        catalogRow('PENGALAMAN', 'Pengalaman', 'PENGALAMAN', 'form', 'NONE', 'semua', false, false, false, 1),
        catalogRow('NPWP', 'NPWP', 'LEGAL', 'form', 'NONE', 'semua', true, true, true),
    ];
}

/** Berlaku tipe dari nilai katalog, atau dari katalog target bila kolom belum ada. */
export function resolveBerlakuTipe(kode: string, raw: unknown): BerlakuTipeKelengkapan {
    const text = String(raw ?? '').trim();
    if (text === 'perorangan' || text === 'badan' || text === 'semua') return text;
    return targetKelengkapanCatalog().find((row) => row.kode === kode)?.berlakuTipe ?? 'semua';
}

/** Berkas kedaluwarsa pada tanggal acuan. */
function docExpired(doc: KelengkapanDoc, today: string): boolean {
    const until = String(doc.berlakuSampai ?? '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(until) && until < today;
}

/** Berkas boleh mengisi kelengkapan data. */
function docDataOk(doc: KelengkapanDoc, today: string): boolean {
    if (doc.reviewStatus === 'rejected') return false;
    return !docExpired(doc, today);
}

/** Berkas mengisi kelengkapan terverifikasi. */
function docVerifiedOk(doc: KelengkapanDoc, today: string, perluReview: boolean): boolean {
    if (!docDataOk(doc, today)) return false;
    if (!perluReview) return true;
    return doc.approvedVersion && doc.reviewStatus === 'approved';
}

/** Dokumen yang cocok dengan satu kode jenis. Akta lama tanpa jenis dihitung sebagai pendirian. */
function docsForKode(kode: string, docs: KelengkapanDoc[]): KelengkapanDoc[] {
    return docs.filter((doc) => {
        if (doc.kode === kode) return true;
        if (doc.kode) return false;
        if (kode === 'AKTA_PENDIRIAN' && doc.kategori === 'akta' && !doc.hasRequirementType) return true;
        if (kode === 'NIB' && doc.kategori === 'nib') return true;
        if (kode === 'KTP' && doc.kategori === 'ktp') return true;
        return false;
    });
}

/** Unit isian form satu slot. Tanpa tinjauan, data lengkap sama dengan terverifikasi. */
function formUnit(row: KelengkapanCatalogRow, key: string, ok: boolean, missingLabel: string): KelengkapanUnit {
    return {
        key,
        title: row.nama,
        filled: ok ? 1 : 0,
        total: 1,
        verifiedFilled: ok ? 1 : 0,
        complete: ok,
        verified: ok,
        critical: row.critical,
        missing: ok ? [] : [missingLabel],
    };
}

/** Status yang masih harus ditinjau. Penolakan sudah selesai dicek. */
const OPEN_REVIEW = new Set(['draft', 'pending_review', 'revision_required']);

/**
 * Kelengkapan berulang minimal satu.
 * Satu berkas mengisi slot, tetapi setiap penambahan yang belum disetujui menahan verifikasi.
 */
function minOneReviewedUnit(
    row: KelengkapanCatalogRow,
    key: string,
    docs: KelengkapanDoc[],
    today: string,
    ok: (doc: KelengkapanDoc) => boolean,
): KelengkapanUnit {
    const live = docsForKode(row.kode, docs).filter(ok).filter((doc) => doc.reviewStatus !== 'rejected');
    const data = live.some((doc) => docDataOk(doc, today));
    const approved = live.some((doc) => docVerifiedOk(doc, today, row.perluReview));
    const open = live.some((doc) => OPEN_REVIEW.has(doc.reviewStatus));
    const verified = approved && !open;
    return {
        key,
        title: row.nama,
        filled: data ? 1 : 0,
        total: 1,
        verifiedFilled: verified ? 1 : 0,
        complete: data,
        verified,
        critical: row.critical,
        missing: data ? [] : [row.nama],
    };
}

/** Unit berkas satu slot. */
function fileUnit(
    row: KelengkapanCatalogRow,
    key: string,
    docs: KelengkapanDoc[],
    today: string,
    ok: (doc: KelengkapanDoc) => boolean,
): KelengkapanUnit {
    const matched = docsForKode(row.kode, docs).filter(ok);
    const data = matched.some((doc) => docDataOk(doc, today));
    // Versi lama yang sudah disetujui tidak menutup draf, tinjauan, atau revisi yang masih terbuka.
    const open = matched.some((doc) => OPEN_REVIEW.has(doc.reviewStatus));
    const verified = !open && matched.some((doc) => docVerifiedOk(doc, today, row.perluReview));
    return {
        key,
        title: row.nama,
        filled: data ? 1 : 0,
        total: 1,
        verifiedFilled: verified ? 1 : 0,
        complete: data,
        verified,
        critical: row.critical,
        missing: data ? [] : [row.nama],
    };
}

/** Jumlah bulan berbeda dari katalog (profile_min_count); bila kosong, cadangan 3. */
function periodSlotCount(rows: KelengkapanCatalogRow[]): number {
    const fromCatalog = Math.max(0, ...rows.map((row) => Number(row.profileMinCount ?? 0) || 0));
    return fromCatalog > 0 ? fromCatalog : PERIOD_SLOTS_FALLBACK;
}

/** Kolam periode bersama satu kelompok. Dua berkas pada bulan yang sama mengisi satu slot. */
function periodPool(groupKode: string, title: string, rows: KelengkapanCatalogRow[], docs: KelengkapanDoc[], today: string): KelengkapanUnit {
    const slots = periodSlotCount(rows);
    const codes = new Set(rows.map((row) => row.kode));
    const critical = rows.some((row) => row.critical);
    const perluReview = rows.some((row) => row.perluReview);
    const matched = docs.filter((doc) => {
        if (codes.has(doc.kode)) return true;
        if (doc.kode) return false;
        if (groupKode === 'PAJAK' && doc.kategori === 'pajak') return true;
        if (groupKode === 'KEUANGAN' && doc.kategori === 'keuangan') return true;
        return false;
    });
    const dataKeys = new Set(matched.filter((doc) => doc.periodKey && docDataOk(doc, today)).map((doc) => doc.periodKey as string));
    const verifiedKeys = new Set(
        matched.filter((doc) => doc.periodKey && docVerifiedOk(doc, today, perluReview)).map((doc) => doc.periodKey as string),
    );
    const filled = Math.min(slots, dataKeys.size);
    const verifiedFilledRaw = Math.min(slots, verifiedKeys.size);
    // Satu berkas periode yang masih terbuka menahan seluruh kolam, meski bulan lain sudah disetujui.
    const open = matched.some((doc) => OPEN_REVIEW.has(doc.reviewStatus));
    const verifiedFilled = open ? Math.min(verifiedFilledRaw, Math.max(slots - 1, 0)) : verifiedFilledRaw;
    return {
        key: groupKode === 'PAJAK' ? 'pajak' : 'keuangan',
        title,
        filled,
        total: slots,
        verifiedFilled,
        complete: filled >= slots,
        verified: verifiedFilled >= slots,
        critical,
        missing: filled >= slots ? [] : [`${title} (${filled}/${slots} bulan)`],
    };
}

/** Jenis masuk penyebut profil data (bukan onboarding): is_counted + profile_min_count dari katalog. */
function jenisMasukProfilData(row: KelengkapanCatalogRow, vendorTipe: VendorTipeKelengkapan): boolean {
    if (!row.active || !row.counted || row.onboarding) return false;
    if ((row.profileMinCount ?? 0) <= 0) return false;
    if (row.berlakuTipe === 'semua') return true;
    return row.berlakuTipe === vendorTipe;
}

/** Pemetaan kode katalog → jumlah baris di profil penyedia. */
const PROFILE_ITEM_COUNT: Partial<Record<string, keyof Pick<KelengkapanFacts, 'bankCount' | 'pengalamanCount'>>> = {
    PEMBAYARAN: 'bankCount',
    PENGALAMAN: 'pengalamanCount',
};

/** Kunci section UI profil (tab sidebar). */
const PROFILE_SECTION_KEY: Partial<Record<string, string>> = {
    PEMBAYARAN: 'pembayaran',
    PENGALAMAN: 'pengalaman',
};

/** Bagian profil opsional dari katalog DB: dihitung persen data, bukan syarat onboarding/kepatuhan. */
function profileCompletenessSections(catalog: KelengkapanCatalogRow[], facts: KelengkapanFacts): KelengkapanUnit[] {
    const sections: KelengkapanUnit[] = [];
    for (const row of catalog) {
        if (!jenisMasukProfilData(row, facts.vendorTipe)) continue;
        const min = Math.max(1, Number(row.profileMinCount ?? 1));
        const countKey = PROFILE_ITEM_COUNT[row.kode];
        const count = countKey ? Math.max(0, Number(facts[countKey] ?? 0)) : 0;
        const ok = count >= min;
        const filled = ok ? min : Math.min(count, min);
        sections.push({
            key: PROFILE_SECTION_KEY[row.kode] ?? row.kode.toLowerCase(),
            title: row.nama,
            filled,
            total: min,
            verifiedFilled: filled,
            complete: ok,
            verified: ok,
            critical: false,
            missing: ok ? [] : [row.nama],
            profileOnly: true,
        });
    }
    return sections;
}

/** Evaluasi kelengkapan onboarding dari katalog, fakta, dan berkas. */
export function evaluateOnboarding(catalog: KelengkapanCatalogRow[], facts: KelengkapanFacts, docs: KelengkapanDoc[]): OnboardingEvaluation {
    const today = facts.today ?? new Date().toISOString().slice(0, 10);
    const applicable = catalog.filter((row) => jenisMasukPenyebut(row, facts.vendorTipe));
    const sections: KelengkapanUnit[] = [];
    const consumed = new Set<string>();
    const byGroup = new Map<string, KelengkapanCatalogRow[]>();
    for (const row of applicable) {
        if (row.validityType !== 'PERIOD') continue;
        const list = byGroup.get(row.groupKode) ?? [];
        list.push(row);
        byGroup.set(row.groupKode, list);
        consumed.add(row.kode);
    }
    for (const [groupKode, rows] of byGroup) {
        const title = groupKode === 'PAJAK' ? 'Pajak' : 'Keuangan';
        sections.push(periodPool(groupKode, title, rows, docs, today));
    }
    for (const row of applicable) {
        if (consumed.has(row.kode)) continue;
        if (row.kode === 'IDENTITAS') {
            const ok = Boolean(
                facts.nama.trim() && npwpLengkap(facts.npwp) && facts.hasKategori && facts.email.trim() && facts.telp.trim() && facts.hasBidang,
            );
            const missing: string[] = [];
            if (!facts.nama.trim()) missing.push('Nama Penyedia');
            if (!npwpLengkap(facts.npwp)) missing.push('NPWP');
            if (!facts.hasKategori) missing.push('Kategori');
            if (!facts.email.trim()) missing.push('Email');
            if (!facts.telp.trim()) missing.push('Telepon');
            if (!facts.hasBidang) missing.push('Bidang Usaha');
            sections.push({
                key: 'identitas',
                title: row.nama,
                filled: ok ? 1 : 0,
                total: 1,
                verifiedFilled: ok ? 1 : 0,
                complete: ok,
                verified: ok,
                critical: row.critical,
                missing,
            });
            continue;
        }
        if (row.kode === 'PIC') {
            sections.push(formUnit(row, 'pic', facts.picOk, 'Minimal satu PIC'));
            continue;
        }
        if (row.kode === 'ALAMAT') {
            sections.push(formUnit(row, 'alamat', facts.alamatOk, 'Alamat utama'));
            continue;
        }
        if (row.kode === 'MANAJERIAL') {
            sections.push(formUnit(row, 'manajerial', facts.pengurusOk, 'Data manajerial'));
            continue;
        }
        if (row.kode === 'KBLI') {
            sections.push(formUnit(row, 'kbli', facts.kbliCount > 0 && facts.hasNib, 'KBLI pada NIB'));
            continue;
        }
        if (row.kode === 'NIB') {
            sections.push(
                fileUnit(row, 'nib', docs, today, (doc) => /^\d{13}$/.test(String(doc.nomor ?? '').trim()) && doc.hasFile),
            );
            continue;
        }
        if (row.kode === 'KTP') {
            sections.push(fileUnit(row, 'ktp', docs, today, (doc) => String(doc.nomor ?? '').trim() !== '' && doc.hasFile));
            continue;
        }
        if (row.kode === 'AKTA_PENDIRIAN') {
            sections.push(fileUnit(row, 'akta', docs, today, (doc) => doc.hasFile || String(doc.nomor ?? '').trim() !== ''));
            continue;
        }
        if (row.kode === 'IZIN') {
            sections.push(
                minOneReviewedUnit(row, 'izin', docs, today, (doc) => doc.hasFile || String(doc.nomor ?? '').trim() !== ''),
            );
            continue;
        }
        sections.push(
            fileUnit(row, row.kode.toLowerCase(), docs, today, (doc) => doc.hasFile || String(doc.nomor ?? '').trim() !== ''),
        );
    }
    sections.sort((a, b) => {
        const ia = SECTION_ORDER.indexOf(a.key);
        const ib = SECTION_ORDER.indexOf(b.key);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const onboardingTotal = sections.reduce((sum, section) => sum + section.total, 0);
    const onboardingFilled = sections.reduce((sum, section) => sum + section.filled, 0);
    const onboardingVerifiedFilled = sections.reduce((sum, section) => sum + section.verifiedFilled, 0);
    sections.push(...profileCompletenessSections(catalog, facts));
    sections.sort((a, b) => {
        const ia = SECTION_ORDER.indexOf(a.key);
        const ib = SECTION_ORDER.indexOf(b.key);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const total = sections.reduce((sum, section) => sum + section.total, 0);
    const filled = sections.reduce((sum, section) => sum + section.filled, 0);
    const npwpRow = catalog.find((row) => row.kode === 'NPWP' && row.active && row.critical && row.onboarding);
    const npwpBerlaku = !npwpRow || npwpRow.berlakuTipe === 'semua' || npwpRow.berlakuTipe === facts.vendorTipe;
    const criticalMissing = sections
        .filter((section) => !section.profileOnly)
        .filter((section) => section.critical && !section.verified)
        .map((section) => section.title);
    const hasIdentitas = sections.some((section) => section.key === 'identitas');
    if (npwpRow && npwpBerlaku && !hasIdentitas && !npwpLengkap(facts.npwp)) criticalMissing.push(npwpRow.nama);
    const missingData = sections
        .filter((section) => !section.profileOnly)
        .filter((section) => !section.complete)
        .flatMap((section) => section.missing);
    const configured = onboardingTotal > 0;
    return {
        configured,
        dataPercent: configured ? Math.round((100 * filled) / total) : null,
        verifiedPercent: configured ? Math.round((100 * onboardingVerifiedFilled) / onboardingTotal) : null,
        filled,
        verifiedFilled: onboardingVerifiedFilled,
        total,
        sections,
        missingData,
        criticalMissing,
        canSubmit: configured && missingData.length === 0,
    };
}

/** Satu syarat tender yang dinilai terhadap profil atau unggahan. */
export type TenderNeed = {
    kode: string;
    sourceMode: string;
    jenisDokumenKode: string | null;
    maps: { kelengkapanKode: string; operator: 'all' | 'any' | 'conditional' }[];
};

/** Berkas yang boleh memenuhi syarat. */
export type TenderEvidence = {
    kelengkapanKode: string;
    jenisDokumenKode: string | null;
    vendorDokumenId: string | null;
    usable: boolean;
    origin: 'profile' | 'upload';
};

/** Hasil pemenuhan satu syarat. */
export type TenderFulfillment = {
    kode: string;
    satisfied: boolean;
    via: 'profile' | 'upload' | null;
    vendorDokumenId: string | null;
};

/** Pemenuhan syarat tender. Kolam tiga bulan onboarding tidak ikut ke syarat ini. */
export function evaluateTenderRequirements(needs: TenderNeed[], evidence: TenderEvidence[]): TenderFulfillment[] {
    return needs.map((need) => {
        if (need.sourceMode === 'tender_upload') {
            const upload = evidence.find(
                (item) => item.origin === 'upload' && item.usable && item.jenisDokumenKode === need.jenisDokumenKode,
            );
            return {
                kode: need.kode,
                satisfied: Boolean(upload),
                via: upload ? 'upload' : null,
                vendorDokumenId: upload?.vendorDokumenId ?? null,
            };
        }
        const sources: MapSource[] = need.maps.map((map) => ({
            kode: map.kelengkapanKode,
            operator: map.operator,
            selected: evidence.some((item) => item.origin === 'profile' && item.usable && item.kelengkapanKode === map.kelengkapanKode),
        }));
        const profileHit = evidence.find(
            (item) =>
                item.origin === 'profile' &&
                item.usable &&
                need.maps.some((map) => map.kelengkapanKode === item.kelengkapanKode && map.operator !== 'conditional'),
        );
        if (need.maps.length > 0 && profileSourcesSatisfied(sources)) {
            return { kode: need.kode, satisfied: true, via: 'profile', vendorDokumenId: profileHit?.vendorDokumenId ?? null };
        }
        if (need.sourceMode === 'profile_or_upload') {
            const upload = evidence.find(
                (item) => item.origin === 'upload' && item.usable && Boolean(need.jenisDokumenKode) && item.jenisDokumenKode === need.jenisDokumenKode,
            );
            if (upload) return { kode: need.kode, satisfied: true, via: 'upload', vendorDokumenId: upload.vendorDokumenId };
        }
        return { kode: need.kode, satisfied: false, via: null, vendorDokumenId: null };
    });
}
