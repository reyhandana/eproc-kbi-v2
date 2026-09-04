/** Definisi kolom yang dinormalisasi untuk perbandingan. */
export type SchemaColumnDef = {
    name: string;
    /** Tipe lengkap (mis. character varying(30), numeric(18,2), timestamp with time zone). */
    data_type: string;
    is_nullable: boolean;
    column_default: string | null;
    char_max_length: number | null;
    numeric_precision: number | null;
    numeric_scale: number | null;
    datetime_precision: number | null;
};

/** Ringkasan indeks per tabel. */
export type SchemaIndexDef = {
    name: string;
    definition: string;
};

/** Snapshot struktur schema dari satu sumber DB. */
export type SchemaSnapshot = {
    host: string;
    database: string;
    schema_name: string;
    tables: Record<string, SchemaColumnDef[]>;
    enums: Record<string, string[]>;
    views: string[];
    indexes: Record<string, SchemaIndexDef[]>;
};

/** Perbedaan kolom pada tabel yang ada di kedua sisi. */
export type TableColumnDiff = {
    name: string;
    columns_only_local: string[];
    columns_only_remote: string[];
    columns_changed: Array<{
        name: string;
        local: string;
        remote: string;
        /** Aspek yang berbeda: tipe, panjang, presisi, nullable, default. */
        aspects: string[];
    }>;
    indexes_only_local: string[];
    indexes_only_remote: string[];
    indexes_changed: Array<{ name: string; local: string; remote: string }>;
};

/** Hasil perbandingan lokal vs server (remote). */
export type SchemaCompareResult = {
    local: { host: string; database: string; schema_name: string };
    remote: { host: string; database: string; schema_name: string };
    summary: {
        tables_only_local: number;
        tables_only_remote: number;
        tables_changed: number;
        enums_only_local: number;
        enums_only_remote: number;
        enums_changed: number;
        views_only_local: number;
        views_only_remote: number;
        identical: boolean;
    };
    tables: {
        only_local: string[];
        only_remote: string[];
        changed: TableColumnDiff[];
    };
    enums: {
        only_local: string[];
        only_remote: string[];
        changed: Array<{
            name: string;
            only_local_values: string[];
            only_remote_values: string[];
        }>;
    };
    views: {
        only_local: string[];
        only_remote: string[];
    };
};

