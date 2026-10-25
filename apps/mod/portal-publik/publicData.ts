import type { Knex } from 'knex';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { KEBIJAKAN, SYARAT } from './catalog.js';
import {
    formatCount,
    mapBerita,
    mapBlacklist,
    mapPengadaan,
    MAX_LIST,
    pageWindow,
    parsePublicTenantId,
    publicStatus,
    publicText,
    type PublicAnnouncement,
    type PublicProcurement,
} from './publicShape.js';

/** Tenant portal: env eksplisit, atau satu-satunya tenant terkonfigurasi. */
export async function resolvePortalTenant(knex: Knex): Promise<string | null> {
    const fromEnv = parsePublicTenantId(String(process.env.FW_PUBLIC_REGISTRATION_TENANT_ID ?? ''));
    if (String(process.env.FW_PUBLIC_REGISTRATION_TENANT_ID ?? '').trim() !== '') {
        return fromEnv;
    }
    if (!(await knex.schema.hasTable('tenant_config'))) {
        return null;
    }
    const rows = (await knex('tenant_config').select('tenant_id').limit(2)) as { tenant_id: string }[];
    if (rows.length !== 1) {
        return null;
    }
    return parsePublicTenantId(String(rows[0]?.tenant_id ?? ''));
}

/** Angka dari `count`. */
function countValue(row: unknown): number {
    const value = (row as { c?: unknown } | undefined)?.c;
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
}

/** Query paket yang pengumumannya sudah terbit, plus penanda kolom yang ada. */
async function pengadaanQuery(knex: Knex, tenantId: string): Promise<{ q: Knex.QueryBuilder; hasKode: boolean; hasMetode: boolean } | null> {
    if (!(await knex.schema.hasTable('paket_pengumuman')) || !(await knex.schema.hasTable('paket'))) {
        return null;
    }
    const hasKode = await knex.schema.hasColumn('paket', 'paket_kode');
    const hasDeskripsi = await knex.schema.hasColumn('paket', 'paket_deskripsi');
    const hasJenis = (await knex.schema.hasColumn('paket', 'jenis_pengadaan_id')) && (await knex.schema.hasTable('md_jenis_pengadaan'));
    const hasMetode = await knex.schema.hasTable('md_metode');
    const cols = [
        'pg.pengumuman_nomor',
        'pg.pengumuman_judul',
        'pg.pengumuman_uraian',
        'pg.pengumuman_mulai',
        'pg.pengumuman_batas_akhir',
        'p.paket_judul',
    ];
    if (hasKode) {
        cols.push('p.paket_kode');
    }
    if (hasDeskripsi) {
        cols.push('p.paket_deskripsi');
    }
    if (hasMetode) {
        cols.push('m.metode_nama');
    }
    if (hasJenis) {
        cols.push('j.jenis_pengadaan_nama');
    }
    let q = knex('paket_pengumuman as pg')
        .join('paket as p', 'p.paket_id', 'pg.paket_id')
        .where('pg.tenant_id', tenantId)
        .where('p.tenant_id', tenantId)
        .where('pg.pengumuman_status', 'diterbitkan')
        .whereNull('pg.pengumuman_ditarik_pada');
    if (hasMetode) {
        q = q.leftJoin('md_metode as m', 'm.metode_id', 'p.metode_id');
    }
    if (hasJenis) {
        q = q.leftJoin('md_jenis_pengadaan as j', 'j.jenis_pengadaan_id', 'p.jenis_pengadaan_id');
    }
    return { q: q.select(cols), hasKode, hasMetode };
}

/** Saringan status pada jendela waktu pengumuman. */
function applyStatus(q: Knex.QueryBuilder, status: string, now: Knex.Raw): void {
    if (status === 'Akan Datang') {
        void q.where('pg.pengumuman_mulai', '>', now);
        return;
    }
    if (status === 'Ditutup') {
        void q.where('pg.pengumuman_batas_akhir', '<', now);
        return;
    }
    if (status === 'Dibuka') {
        void q.where((b) => {
            void b.whereNull('pg.pengumuman_mulai').orWhere('pg.pengumuman_mulai', '<=', now);
        });
        void q.where((b) => {
            void b.whereNull('pg.pengumuman_batas_akhir').orWhere('pg.pengumuman_batas_akhir', '>=', now);
        });
    }
}

