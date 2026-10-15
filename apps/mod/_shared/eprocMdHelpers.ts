import type { Knex } from 'knex';
import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi master data untuk pengguna. */
export const MASTER_DATA_MSG = {
    NOT_FOUND: 'Data tidak ditemukan.',
    NOT_AVAILABLE: 'Data master belum tersedia. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    BOBOT_NOT_100: 'Total bobot komponen bertipe skor harus tepat 100.',
    BOBOT_OUT_OF_RANGE: 'Bobot harus antara 0 dan 100.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan. Periksa bobot (0–100), status, tipe, atau kategori.',
    HARGA_OTOMATIS_TIPE:
        'Komponen dengan sumber harga otomatis harus bertipe skor, bukan isian pass/fail atau skor manual evaluator.',
    DEFAULT_NONAKTIF: 'Profil nonaktif tidak dapat ditetapkan sebagai default.',
    SET_DEFAULT_TARGET: 'Pilih metode atau jenis pengadaan yang akan memakai profil ini.',
    STILL_REFERENCED: 'Data masih dipakai catatan lain. Hapus pemakaian terlebih dahulu.',
    INVALID_STATUS: 'Status profil tidak valid.',
    INVALID_KATEGORI: 'Kategori tahap tidak valid.',
    INVALID_TIPE: 'Tipe komponen tidak valid.',
    INVALID_SUMBER: 'Sumber komponen tidak valid.',
    DUPLICATE: 'Data dengan kode atau nama yang sama sudah ada.',
    SELF_PARENT: 'KBLI tidak boleh menjadi induk dirinya sendiri.',
    PARENT_YEAR_MISMATCH: 'Induk KBLI harus dari edisi tahun yang sama.',
    INVALID_YEAR: 'Tahun edisi KBLI tidak valid.',
    INVALID_MODULE: 'Modul yang dipilih tidak valid.',
} as const;

/** Nama tabel master setelah rename md_*. */
export const MD_TABLE = {
    metode: 'md_metode',
    dokumenMetode: 'md_dokumen_metode',
    tahap: 'md_tahap',
    kriteriaEvaluasi: 'md_kriteria_evaluasi',
    metodeTahap: 'md_metode_tahap',
    jenisPengadaan: 'md_jenis_pengadaan',
    kbli: 'md_kbli',
    evaluasiMetode: 'md_evaluasi_metode',
    evaluasiMetodeKomponen: 'md_evaluasi_metode_komponen',
    evaluasiFormula: 'md_evaluasi_formula',
    biddingTipeRonde: 'md_bidding_tipe_ronde',
    tahapModule: 'md_tahap_module',
    jenisDokumen: 'md_jenis_dokumen',
    jenisDokumenFlag: 'md_jenis_dokumen_flag',
    jenisKontrak: 'md_jenis_kontrak',
    item: 'md_item',
    alur: 'md_alur',
    alurLevel: 'md_alur_level',
    alurJenisDokumen: 'md_alur_jenis_dokumen',
} as const;

/** Draft komponen profil evaluasi (validasi bobot, belum baris DB). */
export type KomponenDraft = {
    evaluasi_metode_komponen_id?: string;
    evaluasi_metode_komponen_tipe: string;
    evaluasi_metode_komponen_sumber: string;
    evaluasi_metode_komponen_bobot: number | null;
};

/** Kategori tahap yang diizinkan DDL. */
export const TAHAP_KATEGORI = ['Inti', 'Pluggable', 'Konfigurabel'] as const;

/** Status profil evaluasi yang diizinkan DDL. */
export const EVALUASI_METODE_STATUS = ['draft', 'aktif', 'nonaktif'] as const;

/** Tipe komponen profil. */
export const KOMPONEN_TIPE = ['pass_fail', 'skor'] as const;

/** Sumber nilai komponen profil. */
export const KOMPONEN_SUMBER = ['manual', 'harga_otomatis'] as const;

/** Ambil schema dari opsi koneksi pg (`-c search_path=…`) bila env kosong. */
function pgSchemaFromKnexConnection(knex: Knex): string {
    try {
        const conn = knex.client.config.connection as Record<string, unknown> | string | undefined;
        if (conn === null || conn === undefined) {
            return '';
        }
        const opts =
            typeof conn === 'object' ? String(conn.options ?? '') : typeof conn === 'string' ? conn : '';
        const m = /search_path=([^,\s]+)/i.exec(opts);
        return m?.[1]?.trim() ?? '';
    } catch {
        return '';
    }
}

