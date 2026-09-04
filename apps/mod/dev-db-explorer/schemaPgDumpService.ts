import { createHash } from 'node:crypto';
import type { Knex } from 'knex';

import { pgDumpSchemaOnly } from './pg-dump-schema-only.js';

/** Satu baris unified diff DDL (gaya php-diff / git). */
export type PgDumpDiffLine = {
    type: 'equal' | 'add' | 'remove';
    line: string;
    local_line: number | null;
    remote_line: number | null;
};

/** Baris perbandingan kolom tabel (untuk UI). */
export type PgDumpTableColumnRow = {
    name: string;
    local: string | null;
    remote: string | null;
    change: string | null;
};

/** Hasil perbandingan satu objek schema. */
export type PgDumpObjectCompare = {
    key: string;
    kind: string;
    name: string;
    status: 'identical' | 'changed' | 'only_local' | 'only_remote';
    message: string;
    local_ddl: string | null;
    remote_ddl: string | null;
    column_rows: PgDumpTableColumnRow[];
    related_objects: string[];
    diff_lines: PgDumpDiffLine[];
    diff_truncated: boolean;
};

/** Hasil perbandingan schema lewat pg_dump structure-only. */
export type SchemaPgDumpCompareResult = {
    method: 'pg_dump';
    local: { host: string; database: string; schema_name: string };
    remote: { host: string; database: string; schema_name: string };
    summary: {
        identical: boolean;
        object_count: number;
        identical_count: number;
        changed_count: number;
        only_local_count: number;
        only_remote_count: number;
        tables_changed_count: number;
        diff_object_count: number;
        added_lines: number;
        removed_lines: number;
    };
    objects: PgDumpObjectCompare[];
};

/** Batas baris diff per objek yang dikembalikan ke UI. */
const MAX_DIFF_LINES_PER_OBJECT = 400;

const PG_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Baca schema PostgreSQL dari env aplikasi. */
function parsePgSchemaFromEnv(): string | null {
    const s = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (s === '' || !PG_IDENT.test(s)) {
        return null;
    }

    return s;
}

/** Baris yang diabaikan saat normalisasi DDL pg_dump. */
function isIgnorableDumpLine(line: string): boolean {
    const t = line.trim();
    if (t === '') {
        return true;
    }
    if (t.startsWith('--')) {
        return true;
    }
    if (t.startsWith('\\')) {
        return true;
    }
    if (/^SET /i.test(t)) {
        return true;
    }
    if (/^SELECT pg_catalog\.set_config/i.test(t)) {
        return true;
    }
    if (/^ALTER (?:SCHEMA|TABLE|SEQUENCE|VIEW|TYPE|FUNCTION) .+ OWNER TO /i.test(t)) {
        return true;
    }
    if (/^GRANT /i.test(t) || /^REVOKE /i.test(t)) {
        return true;
    }

    return false;
}

/** Hilangkan qualifier schema agar perbandingan antar lingkungan stabil. */
function stripSchemaQualifier(line: string, schemaName: string): string {
    if (schemaName === '') {
        return line;
    }
    const quoted = `"${schemaName}".`;
    const plain = `${schemaName}.`;

    return line.split(quoted).join('').split(plain).join('');
}

/** Normalisasi nama tipe kolom DDL pg_dump untuk perbandingan. */
function normalizePgDumpColumnType(type: string): string {
    return type
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/character varying/g, 'varchar')
        .replace(/character\s+/g, 'char ')
        .replace(/\s+without time zone/g, '')
        .replace(/\bboolean\b/g, 'bool')
        .replace(/\binteger\b/g, 'int4')
        .replace(/\bint\b/g, 'int4')
        .replace(/\bbigint\b/g, 'int8')
        .replace(/\bsmallint\b/g, 'int2');
}

