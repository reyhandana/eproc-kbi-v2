/**
 * Utilitas panel filter modul — format tanggal untuk parameter API.
 */

/** Format Date ke YYYY-MM-DD untuk parameter API. */
export function formatDateParam(d) {
    if (!d) return undefined;
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return undefined;
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