/** Schema PostgreSQL aplikasi (`DB_PG_SCHEMA` atau search_path koneksi Knex). */
export function resolvePgSchemaName(knex?: Knex): string {
    const fromEnv = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (fromEnv !== '') {
        return fromEnv;
    }
    if (knex !== undefined) {
        return pgSchemaFromKnexConnection(knex);
    }
    return '';
}

/** Query builder tabel domain dengan schema terkualifikasi bila env tersedia. */
export function mdKnexTable(knex: Knex, table: string): Knex.QueryBuilder {
    const schema = resolvePgSchemaName(knex);
    if (schema !== '') {
        return knex(table).withSchema(schema);
    }
    return knex(table);
}

/** Cek tabel ada di schema aplikasi (tidak bergantung search_path Knex). */
export async function mdPgTableExists(knex: Knex, table: string): Promise<boolean> {
    const schema = resolvePgSchemaName(knex);
    if (schema === '') {
        return knex.schema.hasTable(table);
    }
    const row = await knex('information_schema.tables')
        .where({ table_schema: schema, table_name: table })
        .first('table_name');
    return row !== undefined;
}

/** Cek tabel domain ada (search_path, information_schema, atau to_regclass). */
export async function domainTableExists(knex: Knex, table: string): Promise<boolean> {
    if (await knex.schema.hasTable(table)) {
        return true;
    }
    if (await mdPgTableExists(knex, table)) {
        return true;
    }
    const schema = resolvePgSchemaName(knex);
    if (schema === '') {
        return false;
    }
    const res = await knex.raw('SELECT to_regclass(?::text) IS NOT NULL AS ok', [`${schema}.${table}`]);
    const row = res.rows?.[0] as { ok?: boolean } | undefined;
    return Boolean(row?.ok);
}

/** Cek kolom ada di tabel schema aplikasi. */
export async function mdPgTableHasColumn(knex: Knex, table: string, column: string): Promise<boolean> {
    const schema = resolvePgSchemaName(knex);
    if (schema === '') {
        return knex.schema.hasColumn(table, column);
    }
    const row = await knex('information_schema.columns')
        .where({ table_schema: schema, table_name: table, column_name: column })
        .first('column_name');
    return row !== undefined;
}

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    const wrapped = (data as { result?: unknown } | null)?.result;
    return Array.isArray(wrapped) ? wrapped : [];
}

/** Tolak harga_otomatis yang bukan tipe skor (bukan entry manual evaluator). */
export function assertHargaOtomatisBukanSkorManual(row: KomponenDraft): void {
    const sumber = String(row.evaluasi_metode_komponen_sumber ?? '').trim();
    const tipe = String(row.evaluasi_metode_komponen_tipe ?? '').trim();
    if (sumber === 'harga_otomatis' && tipe !== 'skor') {
        throw errValidate(MASTER_DATA_MSG.HARGA_OTOMATIS_TIPE);
    }
}

/** Jumlah bobot komponen tipe skor; pass_fail diabaikan. Kosong = tidak dipaksa 100. */
export function assertTotalBobotSkor(rows: KomponenDraft[]): void {
    const skorRows = rows.filter((r) => String(r.evaluasi_metode_komponen_tipe ?? '').trim() === 'skor');
    if (skorRows.length === 0) {
        return;
    }
    const total = skorRows.reduce((sum, r) => sum + Number(r.evaluasi_metode_komponen_bobot ?? 0), 0);
    if (Math.abs(total - 100) > 0.009) {
        throw errValidate(MASTER_DATA_MSG.BOBOT_NOT_100);
    }
}

/** Perubahan daftar komponen sebelum validasi agregat. */
export type KomponenSaveChange = {
    kind: 'insert' | 'update' | 'delete';
    row: KomponenDraft;
};