/** Normalisasi ekspresi DEFAULT kolom pada DDL pg_dump. */
function normalizePgDumpColumnDefault(expr: string): string {
    let s = expr.trim().replace(/\s+/g, ' ');
    while (s.startsWith('(') && s.endsWith(')')) {
        s = s.slice(1, -1).trim();
    }
    s = s.replace(/::[\w".]+/g, '');
    s = s.replace(/^'(.*)'$/u, '$1');

    return s.toLowerCase();
}

/** Normalisasi satu baris definisi kolom CREATE TABLE. */
export function normalizeTableColumnDef(def: string): string {
    const trimmed = def.trim().replace(/\s+/g, ' ');
    const m = trimmed.match(/^([\s\S]+?)(?:\s+DEFAULT\s+([\s\S]+))?$/i);
    if (!m) {
        return trimmed.toLowerCase();
    }

    let typePart = normalizePgDumpColumnType(m[1] ?? '');
    typePart = typePart.replace(/\s+collate\s+[\w"-]+/gi, '');
    const nullable = /\bnot\s+null\b/i.test(typePart);
    typePart = typePart.replace(/\bnot\s+null\b/gi, '').replace(/\bnull\b/gi, '').trim();

    const defaultPart = m[2] ? normalizePgDumpColumnDefault(m[2]) : '';
    const nullablePart = nullable ? 'not null' : 'null';

    return defaultPart !== ''
        ? `${typePart} ${nullablePart} default ${defaultPart}`.trim()
        : `${typePart} ${nullablePart}`.trim();
}

/** Normalisasi pernyataan ALTER TABLE (abaikan nama constraint otomatis). */
function normalizeAlterTableStatement(stmt: string): string {
    let s = stmt.trim().replace(/\s+/g, ' ');
    s = s.replace(/^ALTER TABLE ONLY\b/i, 'ALTER TABLE');
    s = s.replace(/\bCONSTRAINT\s+"[^"]+"\s+/gi, 'CONSTRAINT ');
    s = s.replace(/\bCONSTRAINT\s+[\w]+\s+/gi, 'CONSTRAINT ');

    return s.toLowerCase();
}

/** Normalisasi DDL indeks untuk perbandingan struktural. */
function normalizeIndexDdl(ddl: string): string {
    let s = ddl.trim().replace(/\s+/g, ' ');
    s = s.replace(/^CREATE (?:UNIQUE )?INDEX(?: CONCURRENTLY)?(?: IF NOT EXISTS)?\s+"?[\w]+"?\s+/i, 'CREATE INDEX ');
    s = s.replace(/\s+USING\s+\w+/gi, '');
    s = s.replace(/\s+TABLESPACE\s+\w+/gi, '');
    s = s.replace(/\s+WHERE\s+\(.+\)$/i, (where) => where.toLowerCase());

    return s.toLowerCase();
}

/** Pecah DDL gabungan objek menjadi pernyataan individual. */
export function splitObjectDdlParts(ddl: string): string[] {
    return ddl
        .split(/\n\n+/)
        .map((part) => part.trim())
        .filter((part) => part !== '');
}

/** Tanda tangan struktural tabel (CREATE + ALTER) untuk perbandingan semantik. */
export function tableStructuralSignature(ddl: string): string {
    const parts = splitObjectDdlParts(ddl);
    const createPart = parts.find((part) => /^CREATE TABLE/i.test(part)) ?? '';
    const colSig = [...parseTableColumnDefs(createPart).entries()]
        .map(([name, def]) => `${name}:${normalizeTableColumnDef(def)}`)
        .sort()
        .join(';');
    const alterSig = parts
        .filter((part) => /^ALTER TABLE/i.test(part))
        .map((part) => normalizeAlterTableStatement(part))
        .sort()
        .join('||');

    return `${colSig}##${alterSig}`;
}

/** Tanda tangan struktural objek non-tabel. */
function objectStructuralSignature(kind: string, ddl: string): string {
    if (kind === 'table') {
        return tableStructuralSignature(ddl);
    }
    if (kind === 'index') {
        return normalizeIndexDdl(ddl);
    }

    return ddl.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Apakah objek punya perbedaan yang layak ditampilkan ke pengguna. */
export function pgDumpObjectHasVisibleDiff(obj: PgDumpObjectCompare): boolean {
    if (obj.status === 'only_local' || obj.status === 'only_remote') {
        return true;
    }
    if (obj.status === 'identical') {
        return false;
    }

    if (obj.kind === 'table') {
        return obj.column_rows.some((row) => row.change !== null);
    }

    return obj.diff_lines.some((row) => row.type === 'add' || row.type === 'remove');
}

/** Pecah DDL menjadi pernyataan SQL (berakhiran ;). */
export function splitPgDumpStatements(ddl: string): string[] {
    const stmts: string[] = [];
    let buf = '';
    for (const raw of ddl.split(/\r?\n/)) {
        buf += `${raw}\n`;
        if (raw.trim().endsWith(';')) {
            const s = buf.trim();
            if (s !== '') {
                stmts.push(s);
            }
            buf = '';
        }
    }
    const tail = buf.trim();
    if (tail !== '') {
        stmts.push(tail);
    }

    return stmts;
}

/** Normalisasi satu pernyataan SQL dari pg_dump. */
export function normalizePgDumpStatement(stmt: string, schemaName = ''): string {
    const lines: string[] = [];
    for (const rawLine of stmt.split(/\r?\n/)) {
        if (isIgnorableDumpLine(rawLine)) {
            continue;
        }
        let line = stripSchemaQualifier(rawLine.trimEnd(), schemaName).trimEnd();
        if (/^CREATE TABLE IF NOT EXISTS\b/i.test(line)) {
            line = line.replace(/^CREATE TABLE IF NOT EXISTS\b/i, 'CREATE TABLE');
        }
        if (/^ALTER TABLE ONLY\b/i.test(line)) {
            line = line.replace(/^ALTER TABLE ONLY\b/i, 'ALTER TABLE');
        }
        if (line !== '') {
            lines.push(line);
        }
    }

    return lines.join('\n').trim();
}

/** Normalisasi output pg_dump untuk perbandingan teks yang stabil. */
export function normalizePgDumpDdl(raw: string, schemaName = ''): string {
    const stmts = splitPgDumpStatements(raw);
    const normalized: string[] = [];

    for (const stmt of stmts) {
        const joined = normalizePgDumpStatement(stmt, schemaName);
        if (joined !== '') {
            normalized.push(joined);
        }
    }

    normalized.sort((a, b) => a.localeCompare(b));

    return normalized.join('\n\n');
}

/** Klasifikasi objek schema dari satu pernyataan SQL. */
export function classifyPgDumpStatement(stmt: string): { key: string; kind: string; name: string } {
    const s = stmt.trim();
    let m: RegExpMatchArray | null;

    m = s.match(/^CREATE TABLE(?: IF NOT EXISTS)? (?:ONLY )?"?([\w]+)"?/i);
    if (m) {
        return { kind: 'table', name: m[1]!, key: `table:${m[1]}` };
    }

    m = s.match(/^ALTER TABLE(?: ONLY)? "?([\w]+)"?/i);
    if (m) {
        return { kind: 'table', name: m[1]!, key: `table:${m[1]}` };
    }

    m = s.match(/^CREATE (?:OR REPLACE )?VIEW(?: IF NOT EXISTS)? "?([\w]+)"?/i);
    if (m) {
        return { kind: 'view', name: m[1]!, key: `view:${m[1]}` };
    }

    m = s.match(/^CREATE TYPE(?: IF NOT EXISTS)? "?([\w]+)"?/i);
    if (m) {
        return { kind: 'type', name: m[1]!, key: `type:${m[1]}` };
    }

    m = s.match(/^ALTER TYPE "?([\w]+)"?/i);
    if (m) {
        return { kind: 'type', name: m[1]!, key: `type:${m[1]}` };
    }

    m = s.match(
        /^CREATE (?:UNIQUE )?INDEX(?: CONCURRENTLY)?(?: IF NOT EXISTS)? "?([\w]+)"?\s+ON\s+"?([\w]+)"?\s*(.*)$/is,
    );
    if (m) {
        const structural = normalizeIndexDdl(s);
        const hash = createHash('sha1').update(structural).digest('hex').slice(0, 10);

        return { kind: 'index', name: m[1]!, key: `index:${m[2]}:${hash}` };
    }

    m = s.match(/^CREATE SEQUENCE(?: IF NOT EXISTS)? "?([\w]+)"?/i);
    if (m) {
        return { kind: 'sequence', name: m[1]!, key: `sequence:${m[1]}` };
    }

    m = s.match(/^ALTER SEQUENCE "?([\w]+)"?/i);
    if (m) {
        return { kind: 'sequence', name: m[1]!, key: `sequence:${m[1]}` };
    }

    m = s.match(/^CREATE(?: OR REPLACE)? FUNCTION "?([\w]+)"?/i);
    if (m) {
        return { kind: 'function', name: m[1]!, key: `function:${m[1]}` };
    }

    m = s.match(/^CREATE SCHEMA(?: IF NOT EXISTS)? "?([\w]+)"?/i);
    if (m) {
        return { kind: 'schema', name: m[1]!, key: `schema:${m[1]}` };
    }

    const hash = createHash('sha1').update(s.slice(0, 120)).digest('hex').slice(0, 10);

    return { kind: 'other', name: s.slice(0, 48).replace(/\s+/g, ' '), key: `other:${hash}` };
}

/** Map objek schema → DDL gabungan (pernyataan dinormalisasi). */
export function buildPgDumpObjectMap(
    raw: string,
    schemaName: string,
): Map<string, { kind: string; name: string; ddl: string }> {
    const stmts = splitPgDumpStatements(raw);
    const buckets = new Map<string, { kind: string; name: string; parts: string[] }>();

    for (const stmt of stmts) {
        const normalized = normalizePgDumpStatement(stmt, schemaName);
        if (normalized === '') {
            continue;
        }
        const { key, kind, name } = classifyPgDumpStatement(normalized);
        if (!buckets.has(key)) {
            buckets.set(key, { kind, name, parts: [] });
        }
        buckets.get(key)!.parts.push(normalized);
    }

    const out = new Map<string, { kind: string; name: string; ddl: string }>();
    for (const [key, val] of buckets) {
        const parts = [...val.parts].sort((a, b) => a.localeCompare(b));
        out.set(key, { kind: val.kind, name: val.name, ddl: parts.join('\n\n') });
    }

    return out;
}

/** Algoritma LCS untuk diff baris. */
function lcsTable(a: string[], b: string[]): number[][] {
    const m = a.length;
    const n = b.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i -= 1) {
        for (let j = n - 1; j >= 0; j -= 1) {
            if (a[i] === b[j]) {
                dp[i]![j] = dp[i + 1]![j + 1]! + 1;
            } else {
                dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
            }
        }
    }

    return dp;
}

/** Bangun unified diff baris dari dua teks DDL yang sudah dinormalisasi. */
export function buildPgDumpUnifiedDiff(localText: string, remoteText: string): PgDumpDiffLine[] {
    const localLines = localText === '' ? [] : localText.split('\n');
    const remoteLines = remoteText === '' ? [] : remoteText.split('\n');
    const dp = lcsTable(localLines, remoteLines);
    const out: PgDumpDiffLine[] = [];

    let i = 0;
    let j = 0;
    let localNo = 1;
    let remoteNo = 1;

    while (i < localLines.length && j < remoteLines.length) {
        if (localLines[i] === remoteLines[j]) {
            out.push({
                type: 'equal',
                line: localLines[i]!,
                local_line: localNo,
                remote_line: remoteNo,
            });
            i += 1;
            j += 1;
            localNo += 1;
            remoteNo += 1;
        } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
            out.push({
                type: 'remove',
                line: localLines[i]!,
                local_line: localNo,
                remote_line: null,
            });
            i += 1;
            localNo += 1;
        } else {
            out.push({
                type: 'add',
                line: remoteLines[j]!,
                local_line: null,
                remote_line: remoteNo,
            });
            j += 1;
            remoteNo += 1;
        }
    }

    while (i < localLines.length) {
        out.push({
            type: 'remove',
            line: localLines[i]!,
            local_line: localNo,
            remote_line: null,
        });
        i += 1;
        localNo += 1;
    }

    while (j < remoteLines.length) {
        out.push({
            type: 'add',
            line: remoteLines[j]!,
            local_line: null,
            remote_line: remoteNo,
        });
        j += 1;
        remoteNo += 1;
    }

    return out;
}

/** Ringkas diff: hanya baris berubah + konteks ±2 baris. */
export function compactPgDumpDiff(lines: PgDumpDiffLine[], context = 2): PgDumpDiffLine[] {
    const changedIdx = new Set<number>();
    for (let i = 0; i < lines.length; i += 1) {
        if (lines[i]!.type !== 'equal') {
            for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k += 1) {
                changedIdx.add(k);
            }
        }
    }

    if (changedIdx.size === 0) {
        return lines;
    }

    const sorted = [...changedIdx].sort((a, b) => a - b);
    const out: PgDumpDiffLine[] = [];
    let prev = -1;

    for (const idx of sorted) {
        if (prev >= 0 && idx > prev + 1) {
            out.push({
                type: 'equal',
                line: '…',
                local_line: null,
                remote_line: null,
            });
        }
        out.push(lines[idx]!);
        prev = idx;
    }

    return out;
}

/** Diff DDL untuk objek hanya di satu sisi. */
function diffLinesFromSingleSide(ddl: string, side: 'local' | 'remote'): PgDumpDiffLine[] {
    const type = side === 'local' ? 'remove' : 'add';
    return ddl.split('\n').map((line, idx) => ({
        type,
        line,
        local_line: side === 'local' ? idx + 1 : null,
        remote_line: side === 'remote' ? idx + 1 : null,
    }));
}

/** Pesan status per objek untuk UI. */
function objectStatusMessage(status: PgDumpObjectCompare['status'], kind: string, name: string): string {
    const label = `${kind} «${name}»`;
    if (status === 'identical') {
        return `${label} — struktur identik di lokal dan server.`;
    }
    if (status === 'only_local') {
        return `${label} — hanya ada di database lokal.`;
    }
    if (status === 'only_remote') {
        return `${label} — hanya ada di database server.`;
    }

    return `${label} — definisi berbeda antara lokal dan server.`;
}

/** Ekstrak nama objek terkait dari DDL view (tabel di FROM/JOIN). */
export function extractRelatedObjectsFromDdl(ddl: string, kind: string): string[] {
    if (kind !== 'view') {
        return [];
    }
    const found = new Set<string>();
    const re = /\b(?:FROM|JOIN)\s+"?([\w]+)"?/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(ddl)) !== null) {
        const name = m[1]!;
        if (name.toLowerCase() !== 'select' && name.toLowerCase() !== 'lateral') {
            found.add(name);
        }
    }

    return [...found].sort();
}

