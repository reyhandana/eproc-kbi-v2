/** Kata kunci DML yang memicu konfirmasi password di DB Explorer. */
const WRITE_KEYWORDS = new Set(['INSERT', 'UPDATE', 'DELETE']);

/** DDL yang memicu konfirmasi password (selaras backend; DROP/TRUNCATE/EMPTY dilarang). */
const DDL_KEYWORDS = new Set(['CREATE', 'ALTER', 'RENAME', 'COMMENT', 'DO']);

/** Kata kunci yang ditolak di DB Explorer. */
const FORBIDDEN_EXPLORER_KEYWORDS = new Set(['DROP', 'TRUNCATE', 'EMPTY']);

/** Kata kunci query baca — tidak boleh ada di batch multi-statement (hanya DML yang boleh beruntun). */
const READ_KEYWORDS = new Set(['SELECT', 'WITH', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'TABLE', 'VALUES']);

/** Awal transaksi eksplisit SQL (`BEGIN`, `START TRANSACTION`; SQL Server: `BEGIN TRAN`). */
const TXN_BEGIN_KEYWORDS = new Set(['BEGIN', 'START']);

/** Akhir transaksi eksplisit SQL (`COMMIT`, `ROLLBACK`; PostgreSQL alias `END`; SQL Server: `COMMIT TRAN`). */
const TXN_END_KEYWORDS = new Set(['COMMIT', 'END', 'ROLLBACK']);

/** Memecah skrip SQL menjadi statement terpisah di titik koma; mengabaikan `;` di dalam string, backtick, komentar, dan dollar-quote PostgreSQL. */
export function splitSqlStatements(input: string): string[] {
    const parts: string[] = [];
    let buf = '';
    let i = 0;
    /** Mode lexer: normal atau di dalam literal/komentar. */
    type LexMode = 'normal' | 'squote' | 'dquote' | 'btick' | 'line' | 'block' | 'dollar';
    let mode: LexMode = 'normal';
    /** Delimiter dollar-quote aktif saat mode `dollar` (contoh `$$` atau `$body$`). */
    let dollarTag = '';

    while (i < input.length) {
        const c = input[i];
        const next = input[i + 1];

        if (mode === 'line') {
            buf += c;
            if (c === '\n' || c === '\r') {
                mode = 'normal';
            }
            i += 1;
            continue;
        }

        if (mode === 'block') {
            buf += c;
            if (c === '*' && next === '/') {
                buf += next;
                i += 2;
                mode = 'normal';
                continue;
            }
            i += 1;
            continue;
        }

        if (mode === 'squote') {
            buf += c;
            if (c === "'") {
                if (next === "'") {
                    buf += next;
                    i += 2;
                    continue;
                }
                mode = 'normal';
            }
            i += 1;
            continue;
        }

        if (mode === 'dquote') {
            buf += c;
            if (c === '"') {
                if (next === '"') {
                    buf += next;
                    i += 2;
                    continue;
                }
                mode = 'normal';
            }
            i += 1;
            continue;
        }

        if (mode === 'btick') {
            buf += c;
            if (c === '`') {
                if (next === '`') {
                    buf += next;
                    i += 2;
                    continue;
                }
                mode = 'normal';
            }
            i += 1;
            continue;
        }

        if (mode === 'dollar') {
            if (dollarTag !== '' && input.startsWith(dollarTag, i)) {
                buf += dollarTag;
                i += dollarTag.length;
                mode = 'normal';
                dollarTag = '';
                continue;
            }
            buf += c;
            i += 1;
            continue;
        }

        if (c === '-' && next === '-') {
            buf += c;
            buf += next;
            i += 2;
            mode = 'line';
            continue;
        }

        if (c === '#') {
            buf += c;
            i += 1;
            mode = 'line';
            continue;
        }

        if (c === '/' && next === '*') {
            buf += c;
            buf += next;
            i += 2;
            mode = 'block';
            continue;
        }

        if (c === "'") {
            buf += c;
            i += 1;
            mode = 'squote';
            continue;
        }

        if (c === '"') {
            buf += c;
            i += 1;
            mode = 'dquote';
            continue;
        }

        if (c === '`') {
            buf += c;
            i += 1;
            mode = 'btick';
            continue;
        }

        const dollarStart = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(input.slice(i));
        if (dollarStart !== null) {
            dollarTag = dollarStart[0];
            buf += dollarTag;
            i += dollarTag.length;
            mode = 'dollar';
            continue;
        }

        if (c === ';') {
            const trimmed = buf.trim();
            if (trimmed !== '') {
                parts.push(trimmed);
            }
            buf = '';
            i += 1;
            continue;
        }

        buf += c;
        i += 1;
    }

    const tail = buf.trim();
    if (tail !== '') {
        parts.push(tail);
    }

    return parts;
}

