/** Identifier PostgreSQL tanpa quote. */
const PG_IDENT = '[a-zA-Z_][a-zA-Z0-9_$]*';

/** Grup regex: schema PG (quoted atau unquoted). */
const PG_SCHEMA_CAPTURE = `(?:"(?:[^"]|"")*"|${PG_IDENT})`;

/** Nama tabel PG (quoted atau unquoted) setelah qualifier schema. */
const PG_TABLE = `(?:"(?:[^"]|"")*"|${PG_IDENT})`;

/** Identifier MySQL (backtick atau unquoted). */
const MYSQL_IDENT = '(?:`(?:[^`]|``)*`|' + PG_IDENT + ')';

/** CREATE INDEX … ON schema.tabel (PostgreSQL). */
const PG_INDEX_ON_CONTEXT =
    `CREATE\\s+(?:UNIQUE\\s+)?INDEX(?:\\s+IF\\s+NOT\\s+EXISTS)?\\s+(?:"(?:[^"]|"")*"|${PG_IDENT})\\s+ON`;

/** Kata kunci SQL sebelum qualifier schema.tabel (PostgreSQL). */
const PG_SCHEMA_CONTEXT =
    '\\b(?:FROM|JOIN|INTO|UPDATE|TABLE|ONLY|DELETE\\s+FROM|INSERT\\s+INTO|ALTER\\s+TABLE|CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?|COMMENT\\s+ON\\s+(?:TABLE|COLUMN)|GRANT|REVOKE|TRUNCATE|COPY|REFERENCES|' +
    PG_INDEX_ON_CONTEXT +
    ')\\s+';

/** Kata kunci SQL sebelum qualifier database.tabel (MySQL). */
const MYSQL_SCHEMA_CONTEXT =
    '\\b(?:FROM|JOIN|INTO|UPDATE|TABLE|DELETE\\s+FROM|INSERT\\s+INTO|ALTER\\s+TABLE|CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?|TRUNCATE|REPLACE\\s+INTO|DROP\\s+TABLE)\\s+';

/** Akhir daftar tabel di klausa FROM (depth 0). */
const PG_FROM_CLAUSE_TERMINATOR =
    /^\s+(?:WHERE|GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|OFFSET|FETCH|UNION|INTERSECT|EXCEPT|FOR\s+UPDATE|FOR\s+SHARE|WINDOW)\b/i;

/** Prefix sah sebelum schema.tabel di daftar tabel FROM/JOIN (bukan alias.kolom). */
const PG_TABLE_LIST_SCHEMA_PREFIX =
    `(?:^|\\s*,\\s*|\\b(?:INNER\\s+|LEFT\\s+(?:OUTER\\s+)?|RIGHT\\s+(?:OUTER\\s+)?|FULL\\s+(?:OUTER\\s+)?|CROSS\\s+|NATURAL\\s+)*JOIN\\s+(?:LATERAL\\s+)?)`;

/** Prefix sah sebelum database.tabel di daftar tabel FROM/JOIN (MySQL). */
const MYSQL_TABLE_LIST_SCHEMA_PREFIX =
    `(?:^|\\s*,\\s*|\\b(?:INNER\\s+|LEFT\\s+(?:OUTER\\s+)?|RIGHT\\s+(?:OUTER\\s+)?|CROSS\\s+|STRAIGHT_JOIN\\s+|NATURAL\\s+)*JOIN\\s+)`;

/** Menghapus quote identifier PostgreSQL. */
function unquotePgIdent(raw: string): string {
    const s = raw.trim();
    if (s.startsWith('"') && s.endsWith('"')) {
        return s.slice(1, -1).replace(/""/g, '"');
    }

    return s;
}

/** Menghapus backtick identifier MySQL. */
function unquoteMysqlIdent(raw: string): string {
    const s = raw.trim();
    if (s.startsWith('`') && s.endsWith('`')) {
        return s.slice(1, -1).replace(/``/g, '`');
    }

    return s;
}

/** Format schema target PostgreSQL (quote bila perlu). */
function formatPgSchema(name: string): string {
    if (/^[a-z_][a-z0-9_$]*$/i.test(name)) {
        return name;
    }

    return `"${name.replace(/"/g, '""')}"`;
}