/** Parse definisi kolom dari CREATE TABLE. */
export function parseTableColumnDefs(ddl: string): Map<string, string> {
    const out = new Map<string, string>();
    const match = ddl.match(/CREATE TABLE[\s\S]+?\(\s*([\s\S]*)\s*\)\s*;?$/i);
    if (!match) {
        return out;
    }

    const body = match[1] ?? '';
    const parts: string[] = [];
    let buf = '';
    let depth = 0;
    for (const ch of body) {
        if (ch === '(') {
            depth += 1;
        } else if (ch === ')') {
            depth -= 1;
        }
        if (ch === ',' && depth === 0) {
            parts.push(buf.trim());
            buf = '';
            continue;
        }
        buf += ch;
    }
    if (buf.trim() !== '') {
        parts.push(buf.trim());
    }

    for (const part of parts) {
        const line = part.trim();
        if (line === '' || /^CONSTRAINT\b/i.test(line) || /^PRIMARY KEY\b/i.test(line) || /^UNIQUE\b/i.test(line)) {
            continue;
        }
        const cm = line.match(/^"?([\w]+)"?\s+([\s\S]+)$/);
        if (cm) {
            out.set(cm[1]!, cm[2]!.trim());
        }
    }

    return out;
}

/** Bandingkan kolom dua definisi CREATE TABLE. */
export function buildTableColumnRows(localDdl: string | null, remoteDdl: string | null): PgDumpTableColumnRow[] {
    const lMap = localDdl ? parseTableColumnDefs(localDdl) : new Map<string, string>();
    const rMap = remoteDdl ? parseTableColumnDefs(remoteDdl) : new Map<string, string>();
    const names = new Set([...lMap.keys(), ...rMap.keys()]);
    const rows: PgDumpTableColumnRow[] = [];

    for (const name of [...names].sort()) {
        const local = lMap.get(name) ?? null;
        const remote = rMap.get(name) ?? null;
        let change: string | null = null;
        if (local === null && remote !== null) {
            change = 'Kolom hanya di server';
        } else if (local !== null && remote === null) {
            change = 'Kolom hanya di lokal';
        } else if (local !== null && remote !== null && normalizeTableColumnDef(local) !== normalizeTableColumnDef(remote)) {
            change = 'Tipe/definisi berbeda';
        }
        rows.push({ name, local, remote, change });
    }

    return rows;
}

