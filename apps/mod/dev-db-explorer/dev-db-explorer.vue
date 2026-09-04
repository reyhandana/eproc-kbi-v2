<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import CodeMirror from 'vue-codemirror6';
import { sql, MySQL, PostgreSQL } from '@codemirror/lang-sql';
import Tree from 'primevue/tree';
import FileUpload from 'primevue/fileupload';
import { useUtils } from '@/composables/useUtils';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useThemeStore } from '@/stores/theme';
import { useAuthStore } from '@/stores/auth';
import {
    batchContainsDml,
    batchContainsForbiddenExplorerSql,
    batchRequiresReadPassword,
    isReadQueryInMultiStatementBatch,
} from '~modules/_shared/sql-split-statements.ts';
import { replaceSqlSchemasWithAppSchema } from '~modules/dev-db-explorer/sql-replace-schema.ts';
import { formatUserFacingError } from '@/utils/userErrors';
import { hasEncryptKeyConfigured } from '@/utils/crypto';
import { callDbExplorerSensitive } from '~modules/dev-db-explorer/devDbExplorerApi.js';

defineProps({
    payload: { type: Object, default: null },
});

const MOD = 'dev-db-explorer';

/** module = dispatcher biasa; moduleSensitive = enkripsi payload (_e=1) bila kunci tersedia. */
const { module, moduleSensitive } = useApi();
const { can } = useRbac(MOD);
const swal = useSwal();
const toast = useToast();
const theme = useThemeStore();
const auth = useAuthStore();
const { formatDateTime } = useUtils();

/** Tab utama: explorer query, backup/impor, atau bandingkan schema. */
const activeMainTab = ref('explorer');

/** Opsi navigasi utama (SelectButton pressed di header). */
const mainTabOptions = [
    { label: 'Explorer', value: 'explorer', icon: 'pi pi-code' },
    { label: 'Backup & Impor', value: 'backup', icon: 'pi pi-database' },
    { label: 'Bandingkan Skema', value: 'compare', icon: 'pi pi-arrow-right-arrow-left' },
];

const meta = ref(null);

/** Pengguna menutup banner info transport plain HTTPS. */
const plainTransportInfoDismissed = ref(false);

/** Tampilkan info bila payload sensitif dikirim plain (tanpa enkripsi aplikasi). */
const showPlainTransportInfo = computed(() => {
    if (plainTransportInfoDismissed.value) {
        return false;
    }
    if (import.meta.env.VITE_ENCRYPT === 'true') {
        return false;
    }
    if (meta.value?.sensitive_encrypt_required === true && !hasEncryptKeyConfigured()) {
        return false;
    }

    return !hasEncryptKeyConfigured();
});

/** Wrapper action sensitif — plain + HTTPS bila kunci enkripsi tidak dikonfigurasi. */
async function callSensitive(option, action, data) {
    return callDbExplorerSensitive({
        module,
        moduleSensitive,
        moduleId: MOD,
        option,
        action,
        data,
        meta: meta.value,
    });
}

const isPg = computed(() => String(meta.value?.driver ?? '') === 'pg');

/** Driver MySQL/MariaDB untuk dialect & penggantian schema database. */
const isMysql = computed(() => {
    const d = String(meta.value?.driver ?? '');
    return d === 'mysql' || d === 'mysql2' || d === 'mariadb';
});

/** Schema/database aplikasi dari environment (PostgreSQL: DB_PG_SCHEMA; MySQL: DB_DATABASE). */
const appSchemaName = computed(() => {
    const fromMeta = String(meta.value?.app_schema ?? '').trim();
    if (fromMeta !== '') {
        return fromMeta;
    }
    if (isPg.value) {
        return String(schema.value.pg_schema || meta.value?.pg_schema || '').trim();
    }
    if (isMysql.value) {
        return String(meta.value?.database ?? '').trim();
    }

    return '';
});

/** Namespace schema CodeMirror: setiap tabel/view → daftar kolom kosong (cukup untuk suggest nama objek). */
function buildSqlCompletionSchema(s, pgDriver) {
    const tableNames = (s.tables ?? []).map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean);
    const objectNs = {};
    for (const name of [...tableNames, ...(s.views ?? [])]) {
        if (name) {
            objectNs[name] = [];
        }
    }
    const pgSchemaName = String(s.pg_schema ?? '').trim();
    if (pgDriver && pgSchemaName) {
        return {
            schema: { [pgSchemaName]: { ...objectNs } },
            defaultSchema: pgSchemaName,
        };
    }
    return Object.keys(objectNs).length > 0 ? { schema: objectNs } : {};
}

/** Dialect SQL + schema objek DB agar auto-complete tabel/view aktif saat mengetik. */
const sqlLang = computed(() => {
    const dialect = isPg.value ? PostgreSQL : MySQL;
    return sql({
        dialect,
        ...buildSqlCompletionSchema(schema.value, isPg.value),
    });
});
const schema = ref({ tables: [], views: [], functions: [], procedures: [], pg_schema: '' });
const schemaFilter = ref('');
const loadingMeta = ref(false);
const loadingSchema = ref(false);
const executing = ref(false);
const error = ref('');

const sqlText = ref('SELECT 1 AS ok');

const resultColumns = ref([]);
const resultRows = ref([]);
const resultTruncated = ref(false);
const resultRowCount = ref(0);
/** 'read' | 'write' */
const resultMode = ref('read');
/** Total baris terpengaruh oleh semua DML dalam batch transaksi (0 jika tidak ada DML). */
const resultAffectedRows = ref(0);
/** Jumlah statement yang dijalankan pada respons terakhir. */
const resultStatementsExecuted = ref(0);

const showPasswordDialog = ref(false);
const dmlPassword = ref('');
/** Mode dialog password: query baca (SELECT) atau batch DML/DDL. */
const passwordDialogMode = ref('dml');
const READ_AUTH_EXP_KEY = 'dev-db-explorer-read-auth-exp';

/** True bila cache password query baca masih valid di browser. */
function readAuthCacheValid() {
    const exp = Number(sessionStorage.getItem(READ_AUTH_EXP_KEY) || 0);
    return Date.now() < exp;
}

/** Simpan cache password query baca di browser (selaras TTL server). */
function markReadAuthCache(ttlSec = 300) {
    sessionStorage.setItem(READ_AUTH_EXP_KEY, String(Date.now() + Math.max(60, ttlSec) * 1000));
}

const backupLoading = ref(false);
const backupRunning = ref(false);
const backupItems = ref([]);
const backupSuffix = ref('');
const showBackupRunDialog = ref(false);

const importRunning = ref(false);
/** Antrian file SQL (.sql / .sql.gz) sebelum impor. */
const importQueue = ref([]);
const showImportPasswordDialog = ref(false);
const importPassword = ref('');

/** Meta perbandingan schema lokal vs server dari data.list. */
const schemaCompareMeta = computed(() => meta.value?.schema_compare ?? null);

/** Hasil diff schema terakhir. */
const compareResult = ref(null);
const compareLoading = ref(false);
const compareError = ref('');
const showComparePasswordDialog = ref(false);
/** Password explorer untuk konfirmasi bandingkan skema. */
const comparePassword = ref('');
/** Username akun di server target (login remote). */
const compareRemoteUsername = ref('');
/** Password akun di server target (login remote). */
const compareRemotePassword = ref('');
/** URL API server remote untuk perbandingan schema. */
const compareRemoteUrl = ref('');
/** Filter kategori baris diff (kosong = semua). */
const compareCategoryFilter = ref('');
/** Kata kunci pencarian objek schema. */
const compareObjectSearch = ref('');
/** Kata kunci pencarian objek yang ditandai di daftar (setelah Enter atau tombol Cari). */
const compareAppliedKeyword = ref('');
/** Waktu hasil compare terakhir. */
const compareLastUpdated = ref(null);
/** Objek yang sedang diperluas (detail DDL). */
const compareExpandedObjectKeys = ref({});
/** Tampilkan semua indeks dalam grup. */
const compareShowAllIndexes = ref(false);
/** Dialog SQL sinkronisasi semua objek. */
const showCompareBulkSyncDialog = ref(false);
/** Hasil batch SQL sinkronisasi. */
const compareBulkSyncResult = ref(null);
/** Status generate batch SQL. */
const compareBulkSyncLoading = ref(false);
/** Arah batch sync yang sedang diproses. */
const compareBulkSyncDirection = ref('');

const COMPARE_URL_STORAGE_KEY = 'dev-db-explorer-compare-remote-url';

/** Mode tab Bandingkan: struktur schema atau konten data RBAC. */
const compareMode = ref('structure');

/** Opsi mode bandingkan (SelectButton). */
const compareModeOptions = [
    { label: 'Struktur schema', value: 'structure', icon: 'pi pi-sitemap' },
    { label: 'Data RBAC', value: 'rbac', icon: 'pi pi-users' },
];

/** Hasil banding konten fw_modules / fw_actions / fw_groups. */
const rbacCompareResult = ref(null);

/** Error banding data RBAC. */
const rbacCompareError = ref('');

/** Loading banding data RBAC. */
const rbacCompareLoading = ref(false);

/** Waktu hasil banding RBAC terakhir. */
const rbacCompareLastUpdated = ref(null);

/** Filter tabel pada daftar diff RBAC (kosong = semua). */
const rbacTableFilter = ref('');

/** Filter status baris diff RBAC. */
const rbacStatusFilter = ref('diff');

/** Kata kunci pencarian baris RBAC. */
const rbacRowSearch = ref('');

/** Keyword yang diterapkan untuk highlight. */
const rbacAppliedKeyword = ref('');

/** Baris RBAC yang diperluas (detail field). */
const rbacExpandedKeys = ref({});

/** Hasil SQL sync RBAC. */
const rbacSyncResult = ref(null);

/** Dialog SQL sync RBAC. */
const showRbacSyncDialog = ref(false);

/** Loading generate SQL sync RBAC. */
const rbacSyncLoading = ref(false);

/** Arah sync RBAC yang diproses. */
const rbacSyncDirection = ref('');

/** Sertakan DELETE untuk baris hanya di target. */
const rbacSyncIncludeDeletes = ref(true);

/** URL server terisi dan valid untuk tombol bandingkan. */
const compareRemoteUrlReady = computed(() => String(compareRemoteUrl.value ?? '').trim() !== '');

const expandedKeys = ref({});
const selectedTreeKeys = ref({});

/** Leaf schema yang memunculkan menu klik kanan (sesuai permintaan: tabel, view, procedure). */
const CONTEXT_MENU_SCHEMA_KINDS = new Set(['table', 'view', 'procedure']);

/** Model item ContextMenu untuk objek schema (diisi ulang setiap klik kanan). */
const schemaObjectMenuItems = ref([]);

/** Instance ContextMenu untuk tree objek database. */
const schemaObjectContextMenu = ref(null);

const TREE_ICON = {
    groupTable: 'pi pi-fw pi-table',
    groupView: 'pi pi-fw pi-search',
    groupFunction: 'pi pi-fw pi-code',
    groupProcedure: 'pi pi-fw pi-cog',
    table: 'pi pi-fw pi-list',
    view: 'pi pi-fw pi-search',
    function: 'pi pi-fw pi-code',
    procedure: 'pi pi-fw pi-cog',
};

function schemaObjectName(item) {
    return typeof item === 'string' ? item : String(item?.name ?? '');
}

/** Jumlah kolom tabel dari payload schema (null jika bukan entri tabel). */
function schemaTableColumnCount(item) {
    if (item == null || typeof item === 'string') {
        return null;
    }
    const n = Number(item.column_count);
    return Number.isFinite(n) ? n : null;
}

function buildTreeNodes(s, filter) {
    const f = filter.trim().toLowerCase();
    const match = (name) => f === '' || String(name).toLowerCase().includes(f);

    const leafNodes = (arr, kind) =>
        (arr ?? [])
            .map((item) => ({
                name: schemaObjectName(item),
                columnCount: kind === 'table' ? schemaTableColumnCount(item) : null,
            }))
            .filter(({ name }) => name !== '' && match(name))
            .map(({ name, columnCount }) => ({
                key: `${kind}:${name}`,
                label:
                    kind === 'table' && columnCount !== null ? `${name} (${columnCount})` : name,
                leaf: true,
                data: { name, kind, column_count: columnCount },
            }));

    const nodes = [];
    const tc = leafNodes(s.tables, 'table');
    if (tc.length > 0) {
        nodes.push({
            key: 'grp-tables',
            label: `Tabel (${s.tables?.length ?? 0})`,
            children: tc,
        });
    }
    const vc = leafNodes(s.views, 'view');
    if (vc.length > 0) {
        nodes.push({
            key: 'grp-views',
            label: `View (${s.views?.length ?? 0})`,
            children: vc,
        });
    }
    const fc = leafNodes(s.functions, 'function');
    if (fc.length > 0) {
        nodes.push({
            key: 'grp-functions',
            label: `Function (${s.functions?.length ?? 0})`,
            children: fc,
        });
    }
    const pc = leafNodes(s.procedures, 'procedure');
    if (pc.length > 0) {
        nodes.push({
            key: 'grp-procedures',
            label: `Procedure (${s.procedures?.length ?? 0})`,
            children: pc,
        });
    }

    return nodes;
}

const treeNodes = computed(() => buildTreeNodes(schema.value, schemaFilter.value));

watch(
    treeNodes,
    (nodes) => {
        const ex = {};
        (nodes ?? []).forEach((n) => {
            ex[n.key] = true;
        });
        expandedKeys.value = ex;
    },
    { immediate: true },
);

const resultRowsDisplay = computed(() =>
    resultRows.value.map((row, i) => ({
        ...row,
        __idx: i,
    })),
);

async function loadMeta() {
    if (!can('data_list')) return;
    loadingMeta.value = true;
    error.value = '';
    try {
        const res = await module(MOD, 'data', 'list', {});
        meta.value = res.result ?? res ?? {};
        const defaultUrl = String(meta.value?.schema_compare?.default_remote_api_url ?? '').trim();
        if (!String(compareRemoteUrl.value ?? '').trim()) {
            const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(COMPARE_URL_STORAGE_KEY) : '';
            compareRemoteUrl.value = String(saved ?? defaultUrl ?? '').trim();
        }
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat meta';
    } finally {
        loadingMeta.value = false;
    }
}

async function loadSchema() {
    if (!can('schema_list')) return;
    loadingSchema.value = true;
    error.value = '';
    try {
        const res = await module(MOD, 'schema', 'list', {});
        const r = res.result ?? res ?? {};
        schema.value = {
            tables: Array.isArray(r.tables) ? r.tables : [],
            views: Array.isArray(r.views) ? r.views : [],
            functions: Array.isArray(r.functions) ? r.functions : [],
            procedures: Array.isArray(r.procedures) ? r.procedures : [],
            pg_schema: typeof r.pg_schema === 'string' ? r.pg_schema : '',
        };
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat schema';
        toast.error(error.value);
    } finally {
        loadingSchema.value = false;
    }
}

