/**
 * Knex (PostgreSQL / MSSQL) mengubah setiap `?` menjadi placeholder (`$1`, `@p0`, …)
 * lewat `positionBindings`, termasuk di dalam literal string SQL.
 * Escape agar `?` dari user/file (URL `?auto=…`, operator, dll.) tetap literal.
 *
 * @see knex/lib/dialects/postgres/index.js — escape resmi: `\?`
 */

/** Driver yang memakai `positionBindings` untuk mengubah `?`. */
function clientRewritesQuestionMarks(client: string): boolean {
    const c = String(client ?? '').toLowerCase();

    return c === 'pg' || c === 'postgres' || c === 'postgresql' || c === 'mssql';
}

/**
 * Escape `?` literal untuk `knex.raw` pada driver yang menulis ulang placeholder.
 * MySQL/SQLite: dikembalikan apa adanya (tidak ada rewrite `?` → `$n`).
 */
export function escapeKnexLiteralQuestionMarks(sql: string, client: string): string {
    if (!clientRewritesQuestionMarks(client)) {
        return sql;
    }

    return sql.replace(/(\\*)(\?)/g, (match, escapes: string) => {
        // Jumlah backslash ganjil = sudah di-escape Knex → biarkan
        if (escapes.length % 2 === 1) {
            return match;
        }

        return `${escapes}\\?`;
    });
}