/** Deskripsi perubahan kolom untuk tampilan ringkas. */
export function describeColumnChange(row: PgDumpTableColumnRow): string {
    if (row.change === null) {
        return '—';
    }
    if (row.change === 'Tipe/definisi berbeda') {
        return 'Tipe data berbeda';
    }

    return row.change;
}

/** Potong diff per objek bila terlalu panjang. */
function capObjectDiff(lines: PgDumpDiffLine[]): { lines: PgDumpDiffLine[]; truncated: boolean } {
    if (lines.length <= MAX_DIFF_LINES_PER_OBJECT) {
        return { lines, truncated: false };
    }

    return { lines: lines.slice(0, MAX_DIFF_LINES_PER_OBJECT), truncated: true };
}

const STATUS_SORT: Record<PgDumpObjectCompare['status'], number> = {
    only_local: 0,
    only_remote: 1,
    changed: 2,
    identical: 3,
};

/** Bandingkan dua dump per objek schema. */
export function comparePgDumpObjects(
    localRaw: string,
    remoteRaw: string,
    localSchema: string,
    remoteSchema: string,
): PgDumpObjectCompare[] {
    const localMap = buildPgDumpObjectMap(localRaw, localSchema);
    const remoteMap = buildPgDumpObjectMap(remoteRaw, remoteSchema);
    const keys = new Set([...localMap.keys(), ...remoteMap.keys()]);
    const objects: PgDumpObjectCompare[] = [];

    for (const key of keys) {
        const l = localMap.get(key);
        const r = remoteMap.get(key);
        const kind = l?.kind ?? r?.kind ?? 'other';
        const name = l?.name ?? r?.name ?? key;

        let status: PgDumpObjectCompare['status'];
        let diff_lines: PgDumpDiffLine[];

        if (l && !r) {
            status = 'only_local';
            diff_lines = diffLinesFromSingleSide(l.ddl, 'local');
        } else if (!l && r) {
            status = 'only_remote';
            diff_lines = diffLinesFromSingleSide(r.ddl, 'remote');
        } else {
            const structurallyIdentical =
                objectStructuralSignature(kind, l!.ddl) === objectStructuralSignature(kind, r!.ddl);
            if (structurallyIdentical) {
                status = 'identical';
                diff_lines = [];
            } else {
                status = 'changed';
                diff_lines = compactPgDumpDiff(buildPgDumpUnifiedDiff(l!.ddl, r!.ddl));
            }
        }

        const capped = capObjectDiff(diff_lines);
        const local_ddl = l?.ddl ?? null;
        const remote_ddl = r?.ddl ?? null;
        const column_rows =
            kind === 'table' ? buildTableColumnRows(local_ddl, remote_ddl) : [];
        const related_objects = extractRelatedObjectsFromDdl(
            local_ddl ?? remote_ddl ?? '',
            kind,
        );

        const draft: PgDumpObjectCompare = {
            key,
            kind,
            name,
            status,
            message: objectStatusMessage(status, kind, name),
            local_ddl,
            remote_ddl,
            column_rows,
            related_objects,
            diff_lines: capped.lines,
            diff_truncated: capped.truncated,
        };

        if (draft.status === 'changed' && !pgDumpObjectHasVisibleDiff(draft)) {
            draft.status = 'identical';
            draft.message = objectStatusMessage('identical', kind, name);
            draft.diff_lines = [];
            draft.diff_truncated = false;
        }

        objects.push(draft);
    }

    objects.sort((a, b) => {
        const sd = STATUS_SORT[a.status] - STATUS_SORT[b.status];
        if (sd !== 0) {
            return sd;
        }
        if (a.kind !== b.kind) {
            return a.kind.localeCompare(b.kind);
        }

        return a.name.localeCompare(b.name);
    });

    return objects;
}