function pgLiteralString(s) {
    return "'" + String(s ?? '').replace(/'/g, "''") + "'";
}

function quoteIdent(name) {
    const n = String(name ?? '');
    if (isPg.value) {
        return '"' + n.replace(/"/g, '""') + '"';
    }
    return '`' + n.replace(/`/g, '``') + '`';
}

/** Snippet definisi fungsi/prosedur (PostgreSQL: pg_get_functiondef; overload → baris pertama). */
function pgFunctionDefSnippet(name) {
    const lit = pgLiteralString(name);
    return (
        'SELECT pg_get_functiondef(p.oid) AS definition\n' +
        'FROM pg_proc p\n' +
        'JOIN pg_namespace n ON n.oid = p.pronamespace\n' +
        'WHERE n.nspname = current_schema() AND p.proname = ' +
        lit +
        '\nLIMIT 1;'
    );
}

/** Kunci leaf tabel yang sedang memuat DDL ke editor SQL. */
const tableDdlLoadingKey = ref(null);

function schemaLeafKey(kind, name) {
    return `${kind}:${name}`;
}

/** Memuat DDL tabel dari API lalu menampilkannya di editor SQL. */
async function showTableDdl(name, event) {
    event?.stopPropagation?.();
    event?.preventDefault?.();
    if (!can('schema_ddl')) {
        toast.warning('Anda tidak punya izin menampilkan DDL tabel.');
        return;
    }
    const key = schemaLeafKey('table', name);
    tableDdlLoadingKey.value = key;
    try {
        const res = await module(MOD, 'schema', 'ddl', { name, kind: 'table' });
        const row = res.result?.result ?? res.result ?? {};
        const ddl = String(row?.ddl ?? '').trim();
        if (ddl === '') {
            toast.warning('DDL tabel kosong');
            return;
        }
        sqlText.value = ddl;
        toast.success(`DDL tabel «${name}» dimuat di editor.`);
    } catch (e) {
        toast.error(e?.message ?? 'Gagal memuat DDL tabel');
    } finally {
        if (tableDdlLoadingKey.value === key) {
            tableDdlLoadingKey.value = null;
        }
    }
}

/** Handler klik kanan leaf schema (tabel/view/procedure). */
function onSchemaLeafContextMenu(event, node) {
    if (!node?.leaf) {
        return;
    }
    const kind = node?.data?.kind;
    const name = node?.data?.name;
    if (!kind || !name || !CONTEXT_MENU_SCHEMA_KINDS.has(kind)) {
        return;
    }
    event.preventDefault();
    schemaObjectMenuItems.value = buildSchemaObjectMenuItems(kind, name);
    schemaObjectContextMenu.value?.show(event);
}

function onTreeNodeSelect(node) {
    if (!node?.leaf) return;
    const d = node?.data;
    if (!d?.name) return;
    const { name, kind } = d;
    let snippet = '';
    if (kind === 'table' || kind === 'view') {
        snippet = `SELECT * FROM ${quoteIdent(name)} LIMIT 50`;
    } else if (kind === 'function') {
        snippet = isPg.value ? pgFunctionDefSnippet(name) : `SHOW CREATE FUNCTION ${quoteIdent(name)}`;
    } else if (kind === 'procedure') {
        snippet = isPg.value ? pgFunctionDefSnippet(name) : `SHOW CREATE PROCEDURE ${quoteIdent(name)}`;
    }
    if (snippet) {
        sqlText.value = snippet;
    }
}

/** Membangun daftar menu konteks kanan per jenis objek (aksi: toast dulu lalu sisipkan query / salin). */
function buildSchemaObjectMenuItems(kind, name) {
    const q = quoteIdent(name);
    const typeLabel = kind === 'table' ? 'Tabel' : kind === 'view' ? 'View' : 'Procedure';

    if (kind === 'table' || kind === 'view') {
        return [
            {
                label: 'Tampilkan DDL di editor',
                icon: 'pi pi-fw pi-file-edit',
                disabled: kind !== 'table' || !can('schema_ddl'),
                command: () => {
                    if (kind === 'table') {
                        showTableDdl(name);
                    } else {
                        toast.info('DDL view belum tersedia dari menu ini.');
                    }
                },
            },
            { separator: true },
            {
                label: 'Sisipkan SELECT * (LIMIT 50)',
                icon: 'pi pi-fw pi-code',
                command: () => {
                    toast.info(`Menu: sisipkan SELECT * untuk ${typeLabel} «${name}».`);
                    sqlText.value = `SELECT * FROM ${q} LIMIT 50`;
                },
            },
            {
                label: 'Sisipkan SELECT COUNT(*)',
                icon: 'pi pi-fw pi-calculator',
                command: () => {
                    toast.info(`Menu: sisipkan COUNT(*) untuk ${typeLabel} «${name}».`);
                    sqlText.value = `SELECT COUNT(*) AS cnt FROM ${q}`;
                },
            },
            { separator: true },
            {
                label: 'Salin nama terkuot',
                icon: 'pi pi-fw pi-copy',
                command: async () => {
                    toast.info(`Menu: salin nama ${typeLabel} «${name}» ke clipboard.`);
                    try {
                        await navigator.clipboard.writeText(name);
                        toast.success('Nama objek disalin.');
                    } catch {
                        toast.warning('Clipboard tidak tersedia.');
                    }
                },
            },
        ];
    }

    if (kind === 'procedure') {
        return [
            {
                label: isPg.value ? 'Sisipkan pg_get_functiondef (definisi)' : 'Sisipkan SHOW CREATE PROCEDURE',
                icon: 'pi pi-fw pi-cog',
                command: () => {
                    toast.info(
                        isPg.value
                            ? `Menu: sisipkan query pg_get_functiondef untuk «${name}».`
                            : `Menu: sisipkan SHOW CREATE PROCEDURE untuk «${name}».`,
                    );
                    sqlText.value = isPg.value ? pgFunctionDefSnippet(name) : `SHOW CREATE PROCEDURE ${q}`;
                },
            },
            {
                label: 'Salin nama terkuot',
                icon: 'pi pi-fw pi-copy',
                command: async () => {
                    toast.info(`Menu: salin nama procedure «${name}» ke clipboard.`);
                    try {
                        await navigator.clipboard.writeText(name);
                        toast.success('Nama procedure disalin.');
                    } catch {
                        toast.warning('Clipboard tidak tersedia.');
                    }
                },
            },
        ];
    }

    return [];
}

/** Ikon PrimeIcons untuk baris tree schema (grup atau leaf). */
function schemaTreeNodeIcon(node) {
    const key = String(node?.key ?? '');
    if (key === 'grp-tables') return TREE_ICON.groupTable;
    if (key === 'grp-views') return TREE_ICON.groupView;
    if (key === 'grp-functions') return TREE_ICON.groupFunction;
    if (key === 'grp-procedures') return TREE_ICON.groupProcedure;
    const kind = node?.data?.kind;
    return TREE_ICON[kind] ?? 'pi pi-fw pi-circle';
}

/** Label baris leaf tree schema (nama + jumlah kolom untuk tabel). */
function schemaLeafLabel(node) {
    const d = node?.data;
    if (!d?.name) {
        return node?.label ?? '';
    }
    if (d.kind === 'table' && d.column_count != null) {
        return `${d.name} (${d.column_count})`;
    }

    return d.name;
}

/** Mengganti qualifier schema/database di editor SQL dengan schema aplikasi (DB_PG_SCHEMA / DB_DATABASE). */
function replaceEditorSchemaWithApp() {
    const target = appSchemaName.value;
    if (target === '') {
        toast.warning('Schema aplikasi tidak tersedia dari environment');
        return;
    }
    const current = sqlText.value ?? '';
    if (current.trim() === '') {
        toast.warning('Query kosong');
        return;
    }
    const driver = String(meta.value?.driver ?? '');
    const { text, replacementCount } = replaceSqlSchemasWithAppSchema(current, target, driver);
    if (replacementCount === 0) {
        toast.info(`Tidak ada qualifier schema lain untuk diganti (target: ${target})`);
        return;
    }
    sqlText.value = text;
    toast.success(`${replacementCount} qualifier schema diganti ke «${target}»`);
}

function executeQuery() {
    if (!can('query_execute')) return;
    const sql = sqlText.value?.trim() ?? '';
    if (sql === '') {
        toast.warning('Query kosong');
        return;
    }
    if (batchContainsForbiddenExplorerSql(sql)) {
        toast.error('DROP, TRUNCATE, dan EMPTY tidak diizinkan di DB Explorer.');
        return;
    }
    if (isReadQueryInMultiStatementBatch(sql)) {
        toast.warning(
            'Query baca (SELECT, WITH, SHOW, TABLE, …) tidak boleh multi-query. Gunakan satu statement, atau multi-query untuk DML/DDL/SET saja (dipisah ;).',
        );
        return;
    }
    if (batchContainsDml(sql)) {
        passwordDialogMode.value = 'dml';
        dmlPassword.value = '';
        showPasswordDialog.value = true;
        return;
    }
    if (batchRequiresReadPassword(sql) && !readAuthCacheValid()) {
        passwordDialogMode.value = 'read';
        dmlPassword.value = '';
        showPasswordDialog.value = true;
        return;
    }
    runQuery(sql, null);
}

function onPasswordDialogCancel() {
    showPasswordDialog.value = false;
    dmlPassword.value = '';
}

function onPasswordDialogConfirm() {
    const p = dmlPassword.value;
    if (typeof p !== 'string' || p.trim() === '') {
        toast.warning('Masukkan password explorer');
        return;
    }
    const sql = sqlText.value?.trim() ?? '';
    showPasswordDialog.value = false;
    const pwd = p;
    dmlPassword.value = '';
    runQuery(sql, pwd);
}

async function runQuery(sql, password) {
    if (batchContainsForbiddenExplorerSql(sql)) {
        toast.error('DROP, TRUNCATE, dan EMPTY tidak diizinkan di DB Explorer.');
        return;
    }
    executing.value = true;
    error.value = '';
    resultColumns.value = [];
    resultRows.value = [];
    resultTruncated.value = false;
    resultRowCount.value = 0;
    resultMode.value = 'read';
    resultAffectedRows.value = 0;
    resultStatementsExecuted.value = 0;
    try {
        const payload = { sql };
        if (password != null && password !== '') {
            payload.password = password;
        }
        const res = await callSensitive('query', 'execute', payload);
        const r = res.result ?? res ?? {};
        const mode = r.mode === 'write' ? 'write' : 'read';
        resultMode.value = mode;
        resultColumns.value = Array.isArray(r.columns) ? r.columns : [];
        resultRows.value = Array.isArray(r.rows) ? r.rows : [];
        resultTruncated.value = !!r.truncated;
        resultRowCount.value = typeof r.row_count === 'number' ? r.row_count : resultRows.value.length;
        resultStatementsExecuted.value = typeof r.statements_executed === 'number' ? r.statements_executed : 1;
        resultAffectedRows.value = typeof r.affected_rows === 'number' ? r.affected_rows : 0;
        const n = resultStatementsExecuted.value;
        if (mode === 'write') {
            toast.success(
                n > 1
                    ? `DML berhasil · ${resultAffectedRows.value} baris (total) · ${n} statement dalam satu transaksi`
                    : `DML berhasil · ${resultAffectedRows.value} baris terpengaruh`,
            );
        } else {
            toast.success(`Berhasil · ${resultRowCount.value} baris`);
            if (password != null && password !== '' && batchRequiresReadPassword(sql)) {
                const ttl = Number(meta.value?.reauth_cache_ttl_sec ?? 300);
                markReadAuthCache(ttl);
            }
        }
    } catch (e) {
        error.value = e.message ?? 'Eksekusi gagal';
        toast.error(error.value);
    } finally {
        executing.value = false;
    }
}

function escapeCsvField(val) {
    if (val === null || val === undefined) {
        return '';
    }
    const s = String(val);
    if (/[",\n\r]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
}

function exportResultToCsv() {
    if (resultMode.value !== 'read') {
        toast.warning('Ekspor CSV hanya untuk hasil query baca (tabel)');
        return;
    }
    if (!resultColumns.value.length) {
        toast.warning('Tidak ada kolom untuk diekspor');
        return;
    }
    const cols = resultColumns.value;
    const rows = resultRows.value;
    const lines = [];
    lines.push(cols.map(escapeCsvField).join(','));
    for (const row of rows) {
        lines.push(cols.map((c) => escapeCsvField(row[c])).join(','));
    }
    const bom = '\uFEFF';
    const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ts = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '').replace('T', '-');
    a.href = url;
    a.download = `db-explorer-${ts}.csv`;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Berkas CSV diunduh');
}

const maxDownloadMb = computed(() => {
    const b = meta.value?.max_download_bytes;
    if (typeof b !== 'number') return 15;
    return Math.round((b / (1024 * 1024)) * 10) / 10;
});

const maxImportMb = computed(() => {
    const b = meta.value?.max_import_bytes;
    if (typeof b !== 'number') return 64;
    return Math.round((b / (1024 * 1024)) * 10) / 10;
});

const maxImportFiles = computed(() => {
    const n = meta.value?.max_import_files;
    if (typeof n !== 'number' || n <= 0) return 20;
    return n;
});

const importQueueCount = computed(() => importQueue.value.length);

function formatBytes(n) {
    if (n == null || Number.isNaN(n)) return '-';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTs(t) {
    if (t == null) return '-';
    try {
        return new Date(t * 1000).toLocaleString();
    } catch {
        return String(t);
    }
}

function unwrapBackupList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

async function loadBackupList() {
    if (!can('backup_list')) return;
    backupLoading.value = true;
    try {
        const res = await module(MOD, 'backup', 'list', {});
        backupItems.value = unwrapBackupList(res.result ?? res);
    } catch (e) {
        toast.error(e?.message ?? 'Gagal memuat daftar backup');
    } finally {
        backupLoading.value = false;
    }
}

async function runBackupNow() {
    if (!can('backup_run')) return;
    backupRunning.value = true;
    try {
        const payload = {};
        const s = backupSuffix.value.trim();
        if (s !== '') payload.suffix = s.slice(0, 40);
        await module(MOD, 'backup', 'run', payload);
        toast.success('Backup selesai');
        showBackupRunDialog.value = false;
        backupSuffix.value = '';
        await loadBackupList();
    } catch (e) {
        toast.error(e?.message ?? 'Backup gagal');
    } finally {
        backupRunning.value = false;
    }
}

async function deleteBackupFile(row) {
    if (!can('backup_delete')) return;
    const ok = await swal.confirm(
        'Hapus file backup?',
        `File "${row.filename}" akan dihapus permanen.`,
        'Hapus',
        'Batal',
    );
    if (!ok) return;
    try {
        await module(MOD, 'backup', 'delete', { filename: row.filename });
        toast.success('File dihapus');
        await loadBackupList();
    } catch (e) {
        toast.error(e?.message ?? 'Gagal menghapus');
    }
}

async function downloadBackupFile(row) {
    if (!can('download_file')) return;
    try {
        const res = await module(MOD, 'download', 'file', { filename: row.filename });
        const data = res.result ?? res;
        const b64 = data.content_base64;
        const name = data.filename ?? row.filename;
        if (typeof b64 !== 'string') {
            throw new Error('Respons unduhan tidak valid');
        }
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: data.mime ?? 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
        toast.success('Unduhan dimulai');
    } catch (e) {
        toast.error(e?.message ?? 'Gagal mengunduh');
    }
}

function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Gagal membaca file'));
        reader.readAsDataURL(file);
    });
}

function isAllowedSqlUploadName(name) {
    const lower = String(name ?? '').toLowerCase();
    return lower.endsWith('.sql') || lower.endsWith('.sql.gz');
}

/** Menambahkan satu atau banyak file unggahan ke antrian impor. */
async function onImportFileSelect(event) {
    const picked = Array.from(event?.files ?? []);
    if (picked.length === 0) return;

    const maxBytes = meta.value?.max_import_bytes ?? 64 * 1024 * 1024;
    const maxFiles = maxImportFiles.value;
    let added = 0;
    let skipped = 0;

    for (const file of picked) {
        if (importQueue.value.length >= maxFiles) {
            toast.warning(`Antrian penuh (maks. ${maxFiles} file)`);
            break;
        }
        if (!isAllowedSqlUploadName(file.name)) {
            skipped += 1;
            continue;
        }
        if (file.size > maxBytes) {
            toast.error(`«${file.name}» melebihi batas ${maxImportMb.value} MB`);
            skipped += 1;
            continue;
        }
        const label = String(file.name ?? '');
        if (importQueue.value.some((q) => (q.file_name ?? q.filename) === label)) {
            skipped += 1;
            continue;
        }
        try {
            importQueue.value.push({
                key: `up-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                file_name: label,
                file_base64: await readFileAsBase64(file),
            });
            added += 1;
        } catch (e) {
            toast.error(e?.message ?? `Gagal membaca ${label}`);
            skipped += 1;
        }
    }

    if (added > 0) {
        toast.success(`${added} file ditambahkan ke antrian`);
    }
    if (skipped > 0 && added === 0) {
        toast.warning('Tidak ada file valid (.sql / .sql.gz) yang ditambahkan');
    }
}

function removeImportQueueItem(key) {
    importQueue.value = importQueue.value.filter((q) => q.key !== key);
}

function clearImportFile() {
    importQueue.value = [];
}

function addBackupFileToImportQueue(row) {
    if (!can('import_run')) return;
    const name = String(row?.filename ?? '');
    if (!isAllowedSqlUploadName(name)) {
        toast.warning('Hanya file .sql atau .sql.gz');
        return;
    }
    if (importQueue.value.length >= maxImportFiles.value) {
        toast.warning(`Antrian penuh (maks. ${maxImportFiles.value} file)`);
        return;
    }
    if (importQueue.value.some((q) => q.filename === name)) {
        toast.info(`«${name}» sudah ada di antrian`);
        return;
    }
    importQueue.value.push({
        key: `bk-${name}`,
        filename: name,
        file_name: name,
    });
    toast.info(`«${name}» ditambahkan ke antrian`);
}

function requestImportSql() {
    if (!can('import_run')) return;
    if (importQueue.value.length === 0) {
        toast.warning('Pilih minimal satu file SQL');
        return;
    }
    importPassword.value = '';
    showImportPasswordDialog.value = true;
}

function onImportPasswordCancel() {
    showImportPasswordDialog.value = false;
    importPassword.value = '';
}

async function onImportPasswordConfirm() {
    const pwd = importPassword.value?.trim() ?? '';
    if (pwd === '') {
        toast.warning('Masukkan password akun Anda');
        return;
    }
    showImportPasswordDialog.value = false;
    await runImportSql(pwd);
    importPassword.value = '';
}

function buildImportRunPayload(password) {
    const queue = importQueue.value;
    const payload = { password };

    if (queue.length === 1) {
        const q = queue[0];
        if (q.filename) {
            payload.filename = q.filename;
        } else {
            payload.file_base64 = q.file_base64;
            payload.file_name = q.file_name ?? 'import.sql';
        }
        return payload;
    }

    payload.files = queue.map((q) => {
        if (q.filename) {
            return { filename: q.filename };
        }

        return {
            file_name: q.file_name ?? 'import.sql',
            file_base64: q.file_base64,
        };
    });

    return payload;
}

async function runImportSql(password) {
    if (!can('import_run')) return;
    const queue = importQueue.value;
    if (queue.length === 0) {
        toast.warning('Pilih minimal satu file SQL');
        return;
    }

    const names = queue.map((q) => q.file_name ?? q.filename ?? '?').join('\n');
    const ok = await swal.confirm(
        'Impor SQL ke database?',
        `${queue.length} file (berurutan):\n${names}\n\nTiap file dijalankan dalam satu transaksi; jika gagal, perubahan file itu dibatalkan. Pastikan sudah backup.`,
        'Impor',
        'Batal',
    );
    if (!ok) return;

    importRunning.value = true;
    try {
        const res = await callSensitive('import', 'run', buildImportRunPayload(password));
        const r = res.result?.result ?? res.result ?? {};
        if (typeof r.total === 'number' && r.total > 1) {
            toast.success(res.message ?? `Impor selesai · ${r.succeeded}/${r.total} file`);
        } else {
            toast.success(res.message ?? `Impor selesai · ${r.source ?? names.split('\n')[0]}`);
        }
        clearImportFile();
        await loadBackupList();
    } catch (e) {
        toast.error(e?.message ?? 'Impor gagal');
    } finally {
        importRunning.value = false;
    }
}

watch(activeMainTab, (tab) => {
    if (tab === 'backup') {
        loadBackupList();
    }
});

/** Filter objek pg_dump: semua / berbeda / tabel berbeda / hanya lokal / identik. */
const comparePgDumpObjectFilter = ref('diff');

/** Nilai filter kartu statistik perbandingan (selaras comparePgDumpObjectFilter). */
const COMPARE_STAT_CARD_FILTERS = {
    diff: 'diff',
    tablesChanged: 'tables_changed',
    onlyLocal: 'only_local',
    total: 'all',
};

/** Apakah objek pg_dump lolos filter tampilan daftar. */
function comparePgDumpObjectPassesFilter(obj, filter) {
    const f = filter ?? comparePgDumpObjectFilter.value;
    if (f === 'all') {
        return true;
    }
    if (f === 'identical') {
        return obj.status === 'identical';
    }
    if (f === 'diff') {
        return obj.status !== 'identical';
    }
    if (f === 'tables_changed') {
        return obj.kind === 'table' && obj.status === 'changed';
    }
    if (f === 'only_local') {
        return obj.status === 'only_local';
    }
    if (f === 'only_remote') {
        return obj.status === 'only_remote';
    }

    return true;
}

/** Terapkan filter daftar objek dari kartu statistik (sinkron dengan Select Tampilan). */
function applyCompareStatCardFilter(filter) {
    comparePgDumpObjectFilter.value = filter;
    compareShowIdenticalSection.value = filter === 'all';
    compareShowAllIndexes.value = false;
}

/** Kelas kartu statistik perbandingan (aktif bila filter selaras). */
function compareStatCardClass(tone, filter) {
    const active = comparePgDumpObjectFilter.value === filter;

    return [
        'dev-db-explorer-stat-card',
        `dev-db-explorer-stat-card--${tone}`,
        'dev-db-explorer-stat-card--clickable',
        active ? 'dev-db-explorer-stat-card--active' : '',
    ]
        .filter(Boolean)
        .join(' ');
}

/** True bila hasil compare memakai pg_dump (PostgreSQL). */
const compareIsPgDump = computed(() => compareResult.value?.method === 'pg_dump');

/** Daftar objek hasil compare pg_dump (terfilter status + pencarian). */
const comparePgDumpObjects = computed(() => {
    const list = compareResult.value?.objects ?? [];
    const f = comparePgDumpObjectFilter.value;
    const filtered = list.filter((o) => comparePgDumpObjectPassesFilter(o, f));

    const q = compareObjectSearch.value.trim().toLowerCase();
    if (q === '') {
        return filtered;
    }

    return filtered.filter((o) => {
        const hay = `${o.kind} ${o.name} ${o.message ?? ''}`.toLowerCase();
        return hay.includes(q);
    });
});

/** Objek non-indeks (semua, sebelum pemisahan identik). */
const comparePgDumpMainObjects = computed(() =>
    comparePgDumpObjects.value.filter((o) => o.kind !== 'index'),
);

/** Tampilkan blok objek identik di daftar «semua». */
const compareShowIdenticalSection = ref(false);

watch(comparePgDumpObjectFilter, (f) => {
    if (f !== 'all') {
        compareShowIdenticalSection.value = false;
    }
});

/** Objek utama yang berbeda (non-indeks, bukan identik). */
const comparePgDumpMainObjectsDiff = computed(() =>
    comparePgDumpMainObjects.value.filter((o) => o.status !== 'identical'),
);

/** Objek utama yang identik (non-indeks). */
const comparePgDumpMainObjectsIdentical = computed(() =>
    comparePgDumpMainObjects.value.filter((o) => o.status === 'identical'),
);

/** Daftar objek utama yang ditampilkan sesuai filter + toggle identik + pencarian. */
const comparePgDumpMainObjectsVisible = computed(() => {
    const q = compareObjectSearch.value.trim().toLowerCase();
    const matchesSearch = (o) => {
        if (q === '') {
            return true;
        }

        const hay = `${o.kind} ${o.name} ${o.message ?? ''}`.toLowerCase();
        return hay.includes(q);
    };

    const f = comparePgDumpObjectFilter.value;
    if (f === 'identical') {
        return comparePgDumpMainObjectsIdentical.value.filter(matchesSearch);
    }
    if (f === 'diff' || f === 'tables_changed' || f === 'only_local' || f === 'only_remote') {
        return comparePgDumpMainObjects.value.filter(matchesSearch);
    }

    const diff = comparePgDumpMainObjectsDiff.value.filter(matchesSearch);
    if (!compareShowIdenticalSection.value) {
        return diff;
    }

    const identical = comparePgDumpMainObjectsIdentical.value.filter(matchesSearch);
    return [...diff, ...identical];
});

/** Grup indeks untuk satu kartu ringkas. */
const comparePgDumpIndexObjects = computed(() =>
    comparePgDumpObjects.value.filter((o) => o.kind === 'index'),
);

/** Jumlah objek yang terlihat di daftar perbandingan (termasuk indeks). */
const comparePgDumpListVisibleCount = computed(() => comparePgDumpObjectCards.value.length);

/** Indeks yang ditampilkan (batas awal 8). */
const comparePgDumpIndexVisible = computed(() => {
    const all = comparePgDumpIndexObjects.value;
    if (compareShowAllIndexes.value) {
        return all;
    }

    return all.slice(0, 8);
});

/** Semua kartu objek yang ditampilkan (utama + indeks). */
const comparePgDumpObjectCards = computed(() => [
    ...comparePgDumpMainObjectsVisible.value,
    ...comparePgDumpIndexVisible.value,
]);

/** Objek hasil compare yang bukan identik (schema dikecualikan dari sync). */
const comparePgDumpDiffObjects = computed(() =>
    (compareResult.value?.objects ?? []).filter((obj) => obj.status !== 'identical' && obj.kind !== 'schema'),
);

/** State SQL sinkronisasi per objek (key = obj.key). */
const compareObjectSyncByKey = ref({});

/** Ringkasan statistik kartu atas. */
const comparePgDumpStats = computed(() => {
    const s = compareResult.value?.summary;
    if (!s) {
        return null;
    }

    return {
        diff: s.diff_object_count ?? 0,
        tablesChanged: s.tables_changed_count ?? 0,
        onlyLocal: s.only_local_count ?? 0,
        total: s.object_count ?? 0,
    };
});

/** Tampilkan unified diff DDL bila ada baris tambah/hapus. */
function compareObjectShowDdlDiff(obj) {
    if (!obj || obj.status === 'identical') {
        return false;
    }
    if (obj.kind === 'table' && compareObjectShowColumnDiff(obj)) {
        return false;
    }
    if (obj.kind === 'view' || obj.status === 'only_local' || obj.status === 'only_remote') {
        return false;
    }

    return (obj.diff_lines ?? []).some((row) => row.type === 'add' || row.type === 'remove');
}

/** Entry SQL sinkronisasi untuk satu objek. */
function compareObjectSyncEntry(obj) {
    return compareObjectSyncByKey.value[obj?.key] ?? null;
}

/** Label arah sinkronisasi terakhir pada objek. */
function compareObjectSyncDirectionLabel(direction) {
    return direction === 'to_remote' ? 'Lokal → Server' : 'Server → Lokal';
}

/** Tombol sync yang relevan menurut status objek (satu atau dua arah). */
function compareObjectSyncOptions(obj) {
    if (!obj || obj.status === 'identical' || obj.kind === 'schema') {
        return [];
    }
    if (obj.status === 'only_local') {
        return [{ direction: 'to_remote', label: 'Lokal → Server' }];
    }
    if (obj.status === 'only_remote') {
        return [{ direction: 'to_local', label: 'Server → Lokal' }];
    }
    if (obj.status === 'changed') {
        return [
            { direction: 'to_local', label: 'Server → Lokal' },
            { direction: 'to_remote', label: 'Lokal → Server' },
        ];
    }

    return [];
}

/** Petunjuk singkat sebelum SQL sync dibuat. */
function compareObjectSyncHint(obj) {
    const options = compareObjectSyncOptions(obj);
    if (options.length === 1) {
        return `Klik «${options[0].label}» untuk membuat pernyataan SQL sinkronisasi.`;
    }
    if (options.length === 2) {
        return 'Pilih arah sinkronisasi untuk membuat pernyataan SQL objek ini.';
    }

    return '';
}

/** Jumlah objek yang bisa disinkronkan untuk satu arah. */
function compareBulkSyncObjectCount(direction) {
    return comparePgDumpDiffObjects.value.filter((obj) =>
        compareObjectSyncOptions(obj).some((opt) => opt.direction === direction),
    ).length;
}

/** Payload objek untuk API sync SQL. */
function buildCompareSyncObjectPayload(obj) {
    return {
        key: obj.key,
        kind: obj.kind,
        name: obj.name,
        status: obj.status,
        local_ddl: obj.local_ddl ?? null,
        remote_ddl: obj.remote_ddl ?? null,
        column_rows: obj.column_rows ?? [],
    };
}

/** Generate SQL sinkronisasi untuk semua objek berbeda. */
async function generateCompareBulkSyncSql(direction) {
    if (!can('schema_sync_sql')) {
        toast.warning('Anda tidak punya hak membuat SQL sinkronisasi schema.');
        return;
    }
    if (compareBulkSyncObjectCount(direction) === 0) {
        toast.warning('Tidak ada objek yang dapat disinkronkan untuk arah ini.');
        return;
    }

    compareBulkSyncLoading.value = true;
    compareBulkSyncDirection.value = direction;
    compareBulkSyncResult.value = null;

    try {
        const res = await module(MOD, 'schema', 'sync_sql', {
            direction,
            schema_name: compareResult.value?.local?.schema_name ?? meta.value?.pg_schema ?? '',
            objects: comparePgDumpDiffObjects.value.map(buildCompareSyncObjectPayload),
        });
        compareBulkSyncResult.value = res.result ?? res ?? null;
        showCompareBulkSyncDialog.value = true;
        const failed = Number(compareBulkSyncResult.value?.failed_count ?? 0);
        const success = Number(compareBulkSyncResult.value?.success_count ?? 0);
        if (failed > 0) {
            toast.warning(`SQL dibuat untuk ${String(success)} objek; ${String(failed)} objek gagal — cek dialog.`);
        } else {
            toast.success(`SQL sinkronisasi dibuat untuk ${String(success)} objek.`);
        }
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        compareBulkSyncLoading.value = false;
        compareBulkSyncDirection.value = '';
    }
}

/** Salin seluruh SQL batch ke clipboard. */
async function copyCompareBulkSyncSql() {
    const text = String(compareBulkSyncResult.value?.sql ?? '').trim();
    if (text === '') {
        toast.warning('Belum ada SQL untuk disalin.');
        return;
    }

    try {
        await navigator.clipboard.writeText(text);
        toast.success('SQL sinkronisasi disalin.');
    } catch {
        toast.error('Gagal menyalin SQL ke clipboard.');
    }
}

/** Unduh SQL batch sebagai file .sql. */
function downloadCompareBulkSyncSql() {
    const text = String(compareBulkSyncResult.value?.sql ?? '').trim();
    if (text === '') {
        toast.warning('Belum ada SQL untuk diunduh.');
        return;
    }

    const dir = compareBulkSyncResult.value?.direction === 'to_remote' ? 'lokal-ke-server' : 'server-ke-lokal';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schema-sync-${dir}-${Date.now()}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('File SQL diunduh.');
}

/** Generate SQL sinkronisasi untuk satu objek schema. */
async function generateCompareObjectSyncSql(obj, direction) {
    if (!can('schema_sync_sql')) {
        toast.warning('Anda tidak punya hak membuat SQL sinkronisasi schema.');
        return;
    }
    if (!obj?.key || obj.status === 'identical') {
        return;
    }

    const allowedDirections = compareObjectSyncOptions(obj).map((opt) => opt.direction);
    if (!allowedDirections.includes(direction)) {
        toast.warning('Arah sinkronisasi tidak tersedia untuk status objek ini.');
        return;
    }

    const key = obj.key;
    compareObjectSyncByKey.value = {
        ...compareObjectSyncByKey.value,
        [key]: {
            loading: true,
            direction,
            sql: '',
            warning: null,
            error: '',
        },
    };

    try {
        const res = await module(MOD, 'schema', 'sync_sql', {
            direction,
            schema_name: compareResult.value?.local?.schema_name ?? meta.value?.pg_schema ?? '',
            object: {
                key: obj.key,
                kind: obj.kind,
                name: obj.name,
                status: obj.status,
                local_ddl: obj.local_ddl ?? null,
                remote_ddl: obj.remote_ddl ?? null,
                column_rows: obj.column_rows ?? [],
            },
        });
        const payload = res.result ?? res;
        compareObjectSyncByKey.value = {
            ...compareObjectSyncByKey.value,
            [key]: {
                loading: false,
                direction,
                sql: String(payload?.sql ?? ''),
                warning: payload?.warning ?? null,
                error: '',
            },
        };
        compareExpandedObjectKeys.value = {
            ...compareExpandedObjectKeys.value,
            [key]: true,
        };
    } catch (e) {
        compareObjectSyncByKey.value = {
            ...compareObjectSyncByKey.value,
            [key]: {
                loading: false,
                direction,
                sql: '',
                warning: null,
                error: formatUserFacingError(e),
            },
        };
    }
}

/** Salin SQL sinkronisasi objek ke clipboard. */
async function copyCompareObjectSyncSql(obj) {
    const entry = compareObjectSyncEntry(obj);
    const text = String(entry?.sql ?? '').trim();
    if (text === '') {
        toast.warning('Belum ada SQL sinkronisasi untuk disalin.');
        return;
    }

    try {
        await navigator.clipboard.writeText(text);
        toast.success('SQL sinkronisasi disalin.');
    } catch {
        toast.error('Gagal menyalin SQL ke clipboard.');
    }
}

/** Terapkan kata kunci pencarian untuk highlight daftar objek. */
function applyCompareObjectSearch() {
    compareAppliedKeyword.value = compareObjectSearch.value.trim();
}

/** Hapus pencarian objek perbandingan. */
function clearCompareObjectSearch() {
    compareObjectSearch.value = '';
    compareAppliedKeyword.value = '';
}

/** Toggle perluas/tutup detail objek compare. */
function toggleCompareObjectExpand(obj) {
    const key = obj?.key;
    if (!key) {
        return;
    }

    const cur = { ...compareExpandedObjectKeys.value };
    cur[key] = !isCompareObjectExpanded(obj);
    compareExpandedObjectKeys.value = cur;
}

/** Apakah detail objek diperluas (default: berbeda terbuka, identik tertutup). */
function isCompareObjectExpanded(obj) {
    const key = obj?.key;
    if (!key) {
        return false;
    }

    if (Object.prototype.hasOwnProperty.call(compareExpandedObjectKeys.value, key)) {
        return Boolean(compareExpandedObjectKeys.value[key]);
    }

    return obj.status !== 'identical';
}

/** Kolom tabel yang benar-benar berbeda (bukan semua kolom). */
function compareObjectChangedColumns(obj) {
    return (obj?.column_rows ?? []).filter((row) => row.change);
}

/** Tampilkan tabel perbedaan kolom bila ada kolom yang berubah. */
function compareObjectShowColumnDiff(obj) {
    return obj?.kind === 'table' && compareObjectChangedColumns(obj).length > 0;
}

/** DDL untuk panel kode (prioritas sisi yang ada). */
function compareObjectDdlSnippet(obj) {
    return obj.local_ddl ?? obj.remote_ddl ?? '';
}

/** Ekspor laporan perbandingan ke file teks. */
function exportCompareReport() {
    const r = compareResult.value;
    if (!r) {
        toast.warning('Belum ada hasil perbandingan.');
        return;
    }

    const lines = [
        'Laporan perbandingan schema',
        `Dibuat: ${new Date().toISOString()}`,
        `Lokal: ${r.local?.host ?? ''} / ${r.local?.database ?? ''} / ${r.local?.schema_name ?? ''}`,
        `Server: ${r.remote?.host ?? ''} / ${r.remote?.database ?? ''} / ${r.remote?.schema_name ?? ''}`,
        '',
    ];

    for (const obj of r.objects ?? []) {
        lines.push(`--- ${obj.kind} ${obj.name} [${obj.status}] ---`);
        lines.push(obj.message);
        if (obj.column_rows?.length) {
            for (const row of obj.column_rows.filter((item) => item.change)) {
                lines.push(
                    `  ${row.name}: lokal=${row.local ?? '—'} | server=${row.remote ?? '—'} | ${row.change ?? 'identik'}`,
                );
            }
        }
        if (obj.diff_lines?.length) {
            for (const d of obj.diff_lines) {
                lines.push(`${d.type === 'add' ? '+' : d.type === 'remove' ? '-' : ' '}${d.line}`);
            }
        }
        lines.push('');
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schema-compare-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Laporan diekspor.');
}

/** Deskripsi perubahan kolom tabel. */
function compareColumnChangeLabel(row) {
    if (!row?.change) {
        return '—';
    }
    if (row.change === 'Tipe/definisi berbeda') {
        return 'Tipe data berbeda';
    }

    return row.change;
}

/** Opsi filter objek pg_dump. */
const comparePgDumpObjectFilterOptions = [
    { label: 'Semua objek', value: 'all' },
    { label: 'Hanya berbeda', value: 'diff' },
    { label: 'Tabel berbeda', value: 'tables_changed' },
    { label: 'Hanya di lokal', value: 'only_local' },
    { label: 'Hanya identik', value: 'identical' },
];

/** Teks SQL batch sinkronisasi untuk dialog (read-only CodeMirror). */
const compareBulkSyncSqlText = computed(() => String(compareBulkSyncResult.value?.sql ?? ''));

/** Label jenis objek schema untuk UI. */
function comparePgDumpKindLabel(kind) {
    const map = {
        table: 'Tabel',
        type: 'Tipe',
        view: 'View',
        index: 'Indeks',
        sequence: 'Sequence',
        function: 'Fungsi',
        schema: 'Schema',
        other: 'Lainnya',
    };

    return map[kind] ?? kind;
}

/** Ikon PrimeIcons per jenis objek. */
function comparePgDumpKindIcon(kind) {
    const map = {
        table: 'pi pi-table',
        type: 'pi pi-tags',
        view: 'pi pi-eye',
        index: 'pi pi-sort-alt',
        sequence: 'pi pi-sort-numeric-up',
        function: 'pi pi-code',
        schema: 'pi pi-database',
        other: 'pi pi-file',
    };

    return map[kind] ?? 'pi pi-file';
}

/** Label status perbandingan objek (selaras mockup Server A/B). */
function comparePgDumpStatusLabel(status) {
    const map = {
        identical: 'Identik',
        changed: 'Berbeda',
        only_local: 'Hanya di lokal',
        only_remote: 'Hanya di server',
    };

    return map[status] ?? status;
}

/** Severity Tag status objek. */
function comparePgDumpStatusSeverity(status) {
    if (status === 'identical') {
        return 'success';
    }
    if (status === 'changed') {
        return 'danger';
    }
    if (status === 'only_local') {
        return 'info';
    }
    if (status === 'only_remote') {
        return 'warn';
    }

    return 'secondary';
}

/** Kelas kartu objek berdasarkan status. */
function compareObjectCardClass(obj) {
    const base = 'dev-db-explorer-obj-card surface-border border-1 border-round';
    if (obj.status === 'identical') {
        return `${base} dev-db-explorer-obj-card--identical`;
    }
    if (obj.status === 'changed') {
        return `${base} dev-db-explorer-obj-card--changed`;
    }
    if (obj.status === 'only_local' || obj.status === 'only_remote') {
        return `${base} dev-db-explorer-obj-card--orphan`;
    }

    return base;
}

/** Label tombol expand objek. */
function compareObjectToggleLabel(obj) {
    if (isCompareObjectExpanded(obj)) {
        return 'Tutup';
    }
    if (obj.kind === 'table' && obj.status === 'changed') {
        return 'Perbedaan kolom';
    }

    return 'Detail';
}

/** Kelas baris unified diff DDL. */
function comparePgDumpRowClass(row) {
    if (row?.type === 'add') {
        return 'dev-db-explorer-ddl-diff__row dev-db-explorer-ddl-diff__row--add';
    }
    if (row?.type === 'remove') {
        return 'dev-db-explorer-ddl-diff__row dev-db-explorer-ddl-diff__row--remove';
    }
    if (row?.line === '…') {
        return 'dev-db-explorer-ddl-diff__row dev-db-explorer-ddl-diff__row--gap';
    }

    return 'dev-db-explorer-ddl-diff__row';
}

/** Prefix tanda unified diff per baris. */
function comparePgDumpPrefix(row) {
    if (row?.type === 'add') {
        return '+';
    }
    if (row?.type === 'remove') {
        return '-';
    }
    if (row?.line === '…') {
        return '…';
    }

    return ' ';
}

/** Baris datar untuk tabel perbedaan schema (mode snapshot / MySQL). */
const compareDiffRows = computed(() => {
    if (compareIsPgDump.value) {
        return [];
    }
    const r = compareResult.value;
    if (!r) {
        return [];
    }

    const rows = [];
    let seq = 0;
    const push = (category, change, name, detail, localVal = '', remoteVal = '') => {
        rows.push({
            key: `${category}-${change}-${name}-${seq}`,
            category,
            change,
            name,
            detail,
            local_val: localVal,
            remote_val: remoteVal,
        });
        seq += 1;
    };

    for (const name of r.tables.only_local ?? []) {
        push('Tabel', 'Hanya lokal', name, 'Tabel tidak ada di server');
    }
    for (const name of r.tables.only_remote ?? []) {
        push('Tabel', 'Hanya server', name, 'Tabel tidak ada di lokal');
    }
    for (const t of r.tables.changed ?? []) {
        for (const c of t.columns_only_local ?? []) {
            push('Kolom', 'Hanya lokal', `${t.name}.${c}`, 'Kolom tidak ada di server');
        }
        for (const c of t.columns_only_remote ?? []) {
            push('Kolom', 'Hanya server', `${t.name}.${c}`, 'Kolom tidak ada di lokal');
        }
        for (const c of t.columns_changed ?? []) {
            const aspects = (c.aspects ?? []).join(', ');
            const detail = aspects !== '' ? `Beda: ${aspects}` : 'Tipe/nullable/default berbeda';
            push('Kolom', 'Definisi beda', `${t.name}.${c.name}`, detail, c.local, c.remote);
        }
        for (const idx of t.indexes_only_local ?? []) {
            push('Indeks', 'Hanya lokal', `${t.name}.${idx}`, 'Indeks tidak ada di server');
        }
        for (const idx of t.indexes_only_remote ?? []) {
            push('Indeks', 'Hanya server', `${t.name}.${idx}`, 'Indeks tidak ada di lokal');
        }
        for (const idx of t.indexes_changed ?? []) {
            push('Indeks', 'Definisi beda', `${t.name}.${idx.name}`, 'Definisi indeks berbeda', idx.local, idx.remote);
        }
    }
    for (const name of r.enums.only_local ?? []) {
        push('Enum', 'Hanya lokal', name, 'Tipe enum tidak ada di server');
    }
    for (const name of r.enums.only_remote ?? []) {
        push('Enum', 'Hanya server', name, 'Tipe enum tidak ada di lokal');
    }
    for (const e of r.enums.changed ?? []) {
        const localVals = (e.only_local_values ?? []).join(', ');
        const remoteVals = (e.only_remote_values ?? []).join(', ');
        push('Enum', 'Nilai beda', e.name, 'Nilai enum tidak sama', localVals, remoteVals);
    }
    for (const name of r.views.only_local ?? []) {
        push('View', 'Hanya lokal', name, 'View tidak ada di server');
    }
    for (const name of r.views.only_remote ?? []) {
        push('View', 'Hanya server', name, 'View tidak ada di lokal');
    }

    const f = compareCategoryFilter.value.trim();
    if (f === '') {
        return rows;
    }

    return rows.filter((row) => row.category === f);
});

/** Opsi filter kategori diff schema. */
const compareCategoryOptions = [
    { label: 'Semua', value: '' },
    { label: 'Tabel', value: 'Tabel' },
    { label: 'Kolom', value: 'Kolom' },
    { label: 'Indeks', value: 'Indeks' },
    { label: 'Enum', value: 'Enum' },
    { label: 'View', value: 'View' },
];

/** Severity Tag untuk jenis perubahan diff. */
function compareChangeSeverity(change) {
    if (change === 'Hanya lokal') {
        return 'info';
    }
    if (change === 'Hanya server') {
        return 'warn';
    }
    if (change === 'Definisi beda' || change === 'Nilai beda') {
        return 'danger';
    }

    return 'secondary';
}

/** True bila URL bandingkan mengarah ke API lokal (tidak perlu login remote). */
function compareUrlIsLocalTarget(rawUrl) {
    const raw = String(rawUrl ?? '').trim();
    if (raw === '') {
        return true;
    }
    try {
        const u = new URL(raw.includes('://') ? raw : `http://${raw}`);
        const host = u.hostname.toLowerCase();
        if (host === '127.0.0.1' || host === 'localhost' || host === '::1') {
            return true;
        }
        if (typeof window !== 'undefined' && u.origin === window.location.origin) {
            return true;
        }
    } catch {
        return false;
    }

    return false;
}

/** Label tabel RBAC untuk UI. */
function rbacTableLabel(table) {
    if (table === 'fw_modules') return 'Modul';
    if (table === 'fw_actions') return 'Aksi';
    if (table === 'fw_groups') return 'Grup';
    return table;
}

/** Label status baris RBAC. */
function rbacStatusLabel(status) {
    if (status === 'only_local') return 'Hanya lokal';
    if (status === 'only_remote') return 'Hanya server';
    if (status === 'changed') return 'Berubah';
    return 'Identik';
}

/** Severity Tag status baris RBAC. */
function rbacStatusSeverity(status) {
    if (status === 'only_local') return 'warn';
    if (status === 'only_remote') return 'info';
    if (status === 'changed') return 'danger';
    return 'success';
}

/** Ringkasan statistik kartu RBAC. */
const rbacCompareStats = computed(() => {
    const s = rbacCompareResult.value?.summary;
    if (!s) return null;
    return {
        diff: s.diff_count ?? 0,
        onlyLocal: s.only_local_count ?? 0,
        onlyRemote: s.only_remote_count ?? 0,
        changed: s.changed_count ?? 0,
    };
});

/** Opsi filter status baris RBAC. */
const rbacStatusFilterOptions = [
    { label: 'Semua berbeda', value: 'diff' },
    { label: 'Berubah', value: 'changed' },
    { label: 'Hanya lokal', value: 'only_local' },
    { label: 'Hanya server', value: 'only_remote' },
    { label: 'Semua status', value: 'all' },
];

/** Opsi filter tabel RBAC. */
const rbacTableFilterOptions = computed(() => {
    const base = [{ label: 'Semua tabel', value: '' }];
    const tables = rbacCompareResult.value?.summary?.tables;
    if (!tables) {
        return [
            ...base,
            { label: 'fw_modules', value: 'fw_modules' },
            { label: 'fw_actions', value: 'fw_actions' },
            { label: 'fw_groups', value: 'fw_groups' },
        ];
    }
    return [
        ...base,
        ...['fw_modules', 'fw_actions', 'fw_groups'].map((t) => {
            const st = tables[t];
            const n = (st?.only_local ?? 0) + (st?.only_remote ?? 0) + (st?.changed ?? 0);
            return { label: `${t} (${n})`, value: t };
        }),
    ];
});

/** Baris diff RBAC terfilter untuk daftar. */
const rbacCompareRowsVisible = computed(() => {
    const list = rbacCompareResult.value?.rows ?? [];
    const tableF = rbacTableFilter.value;
    const statusF = rbacStatusFilter.value;
    const q = rbacAppliedKeyword.value.trim().toLowerCase();

    return list.filter((row) => {
        if (tableF && row.table !== tableF) return false;
        if (statusF === 'diff' && row.status === 'identical') return false;
        if (statusF !== 'diff' && statusF !== 'all' && row.status !== statusF) return false;
        if (q === '') return true;
        const hay = `${row.table} ${row.key} ${(row.changed_fields ?? []).join(' ')}`.toLowerCase();
        return hay.includes(q);
    });
});

/** Teks SQL sync RBAC untuk dialog. */
const rbacSyncSqlText = computed(() => String(rbacSyncResult.value?.sql ?? ''));

/** Apakah baris RBAC diperluas. */
function isRbacRowExpanded(row) {
    return Boolean(rbacExpandedKeys.value[`${row.table}:${row.key}`]);
}

/** Toggle detail baris RBAC. */
function toggleRbacRowExpand(row) {
    const k = `${row.table}:${row.key}`;
    rbacExpandedKeys.value = {
        ...rbacExpandedKeys.value,
        [k]: !rbacExpandedKeys.value[k],
    };
}

/** Terapkan pencarian baris RBAC. */
function applyRbacRowSearch() {
    rbacAppliedKeyword.value = rbacRowSearch.value.trim();
}

/** Hapus pencarian baris RBAC. */
function clearRbacRowSearch() {
    rbacRowSearch.value = '';
    rbacAppliedKeyword.value = '';
}

/** Format nilai sel untuk tampilan diff. */
function formatRbacCellValue(v) {
    if (v === null || v === undefined) return '—';
    if (typeof v === 'object') {
        try {
            return JSON.stringify(v);
        } catch {
            return String(v);
        }
    }
    return String(v);
}

/** Daftar field untuk detail baris (union lokal/remote + changed). */
function rbacRowDetailFields(row) {
    const keys = new Set([
        ...Object.keys(row.local ?? {}),
        ...Object.keys(row.remote ?? {}),
        ...(row.changed_fields ?? []),
    ]);
    return [...keys].sort((a, b) => a.localeCompare(b));
}

/** Membuka dialog konfirmasi sebelum membandingkan (struktur atau RBAC). */
function requestSchemaCompare() {
    const needAction = compareMode.value === 'rbac' ? 'rbac_compare' : 'schema_compare';
    if (!can(needAction)) {
        toast.warning(
            compareMode.value === 'rbac'
                ? 'Anda tidak punya hak membandingkan data RBAC dengan server.'
                : 'Anda tidak punya hak membandingkan schema dengan server.',
        );
        return;
    }
    if (!compareRemoteUrlReady.value) {
        toast.warning('Isi URL API server terlebih dahulu.');
        return;
    }
    comparePassword.value = '';
    compareRemotePassword.value = '';
    const currentUser = String(auth.user?.username ?? '').trim();
    if (!String(compareRemoteUsername.value ?? '').trim() && currentUser !== '') {
        compareRemoteUsername.value = currentUser;
    }
    showComparePasswordDialog.value = true;
}

/** Menjalankan perbandingan schema lokal vs server lewat API FW-Integra. */
async function runSchemaCompare() {
    const password = comparePassword.value.trim();
    const remoteUsername = compareRemoteUsername.value.trim();
    const remotePassword = compareRemotePassword.value.trim();
    const remoteUrl = String(compareRemoteUrl.value ?? '').trim();
    const isLocal = compareUrlIsLocalTarget(remoteUrl);

    if (password === '') {
        toast.warning('Password explorer wajib diisi.');
        return;
    }
    if (remoteUrl === '') {
        toast.warning('URL server wajib diisi.');
        return;
    }
    if (!isLocal) {
        if (remoteUsername === '') {
            toast.warning('Username di server target wajib diisi.');
            return;
        }
        if (remotePassword === '') {
            toast.warning('Password akun di server target wajib diisi.');
            return;
        }
    }

    compareLoading.value = true;
    compareError.value = '';
    showComparePasswordDialog.value = false;

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(COMPARE_URL_STORAGE_KEY, remoteUrl);
        }
        const payload = {
            password,
            remote_server_url: remoteUrl,
        };
        if (!isLocal) {
            payload.remote_username = remoteUsername;
            payload.remote_password = remotePassword;
        }
        const res = await callSensitive('schema', 'compare', payload);
        compareResult.value = res.result ?? res ?? null;
        compareLastUpdated.value = new Date();
        compareExpandedObjectKeys.value = {};
        compareObjectSyncByKey.value = {};
        compareBulkSyncResult.value = null;
        showCompareBulkSyncDialog.value = false;
        compareShowAllIndexes.value = false;
        compareShowIdenticalSection.value = false;
        comparePgDumpObjectFilter.value = 'diff';
        compareObjectSearch.value = '';
        compareAppliedKeyword.value = '';
        const identical = Boolean(compareResult.value?.summary?.identical);
        if (identical) {
            toast.success(
                compareResult.value?.method === 'pg_dump'
                    ? 'Semua objek schema identik.'
                    : 'Struktur schema lokal dan server identik.',
            );
        } else if (compareResult.value?.method === 'pg_dump') {
            const s = compareResult.value?.summary;
            const n = (s?.changed_count ?? 0) + (s?.only_local_count ?? 0) + (s?.only_remote_count ?? 0);
            toast.info(`Perbandingan selesai — ${String(n)} objek berbeda.`);
        } else {
            toast.info('Perbandingan selesai — ada perbedaan struktur.');
        }
    } catch (e) {
        compareError.value = e?.message ?? 'Gagal membandingkan schema';
        compareResult.value = null;
        toast.error(compareError.value);
    } finally {
        compareLoading.value = false;
        comparePassword.value = '';
        compareRemotePassword.value = '';
    }
}

/** Menjalankan perbandingan konten data RBAC lokal vs server. */
async function runRbacCompare() {
    const password = comparePassword.value.trim();
    const remoteUsername = compareRemoteUsername.value.trim();
    const remotePassword = compareRemotePassword.value.trim();
    const remoteUrl = String(compareRemoteUrl.value ?? '').trim();
    const isLocal = compareUrlIsLocalTarget(remoteUrl);

    if (password === '') {
        toast.warning('Password explorer wajib diisi.');
        return;
    }
    if (remoteUrl === '') {
        toast.warning('URL server wajib diisi.');
        return;
    }
    if (!isLocal) {
        if (remoteUsername === '') {
            toast.warning('Username di server target wajib diisi.');
            return;
        }
        if (remotePassword === '') {
            toast.warning('Password akun di server target wajib diisi.');
            return;
        }
    }

    rbacCompareLoading.value = true;
    rbacCompareError.value = '';
    showComparePasswordDialog.value = false;

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(COMPARE_URL_STORAGE_KEY, remoteUrl);
        }
        const payload = {
            password,
            remote_server_url: remoteUrl,
        };
        if (!isLocal) {
            payload.remote_username = remoteUsername;
            payload.remote_password = remotePassword;
        }
        const res = await callSensitive('rbac', 'compare', payload);
        rbacCompareResult.value = res.result ?? res ?? null;
        rbacCompareLastUpdated.value = new Date();
        rbacExpandedKeys.value = {};
        rbacSyncResult.value = null;
        showRbacSyncDialog.value = false;
        rbacStatusFilter.value = 'diff';
        rbacTableFilter.value = '';
        rbacRowSearch.value = '';
        rbacAppliedKeyword.value = '';
        const identical = Boolean(rbacCompareResult.value?.summary?.identical);
        if (identical) {
            toast.success('Konten fw_modules, fw_actions, dan fw_groups identik.');
        } else {
            const n = rbacCompareResult.value?.summary?.diff_count ?? 0;
            toast.info(`Perbandingan data RBAC selesai — ${String(n)} baris berbeda.`);
        }
    } catch (e) {
        rbacCompareError.value = formatUserFacingError(e);
        rbacCompareResult.value = null;
        toast.error(rbacCompareError.value);
    } finally {
        rbacCompareLoading.value = false;
        comparePassword.value = '';
        compareRemotePassword.value = '';
    }
}

function onComparePasswordDialogCancel() {
    showComparePasswordDialog.value = false;
    comparePassword.value = '';
    compareRemotePassword.value = '';
}

function onComparePasswordDialogConfirm() {
    if (compareMode.value === 'rbac') {
        void runRbacCompare();
        return;
    }
    void runSchemaCompare();
}

/** Generate SQL sinkronisasi konten RBAC. */
async function generateRbacSyncSql(direction) {
    if (!can('rbac_sync_sql')) {
        toast.warning('Anda tidak punya hak membuat SQL sinkronisasi data RBAC.');
        return;
    }
    if (!rbacCompareResult.value?.rows?.length) {
        toast.warning('Belum ada perbedaan data untuk disinkronkan.');
        return;
    }

    rbacSyncLoading.value = true;
    rbacSyncDirection.value = direction;
    rbacSyncResult.value = null;

    try {
        // Payload dangkal: local/remote sebagai JSON string — lolos MAX_DEPTH dispatcher (8)
        const slimRows = rbacCompareResult.value.rows.map((row) => ({
            table: row.table,
            key: row.key,
            status: row.status,
            local_json: row.local == null ? null : JSON.stringify(row.local),
            remote_json: row.remote == null ? null : JSON.stringify(row.remote),
        }));
        const res = await module(MOD, 'rbac', 'sync_sql', {
            direction,
            schema_name:
                direction === 'to_local'
                    ? (rbacCompareResult.value?.local?.schema_name ?? meta.value?.pg_schema ?? '')
                    : (rbacCompareResult.value?.remote?.schema_name ||
                      rbacCompareResult.value?.local?.schema_name ||
                      meta.value?.pg_schema ||
                      ''),
            local_schema_name: rbacCompareResult.value?.local?.schema_name ?? meta.value?.pg_schema ?? '',
            remote_schema_name: rbacCompareResult.value?.remote?.schema_name ?? '',
            include_deletes: rbacSyncIncludeDeletes.value,
            rows: slimRows,
        });
        rbacSyncResult.value = res.result ?? res ?? null;
        showRbacSyncDialog.value = true;
        const n = Number(rbacSyncResult.value?.statement_count ?? 0);
        if (rbacSyncResult.value?.warning) {
            toast.warning(rbacSyncResult.value.warning);
        } else {
            toast.success(`SQL sinkronisasi dibuat (${String(n)} pernyataan).`);
        }
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        rbacSyncLoading.value = false;
        rbacSyncDirection.value = '';
    }
}

/** Salin SQL sync RBAC ke clipboard. */
async function copyRbacSyncSql() {
    const text = rbacSyncSqlText.value.trim();
    if (text === '') {
        toast.warning('Belum ada SQL untuk disalin.');
        return;
    }
    try {
        await navigator.clipboard.writeText(text);
        toast.success('SQL sinkronisasi data RBAC disalin.');
    } catch {
        toast.error('Gagal menyalin SQL ke clipboard.');
    }
}

/** Unduh SQL sync RBAC sebagai file. */
function downloadRbacSyncSql() {
    const text = rbacSyncSqlText.value.trim();
    if (text === '') {
        toast.warning('Belum ada SQL untuk diunduh.');
        return;
    }
    const dir = rbacSyncResult.value?.direction === 'to_remote' ? 'lokal-ke-server' : 'server-ke-lokal';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rbac-data-sync-${dir}-${Date.now()}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('File SQL diunduh.');
}

onMounted(async () => {
    await loadMeta();
    await loadSchema();
});
</script>

<template>
    <div class="module-dev-db-explorer">
        <Card class="dev-db-explorer-card">
            <template #title>
                <div class="flex align-items-center justify-content-between gap-3 flex-wrap w-full dev-db-explorer-card-title">
                    <span class="inline-flex align-items-center gap-2">
                        <i class="pi pi-table" aria-hidden="true"></i>
                        DB Explorer
                    </span>
                    <SelectButton
                        v-model="activeMainTab"
                        :options="mainTabOptions"
                        option-label="label"
                        option-value="value"
                        size="small"
                        aria-label="Navigasi DB Explorer"
                        class="dev-db-explorer-main-nav shrink-0"
                    >
                        <template #option="{ option }">
                            <span class="inline-flex align-items-center gap-2">
                                <i :class="option.icon" aria-hidden="true" />
                                {{ option.label }}
                            </span>
                        </template>
                    </SelectButton>
                </div>
            </template>
            <template #subtitle v-if="0">
                <span class="text-color-secondary text-sm">
                    Jelajah schema; query baca/DML/DDL memakai password explorer tetap (cache SELECT ±5 menit). Tab Bandingkan Skema untuk diff lokal vs server.
                </span>
            </template>
            <template #content>
                <Message v-if="!can('data_list')" severity="warn" :closable="false" class="mb-3">
                    Anda tidak punya akses ke modul ini.
                </Message>

                <template v-else>
                    <Message
                        v-if="showPlainTransportInfo"
                        severity="info"
                        closable
                        class="mb-3"
                        @close="plainTransportInfoDismissed = true"
                    >
                        Password dan kredensial dikirim melalui koneksi HTTPS terenkripsi transport; enkripsi payload aplikasi tidak aktif.
                    </Message>

                    <Message v-if="error && !loadingSchema && activeMainTab === 'explorer'" severity="error" :closable="false" class="mb-3">
                        {{ error }}
                    </Message>

                    <div class="dev-db-explorer-body flex-1 min-h-0 flex flex-column">
                    <div
                        v-if="activeMainTab === 'explorer'"
                        class="dev-db-explorer-panel dev-db-explorer-panel--explorer flex-1 min-h-0 flex flex-column overflow-hidden"
                    >
                    <Splitter class="dev-db-explorer-split w-full flex-1 min-h-0">
                        <SplitterPanel :size="30" :min-size="18" class="flex flex-column min-h-0 pr-2">
                            <div class="flex flex-column gap-2 h-full min-h-0">
                                <div class="flex align-items-center justify-content-between gap-2 flex-wrap pl-2">
                                    <div class="flex flex-column gap-1">
                                        <span class="font-medium">Objek database</span>
                                        <span
                                            v-if="isPg && schema.pg_schema"
                                            class="text-xs text-color-secondary"
                                        >
                                            Schema: {{ schema.pg_schema }}
                                        </span>
                                    </div>
                                    <Button
                                        v-if="can('schema_list')"
                                        icon="pi pi-refresh"
                                        size="small"
                                        variant="text"
                                        rounded
                                        :loading="loadingSchema"
                                        aria-label="Muat ulang schema"
                                        @click="loadSchema"
                                    />
                                </div>
                                <IconField class="w-full">
                                    <InputIcon class="pi pi-filter" />
                                    <InputText
                                        v-model="schemaFilter"
                                        placeholder="Saring nama…"
                                        size="small"
                                        class="w-full"
                                        aria-label="Saring objek"
                                    />
                                </IconField>
                                <div class="flex-1 min-h-0 overflow-auto border-round surface-border border-1">
                                    <div v-if="loadingSchema" class="flex justify-content-center p-4">
                                        <ProgressSpinner style="width: 36px; height: 36px" stroke-width="4" aria-label="Memuat" />
                                    </div>
                                    <template v-else-if="treeNodes.length > 0">
                                        <Tree
                                            v-model:selection-keys="selectedTreeKeys"
                                            v-model:expanded-keys="expandedKeys"
                                            selection-mode="single"
                                            :value="treeNodes"
                                            class="dev-db-explorer-tree"
                                            @node-select="onTreeNodeSelect"
                                        >
                                            <template #default="{ node }">
                                                <div
                                                    class="dev-db-schema-leaf-row flex align-items-center gap-1 w-full min-w-0"
                                                    @contextmenu="onSchemaLeafContextMenu($event, node)"
                                                >
                                                    <i
                                                        :class="schemaTreeNodeIcon(node)"
                                                        class="shrink-0 dev-db-schema-tree-icon"
                                                        aria-hidden="true"
                                                    />
                                                    <span class="flex-1 min-w-0 truncate dev-db-schema-tree-label">
                                                        {{ schemaLeafLabel(node) }}
                                                    </span>
                                                    <span
                                                        v-if="node.leaf && node.data?.kind === 'table' && can('schema_ddl')"
                                                        class="dev-db-schema-leaf-actions shrink-0"
                                                    >
                                                        <Button
                                                            icon="pi pi-file-edit"
                                                            variant="text"
                                                            rounded
                                                            size="small"
                                                            severity="secondary"
                                                            :loading="tableDdlLoadingKey === schemaLeafKey('table', node.data.name)"
                                                            :aria-label="`Tampilkan DDL tabel ${node.data.name}`"
                                                            @click="showTableDdl(node.data.name, $event)"
                                                        />
                                                    </span>
                                                </div>
                                            </template>
                                        </Tree>
                                        <ContextMenu ref="schemaObjectContextMenu" :model="schemaObjectMenuItems" />
                                    </template>
                                    <p v-else class="text-color-secondary text-sm p-3 mb-0">Tidak ada objek atau tidak cocok filter.</p>
                                </div>
                                <p v-if="0" class="text-xs text-color-secondary mb-0">
                                    Pilih leaf untuk menyisipkan query (SELECT / SHOW CREATE).
                                </p>
                            </div>
                        </SplitterPanel>

                        <SplitterPanel :size="70" :min-size="40" class="flex flex-column min-h-0 pl-2 gap-3 overflow-hidden">
                            <Splitter layout="vertical" class="flex-1 min-h-0 w-full dev-db-explorer-split-vertical">
                                <SplitterPanel :size="30" :min-size="30" class="flex flex-column min-h-0 h-full overflow-hidden">
                                    <div class="flex flex-column gap-2 flex-1 min-h-0 h-full overflow-hidden">
                                        <label class="font-medium flex-shrink-0" for="dev-db-sql">Query SQL</label>
                                        <p v-if="0" class="text-color-secondary text-xs mt-0 mb-0">
                                            <strong>SELECT</strong> / WITH / SHOW / TABLE / … hanya <strong>satu</strong> statement per
                                            jalankan. Beberapa <strong>INSERT/UPDATE/DELETE</strong> atau <strong>DDL</strong>
                                            (CREATE/ALTER/RENAME/COMMENT/DO, …) boleh dipisah <code>;</code> — satu transaksi (gagal satu =
                                            rollback). <strong>DROP</strong>, <strong>TRUNCATE</strong>, dan
                                            <strong>EMPTY</strong> dilarang. DDL dan DML minta password explorer.
                                        </p>
                                        <div class="fw-sql-explorer-editor-shell flex-1 min-h-0 flex flex-column">
                                            <CodeMirror
                                                id="dev-db-sql"
                                                v-model="sqlText"
                                                :basic="true"
                                                :lang="sqlLang"
                                                :gutter="true"
                                                wrap
                                                class="fw-sql-explorer-editor w-full"
                                                :dark="theme.mode === 'dark'"
                                                placeholder="SELECT …"
                                            />
                                        </div>
                                        <div class="flex align-items-center gap-2 flex-wrap flex-shrink-0">
                                            <Button
                                                label="Jalankan"
                                                icon="pi pi-play"
                                                size="small"
                                                :loading="executing"
                                                :disabled="!can('query_execute') || executing"
                                                @click="executeQuery"
                                            />
                                            <Button
                                                v-if="appSchemaName"
                                                label="Ganti schema"
                                                icon="pi pi-sync"
                                                size="small"
                                                variant="outlined"
                                                severity="secondary"
                                                :disabled="!sqlText?.trim()"
                                                v-tooltip.bottom="
                                                    isPg
                                                        ? `Ganti qualifier schema (mis. public.tabel) ke ${appSchemaName} (DB_PG_SCHEMA)`
                                                        : `Ganti qualifier database ke ${appSchemaName}`
                                                "
                                                :aria-label="`Ganti schema di editor ke ${appSchemaName}`"
                                                @click="replaceEditorSchemaWithApp"
                                            />
                                            <span v-if="resultTruncated" class="text-sm text-color-secondary">
                                                Hasil dipotong ke {{ meta?.max_rows ?? 500 }} baris.
                                            </span>
                                        </div>
                                    </div>
                                </SplitterPanel>
                                <SplitterPanel :size="70" :min-size="25" class="flex flex-column min-h-0 h-full overflow-hidden">
                                    <div class="flex flex-column gap-2 dev-db-explorer-result-wrap flex-1 min-h-0 h-full overflow-hidden">
                                        <div class="flex align-items-center justify-content-between gap-2 flex-wrap flex-shrink-0">
                                            <span class="font-medium">Hasil</span>
                                            <Button
                                                v-if="resultMode === 'read'"
                                                label="Ekspor CSV"
                                                icon="pi pi-download"
                                                size="small"
                                                variant="outlined"
                                                severity="secondary"
                                                :disabled="!resultColumns.length || executing"
                                                aria-label="Ekspor hasil query ke CSV"
                                                @click="exportResultToCsv"
                                            />
                                        </div>
                                        <Message
                                            v-if="resultStatementsExecuted > 1"
                                            severity="secondary"
                                            :closable="false"
                                            class="mb-0 flex-shrink-0"
                                        >
                                            {{ resultStatementsExecuted }} statement dijalankan dalam
                                            <strong>satu transaksi</strong>.
                                        </Message>
                                        <Message
                                            v-if="resultMode === 'write'"
                                            severity="success"
                                            :closable="false"
                                            class="mb-0 flex-shrink-0"
                                        >
                                            Eksekusi DML selesai. Total baris terpengaruh:
                                            <strong>{{ resultAffectedRows }}</strong>
                                        </Message>
                                        <div
                                            class="dev-db-explorer-result-table-shell flex-1 min-h-0 overflow-hidden flex flex-column border-round surface-border border-1"
                                        >
                                            <AppTable
                                                :items="resultRowsDisplay"
                                                data-key="__idx"
                                                striped-rows
                                                show-gridlines
                                                size="small"
                                                class="dev-db-explorer-result-table flex-1 min-h-0"
                                                style="--fw-table-row-height: 1.625rem"
                                                scrollable
                                                scroll-height="flex"
                                                :empty-message="executing ? 'Memproses…' : 'Belum ada hasil'"
                                            >
                                                <Column header="No." :sortable="false" style="width: 2.75rem" class="text-center">
                                                    <template #body="{ index }">
                                                        {{ index + 1 }}
                                                    </template>
                                                </Column>
                                                <Column
                                                    v-for="col in resultColumns"
                                                    :key="col"
                                                    :field="col"
                                                    :header="col"
                                                    :sortable="true"
                                                />
                                            </AppTable>
                                        </div>
                                    </div>

                                </SplitterPanel>
                            </Splitter>
                        </SplitterPanel>
                    </Splitter>
                    </div>

                    <div
                        v-if="activeMainTab === 'backup'"
                        class="dev-db-explorer-panel flex-1 min-h-0 flex flex-column overflow-auto"
                    >
                    <div class="flex flex-column gap-4 h-full min-h-0 overflow-auto">
                        <Message
                            v-if="meta && meta.backup_supported === false"
                            severity="warn"
                            :closable="false"
                        >
                            Driver (<strong>{{ meta.driver }}</strong>) belum didukung untuk backup/impor otomatis.
                        </Message>

                        <div class="surface-border border-1 border-round p-3 flex flex-column gap-3">
                            <span class="font-medium">Impor file SQL</span>
                            <p class="text-sm text-color-secondary m-0">
                                Unggah satu atau banyak <code>.sql</code> / <code>.sql.gz</code> (maks.
                                {{ maxImportFiles }} file, ±{{ maxImportMb }} MB per file). Dieksekusi berurutan;
                                tiap file dalam satu transaksi (gagal di tengah = tidak ada perubahan dari file itu).
                                Wajib password akun.
                            </p>
                            <div class="flex align-items-center gap-2 flex-wrap">
                                <FileUpload
                                    mode="basic"
                                    multiple
                                    accept=".sql,.gz,application/sql,text/plain,application/gzip,application/x-gzip"
                                    :choose-label="`Pilih file SQL (${importQueueCount}/${maxImportFiles})`"
                                    :disabled="!can('import_run') || importRunning"
                                    @select="onImportFileSelect"
                                />
                                <Button
                                    v-if="importQueueCount > 0"
                                    label="Kosongkan antrian"
                                    icon="pi pi-times"
                                    variant="outlined"
                                    severity="secondary"
                                    size="small"
                                    :disabled="importRunning"
                                    @click="clearImportFile"
                                />
                                <Button
                                    :label="importQueueCount > 1 ? `Impor ${importQueueCount} file` : 'Impor ke database'"
                                    icon="pi pi-upload"
                                    size="small"
                                    :loading="importRunning"
                                    :disabled="!can('import_run') || importRunning || importQueueCount === 0"
                                    @click="requestImportSql"
                                />
                            </div>
                            <AppTable
                                v-if="importQueueCount > 0"
                                :items="importQueue"
                                data-key="key"
                                size="small"
                                class="p-datatable-sm"
                                striped-rows
                                show-gridlines
                            >
                                <Column header="No." style="width: 3.25rem" class="text-center">
                                    <template #body="{ index }">{{ index + 1 }}</template>
                                </Column>
                                <Column field="file_name" header="File">
                                    <template #body="{ data }">
                                        {{ data.file_name ?? data.filename }}
                                        <Tag
                                            v-if="data.filename"
                                            value="backup"
                                            severity="secondary"
                                            class="text-xs ml-2"
                                        />
                                    </template>
                                </Column>
                                <Column header="" style="width: 4rem">
                                    <template #body="{ data }">
                                        <Button
                                            icon="pi pi-trash"
                                            variant="text"
                                            rounded
                                            size="small"
                                            severity="danger"
                                            aria-label="Hapus dari antrian"
                                            :disabled="importRunning"
                                            @click="removeImportQueueItem(data.key)"
                                        />
                                    </template>
                                </Column>
                            </AppTable>
                        </div>

                        <AppTable
                            :items="backupItems"
                            data-key="filename"
                            :loading="backupLoading"
                            scrollable
                            scroll-height="flex"
                            class="p-datatable-sm dev-db-explorer-backup-table"
                            striped-rows
                            show-gridlines
                        >
                            <template #toolbar>
                                <div class="flex align-items-center justify-content-between gap-2 flex-wrap w-full">
                                    <span class="text-sm text-color-secondary">
                                        Folder: <code>{{ meta?.backup_dir ?? 'storage/app/fw-backups' }}</code>
                                        · unduh max ±{{ maxDownloadMb }} MB
                                    </span>
                                    <div class="flex gap-2 shrink-0">
                                        <Button
                                            label="Refresh"
                                            icon="pi pi-refresh"
                                            severity="secondary"
                                            variant="outlined"
                                            size="small"
                                            :disabled="!can('backup_list')"
                                            @click="loadBackupList"
                                        />
                                        <Button
                                            v-if="can('backup_run')"
                                            label="Backup sekarang"
                                            icon="pi pi-play"
                                            size="small"
                                            :loading="backupRunning"
                                            :disabled="meta && !meta.backup_supported"
                                            @click="showBackupRunDialog = true"
                                        />
                                    </div>
                                </div>
                            </template>

                            <Column header="No." style="width: 3.25rem" class="text-center">
                                <template #body="{ index }">{{ index + 1 }}</template>
                            </Column>
                            <Column field="filename" header="File" />
                            <Column field="size" header="Ukuran">
                                <template #body="{ data }">{{ formatBytes(data.size) }}</template>
                            </Column>
                            <Column field="modified" header="Diubah">
                                <template #body="{ data }">{{ formatTs(data.modified) }}</template>
                            </Column>
                            <Column header="Aksi" style="width: 10rem">
                                <template #body="{ data }">
                                    <Button
                                        v-if="can('download_file')"
                                        icon="pi pi-download"
                                        variant="text"
                                        rounded
                                        size="small"
                                        severity="info"
                                        aria-label="Unduh"
                                        @click="downloadBackupFile(data)"
                                    />
                                    <Button
                                        v-if="can('import_run')"
                                        icon="pi pi-plus"
                                        variant="text"
                                        rounded
                                        size="small"
                                        severity="success"
                                        aria-label="Tambah ke antrian impor"
                                        @click="addBackupFileToImportQueue(data)"
                                    />
                                    <Button
                                        v-if="can('backup_delete')"
                                        icon="pi pi-trash"
                                        variant="text"
                                        rounded
                                        size="small"
                                        severity="danger"
                                        aria-label="Hapus"
                                        @click="deleteBackupFile(data)"
                                    />
                                </template>
                            </Column>
                            <template #empty>
                                <div class="p-4 text-center text-color-secondary">
                                    Belum ada file backup.
                                </div>
                            </template>
                        </AppTable>
                    </div>
                    </div>

                    <div
                        v-if="activeMainTab === 'compare'"
                        class="dev-db-explorer-panel dev-db-explorer-compare flex-1 min-h-0 flex flex-column overflow-hidden"
                    >
                        <div class="dev-db-explorer-compare-layout flex flex-column gap-3 h-full min-h-0 overflow-hidden">
                            <Message
                                v-if="schemaCompareMeta && !schemaCompareMeta.driver_supported"
                                severity="warn"
                                closable
                                class="m-0"
                            >
                                Driver database saat ini belum didukung untuk perbandingan schema.
                            </Message>
                            <Message
                                v-if="compareMode === 'rbac' && meta && !isPg"
                                severity="warn"
                                :closable="false"
                                class="m-0"
                            >
                                Banding data RBAC saat ini hanya tersedia untuk PostgreSQL.
                            </Message>

                            <div class="dev-db-explorer-compare-toolbar surface-border border-1 border-round p-3 flex flex-column gap-3 shrink-0">
                                <div class="flex flex-column sm:flex-row sm:align-items-center justify-content-between gap-2">
                                    <SelectButton
                                        v-model="compareMode"
                                        :options="compareModeOptions"
                                        option-label="label"
                                        option-value="value"
                                        size="small"
                                        aria-label="Mode bandingkan"
                                        class="shrink-0"
                                    >
                                        <template #option="{ option }">
                                            <span class="inline-flex align-items-center gap-2">
                                                <i :class="option.icon" aria-hidden="true" />
                                                {{ option.label }}
                                            </span>
                                        </template>
                                    </SelectButton>
                                    <span class="text-xs text-color-secondary">
                                        <template v-if="compareMode === 'rbac'">
                                            Bandingkan isi fw_modules, fw_actions, fw_groups
                                        </template>
                                        <template v-else>
                                            Bandingkan struktur objek schema (DDL)
                                        </template>
                                    </span>
                                </div>
                                <div class="flex flex-column md:flex-row md:align-items-end gap-3">
                                    <div class="field flex-1 min-w-0 m-0 p-0">
                                        <label for="dbe-compare-remote-url" class="font-medium text-sm mb-1 block">
                                            URL API Server
                                        </label>
                                        <div class="flex align-items-center gap-2 w-full min-w-0">
                                            <IconField class="flex-1 min-w-0">
                                                <InputIcon class="pi pi-link" />
                                                <InputText
                                                    id="dbe-compare-remote-url"
                                                    v-model="compareRemoteUrl"
                                                    placeholder="https://api.server.com atau http://127.0.0.1:3030"
                                                    size="small"
                                                    fluid
                                                    :disabled="compareLoading || rbacCompareLoading"
                                                />
                                            </IconField>
                                            <Tag
                                                v-if="compareRemoteUrlReady"
                                                icon="pi pi-check"
                                                value="Online"
                                                severity="success"
                                                class="text-sm shrink-0"
                                            />
                                        </div>
                                    </div>
                                    <Button
                                        label="Bandingkan sekarang"
                                        icon="pi pi-arrow-right-arrow-left"
                                        size="small"
                                        class="shrink-0 w-full md:w-auto"
                                        :loading="compareMode === 'rbac' ? rbacCompareLoading : compareLoading"
                                        :disabled="
                                            (compareMode === 'rbac' ? !can('rbac_compare') : !can('schema_compare'))
                                            || compareLoading
                                            || rbacCompareLoading
                                            || !compareRemoteUrlReady
                                        "
                                        @click="requestSchemaCompare"
                                    />
                                </div>
                            </div>

                            <AppPageAlert v-if="compareMode === 'structure' && compareError">{{ compareError }}</AppPageAlert>
                            <AppPageAlert v-if="compareMode === 'rbac' && rbacCompareError">{{ rbacCompareError }}</AppPageAlert>

                            <div
                                v-if="compareMode === 'structure' && !compareResult && !compareLoading"
                                class="dev-db-explorer-compare-empty flex-1 flex flex-column align-items-center justify-content-center gap-3 p-5 text-center surface-border border-1 border-round min-h-0"
                            >
                                <span class="dev-db-explorer-compare-empty__icon" aria-hidden="true">
                                    <i class="pi pi-arrow-right-arrow-left" />
                                </span>
                                <div>
                                    <p class="m-0 font-medium text-sm">Bandingkan skema lokal dengan server</p>
                                    <p class="m-0 mt-1 text-xs text-color-secondary max-w-30rem">
                                        Masukkan URL API server target, lalu klik «Bandingkan sekarang».
                                        Hasil per objek ditampilkan di sini.
                                    </p>
                                </div>
                            </div>

                            <div
                                v-else-if="compareMode === 'structure' && compareLoading"
                                class="flex-1 flex align-items-center justify-content-center p-5 text-color-secondary text-sm"
                            >
                                <i class="pi pi-spin pi-spinner mr-2" aria-hidden="true" />
                                Membandingkan skema…
                            </div>

                            <div
                                v-if="compareMode === 'structure' && compareIsPgDump && comparePgDumpStats && compareResult"
                                class="grid formgrid w-full min-w-0 m-0 gap-3 shrink-0"
                            >
                                <div class="col-12 sm:col-6 lg:col-2">
                                    <div
                                        :class="compareStatCardClass('warn', COMPARE_STAT_CARD_FILTERS.diff)"
                                        role="button"
                                        tabindex="0"
                                        :aria-pressed="comparePgDumpObjectFilter === COMPARE_STAT_CARD_FILTERS.diff"
                                        aria-label="Filter: semua perbedaan"
                                        @click="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.diff)"
                                        @keydown.enter.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.diff)"
                                        @keydown.space.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.diff)"
                                    >
                                        <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                            <i class="pi pi-exclamation-triangle" />
                                        </span>
                                        <div class="min-w-0">
                                            <div class="dev-db-explorer-stat-card__value">{{ comparePgDumpStats.diff }}</div>
                                            <div class="dev-db-explorer-stat-card__label">Perbedaan</div>
                                        </div>
                                    </div>
                                </div>
                                <div class="col-12 sm:col-6 lg:col-3">
                                    <div
                                        :class="compareStatCardClass('danger', COMPARE_STAT_CARD_FILTERS.tablesChanged)"
                                        role="button"
                                        tabindex="0"
                                        :aria-pressed="comparePgDumpObjectFilter === COMPARE_STAT_CARD_FILTERS.tablesChanged"
                                        aria-label="Filter: tabel berbeda"
                                        @click="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.tablesChanged)"
                                        @keydown.enter.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.tablesChanged)"
                                        @keydown.space.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.tablesChanged)"
                                    >
                                        <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                            <i class="pi pi-table" />
                                        </span>
                                        <div class="min-w-0">
                                            <div class="dev-db-explorer-stat-card__value">{{ comparePgDumpStats.tablesChanged }}</div>
                                            <div class="dev-db-explorer-stat-card__label">Tabel berbeda</div>
                                        </div>
                                    </div>
                                </div>
                                <div class="col-12 sm:col-6 lg:col-3">
                                    <div
                                        :class="compareStatCardClass('info', COMPARE_STAT_CARD_FILTERS.onlyLocal)"
                                        role="button"
                                        tabindex="0"
                                        :aria-pressed="comparePgDumpObjectFilter === COMPARE_STAT_CARD_FILTERS.onlyLocal"
                                        aria-label="Filter: hanya di lokal"
                                        @click="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.onlyLocal)"
                                        @keydown.enter.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.onlyLocal)"
                                        @keydown.space.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.onlyLocal)"
                                    >
                                        <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                            <i class="pi pi-database" />
                                        </span>
                                        <div class="min-w-0">
                                            <div class="dev-db-explorer-stat-card__value">{{ comparePgDumpStats.onlyLocal }}</div>
                                            <div class="dev-db-explorer-stat-card__label">Hanya di lokal</div>
                                        </div>
                                    </div>
                                </div>
                                <div class="col-12 sm:col-6 lg:col-2">
                                    <div
                                        :class="compareStatCardClass('primary', COMPARE_STAT_CARD_FILTERS.total)"
                                        role="button"
                                        tabindex="0"
                                        :aria-pressed="comparePgDumpObjectFilter === COMPARE_STAT_CARD_FILTERS.total"
                                        aria-label="Filter: semua objek"
                                        @click="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.total)"
                                        @keydown.enter.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.total)"
                                        @keydown.space.prevent="applyCompareStatCardFilter(COMPARE_STAT_CARD_FILTERS.total)"
                                    >
                                        <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                            <i class="pi pi-server" />
                                        </span>
                                        <div class="min-w-0">
                                            <div class="dev-db-explorer-stat-card__value">{{ comparePgDumpStats.total }}</div>
                                            <div class="dev-db-explorer-stat-card__label">Total objek</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div
                                v-if="compareMode === 'structure' && compareIsPgDump && compareResult && can('schema_sync_sql') && comparePgDumpDiffObjects.length > 0"
                                class="dev-db-explorer-bulk-sync-bar flex flex-column md:flex-row md:align-items-center justify-content-between gap-2 surface-border border-1 border-round px-3 py-2 shrink-0"
                            >
                                <div class="min-w-0">
                                    <span class="text-sm font-medium block">SQL semua objek berbeda</span>
                                    <span class="text-xs text-color-secondary">
                                        {{ comparePgDumpDiffObjects.length }} objek · pilih arah sinkronisasi
                                    </span>
                                </div>
                                <div class="flex flex-wrap gap-2 shrink-0">
                                    <Button
                                        label="Server → Lokal"
                                        size="small"
                                        severity="secondary"
                                        variant="outlined"
                                        :disabled="compareBulkSyncObjectCount('to_local') === 0 || compareBulkSyncLoading"
                                        :loading="compareBulkSyncLoading && compareBulkSyncDirection === 'to_local'"
                                        @click="generateCompareBulkSyncSql('to_local')"
                                    />
                                    <Button
                                        label="Lokal → Server"
                                        size="small"
                                        severity="secondary"
                                        variant="outlined"
                                        :disabled="compareBulkSyncObjectCount('to_remote') === 0 || compareBulkSyncLoading"
                                        :loading="compareBulkSyncLoading && compareBulkSyncDirection === 'to_remote'"
                                        @click="generateCompareBulkSyncSql('to_remote')"
                                    />
                                </div>
                            </div>

                            <div
                                v-if="compareMode === 'structure' && compareIsPgDump && compareResult"
                                class="dev-db-explorer-compare-panels flex-1 min-h-0 flex flex-column gap-3 pt-3"
                            >
                                        <div
                                            class="dev-db-explorer-compare-list-toolbar flex flex-column gap-2 surface-border border-1 border-round px-3 py-3"
                                        >
                                            <div class="flex flex-column md:flex-row md:align-items-end gap-3 w-full min-w-0">
                                                <div class="field flex-1 min-w-0 m-0">
                                                    <label for="dbe-compare-obj-search" class="font-medium text-sm mb-1 block">
                                                        Cari objek
                                                    </label>
                                                    <IconField class="w-full dev-db-explorer-compare-search">
                                                        <InputIcon class="pi pi-search" />
                                                        <InputText
                                                            id="dbe-compare-obj-search"
                                                            v-model="compareObjectSearch"
                                                            placeholder="Nama tabel, view, atau tipe…"
                                                            size="small"
                                                            fluid
                                                            @keyup.enter="applyCompareObjectSearch"
                                                        />
                                                    </IconField>
                                                </div>
                                                <div class="field m-0 w-full md:w-12rem shrink-0">
                                                    <label for="dbe-compare-obj-filter" class="font-medium text-sm mb-1 block">
                                                        Tampilan
                                                    </label>
                                                    <Select
                                                        id="dbe-compare-obj-filter"
                                                        v-model="comparePgDumpObjectFilter"
                                                        :options="comparePgDumpObjectFilterOptions"
                                                        option-label="label"
                                                        option-value="value"
                                                        size="small"
                                                        fluid
                                                    />
                                                </div>
                                                <Button
                                                    label="Cari"
                                                    icon="pi pi-search"
                                                    size="small"
                                                    severity="secondary"
                                                    class="shrink-0 w-full md:w-auto"
                                                    @click="applyCompareObjectSearch"
                                                />
                                            </div>
                                            <div class="flex align-items-center justify-content-between gap-2 flex-wrap text-xs text-color-secondary">
                                                <span>
                                                    Menampilkan
                                                    <span class="font-semibold text-color">{{ comparePgDumpListVisibleCount }}</span>
                                                    dari {{ comparePgDumpStats?.total ?? 0 }} objek
                                                </span>
                                                <span
                                                    v-if="compareAppliedKeyword"
                                                    class="inline-flex align-items-center gap-1"
                                                >
                                                    Kata kunci: «{{ compareAppliedKeyword }}»
                                                    <Button
                                                        icon="pi pi-times"
                                                        variant="text"
                                                        rounded
                                                        size="small"
                                                        class="w-2rem h-2rem"
                                                        aria-label="Hapus pencarian"
                                                        @click="clearCompareObjectSearch"
                                                    />
                                                </span>
                                            </div>
                                        </div>

                                        <div
                                            v-if="comparePgDumpObjectCards.length === 0"
                                            class="dev-db-explorer-compare-empty flex flex-column align-items-center justify-content-center gap-2 p-5 text-center surface-border border-1 border-round"
                                        >
                                            <i class="pi pi-check-circle text-3xl text-color-secondary opacity-70" aria-hidden="true" />
                                            <p class="m-0 font-medium text-sm">
                                                {{
                                                    comparePgDumpObjectFilter === 'identical'
                                                        ? 'Tidak ada objek identik pada pencarian ini.'
                                                        : comparePgDumpObjectFilter === 'tables_changed'
                                                          ? 'Tidak ada tabel berbeda pada filter ini.'
                                                          : comparePgDumpObjectFilter === 'only_local'
                                                            ? 'Tidak ada objek hanya di lokal pada filter ini.'
                                                            : comparePgDumpObjectFilter === 'all'
                                                              ? 'Tidak ada objek pada pencarian ini.'
                                                              : 'Tidak ada perbedaan pada filter ini.'
                                                }}
                                            </p>
                                            <p class="m-0 text-xs text-color-secondary">
                                                Ubah filter atau kata kunci pencarian untuk melihat objek lain.
                                            </p>
                                        </div>

                                        <div v-else class="dev-db-explorer-object-list flex flex-column gap-3 flex-1 min-h-0 overflow-auto pb-2">
                                            <article
                                                v-for="obj in comparePgDumpObjectCards"
                                                :key="obj.key"
                                                :class="compareObjectCardClass(obj)"
                                            >
                                                <header
                                                    class="dev-db-explorer-obj-card__header dev-db-explorer-obj-card__header--clickable"
                                                    role="button"
                                                    tabindex="0"
                                                    :aria-expanded="isCompareObjectExpanded(obj)"
                                                    @click="toggleCompareObjectExpand(obj)"
                                                    @keydown.enter.prevent="toggleCompareObjectExpand(obj)"
                                                    @keydown.space.prevent="toggleCompareObjectExpand(obj)"
                                                >
                                                    <span class="dev-db-explorer-obj-card__icon-box" aria-hidden="true">
                                                        <i :class="comparePgDumpKindIcon(obj.kind)" />
                                                    </span>
                                                    <div class="min-w-0 flex flex-column gap-0 flex-1">
                                                        <span class="font-semibold text-sm truncate block">
                                                            <AppHighlightText
                                                                :text="obj.name"
                                                                :keyword="compareAppliedKeyword"
                                                            />
                                                        </span>
                                                        <span class="text-xs text-color-secondary">
                                                            {{ comparePgDumpKindLabel(obj.kind) }}
                                                        </span>
                                                    </div>
                                                    <div class="dev-db-explorer-obj-card__actions inline-flex align-items-center gap-2 shrink-0">
                                                        <Tag
                                                            :value="comparePgDumpStatusLabel(obj.status)"
                                                            :severity="comparePgDumpStatusSeverity(obj.status)"
                                                            class="text-xs"
                                                        />
                                                        <span class="dev-db-explorer-obj-card__toggle inline-flex align-items-center gap-1 text-xs text-color-secondary">
                                                            {{ compareObjectToggleLabel(obj) }}
                                                            <i
                                                                :class="isCompareObjectExpanded(obj) ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
                                                                aria-hidden="true"
                                                            />
                                                        </span>
                                                    </div>
                                                </header>

                                                <div v-show="isCompareObjectExpanded(obj)" class="dev-db-explorer-obj-card__body">
                                                    <Message
                                                        v-if="obj.status === 'identical'"
                                                        severity="success"
                                                        class="m-0 text-sm"
                                                    >
                                                        {{ obj.message }}
                                                    </Message>

                                                    <template v-else-if="compareObjectShowColumnDiff(obj)">
                                                        <div class="dev-db-explorer-col-diff-wrap surface-border border-1 border-round overflow-hidden">
                                                            <DataTable
                                                                :value="compareObjectChangedColumns(obj)"
                                                                data-key="name"
                                                                class="p-datatable-sm dev-db-explorer-col-diff"
                                                                striped-rows
                                                                show-gridlines
                                                                scrollable
                                                                scroll-height="280px"
                                                            >
                                                                <Column field="name" header="Kolom" style="min-width: 8rem" />
                                                                <Column header="Lokal" style="min-width: 10rem">
                                                                    <template #body="{ data }">
                                                                        <span
                                                                            class="text-xs font-mono dev-db-explorer-col-diff__cell--diff"
                                                                        >{{ data.local ?? '—' }}</span>
                                                                    </template>
                                                                </Column>
                                                                <Column header="Server" style="min-width: 10rem">
                                                                    <template #body="{ data }">
                                                                        <span
                                                                            class="text-xs font-mono dev-db-explorer-col-diff__cell--diff-remote"
                                                                        >{{ data.remote ?? '—' }}</span>
                                                                    </template>
                                                                </Column>
                                                                <Column header="Perubahan" style="min-width: 9rem">
                                                                    <template #body="{ data }">
                                                                        <span class="text-xs text-red-500 font-medium">
                                                                            {{ compareColumnChangeLabel(data) }}
                                                                        </span>
                                                                    </template>
                                                                </Column>
                                                            </DataTable>
                                                        </div>
                                                    </template>

                                                    <template v-else-if="obj.kind === 'view' || obj.status === 'only_local' || obj.status === 'only_remote'">
                                                        <div class="grid formgrid m-0 gap-3">
                                                            <div class="col-7 lg:col-7">
                                                                <span v-if="0" class="font-medium text-xs text-color-secondary mb-2 block">
                                                                    Definisi DDL
                                                                </span>
                                                                <pre class="dev-db-explorer-ddl-snippet">{{ compareObjectDdlSnippet(obj) }}</pre>
                                                            </div>
                                                            <div v-if="0" class="col-5 lg:col-5">
                                                                <div class="dev-db-explorer-meta-panel surface-border border-1 border-round p-3 h-full">
                                                                    <span class="font-medium text-sm mb-2 block">Informasi objek</span>
                                                                    <dl class="dev-db-explorer-meta-list m-0">
                                                                        <div class="dev-db-explorer-meta-list__row">
                                                                            <dt>Tipe</dt>
                                                                            <dd>{{ comparePgDumpKindLabel(obj.kind) }}</dd>
                                                                        </div>
                                                                        <div class="dev-db-explorer-meta-list__row">
                                                                            <dt>Status</dt>
                                                                            <dd>
                                                                                <Tag
                                                                                    :value="comparePgDumpStatusLabel(obj.status)"
                                                                                    :severity="comparePgDumpStatusSeverity(obj.status)"
                                                                                    class="text-xs"
                                                                                />
                                                                            </dd>
                                                                        </div>
                                                                        <div class="dev-db-explorer-meta-list__row">
                                                                            <dt>Database</dt>
                                                                            <dd>{{ compareResult?.local?.database ?? '—' }}</dd>
                                                                        </div>
                                                                        <div v-if="obj.related_objects?.length" class="dev-db-explorer-meta-list__row dev-db-explorer-meta-list__row--last">
                                                                            <dt>Objek terkait</dt>
                                                                            <dd>{{ obj.related_objects.join(', ') }}</dd>
                                                                        </div>
                                                                    </dl>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </template>

                                                    <template v-else-if="compareObjectShowDdlDiff(obj)">
                                                        <p class="text-sm text-color-secondary mt-0 mb-2">{{ obj.message }}</p>
                                                        <div class="dev-db-explorer-ddl-diff surface-border border-1 border-round overflow-auto">
                                                            <table class="dev-db-explorer-ddl-diff__table w-full">
                                                                <thead>
                                                                    <tr>
                                                                        <th class="dev-db-explorer-ddl-diff__th dev-db-explorer-ddl-diff__th--no" title="Baris lokal">Lokal</th>
                                                                        <th class="dev-db-explorer-ddl-diff__th dev-db-explorer-ddl-diff__th--no" title="Baris server">Server</th>
                                                                        <th class="dev-db-explorer-ddl-diff__th dev-db-explorer-ddl-diff__th--sign" />
                                                                        <th class="dev-db-explorer-ddl-diff__th">DDL</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody>
                                                                    <tr
                                                                        v-for="(row, idx) in obj.diff_lines"
                                                                        :key="`${obj.key}-diff-${idx}`"
                                                                        :class="comparePgDumpRowClass(row)"
                                                                    >
                                                                        <td class="dev-db-explorer-ddl-diff__no">{{ row.local_line ?? '' }}</td>
                                                                        <td class="dev-db-explorer-ddl-diff__no">{{ row.remote_line ?? '' }}</td>
                                                                        <td class="dev-db-explorer-ddl-diff__sign">{{ comparePgDumpPrefix(row) }}</td>
                                                                        <td class="dev-db-explorer-ddl-diff__line">
                                                                            <pre class="m-0">{{ row.line }}</pre>
                                                                        </td>
                                                                    </tr>
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    </template>

                                                    <template v-else>
                                                        <p class="text-sm text-color-secondary m-0">{{ obj.message }}</p>
                                                    </template>

                                                    <div
                                                        v-if="obj.status !== 'identical' && can('schema_sync_sql') && compareObjectSyncOptions(obj).length > 0"
                                                        class="dev-db-explorer-sync-panel mt-3 pt-3 border-top-1 surface-border"
                                                        @click.stop
                                                    >
                                                        <div class="flex flex-wrap align-items-center gap-2 mb-2">
                                                            <span class="text-xs font-medium text-color-secondary w-full sm:w-auto">
                                                                SQL sinkronisasi
                                                            </span>
                                                            <Button
                                                                v-for="opt in compareObjectSyncOptions(obj)"
                                                                :key="`${obj.key}-${opt.direction}`"
                                                                :label="opt.label"
                                                                size="small"
                                                                severity="secondary"
                                                                variant="outlined"
                                                                :loading="compareObjectSyncEntry(obj)?.loading && compareObjectSyncEntry(obj)?.direction === opt.direction"
                                                                @click.stop="generateCompareObjectSyncSql(obj, opt.direction)"
                                                            />
                                                            <Button
                                                                v-if="compareObjectSyncEntry(obj)?.sql"
                                                                label="Salin SQL"
                                                                icon="pi pi-copy"
                                                                size="small"
                                                                text
                                                                class="ml-auto"
                                                                @click.stop="copyCompareObjectSyncSql(obj)"
                                                            />
                                                        </div>
                                                        <Message
                                                            v-if="compareObjectSyncEntry(obj)?.error"
                                                            severity="error"
                                                            class="m-0 mb-2 text-sm"
                                                            :closable="false"
                                                        >
                                                            {{ compareObjectSyncEntry(obj).error }}
                                                        </Message>
                                                        <Message
                                                            v-else-if="compareObjectSyncEntry(obj)?.warning"
                                                            severity="warn"
                                                            class="m-0 mb-2 text-sm"
                                                            :closable="false"
                                                        >
                                                            {{ compareObjectSyncEntry(obj).warning }}
                                                        </Message>
                                                        <div
                                                            v-if="compareObjectSyncEntry(obj)?.sql"
                                                            class="dev-db-explorer-sync-sql surface-border border-1 border-round overflow-auto"
                                                        >
                                                            <div class="dev-db-explorer-sync-sql__meta text-xs text-color-secondary px-3 py-2 border-bottom-1 surface-border">
                                                                Arah:
                                                                {{ compareObjectSyncDirectionLabel(compareObjectSyncEntry(obj).direction) }}
                                                            </div>
                                                            <pre class="dev-db-explorer-sync-sql__pre m-0 p-3">{{ compareObjectSyncEntry(obj).sql }}</pre>
                                                        </div>
                                                        <p
                                                            v-else-if="!compareObjectSyncEntry(obj)?.loading"
                                                            class="m-0 text-xs text-color-secondary"
                                                        >
                                                            {{ compareObjectSyncHint(obj) }}
                                                        </p>
                                                    </div>
                                                </div>
                                            </article>

                                            <div
                                                v-if="
                                                    comparePgDumpObjectFilter === 'all'
                                                    && !compareShowIdenticalSection
                                                    && comparePgDumpMainObjectsIdentical.length > 0
                                                "
                                                class="flex justify-content-center py-1"
                                            >
                                                <Button
                                                    :label="`Tampilkan ${comparePgDumpMainObjectsIdentical.length} objek identik`"
                                                    icon="pi pi-eye"
                                                    variant="outlined"
                                                    size="small"
                                                    severity="secondary"
                                                    @click="compareShowIdenticalSection = true"
                                                />
                                            </div>

                                            <div
                                                v-if="comparePgDumpIndexObjects.length > 8"
                                                class="flex justify-content-center py-1"
                                            >
                                                <Button
                                                    :label="compareShowAllIndexes ? 'Ringkas daftar indeks' : `Tampilkan semua indeks (${comparePgDumpIndexObjects.length})`"
                                                    :icon="compareShowAllIndexes ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
                                                    variant="outlined"
                                                    size="small"
                                                    severity="secondary"
                                                    @click="compareShowAllIndexes = !compareShowAllIndexes"
                                                />
                                            </div>
                                        </div>
                            </div>

                            <div
                                v-if="compareMode === 'structure' && compareIsPgDump && compareResult"
                                class="dev-db-explorer-compare-footer flex align-items-center justify-content-between gap-2 flex-wrap pt-2 border-top-1 surface-border shrink-0"
                            >
                                <span class="text-xs text-color-secondary">
                                    Terakhir diperbarui:
                                    {{ compareLastUpdated ? formatDateTime(compareLastUpdated) : '—' }}
                                </span>
                                <Button
                                    label="Export laporan"
                                    icon="pi pi-download"
                                    size="small"
                                    severity="secondary"
                                    variant="outlined"
                                    @click="exportCompareReport"
                                />
                            </div>

                            <!-- Data RBAC compare -->
                            <div
                                v-if="compareMode === 'rbac' && !rbacCompareResult && !rbacCompareLoading"
                                class="dev-db-explorer-compare-empty flex-1 flex flex-column align-items-center justify-content-center gap-3 p-5 text-center surface-border border-1 border-round min-h-0"
                            >
                                <span class="dev-db-explorer-compare-empty__icon" aria-hidden="true">
                                    <i class="pi pi-users" />
                                </span>
                                <div>
                                    <p class="m-0 font-medium text-sm">Bandingkan data RBAC lokal dengan server</p>
                                    <p class="m-0 mt-1 text-xs text-color-secondary max-w-30rem">
                                        Membandingkan isi fw_modules, fw_actions, dan fw_groups.
                                        Setelah selesai, Anda dapat membuat SQL sinkronisasi (upsert / delete).
                                    </p>
                                </div>
                            </div>

                            <div
                                v-else-if="compareMode === 'rbac' && rbacCompareLoading"
                                class="flex-1 flex align-items-center justify-content-center p-5 text-color-secondary text-sm"
                            >
                                <i class="pi pi-spin pi-spinner mr-2" aria-hidden="true" />
                                Membandingkan data RBAC…
                            </div>

                            <template v-if="compareMode === 'rbac' && rbacCompareResult && rbacCompareStats">
                                <div class="grid formgrid w-full min-w-0 m-0 gap-3 shrink-0">
                                    <div class="col-12 sm:col-6 lg:col-3">
                                        <div class="dev-db-explorer-stat-card dev-db-explorer-stat-card--warn">
                                            <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                                <i class="pi pi-exclamation-triangle" />
                                            </span>
                                            <div class="min-w-0">
                                                <div class="dev-db-explorer-stat-card__value">{{ rbacCompareStats.diff }}</div>
                                                <div class="dev-db-explorer-stat-card__label">Baris berbeda</div>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="col-12 sm:col-6 lg:col-3">
                                        <div class="dev-db-explorer-stat-card dev-db-explorer-stat-card--info">
                                            <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                                <i class="pi pi-pencil" />
                                            </span>
                                            <div class="min-w-0">
                                                <div class="dev-db-explorer-stat-card__value">{{ rbacCompareStats.changed }}</div>
                                                <div class="dev-db-explorer-stat-card__label">Nilai berubah</div>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="col-12 sm:col-6 lg:col-3">
                                        <div class="dev-db-explorer-stat-card dev-db-explorer-stat-card--orange">
                                            <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                                <i class="pi pi-home" />
                                            </span>
                                            <div class="min-w-0">
                                                <div class="dev-db-explorer-stat-card__value">{{ rbacCompareStats.onlyLocal }}</div>
                                                <div class="dev-db-explorer-stat-card__label">Hanya di lokal</div>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="col-12 sm:col-6 lg:col-3">
                                        <div class="dev-db-explorer-stat-card dev-db-explorer-stat-card--primary">
                                            <span class="dev-db-explorer-stat-card__icon-wrap" aria-hidden="true">
                                                <i class="pi pi-cloud" />
                                            </span>
                                            <div class="min-w-0">
                                                <div class="dev-db-explorer-stat-card__value">{{ rbacCompareStats.onlyRemote }}</div>
                                                <div class="dev-db-explorer-stat-card__label">Hanya di server</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div
                                    v-if="can('rbac_sync_sql') && (rbacCompareResult.rows?.length ?? 0) > 0"
                                    class="dev-db-explorer-bulk-sync-bar flex flex-column md:flex-row md:align-items-center justify-content-between gap-2 surface-border border-1 border-round px-3 py-2 shrink-0"
                                >
                                    <div class="min-w-0 flex flex-column gap-1">
                                        <span class="text-sm font-medium">SQL sinkronisasi data RBAC</span>
                                        <span class="text-xs text-color-secondary">
                                            Upsert baris sumber · opsional DELETE baris hanya di target
                                        </span>
                                        <div class="flex align-items-center gap-2 mt-1">
                                            <Checkbox
                                                v-model="rbacSyncIncludeDeletes"
                                                input-id="dbe-rbac-include-deletes"
                                                binary
                                                size="small"
                                            />
                                            <label for="dbe-rbac-include-deletes" class="text-xs text-color-secondary m-0">
                                                Sertakan DELETE
                                            </label>
                                        </div>
                                    </div>
                                    <div class="flex flex-wrap gap-2 shrink-0">
                                        <Button
                                            label="Server → Lokal"
                                            size="small"
                                            severity="secondary"
                                            variant="outlined"
                                            :disabled="rbacSyncLoading"
                                            :loading="rbacSyncLoading && rbacSyncDirection === 'to_local'"
                                            @click="generateRbacSyncSql('to_local')"
                                        />
                                        <Button
                                            label="Lokal → Server"
                                            size="small"
                                            severity="secondary"
                                            variant="outlined"
                                            :disabled="rbacSyncLoading"
                                            :loading="rbacSyncLoading && rbacSyncDirection === 'to_remote'"
                                            @click="generateRbacSyncSql('to_remote')"
                                        />
                                    </div>
                                </div>

                                <div class="dev-db-explorer-compare-list-toolbar flex flex-column gap-2 surface-border border-1 border-round px-3 py-3 shrink-0">
                                    <div class="flex flex-column md:flex-row md:align-items-end gap-3 w-full min-w-0">
                                        <div class="field flex-1 min-w-0 m-0">
                                            <label for="dbe-rbac-row-search" class="font-medium text-sm mb-1 block">Cari baris</label>
                                            <IconField class="w-full">
                                                <InputIcon class="pi pi-search" />
                                                <InputText
                                                    id="dbe-rbac-row-search"
                                                    v-model="rbacRowSearch"
                                                    placeholder="module_id, action_id, group_id…"
                                                    size="small"
                                                    fluid
                                                    @keyup.enter="applyRbacRowSearch"
                                                />
                                            </IconField>
                                        </div>
                                        <div class="field m-0 w-full md:w-14rem shrink-0">
                                            <label for="dbe-rbac-table-filter" class="font-medium text-sm mb-1 block">Tabel</label>
                                            <Select
                                                id="dbe-rbac-table-filter"
                                                v-model="rbacTableFilter"
                                                :options="rbacTableFilterOptions"
                                                option-label="label"
                                                option-value="value"
                                                size="small"
                                                fluid
                                            />
                                        </div>
                                        <div class="field m-0 w-full md:w-12rem shrink-0">
                                            <label for="dbe-rbac-status-filter" class="font-medium text-sm mb-1 block">Status</label>
                                            <Select
                                                id="dbe-rbac-status-filter"
                                                v-model="rbacStatusFilter"
                                                :options="rbacStatusFilterOptions"
                                                option-label="label"
                                                option-value="value"
                                                size="small"
                                                fluid
                                            />
                                        </div>
                                        <Button
                                            label="Cari"
                                            icon="pi pi-search"
                                            size="small"
                                            severity="secondary"
                                            class="shrink-0"
                                            @click="applyRbacRowSearch"
                                        />
                                    </div>
                                    <div class="flex align-items-center justify-content-between gap-2 flex-wrap text-xs text-color-secondary">
                                        <span>
                                            Menampilkan
                                            <span class="font-semibold text-color">{{ rbacCompareRowsVisible.length }}</span>
                                            dari {{ rbacCompareResult.rows?.length ?? 0 }} baris berbeda
                                        </span>
                                        <span v-if="rbacAppliedKeyword" class="inline-flex align-items-center gap-1">
                                            Kata kunci: «{{ rbacAppliedKeyword }}»
                                            <Button
                                                icon="pi pi-times"
                                                variant="text"
                                                rounded
                                                size="small"
                                                class="w-2rem h-2rem"
                                                aria-label="Hapus pencarian"
                                                @click="clearRbacRowSearch"
                                            />
                                        </span>
                                    </div>
                                </div>

                                <div
                                    v-if="rbacCompareRowsVisible.length === 0"
                                    class="dev-db-explorer-compare-empty flex flex-column align-items-center justify-content-center gap-2 p-5 text-center surface-border border-1 border-round"
                                >
                                    <i class="pi pi-check-circle text-3xl text-color-secondary opacity-70" aria-hidden="true" />
                                    <p class="m-0 font-medium text-sm">
                                        {{
                                            rbacCompareStats.diff === 0
                                                ? 'Konten ketiga tabel identik.'
                                                : 'Tidak ada baris pada filter ini.'
                                        }}
                                    </p>
                                </div>

                                <div v-else class="dev-db-explorer-object-list flex flex-column gap-2 flex-1 min-h-0 overflow-auto pb-2">
                                    <article
                                        v-for="row in rbacCompareRowsVisible"
                                        :key="`${row.table}:${row.key}`"
                                        class="dev-db-explorer-obj-card surface-border border-1 border-round overflow-hidden"
                                    >
                                        <header
                                            class="dev-db-explorer-obj-card__header dev-db-explorer-obj-card__header--clickable"
                                            role="button"
                                            tabindex="0"
                                            :aria-expanded="isRbacRowExpanded(row)"
                                            @click="toggleRbacRowExpand(row)"
                                            @keydown.enter.prevent="toggleRbacRowExpand(row)"
                                            @keydown.space.prevent="toggleRbacRowExpand(row)"
                                        >
                                            <span class="dev-db-explorer-obj-card__icon-box" aria-hidden="true">
                                                <i class="pi pi-table" />
                                            </span>
                                            <div class="min-w-0 flex flex-column gap-0 flex-1">
                                                <span class="font-semibold text-sm truncate block">
                                                    <AppHighlightText :text="row.key" :keyword="rbacAppliedKeyword" />
                                                </span>
                                                <span class="text-xs text-color-secondary">
                                                    {{ rbacTableLabel(row.table) }} · {{ row.table }}
                                                </span>
                                            </div>
                                            <div class="inline-flex align-items-center gap-2 shrink-0">
                                                <Tag
                                                    :value="rbacStatusLabel(row.status)"
                                                    :severity="rbacStatusSeverity(row.status)"
                                                    class="text-xs"
                                                />
                                                <i
                                                    :class="isRbacRowExpanded(row) ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
                                                    class="text-color-secondary text-xs"
                                                    aria-hidden="true"
                                                />
                                            </div>
                                        </header>
                                        <div v-show="isRbacRowExpanded(row)" class="dev-db-explorer-obj-card__body px-3 pb-3">
                                            <p
                                                v-if="row.changed_fields?.length"
                                                class="text-xs text-color-secondary m-0 mb-2"
                                            >
                                                Kolom berbeda:
                                                <span class="text-color font-medium">{{ row.changed_fields.join(', ') }}</span>
                                            </p>
                                            <div class="overflow-auto border-1 surface-border border-round">
                                                <table class="w-full text-xs" style="border-collapse: collapse">
                                                    <thead>
                                                        <tr class="surface-100">
                                                            <th class="text-left p-2 font-medium">Kolom</th>
                                                            <th class="text-left p-2 font-medium">Lokal</th>
                                                            <th class="text-left p-2 font-medium">Server</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        <tr
                                                            v-for="field in rbacRowDetailFields(row)"
                                                            :key="field"
                                                            :class="{
                                                                'bg-orange-50 dark:bg-orange-900/20':
                                                                    (row.changed_fields ?? []).includes(field),
                                                            }"
                                                        >
                                                            <td class="p-2 border-top-1 surface-border font-medium whitespace-nowrap">
                                                                {{ field }}
                                                            </td>
                                                            <td class="p-2 border-top-1 surface-border break-all">
                                                                {{ formatRbacCellValue(row.local?.[field]) }}
                                                            </td>
                                                            <td class="p-2 border-top-1 surface-border break-all">
                                                                {{ formatRbacCellValue(row.remote?.[field]) }}
                                                            </td>
                                                        </tr>
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    </article>
                                </div>

                                <div class="dev-db-explorer-compare-footer flex align-items-center justify-content-between gap-2 flex-wrap pt-2 border-top-1 surface-border shrink-0">
                                    <span class="text-xs text-color-secondary">
                                        Terakhir diperbarui:
                                        {{ rbacCompareLastUpdated ? formatDateTime(rbacCompareLastUpdated) : '—' }}
                                        · lokal {{ rbacCompareResult.local?.schema_name }}
                                        ↔ server {{ rbacCompareResult.remote?.schema_name }}
                                    </span>
                                </div>
                            </template>
                        </div>
                    </div>
                    </div>
                </template>
            </template>
        </Card>

        <Dialog
            v-model:visible="showBackupRunDialog"
            modal
            header="Backup database"
            class="w-full max-w-md"
            :draggable="false"
        >
            <div class="flex flex-column gap-3">
                <p class="text-sm text-color-secondary m-0">
                    Opsional: sufiks nama file (huruf, angka, <code>_</code>, <code>-</code>, max 40 karakter).
                </p>
                <div class="flex flex-column gap-1">
                    <label for="dbe-backup-suffix" class="font-medium text-sm">Sufiks</label>
                    <InputText
                        id="dbe-backup-suffix"
                        v-model="backupSuffix"
                        placeholder="mis. sebelum-deploy"
                        maxlength="40"
                        class="w-full"
                        @keyup.enter="runBackupNow"
                    />
                </div>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" size="small" @click="showBackupRunDialog = false" />
                <Button
                    label="Jalankan"
                    icon="pi pi-check"
                    size="small"
                    :loading="backupRunning"
                    :disabled="backupRunning || (meta && !meta.backup_supported)"
                    @click="runBackupNow"
                />
            </template>
        </Dialog>

        <Dialog
            v-model:visible="showPasswordDialog"
            header="Konfirmasi password"
            modal
            :style="{ width: 'min(400px, 94vw)' }"
            :closable="true"
            @hide="onPasswordDialogCancel"
        >
            <p class="text-color-secondary text-sm mt-0 mb-3">
                <template v-if="passwordDialogMode === 'read'">
                    Query baca (SELECT, SHOW, …) memerlukan password explorer. Setelah diverifikasi, tidak perlu dimasukkan lagi
                    selama ±5 menit.
                </template>
                <template v-else>
                    Batch ini memuat perintah yang mengubah data atau skema (INSERT/UPDATE/DELETE atau CREATE/ALTER/RENAME/COMMENT/DO).
                    DROP, TRUNCATE, dan EMPTY tidak diizinkan.
                    Masukkan password explorer untuk menjalankan seluruh transaksi.
                </template>
            </p>
            <div class="flex flex-column gap-2">
                <label for="dev-db-dml-password" class="font-medium">Password</label>
                <Password
                    id="dev-db-dml-password"
                    v-model="dmlPassword"
                    class="w-full"
                    input-class="w-full"
                    :feedback="false"
                    toggle-mask
                    autocomplete="current-password"
                    @keyup.enter="onPasswordDialogConfirm"
                />
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" variant="outlined" @click="onPasswordDialogCancel" />
                <Button label="Jalankan" icon="pi pi-check" @click="onPasswordDialogConfirm" />
            </template>
        </Dialog>

        <Dialog
            v-model:visible="showImportPasswordDialog"
            header="Konfirmasi impor SQL"
            modal
            :style="{ width: 'min(420px, 94vw)' }"
            :closable="true"
            @hide="onImportPasswordCancel"
        >
            <p class="text-color-secondary text-sm mt-0 mb-3">
                <strong>{{ importQueueCount }}</strong> file akan diimpor berurutan.
                Masukkan password akun untuk melanjutkan.
            </p>
            <div class="flex flex-column gap-2">
                <label for="dev-db-import-password" class="font-medium">Password</label>
                <Password
                    id="dev-db-import-password"
                    v-model="importPassword"
                    class="w-full"
                    input-class="w-full"
                    :feedback="false"
                    toggle-mask
                    autocomplete="current-password"
                    @keyup.enter="onImportPasswordConfirm"
                />
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" variant="outlined" @click="onImportPasswordCancel" />
                <Button
                    label="Impor"
                    icon="pi pi-upload"
                    :loading="importRunning"
                    @click="onImportPasswordConfirm"
                />
            </template>
        </Dialog>

        <Dialog
            v-model:visible="showComparePasswordDialog"
            :header="compareMode === 'rbac' ? 'Konfirmasi perbandingan data RBAC' : 'Konfirmasi perbandingan schema'"
            modal
            :style="{ width: 'min(440px, 94vw)' }"
            :closable="true"
            @hide="onComparePasswordDialogCancel"
        >
            <div class="flex flex-column gap-3">
                <p class="text-color-secondary text-sm mt-0 mb-0">
                    Masukkan password explorer untuk mengonfirmasi aksi di server ini.
                    <template v-if="!compareUrlIsLocalTarget(compareRemoteUrl)">
                        Untuk server remote, isi juga username &amp; password akun yang berlaku di server target
                        (akun harus anggota grup Developer atau Administrator Sistem).
                    </template>
                </p>
                <div class="flex flex-column gap-2">
                    <label for="dev-db-compare-password" class="font-medium text-sm">Password explorer</label>
                    <Password
                        id="dev-db-compare-password"
                        v-model="comparePassword"
                        class="w-full"
                        input-class="w-full"
                        size="small"
                        :feedback="false"
                        toggle-mask
                        autocomplete="off"
                        @keyup.enter="onComparePasswordDialogConfirm"
                    />
                </div>
                <template v-if="!compareUrlIsLocalTarget(compareRemoteUrl)">
                    <div class="flex flex-column gap-2">
                        <label for="dev-db-compare-remote-username" class="font-medium text-sm">
                            Username di server target
                        </label>
                        <InputText
                            id="dev-db-compare-remote-username"
                            v-model="compareRemoteUsername"
                            size="small"
                            fluid
                            autocomplete="username"
                            @keyup.enter="onComparePasswordDialogConfirm"
                        />
                    </div>
                    <div class="flex flex-column gap-2">
                        <label for="dev-db-compare-remote-password" class="font-medium text-sm">
                            Password akun di server target
                        </label>
                        <Password
                            id="dev-db-compare-remote-password"
                            v-model="compareRemotePassword"
                            class="w-full"
                            input-class="w-full"
                            size="small"
                            :feedback="false"
                            toggle-mask
                            autocomplete="current-password"
                            @keyup.enter="onComparePasswordDialogConfirm"
                        />
                    </div>
                </template>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" variant="outlined" size="small" @click="onComparePasswordDialogCancel" />
                <Button
                    label="Bandingkan"
                    icon="pi pi-arrow-right-arrow-left"
                    size="small"
                    :loading="compareLoading || rbacCompareLoading"
                    @click="onComparePasswordDialogConfirm"
                />
            </template>
        </Dialog>

        <Dialog
            v-model:visible="showCompareBulkSyncDialog"
            modal
            class="dev-db-explorer-bulk-sync-dialog"
            :style="{ width: 'min(56rem, 96vw)' }"
            :header="compareBulkSyncResult ? `SQL sinkronisasi — ${compareBulkSyncResult.direction_label}` : 'SQL sinkronisasi'"
            @hide="compareBulkSyncResult = null"
        >
            <div v-if="compareBulkSyncResult" class="flex flex-column gap-3 min-w-0">
                <div class="flex flex-wrap align-items-center gap-2 text-xs text-color-secondary">
                    <Tag
                        :value="compareBulkSyncResult.direction_label"
                        severity="secondary"
                        class="text-xs"
                    />
                    <span>
                        {{ compareBulkSyncResult.success_count }} / {{ compareBulkSyncResult.object_count }} objek berhasil
                    </span>
                    <span v-if="compareBulkSyncResult.failed_count > 0" class="text-orange-500">
                        · {{ compareBulkSyncResult.failed_count }} gagal
                    </span>
                    <span>· schema {{ compareBulkSyncResult.schema_name }}</span>
                </div>
                <Message
                    v-if="compareBulkSyncResult.failed_count > 0"
                    severity="warn"
                    :closable="false"
                    class="m-0 text-sm"
                >
                    Beberapa objek gagal dibuat — bagian yang gagal ditandai di file SQL. Tinjau manual sebelum dijalankan.
                </Message>
                <div class="dev-db-explorer-bulk-sync-sql dev-db-explorer-bulk-sync-sql--cm flex flex-column min-h-0">
                    <CodeMirror
                        :model-value="compareBulkSyncSqlText"
                        :basic="true"
                        :lang="sqlLang"
                        :gutter="true"
                        wrap
                        readonly
                        class="dev-db-explorer-bulk-sync-cm fw-sql-explorer-editor w-full"
                        :dark="theme.mode === 'dark'"
                        placeholder="SQL sinkronisasi…"
                    />
                </div>
            </div>
            <template #footer>
                <Button
                    label="Unduh .sql"
                    icon="pi pi-download"
                    size="small"
                    severity="secondary"
                    variant="outlined"
                    :disabled="!compareBulkSyncResult?.sql"
                    @click="downloadCompareBulkSyncSql"
                />
                <Button
                    label="Salin semua"
                    icon="pi pi-copy"
                    size="small"
                    severity="secondary"
                    :disabled="!compareBulkSyncResult?.sql"
                    @click="copyCompareBulkSyncSql"
                />
                <Button
                    label="Tutup"
                    size="small"
                    @click="showCompareBulkSyncDialog = false"
                />
            </template>
        </Dialog>

        <Dialog
            v-model:visible="showRbacSyncDialog"
            modal
            maximizable
            class="dev-db-explorer-bulk-sync-dialog"
            :style="{ width: 'min(56rem, 96vw)' }"
            :header="rbacSyncResult ? `SQL data RBAC — ${rbacSyncResult.direction_label}` : 'SQL data RBAC'"
            @hide="rbacSyncResult = null"
        >
            <div v-if="rbacSyncResult" class="flex flex-column gap-3 min-w-0">
                <div class="flex flex-wrap align-items-center gap-2 text-xs text-color-secondary">
                    <Tag :value="rbacSyncResult.direction_label" severity="secondary" class="text-xs" />
                    <span>{{ rbacSyncResult.upsert_count }} upsert</span>
                    <span>· {{ rbacSyncResult.delete_count }} delete</span>
                    <span>· schema {{ rbacSyncResult.schema_name }}</span>
                </div>
                <Message
                    v-if="rbacSyncResult.warning"
                    severity="warn"
                    :closable="false"
                    class="m-0 text-sm"
                >
                    {{ rbacSyncResult.warning }}
                </Message>
                <Message severity="info" :closable="false" class="m-0 text-sm">
                    Relasi hak grup (assign modul/aksi ke grup) tidak ikut diubah. Tinjau SQL sebelum dijalankan di target.
                </Message>
                <div class="dev-db-explorer-bulk-sync-sql dev-db-explorer-bulk-sync-sql--cm flex flex-column min-h-0">
                    <CodeMirror
                        :model-value="rbacSyncSqlText"
                        :basic="true"
                        :lang="sqlLang"
                        :gutter="true"
                        wrap
                        readonly
                        class="dev-db-explorer-bulk-sync-cm fw-sql-explorer-editor w-full"
                        :dark="theme.mode === 'dark'"
                        placeholder="SQL sinkronisasi data RBAC…"
                    />
                </div>
            </div>
            <template #footer>
                <Button
                    label="Unduh .sql"
                    icon="pi pi-download"
                    size="small"
                    severity="secondary"
                    variant="outlined"
                    :disabled="!rbacSyncResult?.sql"
                    @click="downloadRbacSyncSql"
                />
                <Button
                    label="Salin semua"
                    icon="pi pi-copy"
                    size="small"
                    severity="secondary"
                    :disabled="!rbacSyncResult?.sql"
                    @click="copyRbacSyncSql"
                />
                <Button label="Tutup" size="small" @click="showRbacSyncDialog = false" />
            </template>
        </Dialog>
    </div>
