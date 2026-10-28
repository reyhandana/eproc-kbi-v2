import type { Knex } from 'knex';

/**
 * Kelayakan paket & penyedia untuk apply tender terbuka — dipakai modul `tender`, `paket-pekerjaan`, dan portal publik.
 * Fungsi murni (tanpa akses DB), kecuali `applyKnexMetodeTerbukaFilter`.
 */

/** Status paket yang tampil di portal publik. */
export const PAKET_STATUS_PUBLIK = ['published', 'berjalan'] as const;

/** Normalisasi array KBLI dari PG/JS/string. */
export function normalizeKbliList(raw: unknown): string[] {
    if (raw === null || raw === undefined) {
        return [];
    }
    if (Array.isArray(raw)) {
        return raw.map((x) => String(x ?? '').trim()).filter((x) => x !== '');
    }
    if (typeof raw === 'string') {
        const text = raw.trim();
        if (text === '' || text === '{}' || text === '[]') {
            return [];
        }
        if (text.startsWith('{') && text.endsWith('}')) {
            return text
                .slice(1, -1)
                .split(',')
                .map((s) => s.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1'))
                .filter((s) => s !== '');
        }
        return text
            .split(/[,;\s]+/)
            .map((s) => s.trim())
            .filter((s) => s !== '');
    }
    return [];
}

/**
 * Filter KBLI apply terbuka:
 * - paket_kbli null/empty → izinkan semua
 * - terisi → irisan non-kosong dengan vendor_kbli
 */
export function kbliIntersects(paketKbli: unknown, vendorKbli: unknown): boolean {
    const paket = normalizeKbliList(paketKbli);
    if (paket.length === 0) {
        return true;
    }
    const vendor = normalizeKbliList(vendorKbli);
    if (vendor.length === 0) {
        return false;
    }
    const set = new Set(vendor.map((x) => x.toLowerCase()));
    return paket.some((x) => set.has(x.toLowerCase()));
}

/**
 * Heuristik metode terbuka vs terbatas dari kode/nama.
 * terbatas / penunjukan → bukan terbuka.
 * terbuka / umum / lelang → terbuka.
 * kode/nama persis "tender" → terbuka. Default: bukan terbuka (apply ditolak; undangan panitia tetap boleh).
 */
export function isMetodeTerbuka(metodeKode: unknown, metodeNama?: unknown): boolean {
    const text = `${String(metodeKode ?? '')} ${String(metodeNama ?? '')}`.trim().toLowerCase();
    if (text === '') {
        return false;
    }
    if (text.includes('terbatas') || text.includes('penunjukan') || text.includes('langsung')) {
        return false;
    }
    // Metode baku "Tender" (kode/nama persis) = tender terbuka.
    if (String(metodeKode ?? '').trim().toLowerCase() === 'tender' || String(metodeNama ?? '').trim().toLowerCase() === 'tender') {
        return true;
    }
    if (text.includes('terbuka') || text.includes('umum') || text.includes('lelang')) {
        return true;
    }
    return false;
}

/**
 * Saring query yang sudah join `md_metode` (alias default `m`) — selaras `isMetodeTerbuka`.
 * Dipakai katalog portal publik: hanya pengadaan terbuka, bukan langsung/penunjukan/terbatas.
 */
export function applyKnexMetodeTerbukaFilter(q: Knex.QueryBuilder, alias = 'm'): void {
    const k = `${alias}.metode_kode`;
    const n = `${alias}.metode_nama`;
    const text = `lower(trim(coalesce(${k}, '') || ' ' || coalesce(${n}, '')))`;
    void q.whereRaw(`${text} <> ''`);
    void q.whereRaw(`${text} NOT LIKE '%terbatas%'`);
    void q.whereRaw(`${text} NOT LIKE '%penunjukan%'`);
    void q.whereRaw(`${text} NOT LIKE '%langsung%'`);
    void q.where((b) => {
        void b
            .whereRaw(`lower(trim(coalesce(${k}, ''))) = ?`, ['tender'])
            .orWhereRaw(`lower(trim(coalesce(${n}, ''))) = ?`, ['tender'])
            .orWhereRaw(`${text} LIKE '%terbuka%'`)
            .orWhereRaw(`${text} LIKE '%umum%'`)
            .orWhereRaw(`${text} LIKE '%lelang%'`);
    });
}

/** True bila status paket boleh tampil di portal. */
export function isPaketStatusPublik(status: unknown): boolean {
    const s = String(status ?? '').trim().toLowerCase();
    return (PAKET_STATUS_PUBLIK as readonly string[]).includes(s);
}