/** Susun hasil compare pg_dump untuk response API. */
export function buildPgDumpCompareResult(
    localMeta: { host: string; database: string; schema_name: string },
    remoteMeta: { host: string; database: string; schema_name: string },
    localRaw: string,
    remoteRaw: string,
): SchemaPgDumpCompareResult {
    const objects = comparePgDumpObjects(localRaw, remoteRaw, localMeta.schema_name, remoteMeta.schema_name);

    let identical_count = 0;
    let changed_count = 0;
    let only_local_count = 0;
    let only_remote_count = 0;
    let tables_changed_count = 0;
    let added_lines = 0;
    let removed_lines = 0;

    for (const obj of objects) {
        if (obj.status === 'identical') {
            identical_count += 1;
        } else if (obj.status === 'changed') {
            changed_count += 1;
            if (obj.kind === 'table') {
                tables_changed_count += 1;
            }
        } else if (obj.status === 'only_local') {
            only_local_count += 1;
        } else if (obj.status === 'only_remote') {
            only_remote_count += 1;
        }
        for (const row of obj.diff_lines) {
            if (row.type === 'add') {
                added_lines += 1;
            } else if (row.type === 'remove') {
                removed_lines += 1;
            }
        }
    }

    const identical =
        changed_count === 0 && only_local_count === 0 && only_remote_count === 0 && objects.length > 0;

    const diff_object_count = changed_count + only_local_count + only_remote_count;

    return {
        method: 'pg_dump',
        local: localMeta,
        remote: remoteMeta,
        summary: {
            identical,
            object_count: objects.length,
            identical_count,
            changed_count,
            only_local_count,
            only_remote_count,
            tables_changed_count,
            diff_object_count,
            added_lines,
            removed_lines,
        },
        objects,
    };
}

/** Label koneksi aman dari config Knex. */
function connectionLabel(knex: Knex, schemaName: string): { host: string; database: string; schema_name: string } {
    const conn = (knex.client.config.connection as Record<string, unknown>) ?? {};
    const host = String(conn.host ?? conn.server ?? 'localhost');
    const database = String(conn.database ?? '');

    return { host, database, schema_name: schemaName };
}

/** Ambil DDL structure-only via pg_dump dari koneksi Knex. */
export async function collectPgDumpSchema(knex: Knex): Promise<{
    ddl: string;
    host: string;
    database: string;
    schema_name: string;
}> {
    const fromEnv = parsePgSchemaFromEnv();
    const schemaName = fromEnv ?? 'public';
    const ddl = await pgDumpSchemaOnly(knex, schemaName);
    const label = connectionLabel(knex, schemaName);

    return {
        ddl,
        host: label.host,
        database: label.database,
        schema_name: schemaName,
    };
}