</template>

<style scoped>
.module-dev-db-explorer {
    padding: 0;
    font-size: var(--fw-font-size-md);
    min-height: 0;
}

/** Panel explorer: tinggi mengikuti viewport (header, tab bar, judul Card, padding konten). */
.dev-db-explorer-panel--explorer {
    min-height: calc(100vh - var(--fw-header-height, 56px) - 10rem);
    max-height: calc(100vh - var(--fw-header-height, 56px) - 8rem);
}

.dev-db-explorer-card {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-db-explorer-card :deep(.p-card-body) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-db-explorer-card :deep(.p-card-content) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-db-explorer-split {
    flex: 1;
    min-height: 0;
}

.dev-db-explorer-split :deep(.p-splitter) {
    height: 100%;
    border: none;
}

/** Splitter vertikal mengisi panel kanan agar tinggi panel query/hasil terbatas dan CodeMirror bisa scroll. */
.dev-db-explorer-split-vertical {
    min-height: 0;
}

.dev-db-explorer-split-vertical :deep(.p-splitter) {
    height: 100%;
    flex: 1;
    min-height: 0;
}

.dev-db-explorer-split-vertical :deep(.p-splitterpanel) {
    display: flex;
    flex-direction: column;
    min-height: 0;
}

/** Ruang fleksibel agar CodeMirror dapat dibatasi tinggi; tanpa ini .cm-scroller memanjang mengikuti isi dan scroll vertikal tidak aktif. */
.fw-sql-explorer-editor-shell {
    min-height: 0;
}

.fw-sql-explorer-editor {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--fw-border, var(--p-content-border-color));
    border-radius: var(--fw-radius, var(--p-border-radius-md));
}