/** Daftar pengadaan terbit. Kolom internal (nilai perkiraan, pembuat) tidak dipilih. */
export async function listPengadaan(
    knex: Knex,
    tenantId: string | null,
    params: Record<string, unknown>,
): Promise<{ items: PublicProcurement[]; total: number; page: number; limit: number; methods: string[] }> {
    const window = pageWindow(params);
    const empty = { items: [] as PublicProcurement[], total: 0, page: window.page, limit: window.limit, methods: [] as string[] };
    if (tenantId === null) {
        return empty;
    }
    const status = publicStatus(params);
    const metode = publicText(params, 'metode');
    const q = publicText(params, 'q');
    const kode = publicText(params, 'kode');
    if (status === null || metode === null || q === null || kode === null) {
        return empty;
    }
    const built = await pengadaanQuery(knex, tenantId);
    if (built === null) {
        return empty;
    }
    if (metode !== '' && !built.hasMetode) {
        return empty;
    }
    const now = knex.fn.now();
    const filtered = built.q.clone();
    applyStatus(filtered, status, now);
    if (metode !== '') {
        void filtered.where('m.metode_nama', metode);
    }
    if (kode !== '') {
        void filtered.where((b) => {
            void b.where('pg.pengumuman_nomor', kode);
            if (built.hasKode) {
                void b.orWhere('p.paket_kode', kode);
            }
        });
    }
    const keywordColumns = ['p.paket_judul', 'pg.pengumuman_judul', 'pg.pengumuman_nomor'];
    if (built.hasKode) {
        keywordColumns.push('p.paket_kode');
    }
    applyKeywordIlike(filtered, q, keywordColumns);
    const totalRow = await filtered.clone().clearSelect().clearOrder().countDistinct('pg.paket_pengumuman_id as c').first();
    const rows = (await filtered
        .clone()
        .orderByRaw('pg.pengumuman_diterbitkan_pada DESC NULLS LAST')
        .limit(window.limit)
        .offset(window.offset)) as Record<string, unknown>[];
    const items = rows.map((row) => mapPengadaan(row)).filter((row): row is PublicProcurement => row !== null);
    let methods: string[] = [];
    if (built.hasMetode) {
        const methodRows = (await built.q
            .clone()
            .clearSelect()
            .clearOrder()
            .whereNotNull('m.metode_nama')
            .distinct('m.metode_nama')
            .orderBy('m.metode_nama', 'asc')
            .limit(MAX_LIST)) as { metode_nama: string }[];
        methods = methodRows.map((row) => String(row.metode_nama)).filter((name) => name !== '');
    }
    return { items, total: countValue(totalRow), page: window.page, limit: window.limit, methods };
}

/** Satu paket menurut nomor pengumuman atau kode paket. Hanya yang terbit. */
export async function getPengadaan(knex: Knex, tenantId: string | null, kode: string): Promise<PublicProcurement | null> {
    const listed = await listPengadaan(knex, tenantId, { kode, limit: 1 });
    return listed.items[0] ?? null;
}

/** Sumber katalog: modul berita bila tabelnya ada, jika belum maka berita framework lama. */
async function sumberBerita(knex: Knex): Promise<'berita' | 'fw_berita' | null> {
    if ((await knex.schema.hasTable('berita')) && (await knex.schema.hasTable('berita_audiens'))) {
        return 'berita';
    }
    if (await knex.schema.hasTable('fw_berita')) {
        return 'fw_berita';
    }
    return null;
}

/** Tulisan terbit untuk halaman publik, masih di dalam jadwal. */
function beritaPublikQuery(knex: Knex, tenantId: string, sumber: 'berita' | 'fw_berita'): Knex.QueryBuilder {
    const now = knex.fn.now();
    if (sumber === 'fw_berita') {
        return knex('fw_berita')
            .where('status', 'published')
            .where('jenis', 'pengumuman')
            .where((b) => {
                void b.whereNull('publish_start').orWhere('publish_start', '<=', now);
            })
            .where((b) => {
                void b.whereNull('publish_end').orWhere('publish_end', '>=', now);
            });
    }
    return knex('berita as b')
        .leftJoin('berita_kategori as k', function joinKategori() {
            this.on('k.berita_kategori_id', 'b.berita_kategori_id').andOn('k.tenant_id', 'b.tenant_id');
        })
        .where('b.tenant_id', tenantId)
        .where('b.berita_status', 'terbit')
        .whereExists(function publik() {
            this.select(knex.raw('1'))
                .from('berita_audiens as a')
                .whereRaw('a.berita_id = b.berita_id')
                .where('a.tenant_id', tenantId)
                .where('a.berita_audiens_jenis', 'publik');
        })
        .where((b) => {
            void b.whereNull('b.berita_tayang_mulai').orWhere('b.berita_tayang_mulai', '<=', now);
        })
        .where((b) => {
            void b.whereNull('b.berita_tayang_selesai').orWhere('b.berita_tayang_selesai', '>=', now);
        });
}

