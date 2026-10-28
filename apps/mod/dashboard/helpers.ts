/** Status paket yang dihitung sebagai PIC aktif. */
export const STATUS_AKTIF = ['draft', 'dikembalikan', 'pending', 'ditolak', 'disetujui', 'published', 'berjalan', 'evaluasi'] as const;

/** Ember Draft/siap (belum diumumkan). */
const EMBER_DRAFT_SIAP = ['draft', 'dikembalikan', 'pending', 'ditolak', 'disetujui'] as const;

/** Ember berjalan (sudah diumumkan, belum evaluasi). */
const EMBER_BERJALAN = ['published', 'berjalan'] as const;

/** Normalisasi Date atau string ISO ke tanggal kalender UTC `YYYY-MM-DD`. */
export function toIsoDay(value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        const y = value.getUTCFullYear();
        const m = String(value.getUTCMonth() + 1).padStart(2, '0');
        const d = String(value.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    const s = String(value).trim();
    const head = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (head) return `${head[1]}-${head[2]}-${head[3]}`;
    const parsed = new Date(s);
    if (Number.isNaN(parsed.getTime())) return null;
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** Tenggat aktif: tanggal selesai tahap ongoing, fallback tanggal selesai paket. */
export function resolveTenggat(input: {
    tahapSelesai: unknown;
    paketSelesai: unknown;
}): { tenggat: string | null; sumber: 'tahap' | 'paket' | null } {
    const tahap = toIsoDay(input.tahapSelesai);
    if (tahap) return { tenggat: tahap, sumber: 'tahap' };
    const paket = toIsoDay(input.paketSelesai);
    if (paket) return { tenggat: paket, sumber: 'paket' };
    return { tenggat: null, sumber: null };
}

/** Milidetik UTC tengah malam untuk string `YYYY-MM-DD`. */
function utcMidnightMs(isoDay: string): number {
    const [y, mo, d] = isoDay.split('-').map(Number);
    return Date.UTC(y, mo - 1, d);
}

/** Label relatif tenggat terhadap hari acuan (UTC midnight). */
export function hariRelatif(tenggat: string | null, today: string): string {
    if (!tenggat) return '—';
    const diff = Math.round((utcMidnightMs(tenggat) - utcMidnightMs(today)) / 86400000);
    if (diff === 0) return 'Hari ini';
    if (diff === 1) return 'Besok';
    if (diff > 1) return `Dalam ${diff} hari`;
    return `${Math.abs(diff)} hari lewat`;
}

/** True bila tenggat terisi dan sudah jatuh tempo atau jatuh tempo hari ini. */
export function isPerluTindakan(tenggat: string | null, today: string): boolean {
    if (!tenggat) return false;
    return tenggat <= today;
}

/** True bila tenggat ada dan selisih hari 0…7 (termasuk hari ini). */
export function isSegera(tenggat: string | null, today: string): boolean {
    if (!tenggat) return false;
    const diff = Math.round((utcMidnightMs(tenggat) - utcMidnightMs(today)) / 86400000);
    return diff >= 0 && diff <= 7;
}

/** Format nominal ringkas untuk kartu KPI. */
export function formatNilaiHpsRingkas(value: number): string {
    if (!value) return 'Rp0';
    const abs = Math.abs(value);
    if (abs >= 1_000_000_000) {
        const n = (value / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
        return `Rp${n} M`;
    }
    if (abs >= 1_000_000) {
        const n = (value / 1_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
        return `Rp${n} Jt`;
    }
    return `Rp${Math.round(value).toLocaleString('id-ID')}`;
}

/** Satu ember beban kerja PIC. */
export type BebanKerjaSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Pecahan 4 ember; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    draft_siap: number;
    berjalan: number;
    evaluasi: number;
    selesai_tahun: number;
}): BebanKerjaSection[] {
    const total = counts.draft_siap + counts.berjalan + counts.evaluasi + counts.selesai_tahun;
    const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100));
    return [
        { key: 'draft_siap', title: 'Draft / siap', percent: pct(counts.draft_siap), complete: counts.draft_siap === 0, count: counts.draft_siap },
        { key: 'berjalan', title: 'Berjalan', percent: pct(counts.berjalan), complete: counts.berjalan === 0, count: counts.berjalan },
        { key: 'evaluasi', title: 'Evaluasi', percent: pct(counts.evaluasi), complete: counts.evaluasi === 0, count: counts.evaluasi },
        { key: 'selesai_tahun', title: 'Selesai tahun ini', percent: pct(counts.selesai_tahun), complete: counts.selesai_tahun === 0, count: counts.selesai_tahun },
    ];
}

/** Persen paket PIC aktif yang bukan perlu tindakan. */
export function bebanKerjaAktifPercent(aktif: number, perluTindakan: number): number {
    if (aktif <= 0) return 0;
    const sehat = Math.max(0, aktif - perluTindakan);
    return Math.round((sehat / aktif) * 100);
}

/** Ember status untuk hitungan live. */
export function emberStatusPaket(status: string): 'draft_siap' | 'berjalan' | 'evaluasi' | null {
    if ((EMBER_DRAFT_SIAP as readonly string[]).includes(status)) return 'draft_siap';
    if ((EMBER_BERJALAN as readonly string[]).includes(status)) return 'berjalan';
    if (status === 'evaluasi') return 'evaluasi';
    return null;
}

const STATUS_LABEL: Record<string, string> = {
    draft: 'Draft',
    dikembalikan: 'Revisi',
    pending: 'Proses Persetujuan',
    ditolak: 'Ditolak',
    disetujui: 'Disetujui',
    published: 'Diumumkan',
    berjalan: 'Berjalan',
    evaluasi: 'Evaluasi',
    selesai: 'Selesai',
    dibatalkan: 'Dibatalkan',
    tender_ulang: 'Tender Ulang',
};

/** Label status paket untuk pengguna. */
export function labelPaketStatus(status: string): string {
    return STATUS_LABEL[status] ?? status ?? '—';
}

/** Severity Tag PrimeVue untuk status paket. */
export function severityPaketStatus(
    status: string,
): 'success' | 'info' | 'warn' | 'secondary' | 'danger' {
    if (status === 'selesai' || status === 'disetujui') return 'success';
    if (status === 'published') return 'info';
    if (status === 'berjalan' || status === 'evaluasi' || status === 'pending') return 'warn';
    if (status === 'dibatalkan' || status === 'ditolak' || status === 'dikembalikan') return 'danger';
    return 'secondary';
}

const TIPE_TO_MODULE: Record<string, string> = {
    request: 'request',
    plan: 'plan',
    bast: 'contract-bast',
    kontrak: 'contract-closure',
    po_spk: 'contract-closure',
    agreement: 'contract-closure',
    evaluasi: 'evaluasi',
    penetapan: 'penetapan',
    vendor_blacklist: 'vendor',
    blacklist: 'vendor',
    vendor: 'vendor',
    paket: 'paket',
};

/** Path deep-link modul FW dari tipe dokumen approval. */
export function deepLinkForTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim().toLowerCase();
    return `/m/${TIPE_TO_MODULE[key] ?? 'inbox'}`;
}

/** Label tampilan tipe dokumen. */
export function labelTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim();
    if (!key) return 'Dokumen';
    return key.replace(/_/g, ' ');
}

/** Ambil module_id dari path `/m/{id}`. */
export function moduleIdFromDeepLink(deepLink: string): string {
    const m = String(deepLink ?? '').trim().match(/^\/m\/([^/?#]+)/);
    return m?.[1] ?? 'inbox';
}