.fw-sql-explorer-editor :deep(.cm-editor) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    height: 100%;
}

.fw-sql-explorer-editor :deep(.cm-scroller) {
    flex: 1;
    min-height: 0;
    overflow: auto !important;
}

.dev-db-explorer-result-wrap {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.dev-db-explorer-result-table-shell {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.dev-db-explorer-result-table {
    flex: 1;
    min-height: 0;
    height: 100%;
    overflow: hidden;
}

.dev-db-explorer-result-table :deep(.p-datatable) {
    flex: 1;
    min-height: 0;
    height: 100%;
}

.dev-db-explorer-result-table :deep(.p-datatable-table-container) {
    flex: 1;
    min-height: 0;
    overflow: auto;
}

.dev-db-explorer-result-table :deep(.p-datatable .p-datatable-tbody > tr > td),
.dev-db-explorer-result-table :deep(.p-datatable .p-datatable-thead > tr > th) {
    padding-inline: 0.4rem;
    font-size: var(--fw-font-size-sm);
}

.dev-db-explorer-tree :deep(.p-tree) {
    border: none;
    background: transparent;
    padding: 0.25rem 0.35rem;
}

.dev-db-explorer-tree :deep(.p-tree-node-content) {
    padding: 0 0.35rem;
    border-radius: calc(var(--fw-radius, 10px) - 2px);
    gap: 0.25rem;
}

.dev-db-explorer-tree :deep(.p-tree-node-toggle-button) {
    width: 1.5rem;
    height: 1.5rem;
}

.dev-db-explorer-tree :deep(.p-tree-node-children) {
    padding-inline-start: 0.65rem;
}

.dev-db-schema-tree-icon {
    font-size: 0.75rem;
}

.dev-db-schema-tree-label {
    font-size: var(--fw-font-size-sm);
    line-height: 1.25;
}

.dev-db-explorer-tree :deep(.p-tree-container) {
    max-height: none;
}

.dev-db-schema-leaf-row {
    padding-block: 0;
    min-height: 1.375rem;
}

.dev-db-schema-leaf-actions {
    opacity: 0;
    transition: opacity 0.15s ease;
}

.dev-db-schema-leaf-row:hover .dev-db-schema-leaf-actions,
.dev-db-schema-leaf-row:focus-within .dev-db-schema-leaf-actions {
    opacity: 1;
}

.dev-db-explorer-card :deep(.p-card-title) {
    width: 100%;
}

.dev-db-explorer-card-title {
    min-width: 0;
}

.dev-db-explorer-main-nav :deep(.p-togglebutton),
.dev-db-explorer-main-nav :deep(.p-button) {
    white-space: nowrap;
}

.dev-db-explorer-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-db-explorer-panel {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-db-explorer-backup-table {
    min-height: 280px;
}

.dev-db-explorer-object-list {
    min-height: 200px;
}

.dev-db-explorer-compare-layout {
    padding: 0.15rem 0.1rem;
}

.dev-db-explorer-compare-toolbar {
    background: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 8%, var(--p-content-background, var(--fw-bg)));
}

.dev-db-explorer-compare-search {
    min-width: 0;
}

.dev-db-explorer-compare-empty__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 3rem;
    height: 3rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--p-primary-color, var(--fw-accent)) 12%, transparent);
    color: var(--p-primary-color, var(--fw-accent));
    font-size: 1.25rem;
}

