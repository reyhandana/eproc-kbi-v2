/** Pesan pengguna modul kertas kerja penyedia. */
export const PPV_MSG = {
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    PAKET_REQUIRED: 'Paket pengadaan wajib dipilih.',
    PAKET_NOT_FOUND: 'Paket tidak ditemukan atau tidak tersedia untuk Anda.',
    VENDOR_MISSING: 'Akun Anda belum terhubung ke data penyedia.',
    VENDOR_REQUIRED: 'Pilih penyedia untuk uji kertas kerja.',
    NOT_PESERTA: 'Anda tidak terdaftar sebagai peserta pada paket ini.',
} as const;

/** Status tahap yang dikenali. */
export const TAHAP_STATUS = new Set(['pending', 'ongoing', 'closed', 'skipped']);

/** Kode tahap yang interaktif bagi penyedia (pintasan modul kerja). */
export const INTERAKTIF_KODE = new Set([
    'aanwijzing',
    'beauty_contest',
    'penawaran_harga',
    'masa_sanggah',
]);

/** Peta kode tahap → modul kerja vendor (navigasi tab). */
export const VENDOR_STAGE_MODULES: Record<
    string,
    { module_id: string; name: string; icon: string; needs_sesi?: boolean }
> = {
    aanwijzing: {
        module_id: 'stage-aanwijzing-process',
        name: 'E-Aanwijzing',
        icon: 'pi pi-desktop',
    },
    beauty_contest: {
        module_id: 'stage-beauty-contest-process',
        name: 'Beauty Contest',
        icon: 'pi pi-star',
        needs_sesi: true,
    },
};

/** UUID v4 sederhana. */
export const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Apakah tahap tampil untuk penyedia: ada modul interaktif atau flag tampil_vendor bukan false.
 * @param kode Kode tahap md_tahap.
 * @param tampilVendor Nilai md_metode_tahap.metode_tahap_tampil_vendor (null = ikut default).
 */
export function tampilUntukVendor(kode: string | null, tampilVendor: boolean | null): boolean {
    const k = String(kode ?? '').toLowerCase();
    if (INTERAKTIF_KODE.has(k)) return true;
    if (tampilVendor === false) return false;
    return true;
}

/**
 * Apakah penyedia boleh membuka pintasan kerja pada status tahap ini.
 * @param status Status paket_tahap.
 * @param moduleKerja Module id kerja atau null.
 */
export function canAct(status: string, moduleKerja: string | null): boolean {
    const st = String(status ?? '');
    if (st !== 'ongoing' && st !== 'closed') return false;
    return !!moduleKerja;
}

/**
 * Resolusi modul kerja dari kode tahap (null bila tidak ada peta).
 * @param kode Kode tahap.
 */
export function moduleKerjaFor(kode: string | null): {
    module_id: string;
    name: string;
    icon: string;
    needs_sesi?: boolean;
} | null {
    const k = String(kode ?? '').toLowerCase();
    return VENDOR_STAGE_MODULES[k] ?? null;
}

/**
 * Tahap aktif default: ongoing interaktif → ongoing → pertama.
 * @param list Daftar tahap UI.
 */
export function pickTahapAktifId(
    list: Array<{ paket_tahap_id: string; status: string; interaktif?: boolean }>,
): string | null {
    if (!list.length) return null;
    const ongoingIx = list.find((t) => t.status === 'ongoing' && t.interaktif);
    if (ongoingIx) return ongoingIx.paket_tahap_id;
    const ongoing = list.find((t) => t.status === 'ongoing');
    if (ongoing) return ongoing.paket_tahap_id;
    return list[0]?.paket_tahap_id ?? null;
}

/** Apakah kode tahap interaktif. */
export function isInteraktif(kode: string | null): boolean {
    return INTERAKTIF_KODE.has(String(kode ?? '').toLowerCase());
}