/** Daftar pengumuman tayang. */
export async function listPengumuman(
    knex: Knex,
    tenantId: string | null,
    params: Record<string, unknown>,
): Promise<{ items: PublicAnnouncement[]; total: number; page: number; limit: number; categories: string[] }> {
    const window = pageWindow(params);
    const empty = { items: [] as PublicAnnouncement[], total: 0, page: window.page, limit: window.limit, categories: [] as string[] };
    const sumber = tenantId === null ? null : await sumberBerita(knex);
    if (tenantId === null || sumber === null) {
        return empty;
    }
    const q = beritaPublikQuery(knex, tenantId, sumber);
    const totalRow = sumber === 'berita'
        ? await q.clone().clearSelect().clearOrder().countDistinct('b.berita_id as c').first()
        : await q.clone().countDistinct('id as c').first();
    const rows = sumber === 'berita'
        ? ((await q
            .clone()
            .select(
                'b.berita_slug as slug',
                'b.berita_judul',
                'b.berita_ringkasan',
                'b.berita_isi',
                'b.berita_jenis',
                'b.berita_sampul',
                'b.berita_terbit_pada',
                'b.berita_tayang_mulai',
                'k.berita_kategori_nama as kategori_nama',
            )
            .orderBy('b.berita_sematkan', 'desc')
            .orderBy('b.berita_terbit_pada', 'desc')
            .limit(window.limit)
            .offset(window.offset)) as Record<string, unknown>[])
        : ((await q
            .clone()
            .select('id', 'judul', 'ringkasan', 'isi', 'published_at', 'publish_start')
            .orderBy('pinned', 'desc')
            .orderBy('published_at', 'desc')
            .limit(window.limit)
            .offset(window.offset)) as Record<string, unknown>[]);
    const items = rows.map((row) => mapBerita(row)).filter((row): row is PublicAnnouncement => row !== null);
    const categories = [...new Set(items.map((item) => item.category).filter((name) => name !== ''))];
    return {
        items,
        total: countValue(totalRow),
        page: window.page,
        limit: window.limit,
        categories,
    };
}

/** Satu pengumuman tayang. Yang tidak tayang dibaca sebagai tidak ada. */
export async function getPengumuman(
    knex: Knex,
    tenantId: string | null,
    key: { id: number } | { slug: string },
): Promise<PublicAnnouncement | null> {
    const sumber = tenantId === null ? null : await sumberBerita(knex);
    if (tenantId === null || sumber === null) {
        return null;
    }
    const q = beritaPublikQuery(knex, tenantId, sumber);
    if (sumber === 'berita') {
        if (!('slug' in key)) {
            return null;
        }
        const row = (await q.clone().where('b.berita_slug', key.slug).first(
            'b.berita_slug as slug',
            'b.berita_judul',
            'b.berita_ringkasan',
            'b.berita_isi',
            'b.berita_jenis',
            'b.berita_sampul',
            'b.berita_terbit_pada',
            'k.berita_kategori_nama as kategori_nama',
        )) as Record<string, unknown> | undefined;
        return row ? mapBerita(row) : null;
    }
    if (!('id' in key)) {
        return null;
    }
    const row = (await q.clone().where('id', key.id).first('id', 'judul', 'ringkasan', 'isi', 'published_at', 'publish_start')) as
        | Record<string, unknown>
        | undefined;
    return row ? mapBerita(row) : null;
}