.dev-db-explorer-compare-list-toolbar {
    background: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 6%, var(--p-content-background, var(--fw-bg)));
}

.dev-db-explorer-stat-card {
    display: flex;
    align-items: flex-start;
    gap: 0.85rem;
    padding: 0.9rem 1rem;
    border-radius: var(--fw-radius, 0.5rem);
    border: 1px solid var(--p-content-border-color, var(--fw-border));
    background: var(--p-content-background, var(--fw-bg));
    min-height: 5.25rem;
    height: 100%;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.dev-db-explorer-stat-card--clickable {
    cursor: pointer;
}

.dev-db-explorer-stat-card--clickable:hover {
    border-color: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 55%, var(--p-primary-color, var(--fw-accent)));
}

.dev-db-explorer-stat-card--clickable:focus-visible {
    outline: 2px solid var(--p-primary-color, var(--fw-accent));
    outline-offset: 2px;
}

.dev-db-explorer-stat-card--active {
    border-color: var(--p-primary-color, var(--fw-accent));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--p-primary-color, var(--fw-accent)) 35%, transparent);
}

.dev-db-explorer-stat-card__icon-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 0.45rem;
    flex-shrink: 0;
    font-size: 1rem;
    background: color-mix(in srgb, currentColor 12%, transparent);
}