/** Format database target MySQL (backtick bila perlu). */
function formatMysqlSchema(name: string): string {
    if (/^[a-zA-Z0-9_$]+$/.test(name)) {
        return name;
    }

    return '`' + name.replace(/`/g, '``') + '`';
}

/** Lompat ke akhir literal string SQL (quote tunggal/ganda dengan escape ganda). */
function skipSqlLiteral(sql: string, index: number): number {
    const ch = sql[index];
    if (ch !== "'" && ch !== '"') {
        return index + 1;
    }

    let i = index + 1;
    while (i < sql.length) {
        if (sql[i] === ch) {
            if (sql[i + 1] === ch) {
                i += 2;
                continue;
            }

            return i + 1;
        }
        i += 1;
    }

    return sql.length;
}

/** Menemukan akhir daftar tabel pada klausa FROM (menghormati kurung & literal). */
function findFromTableListEnd(sql: string, start: number): number {
    let depth = 0;
    let i = start;
    while (i < sql.length) {
        const ch = sql[i];
        if (ch === "'" || ch === '"') {
            i = skipSqlLiteral(sql, i);
            continue;
        }
        if (ch === '(') {
            depth += 1;
            i += 1;
            continue;
        }
        if (ch === ')') {
            depth = Math.max(0, depth - 1);
            i += 1;
            continue;
        }
        if (depth === 0) {
            const tail = sql.slice(i);
            if (PG_FROM_CLAUSE_TERMINATOR.test(tail) || tail.startsWith(';')) {
                return i;
            }
        }
        i += 1;
    }

    return sql.length;
}

/** Mengganti schema.tabel pada segmen daftar tabel (koma antar-tabel, JOIN). */
function replacePgSchemaInTableListSegment(
    segment: string,
    targetSchema: string,
    targetNorm: string,
): { text: string; replacementCount: number } {
    let replacementCount = 0;
    const target = formatPgSchema(targetSchema);
    const re = new RegExp(
        `(${PG_TABLE_LIST_SCHEMA_PREFIX})(${PG_SCHEMA_CAPTURE})\\s*(\\.)\\s*(${PG_TABLE})`,
        'gi',
    );
    const text = segment.replace(
        re,
        (full, prefix: string, schemaPart: string, dot: string, tablePart: string) => {
            const current = unquotePgIdent(schemaPart);
            if (current.toLowerCase() === targetNorm) {
                return full;
            }
            replacementCount += 1;
            return `${prefix}${target}${dot}${tablePart}`;
        },
    );

    return { text, replacementCount };
}

/** Mengganti schema pada koma antar-tabel di setiap klausa FROM (bukan alias.kolom di SELECT). */
function replacePgFromClauseCommaTables(
    sql: string,
    targetSchema: string,
    targetNorm: string,
): { text: string; replacementCount: number } {
    let replacementCount = 0;
    const reFrom = /\bFROM\s+/gi;
    let lastIndex = 0;
    let result = '';
    let m: RegExpExecArray | null;
    while ((m = reFrom.exec(sql)) !== null) {
        result += sql.slice(lastIndex, m.index);
        const listStart = m.index + m[0].length;
        const listEnd = findFromTableListEnd(sql, listStart);
        const segment = sql.slice(listStart, listEnd);
        const replaced = replacePgSchemaInTableListSegment(segment, targetSchema, targetNorm);
        result += m[0] + replaced.text;
        replacementCount += replaced.replacementCount;
        lastIndex = listEnd;
        reFrom.lastIndex = listEnd;
    }
    result += sql.slice(lastIndex);

    return { text: result, replacementCount };
}

/** Mengganti database.tabel pada segmen daftar tabel FROM/JOIN (MySQL). */
function replaceMysqlSchemaInTableListSegment(
    segment: string,
    targetDatabase: string,
    targetNorm: string,
): { text: string; replacementCount: number } {
    let replacementCount = 0;
    const target = formatMysqlSchema(targetDatabase);
    const re = new RegExp(
        `(${MYSQL_TABLE_LIST_SCHEMA_PREFIX})(${MYSQL_IDENT})\\s*(\\.)\\s*(${MYSQL_IDENT})`,
        'gi',
    );
    const text = segment.replace(
        re,
        (full, prefix: string, schemaPart: string, dot: string, tablePart: string) => {
            const current = unquoteMysqlIdent(schemaPart);
            if (current.toLowerCase() === targetNorm) {
                return full;
            }
            replacementCount += 1;
            return `${prefix}${target}${dot}${tablePart}`;
        },
    );

    return { text, replacementCount };
}

/** Mengganti database pada koma antar-tabel di klausa FROM (MySQL). */
function replaceMysqlFromClauseCommaTables(
    sql: string,
    targetDatabase: string,
    targetNorm: string,
): { text: string; replacementCount: number } {
    let replacementCount = 0;
    const reFrom = /\bFROM\s+/gi;
    let lastIndex = 0;
    let result = '';
    let m: RegExpExecArray | null;
    while ((m = reFrom.exec(sql)) !== null) {
        result += sql.slice(lastIndex, m.index);
        const listStart = m.index + m[0].length;
        const listEnd = findFromTableListEnd(sql, listStart);
        const segment = sql.slice(listStart, listEnd);
        const replaced = replaceMysqlSchemaInTableListSegment(segment, targetDatabase, targetNorm);
        result += m[0] + replaced.text;
        replacementCount += replaced.replacementCount;
        lastIndex = listEnd;
        reFrom.lastIndex = listEnd;
    }
    result += sql.slice(lastIndex);

    return { text: result, replacementCount };
}

/** Ganti qualifier schema.tabel di konteks SQL PostgreSQL. */
function replacePgSchemaQualifiers(sql: string, targetSchema: string): { text: string; replacementCount: number } {
    let replacementCount = 0;
    const target = formatPgSchema(targetSchema);
    const targetNorm = targetSchema.toLowerCase();

    const reContext = new RegExp(
        `(${PG_SCHEMA_CONTEXT})(${PG_SCHEMA_CAPTURE})\\s*(\\.)\\s*`,
        'gi',
    );
    let text = sql.replace(reContext, (full, prefix: string, schemaPart: string, dot: string) => {
        const current = unquotePgIdent(schemaPart);
        if (current.toLowerCase() === targetNorm) {
            return full;
        }
        replacementCount += 1;
        return `${prefix}${target}${dot}`;
    });

    const fromComma = replacePgFromClauseCommaTables(text, targetSchema, targetNorm);
    text = fromComma.text;
    replacementCount += fromComma.replacementCount;

    const reSearchPath = /\bSET\s+search_path\s*(?:TO|=)\s*([^;\n]+)/gi;
    text = text.replace(reSearchPath, (full, listPart: string) => {
        const items = listPart.split(',');
        let changed = false;
        const mapped = items.map((item) => {
            const trimmed = item.trim();
            if (trimmed === '') {
                return item;
            }
            const current = unquotePgIdent(trimmed);
            if (current.toLowerCase() === targetNorm) {
                return item;
            }
            changed = true;
            replacementCount += 1;
            return formatPgSchema(targetSchema);
        });
        if (!changed) {
            return full;
        }

        return full.replace(listPart, mapped.join(', '));
    });

    return { text, replacementCount };
}

/** Ganti qualifier database.tabel di konteks SQL MySQL/MariaDB. */
function replaceMysqlSchemaQualifiers(sql: string, targetDatabase: string): { text: string; replacementCount: number } {
    let replacementCount = 0;
    const target = formatMysqlSchema(targetDatabase);
    const targetNorm = targetDatabase.toLowerCase();

    const reContext = new RegExp(
        `(${MYSQL_SCHEMA_CONTEXT})(${MYSQL_IDENT})\\s*(\\.)\\s*`,
        'gi',
    );
    let text = sql.replace(reContext, (full, prefix: string, schemaPart: string, dot: string) => {
        const current = unquoteMysqlIdent(schemaPart);
        if (current.toLowerCase() === targetNorm) {
            return full;
        }
        replacementCount += 1;
        return `${prefix}${target}${dot}`;
    });

    const fromComma = replaceMysqlFromClauseCommaTables(text, targetDatabase, targetNorm);
    text = fromComma.text;
    replacementCount += fromComma.replacementCount;

    const reUse = /\bUSE\s+([`"]?)([a-zA-Z0-9_$]+)\1/gi;
    text = text.replace(reUse, (full, quote: string, dbName: string) => {
        if (dbName.toLowerCase() === targetNorm) {
            return full;
        }
        replacementCount += 1;
        if (quote === '`') {
            return `USE ${formatMysqlSchema(targetDatabase)}`;
        }
        if (quote === '"') {
            return `USE "${targetDatabase.replace(/"/g, '""')}"`;
        }

        return `USE ${target}`;
    });

    return { text, replacementCount };
}

/** Mengganti qualifier schema/database di SQL editor dengan schema aplikasi (dari environment). */
export function replaceSqlSchemasWithAppSchema(
    sql: string,
    targetSchema: string,
    driver: string,
): { text: string; replacementCount: number } {
    const target = targetSchema.trim();
    if (target === '' || sql.trim() === '') {
        return { text: sql, replacementCount: 0 };
    }

    const d = driver.toLowerCase();
    if (d === 'pg' || d === 'postgres') {
        return replacePgSchemaQualifiers(sql, target);
    }
    if (d === 'mysql' || d === 'mysql2' || d === 'mariadb') {
        return replaceMysqlSchemaQualifiers(sql, target);
    }

    return { text: sql, replacementCount: 0 };
}
