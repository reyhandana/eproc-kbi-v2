/**
 * Helper filter periode + katalog jenis laporan.
 */

/** Pesan user-facing modul laporan. */
export const LAPORAN_MSG = {
    TENANT: 'Sesi organisasi tidak ditemukan. Silakan masuk ulang.',
    REPORT_TYPE: 'Jenis laporan tidak dikenali.',
    PERIOD: 'Rentang tanggal tidak valid.',
} as const;

/** Katalog jenis laporan untuk UI + export. */
export const REPORT_CATALOG = [
    { id: 'request', label: 'Purchase Request', action: 'request' },
    { id: 'pengadaan', label: 'Pengadaan', action: 'pengadaan' },
    { id: 'vendor', label: 'Vendor', action: 'vendor' },
    { id: 'metode_jenis', label: 'Metode × Jenis', action: 'metode_jenis' },
    { id: 'kontrak', label: 'Kontrak', action: 'kontrak' },
    { id: 'kinerja', label: 'Kinerja paket', action: 'kinerja' },
    { id: 'helpdesk', label: 'Helpdesk', action: 'helpdesk' },
] as const;

/** Tipe id laporan. */
export type ReportTypeId = (typeof REPORT_CATALOG)[number]['id'];

/** Apakah id laporan sah. */
export function isReportType(id: string): id is ReportTypeId {
    return REPORT_CATALOG.some((r) => r.id === id);
}

/** Parse YYYY-MM-DD atau null. */
export function parseDateYmd(raw: unknown): string | null {
    const s = String(raw ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const d = new Date(`${s}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return null;
    return s;
}

/** Default periode: awal bulan s.d. hari ini (UTC date). */
export function defaultPeriod(): { from: string; to: string } {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const day = String(now.getUTCDate()).padStart(2, '0');
    return { from: `${y}-${m}-01`, to: `${y}-${m}-${day}` };
}

/** Ambil period_from/to dari params (dengan default). */
export function resolvePeriod(params: Record<string, unknown>): { from: string; to: string } {
    const def = defaultPeriod();
    const from = parseDateYmd(params.period_from) ?? def.from;
    const to = parseDateYmd(params.period_to) ?? def.to;
    if (from > to) {
        return { from: to, to: from };
    }
    return { from, to };
}

/** Escape sel CSV (pemisah ;). */
export function csvCell(value: unknown): string {
    const s = value == null ? '' : String(value);
    if (/[;"\n\r]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
}

/** Bangun teks CSV dari header + rows objek. */
export function rowsToCsv(headers: string[], rows: Record<string, unknown>[]): string {
    const lines = [headers.map(csvCell).join(';')];
    for (const row of rows) {
        lines.push(headers.map((h) => csvCell(row[h])).join(';'));
    }
    return lines.join('\n');
}

/** Ambil angka dari count/sum Knex. */
export function num(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}