.dev-db-explorer-stat-card__value {
    font-size: 1.4rem;
    font-weight: 700;
    line-height: 1.15;
}

.dev-db-explorer-stat-card__label {
    font-size: 0.8rem;
    font-weight: 600;
    margin-top: 0.1rem;
}

.dev-db-explorer-stat-card__sub {
    font-size: 0.72rem;
    color: var(--p-text-muted-color, var(--fw-text));
    opacity: 0.75;
}

.dev-db-explorer-stat-card--warn .dev-db-explorer-stat-card__icon-wrap,
.dev-db-explorer-stat-card--warn .dev-db-explorer-stat-card__value {
    color: var(--p-orange-500, #f97316);
}

.dev-db-explorer-stat-card--danger .dev-db-explorer-stat-card__icon-wrap,
.dev-db-explorer-stat-card--danger .dev-db-explorer-stat-card__value {
    color: var(--p-red-500, #ef4444);
}

.dev-db-explorer-stat-card--info .dev-db-explorer-stat-card__icon-wrap,
.dev-db-explorer-stat-card--info .dev-db-explorer-stat-card__value {
    color: var(--p-green-600, #16a34a);
}

.dev-db-explorer-stat-card--primary .dev-db-explorer-stat-card__icon-wrap,
.dev-db-explorer-stat-card--primary .dev-db-explorer-stat-card__value {
    color: var(--p-primary-color, var(--fw-accent));
}

.dev-db-explorer-obj-card {
    background: var(--p-content-background, var(--fw-bg));
    overflow: hidden;
    transition: border-color 0.15s ease;
}

.dev-db-explorer-obj-card--changed {
    border-color: color-mix(in srgb, var(--p-orange-500, #f97316) 35%, var(--p-content-border-color, var(--fw-border))) !important;
}

.dev-db-explorer-obj-card--orphan {
    border-color: color-mix(in srgb, var(--p-blue-500, #3b82f6) 30%, var(--p-content-border-color, var(--fw-border))) !important;
}

.dev-db-explorer-obj-card--identical {
    border-color: color-mix(in srgb, var(--p-green-500, #22c55e) 28%, var(--p-content-border-color, var(--fw-border))) !important;
}

.dev-db-explorer-obj-card--index {
    border-style: dashed;
}

.dev-db-explorer-obj-card__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.7rem 0.9rem;
    border-bottom: 1px solid color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 70%, transparent);
}

.dev-db-explorer-obj-card__header--clickable {
    cursor: pointer;
    user-select: none;
    transition: background-color 0.15s ease;
}

.dev-db-explorer-obj-card__header--clickable:hover,
.dev-db-explorer-obj-card__header--clickable:focus-visible {
    background: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 10%, transparent);
    outline: none;
}

.dev-db-explorer-obj-card__icon-box {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border-radius: 0.4rem;
    flex-shrink: 0;
    color: var(--p-primary-color, var(--fw-accent));
    background: color-mix(in srgb, var(--p-primary-color, var(--fw-accent)) 10%, transparent);
    font-size: 0.95rem;
}

.dev-db-explorer-obj-card__toggle {
    padding: 0.2rem 0.35rem;
    border-radius: 0.35rem;
    white-space: nowrap;
}

.dev-db-explorer-obj-card__actions {
    margin-left: auto;
}

.dev-db-explorer-obj-card__body {
    padding: 0.8rem 0.9rem 0.9rem;
}

.dev-db-explorer-ddl-snippet {
    margin: 0;
    padding: 0.75rem;
    border-radius: var(--fw-radius, 0.35rem);
    background: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 18%, transparent);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.72rem;
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 280px;
    overflow: auto;
}

.dev-db-explorer-sync-sql {
    background: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 12%, transparent);
}

.dev-db-explorer-sync-sql__pre {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.72rem;
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 320px;
    overflow: auto;
}

.dev-db-explorer-bulk-sync-sql--cm {
    min-height: min(50vh, 24rem);
    max-height: min(60vh, 32rem);
}

.dev-db-explorer-bulk-sync-cm {
    flex: 1;
    min-height: min(50vh, 24rem);
    max-height: min(60vh, 32rem);
}

.dev-db-explorer-meta-list__row {
    display: grid;
    grid-template-columns: 7rem 1fr;
    gap: 0.5rem;
    padding: 0.35rem 0;
    border-bottom: 1px solid color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 50%, transparent);
    font-size: 0.8rem;
}

.dev-db-explorer-meta-list__row dt {
    color: var(--p-text-muted-color, var(--fw-text));
    font-weight: 500;
}

.dev-db-explorer-meta-list__row dd {
    margin: 0;
    word-break: break-word;
}

.dev-db-explorer-meta-list__row--last {
    border-bottom: none;
}

.dev-db-explorer-meta-panel {
    background: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 5%, var(--p-content-background, var(--fw-bg)));
}

.dev-db-explorer-index-list {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0;
}

@media (min-width: 768px) {
    .dev-db-explorer-index-list {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        column-gap: 1rem;
    }
}

.dev-db-explorer-index-list__item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0;
    border-bottom: 1px solid color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 45%, transparent);
}