/** Gabungkan daftar existing dengan insert/update/delete kandidat. */
export function mergeKomponenForSave(existing: KomponenDraft[], change: KomponenSaveChange): KomponenDraft[] {
    if (change.kind === 'insert') {
        return [...existing, change.row];
    }
    const id = String(change.row.evaluasi_metode_komponen_id ?? '').trim();
    if (change.kind === 'delete') {
        return existing.filter((r) => String(r.evaluasi_metode_komponen_id ?? '').trim() !== id);
    }
    return existing.map((r) =>
        String(r.evaluasi_metode_komponen_id ?? '').trim() === id ? { ...r, ...change.row } : r,
    );
}

/** Profil nonaktif tidak boleh dipilih sebagai default baru. */
export function assertProfilBolehJadiDefault(status: string): void {
    if (String(status ?? '').trim() === 'nonaktif') {
        throw errValidate(MASTER_DATA_MSG.DEFAULT_NONAKTIF);
    }
}

/** True bila profil boleh ditawarkan di Select default (bukan nonaktif). */
export function profilBolehDitawarkanSebagaiDefault(status: string): boolean {
    return String(status ?? '').trim() !== 'nonaktif';
}

/** Saat simpan metode/jenis: jika evaluasi_metode_id diisi, status profil harus boleh jadi default. */
export function assertDefaultProfilJikaDiisi(
    evaluasiMetodeId: string | null,
    profilStatus: string,
): void {
    if (!evaluasiMetodeId) {
        return;
    }
    assertProfilBolehJadiDefault(profilStatus);
}

/** Teks wajib, trim; lempar bila kosong. */
export function requireText(value: unknown, message: string = MASTER_DATA_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = MASTER_DATA_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional (kosong → null). */
export function parseOptionalUuid(value: unknown): string | null {
    const text = String(value ?? '').trim();
    if (text === '') {
        return null;
    }
    return requireUuid(text);
}

/** Integer wajib (urutan, dll.). */
export function requireInt(value: unknown, message: string = MASTER_DATA_MSG.REQUIRED_FIELD): number {
    const n = Number(value);
    if (!Number.isFinite(n) || !Number.isInteger(n)) {
        throw errValidate(message);
    }
    return n;
}

/** Boolean dari payload form (default bila undefined). */
export function parseBoolean(value: unknown, fallback = false): boolean {
    if (value === true || value === 1 || value === '1' || value === 'true') {
        return true;
    }
    if (value === false || value === 0 || value === '0' || value === 'false') {
        return false;
    }
    if (value === null || value === undefined || value === '') {
        return fallback;
    }
    return Boolean(value);
}

/** Angka opsional (bobot); kosong → null. */
export function parseOptionalNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n)) {
        throw errValidate(MASTER_DATA_MSG.REQUIRED_FIELD);
    }
    return n;
}

/** Bobot 0–100 atau null (CHECK DDL). */
export function assertBobotRange(value: number | null): void {
    if (value === null) {
        return;
    }
    if (value < 0 || value > 100) {
        throw errValidate(MASTER_DATA_MSG.BOBOT_OUT_OF_RANGE);
    }
}

/** Angka opsional dengan rentang bobot 0–100. */
export function parseOptionalBobot(value: unknown): number | null {
    const n = parseOptionalNumber(value);
    assertBobotRange(n);
    return n;
}

/** Daftar module_id unik dari payload form (array atau teks dipisah koma). */
export function parseModuleIds(raw: unknown): string[] {
    if (raw == null || raw === '') {
        return [];
    }
    let list: unknown[];
    if (Array.isArray(raw)) {
        list = raw;
    } else {
        let text = String(raw).trim();
        if (text.startsWith('{') && text.endsWith('}')) {
            text = text.slice(1, -1);
        }
        list = text === '' ? [] : text.split(',');
    }
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of list) {
        const id = String(item ?? '').trim();
        if (id === '' || seen.has(id)) {
            continue;
        }
        seen.add(id);
        ids.push(id);
    }
    return ids;
}

/** Unique violation Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    const e = err as { code?: string };
    return e?.code === '23505';
}

/** Foreign key violation Postgres. */
export function isPgForeignKeyViolation(err: unknown): boolean {
    const e = err as { code?: string };
    return e?.code === '23503';
}

/** CHECK constraint violation Postgres (23514). */
export function isPgCheckViolation(err: unknown): boolean {
    const e = err as { code?: string };
    return e?.code === '23514';
}