/** Daftar hitam yang masih berlaku. Nama dan kode vendor saja. */
export async function listBlacklist(knex: Knex, tenantId: string | null, params: Record<string, unknown>) {
    const window = pageWindow(params);
    const empty = { items: [], total: 0, page: window.page, limit: window.limit };
    if (tenantId === null || !(await knex.schema.hasTable('vendor_blacklist')) || !(await knex.schema.hasTable('vendor'))) {
        return empty;
    }
    const qText = publicText(params, 'q');
    if (qText === null) {
        return empty;
    }
    let q = knex('vendor_blacklist as b')
        .join('vendor as v', 'v.vendor_id', 'b.vendor_id')
        .where('b.tenant_id', tenantId)
        .where('v.tenant_id', tenantId)
        .where('b.vendor_blacklist_status', 'active')
        .where('b.vendor_blacklist_mulai', '<=', knex.raw('CURRENT_DATE'))
        .where((b) => {
            void b.whereNull('b.vendor_blacklist_selesai').orWhere('b.vendor_blacklist_selesai', '>=', knex.raw('CURRENT_DATE'));
        });
    const keywordColumns = ['v.vendor_nama'];
    if (await knex.schema.hasColumn('vendor', 'vendor_kode')) {
        keywordColumns.push('v.vendor_kode');
    }
    q = applyKeywordIlike(q, qText, keywordColumns);
    const totalRow = await q.clone().countDistinct('b.vendor_blacklist_id as c').first();
    const select = ['v.vendor_nama', 'b.vendor_blacklist_alasan', 'b.vendor_blacklist_mulai', 'b.vendor_blacklist_selesai'];
    if (await knex.schema.hasColumn('vendor', 'vendor_kode')) {
        select.push('v.vendor_kode');
    }
    const rows = (await q
        .clone()
        .select(select)
        .orderBy('v.vendor_nama', 'asc')
        .limit(window.limit)
        .offset(window.offset)) as Record<string, unknown>[];
    return {
        items: rows.map((row) => mapBlacklist(row)),
        total: countValue(totalRow),
        page: window.page,
        limit: window.limit,
    };
}

/** Jumlah vendor berstatus aktif. Draf dan menunggu tidak dihitung. */
async function countVendorAktif(knex: Knex, tenantId: string): Promise<number> {
    if (!(await knex.schema.hasTable('vendor'))) {
        return 0;
    }
    const row = await knex('vendor').where({ tenant_id: tenantId, vendor_status: 'active' }).countDistinct('vendor_id as c').first();
    return countValue(row);
}

/** Jumlah pengumuman yang sedang tayang di halaman publik. */
async function countPengumuman(knex: Knex, tenantId: string): Promise<number> {
    const sumber = await sumberBerita(knex);
    if (sumber === null) {
        return 0;
    }
    const q = beritaPublikQuery(knex, tenantId, sumber);
    const row = sumber === 'berita'
        ? await q.clone().clearSelect().clearOrder().countDistinct('b.berita_id as c').first()
        : await q.clone().countDistinct('id as c').first();
    return countValue(row);
}

/** Angka dan cuplikan beranda dari data yang boleh dilihat pengunjung. */
export async function buildBeranda(knex: Knex, tenantId: string | null) {
    if (tenantId === null) {
        return {
            stats: { total: 0, aktif: 0, vendor_terdaftar: '0', pengumuman_tayang: '0' },
            featured: null,
            procurements: [],
            announcements: [],
        };
    }
    const semua = await listPengadaan(knex, tenantId, { limit: 3 });
    const dibuka = await listPengadaan(knex, tenantId, { status: 'Dibuka', limit: 1 });
    const berita = await listPengumuman(knex, tenantId, { limit: 2 });
    const aktifRow = await (async () => {
        const built = await pengadaanQuery(knex, tenantId);
        if (built === null) {
            return 0;
        }
        applyStatus(built.q, 'Dibuka', knex.fn.now());
        const row = await built.q.clearSelect().clearOrder().countDistinct('pg.paket_pengumuman_id as c').first();
        return countValue(row);
    })();
    return {
        stats: {
            total: semua.total,
            aktif: aktifRow,
            vendor_terdaftar: formatCount(await countVendorAktif(knex, tenantId)),
            pengumuman_tayang: formatCount(await countPengumuman(knex, tenantId)),
        },
        featured: dibuka.items[0] ?? semua.items[0] ?? null,
        procurements: semua.items.slice(0, 3),
        announcements: berita.items.slice(0, 2),
    };
}

/** Artikel kebijakan. Belum ada tabel isi; teks tetap di modul. */
export function kebijakanArtikel() {
    return KEBIJAKAN;
}

/** Artikel syarat. Belum ada tabel isi; teks tetap di modul. */
export function syaratArtikel() {
    return SYARAT;
}