.dev-db-explorer-index-list__name {
    flex: 1;
    min-width: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.875rem;
}

.dev-db-explorer-col-diff__cell--diff {
    background: color-mix(in srgb, var(--p-green-500, #22c55e) 16%, transparent);
    padding: 0.1rem 0.25rem;
    border-radius: 0.2rem;
}

.dev-db-explorer-col-diff__cell--diff-remote {
    background: color-mix(in srgb, var(--p-red-500, #ef4444) 14%, transparent);
    padding: 0.1rem 0.25rem;
    border-radius: 0.2rem;
}

.dev-db-explorer-compare-panels {
    min-height: 0;
    overflow: hidden;
}

.dev-db-explorer-ddl-diff {
    max-height: 360px;
    font-size: 0.75rem;
}

.dev-db-explorer-ddl-diff__table {
    border-collapse: collapse;
}

.dev-db-explorer-ddl-diff__th {
    position: sticky;
    top: 0;
    z-index: 1;
    text-align: left;
    font-weight: 600;
    padding: 0.35rem 0.5rem;
    background: var(--p-content-background, var(--fw-bg));
    border-bottom: 1px solid var(--p-content-border-color, var(--fw-border));
}

.dev-db-explorer-ddl-diff__th--no {
    width: 3.25rem;
    text-align: right;
    font-size: 0.68rem;
}

.dev-db-explorer-ddl-diff__th--sign {
    width: 1.25rem;
    text-align: center;
}

.dev-db-explorer-ddl-diff__row td {
    vertical-align: top;
    padding: 0.1rem 0.5rem;
    border-bottom: 1px solid color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 55%, transparent);
}

.dev-db-explorer-ddl-diff__no {
    text-align: right;
    color: var(--p-text-muted-color, var(--fw-text));
    opacity: 0.65;
    user-select: none;
    white-space: nowrap;
}

.dev-db-explorer-ddl-diff__sign {
    text-align: center;
    font-weight: 700;
    user-select: none;
}

.dev-db-explorer-ddl-diff__line pre {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    white-space: pre-wrap;
    word-break: break-word;
}

.dev-db-explorer-ddl-diff__row--add td {
    background: color-mix(in srgb, var(--p-green-500, #22c55e) 14%, transparent);
}

.dev-db-explorer-ddl-diff__row--add .dev-db-explorer-ddl-diff__sign {
    color: var(--p-green-600, #16a34a);
}

.dev-db-explorer-ddl-diff__row--remove td {
    background: color-mix(in srgb, var(--p-red-500, #ef4444) 12%, transparent);
}

.dev-db-explorer-ddl-diff__row--remove .dev-db-explorer-ddl-diff__sign {
    color: var(--p-red-600, #dc2626);
}

.dev-db-explorer-ddl-diff__row--gap td {
    background: color-mix(in srgb, var(--p-content-border-color, var(--fw-border)) 25%, transparent);
    font-style: italic;
    text-align: center;
}
</style>