/** Normalisasi default kolom agar perbandingan stabil antar sisi. */
export function normalizeColumnDefault(v: unknown): string | null {
    if (v === null || v === undefined) {
        return null;
    }
    let s = String(v).trim().replace(/\s+/g, ' ');
    if (s === '') {
        return null;
    }

    while (s.startsWith('(') && s.endsWith(')')) {
        s = s.slice(1, -1).trim();
    }

    s = s.replace(/::[\w".]+$/g, '');
    s = s.replace(/^'(.*)'$/u, '$1');

    return s || null;
}

/** Normalisasi nama tipe untuk perbandingan (hilangkan schema enum/user-defined). */
function normalizeDataType(type: string): string {
    return type
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/^[a-z0-9_]+\./i, '')
        .toLowerCase();
}

/** Aspek perbedaan antara dua definisi kolom. */
export function diffColumnAspects(local: SchemaColumnDef, remote: SchemaColumnDef): string[] {
    const aspects: string[] = [];

    const lType = normalizeDataType(local.data_type);
    const rType = normalizeDataType(remote.data_type);
    if (lType !== rType) {
        aspects.push('tipe');
    } else {
        if (
            local.char_max_length !== null &&
            remote.char_max_length !== null &&
            local.char_max_length !== remote.char_max_length
        ) {
            aspects.push('panjang');
        }
        if (
            (local.numeric_precision !== remote.numeric_precision ||
                local.numeric_scale !== remote.numeric_scale) &&
            (local.numeric_precision !== null || remote.numeric_precision !== null)
        ) {
            aspects.push('presisi');
        }
        if (
            local.datetime_precision !== null &&
            remote.datetime_precision !== null &&
            local.datetime_precision !== remote.datetime_precision
        ) {
            aspects.push('presisi waktu');
        }
    }

    if (local.is_nullable !== remote.is_nullable) {
        aspects.push('nullable');
    }

    const lDef = normalizeColumnDefault(local.column_default);
    const rDef = normalizeColumnDefault(remote.column_default);
    if (lDef !== rDef) {
        aspects.push('default');
    }

    return aspects;
}

/** Deskripsi kolom untuk diff (tipe + nullable + default). */
export function columnSignature(col: SchemaColumnDef): string {
    const nullable = col.is_nullable ? 'NULL' : 'NOT NULL';
    const def = col.column_default !== null ? ` DEFAULT ${col.column_default}` : '';
    const extras: string[] = [];

    if (col.char_max_length !== null) {
        extras.push(`max_len=${col.char_max_length}`);
    }
    if (col.numeric_precision !== null) {
        extras.push(
            col.numeric_scale !== null
                ? `precision=${col.numeric_precision},${col.numeric_scale}`
                : `precision=${col.numeric_precision}`,
        );
    }
    if (col.datetime_precision !== null) {
        extras.push(`dt_prec=${col.datetime_precision}`);
    }

    const typePart = extras.length > 0 ? `${col.data_type} (${extras.join('; ')})` : col.data_type;

    return `${typePart} ${nullable}${def}`.trim();
}

/** Bandingkan dua snapshot schema (murni, tanpa koneksi DB). */
export function diffSchemaSnapshots(local: SchemaSnapshot, remote: SchemaSnapshot): SchemaCompareResult {
    const localTables = new Set(Object.keys(local.tables));
    const remoteTables = new Set(Object.keys(remote.tables));

    const onlyLocalTables = [...localTables].filter((t) => !remoteTables.has(t)).sort();
    const onlyRemoteTables = [...remoteTables].filter((t) => !localTables.has(t)).sort();

    const changedTables: TableColumnDiff[] = [];
    for (const name of [...localTables].filter((t) => remoteTables.has(t)).sort()) {
        const lCols = local.tables[name] ?? [];
        const rCols = remote.tables[name] ?? [];
        const lMap = new Map(lCols.map((c) => [c.name, c]));
        const rMap = new Map(rCols.map((c) => [c.name, c]));

        const colsOnlyLocal = [...lMap.keys()].filter((k) => !rMap.has(k)).sort();
        const colsOnlyRemote = [...rMap.keys()].filter((k) => !lMap.has(k)).sort();
        const colsChanged: TableColumnDiff['columns_changed'] = [];

        for (const colName of [...lMap.keys()].filter((k) => rMap.has(k)).sort()) {
            const lCol = lMap.get(colName)!;
            const rCol = rMap.get(colName)!;
            const aspects = diffColumnAspects(lCol, rCol);
            if (aspects.length > 0) {
                colsChanged.push({
                    name: colName,
                    local: columnSignature(lCol),
                    remote: columnSignature(rCol),
                    aspects,
                });
            }
        }

        const lIdxMap = new Map((local.indexes[name] ?? []).map((i) => [i.name, i]));
        const rIdxMap = new Map((remote.indexes[name] ?? []).map((i) => [i.name, i]));
        const idxOnlyLocal = [...lIdxMap.keys()].filter((i) => !rIdxMap.has(i)).sort();
        const idxOnlyRemote = [...rIdxMap.keys()].filter((i) => !lIdxMap.has(i)).sort();
        const idxChanged: TableColumnDiff['indexes_changed'] = [];

        for (const idxName of [...lIdxMap.keys()].filter((i) => rIdxMap.has(i)).sort()) {
            const lDef = lIdxMap.get(idxName)!.definition;
            const rDef = rIdxMap.get(idxName)!.definition;
            if (lDef !== rDef) {
                idxChanged.push({ name: idxName, local: lDef, remote: rDef });
            }
        }

        if (
            colsOnlyLocal.length > 0 ||
            colsOnlyRemote.length > 0 ||
            colsChanged.length > 0 ||
            idxOnlyLocal.length > 0 ||
            idxOnlyRemote.length > 0 ||
            idxChanged.length > 0
        ) {
            changedTables.push({
                name,
                columns_only_local: colsOnlyLocal,
                columns_only_remote: colsOnlyRemote,
                columns_changed: colsChanged,
                indexes_only_local: idxOnlyLocal,
                indexes_only_remote: idxOnlyRemote,
                indexes_changed: idxChanged,
            });
        }
    }

    const localEnums = new Set(Object.keys(local.enums));
    const remoteEnums = new Set(Object.keys(remote.enums));
    const enumsOnlyLocal = [...localEnums].filter((e) => !remoteEnums.has(e)).sort();
    const enumsOnlyRemote = [...remoteEnums].filter((e) => !localEnums.has(e)).sort();
    const enumsChanged: Array<{ name: string; only_local_values: string[]; only_remote_values: string[] }> = [];

    for (const name of [...localEnums].filter((e) => remoteEnums.has(e)).sort()) {
        const lVals = new Set(local.enums[name] ?? []);
        const rVals = new Set(remote.enums[name] ?? []);
        const onlyLocalVals = [...lVals].filter((v) => !rVals.has(v)).sort();
        const onlyRemoteVals = [...rVals].filter((v) => !lVals.has(v)).sort();
        if (onlyLocalVals.length > 0 || onlyRemoteVals.length > 0) {
            enumsChanged.push({
                name,
                only_local_values: onlyLocalVals,
                only_remote_values: onlyRemoteVals,
            });
        }
    }

    const localViews = new Set(local.views);
    const remoteViews = new Set(remote.views);
    const viewsOnlyLocal = [...localViews].filter((v) => !remoteViews.has(v)).sort();
    const viewsOnlyRemote = [...remoteViews].filter((v) => !localViews.has(v)).sort();

    const identical =
        onlyLocalTables.length === 0 &&
        onlyRemoteTables.length === 0 &&
        changedTables.length === 0 &&
        enumsOnlyLocal.length === 0 &&
        enumsOnlyRemote.length === 0 &&
        enumsChanged.length === 0 &&
        viewsOnlyLocal.length === 0 &&
        viewsOnlyRemote.length === 0;

    return {
        local: {
            host: local.host,
            database: local.database,
            schema_name: local.schema_name,
        },
        remote: {
            host: remote.host,
            database: remote.database,
            schema_name: remote.schema_name,
        },
        summary: {
            tables_only_local: onlyLocalTables.length,
            tables_only_remote: onlyRemoteTables.length,
            tables_changed: changedTables.length,
            enums_only_local: enumsOnlyLocal.length,
            enums_only_remote: enumsOnlyRemote.length,
            enums_changed: enumsChanged.length,
            views_only_local: viewsOnlyLocal.length,
            views_only_remote: viewsOnlyRemote.length,
            identical,
        },
        tables: {
            only_local: onlyLocalTables,
            only_remote: onlyRemoteTables,
            changed: changedTables,
        },
        enums: {
            only_local: enumsOnlyLocal,
            only_remote: enumsOnlyRemote,
            changed: enumsChanged,
        },
        views: {
            only_local: viewsOnlyLocal,
            only_remote: viewsOnlyRemote,
        },
    };
}