/** Menghapus komentar di awal teks SQL (satu atau beruntun) untuk pengenalan kata kunci pertama. */
export function stripLeadingSqlComments(sql: string): string {
    let s = sql;
    while (s !== '') {
        const t = s.trimStart();
        if (t.startsWith('/*')) {
            const end = t.indexOf('*/');
            if (end === -1) {
                return '';
            }
            s = t.slice(end + 2);

            continue;
        }
        if (t.startsWith('--') || t.startsWith('#')) {
            const nl = t.indexOf('\n');
            if (nl === -1) {
                return '';
            }
            s = t.slice(nl + 1);

            continue;
        }
        break;
    }

    return s;
}

/** Mengambil kata kunci SQL pertama (setelah komentar/whitespace/kurung buka berulang). */
export function getFirstSqlKeyword(sql: string): string {
    let s = sql.trim();
    s = stripLeadingSqlComments(s);
    s = s.trim();
    while (s !== '' && s[0] === '(') {
        s = s.slice(1);
        s = stripLeadingSqlComments(s);
        s = s.trim();
    }
    if (s === '') {
        return '';
    }
    const m = /^([A-Za-z_]+)/.exec(s);

    return m?.[1] !== undefined ? m[1].toUpperCase() : '';
}

/** True jika kata kunci pertama adalah perintah kontrol transaksi (BEGIN/COMMIT/ROLLBACK, dll.). */
export function isTransactionControlKeyword(keyword: string): boolean {
    const kw = keyword.toUpperCase();
    return TXN_BEGIN_KEYWORDS.has(kw) || TXN_END_KEYWORDS.has(kw);
}

/** True jika batch diawali BEGIN/START TRANSACTION dan diakhiri COMMIT/END/ROLLBACK. */
export function isExplicitTransactionBatch(sql: string): boolean {
    const parts = splitSqlStatements(sql)
        .map((s) => s.trim())
        .filter((s) => s !== '');
    if (parts.length < 2) {
        return false;
    }

    const firstKw = getFirstSqlKeyword(parts[0] ?? '');
    const lastKw = getFirstSqlKeyword(parts[parts.length - 1] ?? '');

    return TXN_BEGIN_KEYWORDS.has(firstKw) && TXN_END_KEYWORDS.has(lastKw);
}

/** True jika ada lebih dari satu statement dan salah satunya query baca (server menolak; multi-query hanya untuk DML). */
export function isReadQueryInMultiStatementBatch(sql: string): boolean {
    if (isExplicitTransactionBatch(sql)) {
        return false;
    }

    const parts = splitSqlStatements(sql)
        .map((s) => s.trim())
        .filter((s) => s !== '');
    if (parts.length <= 1) {
        return false;
    }

    return parts.some((stmt) => READ_KEYWORDS.has(getFirstSqlKeyword(stmt)));
}

/** True jika ada statement yang kata kunci pertamanya DROP/TRUNCATE/EMPTY (ditolak server). */
export function batchContainsForbiddenExplorerSql(sql: string): boolean {
    for (const stmt of splitSqlStatements(sql)) {
        const kw = getFirstSqlKeyword(stmt);
        if (FORBIDDEN_EXPLORER_KEYWORDS.has(kw)) {
            return true;
        }
    }

    return false;
}

/** True jika batch memuat query baca (SELECT/SHOW/…) yang wajib password di server. */
export function batchRequiresReadPassword(sql: string): boolean {
    for (const stmt of splitSqlStatements(sql)) {
        const kw = getFirstSqlKeyword(stmt);
        if (READ_KEYWORDS.has(kw)) {
            return true;
        }
    }

    return false;
}

/** True jika batch memuat DML atau DDL yang memerlukan konfirmasi password di server. */
export function batchContainsDml(sql: string): boolean {
    for (const stmt of splitSqlStatements(sql)) {
        const kw = getFirstSqlKeyword(stmt);
        if (WRITE_KEYWORDS.has(kw) || DDL_KEYWORDS.has(kw)) {
            return true;
        }
    }

    return false;
}
