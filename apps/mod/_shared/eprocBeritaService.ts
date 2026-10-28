import { resolveActorInstansiId } from './eprocRequestWorkContext.js';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { saveBeritaCover, validateBeritaCover } from './beritaCoverStorage.js';
import { writeAudit } from './eprocAudit.js';
import { type EprocCtx } from './eprocTenant.js';
import { userHasGroup, resolveVendorId } from './eprocVendorHelpers.js';
import {
    BERITA_MSG,
    beritaTrim,
    beritaUuid,
    beritaVisibleToReader,
    describeAudiens,
    type InboxCakupan,
    nextKategoriKode,
    normalizeAudiens,
    normalizeBeritaJenis,
    parseBeritaDate,
    richTextPlain,
    resolveBeritaSort,
    slugifyBerita,
    validateKategoriKode,
    type AudiensRule,
    type ReaderLens,
} from './eprocBeritaHelpers.js';
import { applyKeywordIlike, listResponse } from './fwModuleHelpers.js';
import { sanitizeRichHtml } from './fwHtmlSanitize.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';

/** Konteks dispatcher yang dipakai service berita. */
export type BeritaCtx = EprocCtx & {
    user: EprocCtx['user'] & { isadmin?: number | null; nama?: string | null };
};

/** Grup yang boleh menulis berita. */
const MANAGE_GROUPS = ['developer', 'admin-sistem', 'tim-pengadaan'];

/** Status paket yang dihitung sebagai pengadaan masih berjalan. */
const PAKET_AKTIF = ['published', 'berjalan', 'evaluasi'];

/** Satu baris audiens yang dikembalikan ke layar. */
type AudiensView = AudiensRule & { teks: string | null };

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    return resolveActorInstansiId(knex, ctx.userId, params);
}

/** True bila pengguna boleh mengelola seluruh berita, bukan hanya yang ditujukan kepadanya. */
export async function userCanManageBerita(knex: Knex, ctx: BeritaCtx): Promise<boolean> {
    if (Number(ctx.user?.isadmin ?? 0) === 1) {
        return true;
    }
    for (const groupId of MANAGE_GROUPS) {
        if (await userHasGroup(knex, ctx.userId, groupId)) {
            return true;
        }
    }
    return false;
}

/** Unit pengguna plus seluruh induknya, agar sasaran unit mencakup anak secara rekursif. `instansiId` null = semua penempatan `user_id`. */
export async function loadReaderLens(knex: Knex, instansiId: string | null, userId: string): Promise<ReaderLens> {
    const lens: ReaderLens = {
        ancestorOrgIds: [],
        hasUnit: false,
        vendorId: null,
        vendorKategori: [],
        hasPaketAktif: false,
        paketIkutIds: [],
    };
    if ((await knex.schema.hasTable('user_jabatan')) && (await knex.schema.hasTable('organisasi'))) {
        const jobsQ = knex('user_jabatan as uj')
            .join('organisasi as o', 'o.organisasi_id', 'uj.organisasi_id')
            .where({ 'uj.user_id': userId, 'uj.active': 1 })
            .where((q) => {
                void q.whereNull('uj.waktu_selesai').orWhere('uj.waktu_selesai', '>=', knex.raw('CURRENT_DATE'));
            });
        if (instansiId) {
            void jobsQ.where('o.instansi_id', instansiId);
        }
        const jobs = (await jobsQ.pluck('uj.organisasi_id')) as string[];
        const ids = [...new Set(jobs.map((id) => String(id)).filter((id) => id !== ''))];
        if (ids.length > 0) {
            lens.hasUnit = true;
            const marks = ids.map(() => '?').join(', ');
            const instansiPred = instansiId ? 'instansi_id = ? AND ' : '';
            const instansiJoin = instansiId ? 'p.instansi_id = ? AND ' : '';
            const bindings = instansiId ? [instansiId, ...ids, instansiId] : [...ids];
            const raw = await knex.raw(
                `WITH RECURSIVE naik AS (
                    SELECT organisasi_id, parent_id, 1 AS depth
                    FROM organisasi
                    WHERE ${instansiPred}organisasi_id IN (${marks})
                    UNION ALL
                    SELECT p.organisasi_id, p.parent_id, n.depth + 1
                    FROM organisasi p
                    JOIN naik n ON p.organisasi_id = n.parent_id
                    WHERE ${instansiJoin}n.depth < 20
                )
                SELECT DISTINCT organisasi_id::text AS organisasi_id FROM naik`,
                bindings,
            );
            const rows = (Array.isArray(raw) ? raw : (raw.rows ?? [])) as { organisasi_id: string }[];
            lens.ancestorOrgIds = rows.map((row) => String(row.organisasi_id));
        }
    }
    if (!(await knex.schema.hasTable('vendor'))) {
        return lens;
    }
    const vendorId = await resolveVendorId(knex, userId);
    if (vendorId === null) {
        return lens;
    }
    const vendorQ = knex('vendor').where({ vendor_id: vendorId });
    if (instansiId) {
        void vendorQ.where({ instansi_id: instansiId });
    }
    const vendor = await vendorQ.first('vendor_kategori');
    if (!vendor) {
        return lens;
    }
    lens.vendorId = vendorId;
    const kategori = (vendor as { vendor_kategori?: unknown }).vendor_kategori;
    lens.vendorKategori = Array.isArray(kategori) ? kategori.map((item) => String(item)).filter((item) => item !== '') : [];
    if ((await knex.schema.hasTable('paket_vendor')) && (await knex.schema.hasTable('paket'))) {
        const ikut = (await knex('paket_vendor as pv')
            .join('paket as p', 'p.paket_id', 'pv.paket_id')
            .where('pv.vendor_id', vendorId)
            .select('pv.paket_id', 'p.paket_status')) as { paket_id: string; paket_status: string }[];
        lens.paketIkutIds = ikut.map((row) => String(row.paket_id));
        lens.hasPaketAktif = ikut.some((row) => PAKET_AKTIF.includes(String(row.paket_status)));
    }
    return lens;
}

/** Satu syarat sasaran yang boleh ditambahkan ke klausa OR. */
type AudiensClause = (q: Knex.QueryBuilder) => void;

/** Batasi daftar ke tulisan terbit yang sasaran pembacanya cocok. Cakupan memisahkan publik dan yang menyasar pembaca. */
export function applyReaderScope(
    query: Knex.QueryBuilder,
    knex: Knex,
    instansiId: string | null,
    lens: ReaderLens,
    cakupan: InboxCakupan = 'semua',
): void {
    const now = knex.fn.now();
    void query.where('b.berita_status', 'terbit').where((win) => {
        void win.whereNull('b.berita_tayang_mulai').orWhere('b.berita_tayang_mulai', '<=', now);
    }).where((win) => {
        void win.whereNull('b.berita_tayang_selesai').orWhere('b.berita_tayang_selesai', '>=', now);
    });
    const clauses: AudiensClause[] = [];
    if (cakupan !== 'untuk_anda') {
        clauses.push((q) => {
            void q.where('a.berita_audiens_jenis', 'publik');
        });
    }
    if (cakupan !== 'publik') {
        if (lens.hasUnit) {
            clauses.push((q) => {
                void q.where('a.berita_audiens_jenis', 'unit_semua');
            });
        }
        if (lens.ancestorOrgIds.length > 0) {
            clauses.push((q) => {
                void q.where('a.berita_audiens_jenis', 'unit').whereIn('a.berita_audiens_ref', lens.ancestorOrgIds);
            });
        }
        if (lens.vendorId !== null) {
            clauses.push((q) => {
                void q.where('a.berita_audiens_jenis', 'vendor_semua');
            });
            if (lens.vendorKategori.length > 0) {
                clauses.push((q) => {
                    void q.where('a.berita_audiens_jenis', 'vendor_kategori').whereIn('a.berita_audiens_teks', lens.vendorKategori);
                });
            }
            if (lens.hasPaketAktif) {
                clauses.push((q) => {
                    void q.where('a.berita_audiens_jenis', 'vendor_pengadaan_aktif');
                });
            }
            if (lens.paketIkutIds.length > 0) {
                clauses.push((q) => {
                    void q.where('a.berita_audiens_jenis', 'vendor_pengadaan').whereIn('a.berita_audiens_ref', lens.paketIkutIds);
                });
            }
        }
    }
    void query.whereExists(function readerExists() {
        const inner = this.select(knex.raw('1'))
            .from('berita_audiens as a')
            .whereRaw('a.berita_id = b.berita_id');
        if (instansiId) {
            void inner.where('a.instansi_id', instansiId);
        }
        if (clauses.length === 0) {
            void inner.whereRaw('1 = 0');
            return inner;
        }
        void inner.where((match) => {
            clauses[0](match);
            for (let i = 1; i < clauses.length; i += 1) {
                void match.orWhere(clauses[i]);
            }
        });
        return inner;
    });
}

/** Muat audiens beberapa tulisan sekaligus. */
export async function loadAudiensMap(knex: Knex, instansiId: string | null, ids: string[]): Promise<Map<string, AudiensView[]>> {
    const map = new Map<string, AudiensView[]>();
    if (ids.length === 0) {
        return map;
    }
    const audiensQ = knex('berita_audiens').whereIn('berita_id', ids);
    if (instansiId) {
        void audiensQ.where({ instansi_id: instansiId });
    }
    const rows = (await audiensQ
        .orderBy('created_at', 'asc')
        .select('berita_id', 'berita_audiens_jenis', 'berita_audiens_ref', 'berita_audiens_teks')) as Record<string, unknown>[];
    for (const row of rows) {
        const id = String(row.berita_id);
        const list = map.get(id) ?? [];
        list.push({
            jenis: String(row.berita_audiens_jenis) as AudiensRule['jenis'],
            ref_id: row.berita_audiens_ref === null ? null : String(row.berita_audiens_ref),
            teks: row.berita_audiens_teks === null ? null : String(row.berita_audiens_teks),
        });
        map.set(id, list);
    }
    return map;
}

/** Lengkapi label unit dan paket sebelum disimpan. */
async function labelAudiens(knex: Knex, tenantId: string, rules: AudiensRule[]): Promise<AudiensRule[]> {
    const unitIds = rules.filter((rule) => rule.jenis === 'unit' && rule.ref_id).map((rule) => rule.ref_id as string);
    const paketIds = rules.filter((rule) => rule.jenis === 'vendor_pengadaan' && rule.ref_id).map((rule) => rule.ref_id as string);
    const unitNames = new Map<string, string>();
    const paketNames = new Map<string, string>();
    if (unitIds.length > 0 && (await knex.schema.hasTable('organisasi'))) {
        const rows = (await knex('organisasi')
            .where({ instansi_id: tenantId })
            .whereIn('organisasi_id', unitIds)
            .select('organisasi_id', 'organisasi_nama')) as { organisasi_id: string; organisasi_nama: string }[];
        if (rows.length !== new Set(unitIds).size) {
            throw errValidate('Unit yang dipilih tidak ditemukan.');
        }
        for (const row of rows) {
            unitNames.set(String(row.organisasi_id), String(row.organisasi_nama));
        }
    }
    if (paketIds.length > 0 && (await knex.schema.hasTable('paket'))) {
        const rows = (await knex('paket').where('instansi_id', tenantId)
            .whereIn('paket_id', paketIds)
            .select('paket_id', 'paket_kode', 'paket_judul')) as { paket_id: string; paket_kode: string; paket_judul: string }[];
        if (rows.length !== new Set(paketIds).size) {
            throw errValidate('Pengadaan yang dipilih tidak ditemukan.');
        }
        for (const row of rows) {
            const kode = beritaTrim(row.paket_kode);
            const judul = beritaTrim(row.paket_judul);
            paketNames.set(String(row.paket_id), kode === '' ? judul : `${kode} — ${judul}`.slice(0, 200));
        }
    }
    return rules.map((rule) => {
        if (rule.jenis === 'unit' && rule.ref_id) {
            return { ...rule, teks: unitNames.get(rule.ref_id) ?? null };
        }
        if (rule.jenis === 'vendor_pengadaan' && rule.ref_id) {
            return { ...rule, teks: paketNames.get(rule.ref_id) ?? null };
        }
        return rule;
    });
}

/** Pastikan kategori milik tenant dan aktif bila diminta. */
async function assertKategori(knex: Knex, tenantId: string, kategoriId: string | null): Promise<void> {
    if (kategoriId === null) {
        return;
    }
    const row = await knex('berita_kategori')
        .where({ instansi_id: tenantId, berita_kategori_id: kategoriId, berita_kategori_aktif: 1 })
        .first('berita_kategori_id');
    if (!row) {
        throw errValidate(BERITA_MSG.KAT_NOT_FOUND);
    }
}

/** Slug unik di dalam tenant. */
async function pickSlug(knex: Knex, tenantId: string, base: string, excludeId: string | null): Promise<string> {
    let candidate = base;
    for (let n = 0; n < 40; n += 1) {
        const q = knex('berita').where({ instansi_id: tenantId, berita_slug: candidate });
        if (excludeId !== null) {
            void q.whereNot('berita_id', excludeId);
        }
        const exists = await q.first('berita_id');
        if (exists === undefined) {
            return candidate;
        }
        candidate = `${base}-${n + 2}`.slice(0, 200);
    }
    return `${base}-${Date.now()}`.slice(0, 200);
}

/** Nomor BRT-tahun-urut di dalam transaksi. */
async function nextNomor(trx: Knex, tenantId: string): Promise<string> {
    const year = new Date().getFullYear();
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`berita:${tenantId}:${year}`]);
    const prefix = `BRT-${year}-`;
    const row = await trx('berita')
        .where({ instansi_id: tenantId })
        .where('berita_nomor', 'like', `${prefix}%`)
        .orderBy('berita_nomor', 'desc')
        .first('berita_nomor');
    const last = Number(String((row as { berita_nomor?: string } | undefined)?.berita_nomor ?? '').slice(prefix.length));
    const seq = Number.isFinite(last) ? last + 1 : 1;
    return `${prefix}${String(seq).padStart(4, '0')}`;
}

/** Ganti seluruh sasaran satu tulisan. */
async function replaceAudiens(trx: Knex, tenantId: string, beritaId: string, rules: AudiensRule[]): Promise<void> {
    await trx('berita_audiens').where({ instansi_id: tenantId, berita_id: beritaId }).delete();
    if (rules.length === 0) {
        return;
    }
    await trx('berita_audiens').insert(
        rules.map((rule) => ({
            berita_audiens_id: randomUUID(),
            instansi_id: tenantId,
            berita_id: beritaId,
            berita_audiens_jenis: rule.jenis,
            berita_audiens_ref: rule.ref_id,
            berita_audiens_teks: rule.teks,
            created_at: trx.fn.now(),
        })),
    );
}

/** Susun isian simpan dari payload. */
function readBody(params: Record<string, unknown>, mode: 'draf' | 'terbit') {
    const judul = beritaTrim(params.berita_judul).slice(0, 512);
    if (judul === '') {
        throw errValidate(BERITA_MSG.JUDUL);
    }
    const isiHtml = params.berita_isi === undefined || params.berita_isi === null ? '' : sanitizeRichHtml(String(params.berita_isi));
    const plain = richTextPlain(isiHtml);
    const audiens = normalizeAudiens(params.audiens);
    const mulai = parseBeritaDate(params.berita_tayang_mulai);
    const selesai = parseBeritaDate(params.berita_tayang_selesai);
    if (mulai && selesai && selesai.getTime() < mulai.getTime()) {
        throw errValidate(BERITA_MSG.TANGGAL);
    }
    if (mode === 'terbit') {
        if (plain === '') {
            throw errValidate(BERITA_MSG.ISI);
        }
        if (audiens.length === 0) {
            throw errValidate(BERITA_MSG.AUDIENS);
        }
    }
    return {
        judul,
        jenis: normalizeBeritaJenis(params.berita_jenis),
        kategoriId: beritaUuid(params.berita_kategori_id),
        ringkasan: beritaTrim(params.berita_ringkasan).slice(0, 1024),
        isiHtml,
        sematkan: params.berita_sematkan === true || params.berita_sematkan === 1 || params.berita_sematkan === '1' ? 1 : 0,
        mulai: mode === 'terbit' ? (mulai ?? new Date()) : mulai,
        selesai,
        audiens,
        hapusSampul: params.berita_sampul === '',
    };
}

/** Satu baris daftar atau detail. */
function mapBeritaRow(row: Record<string, unknown>, audiens: AudiensView[]) {
    return {
        berita_id: row.berita_id,
        berita_nomor: row.berita_nomor ?? '',
        berita_jenis: row.berita_jenis ?? 'berita',
        berita_judul: row.berita_judul ?? '',
        berita_slug: row.berita_slug ?? '',
        berita_ringkasan: row.berita_ringkasan ?? '',
        berita_isi: sanitizeRichHtml(row.berita_isi ?? ''),
        berita_sampul: row.berita_sampul ?? '',
        berita_status: row.berita_status ?? 'draf',
        berita_sematkan: Number(row.berita_sematkan) === 1,
        berita_kategori_id: row.berita_kategori_id ?? null,
        kategori_kode: row.kategori_kode ?? '',
        kategori_nama: row.kategori_nama ?? '',
        berita_terbit_pada: row.berita_terbit_pada ?? null,
        berita_tayang_mulai: row.berita_tayang_mulai ?? null,
        berita_tayang_selesai: row.berita_tayang_selesai ?? null,
        pembuat_nama: beritaTrim(row.pembuat_nama) || 'Pengelola',
        created_at: row.created_at ?? null,
        updated_at: row.updated_at ?? null,
        audiens,
        audiens_ringkas: describeAudiens(audiens),
    };
}

/** Daftar berita. Pengelola melihat semua; pembaca lain hanya yang ditujukan kepadanya. */
export async function beritaList(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const manage = await userCanManageBerita(knex, ctx);
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    const capped = Math.min(Math.max(Number(params.limit ?? 10) || 10, 1), 50);
    const offset = (page - 1) * capped;
    const jenis = beritaTrim(params.jenis).toLowerCase();
    const status = beritaTrim(params.status).toLowerCase();
    const keyword = beritaTrim(params.keyword);
    const sort = resolveBeritaSort(params.sort_field, params.sort_order);

    let scoped = knex('berita as b')
        .leftJoin('berita_kategori as k', 'k.berita_kategori_id', 'b.berita_kategori_id')
        .leftJoin('fw_users as u', 'u.user_id', 'b.created_by')
        .where('b.instansi_id', tenantId);
    if (!manage) {
        applyReaderScope(scoped, knex, tenantId, await loadReaderLens(knex, tenantId, ctx.userId));
    }
    if (jenis === 'berita' || jenis === 'pengumuman') {
        scoped = scoped.where('b.berita_jenis', jenis);
    }
    scoped = applyKeywordIlike(scoped, keyword, ['b.berita_judul', 'b.berita_ringkasan']);

    const summaryBase = scoped.clone().clearSelect().clearOrder();
    const statusRows = (await summaryBase
        .clone()
        .groupBy('b.berita_status')
        .select('b.berita_status')
        .countDistinct('b.berita_id as c')) as { berita_status: string; c: string }[];
    const counts: Record<string, number> = { draf: 0, terbit: 0, arsip: 0 };
    for (const row of statusRows) {
        counts[String(row.berita_status)] = Number(row.c ?? 0);
    }

    let q = scoped;
    if (!manage && status !== '' && status !== 'terbit') {
        q = q.whereRaw('1 = 0');
    } else if (manage && (status === 'draf' || status === 'terbit' || status === 'arsip')) {
        q = q.where('b.berita_status', status);
    }
    const totalRow = await q.clone().clearSelect().clearOrder().countDistinct('b.berita_id as c').first();
    const total = Number((totalRow as { c?: unknown } | undefined)?.c ?? 0);

    const rows = (await q
        .clone()
        .orderBy('b.berita_sematkan', 'desc')
        .orderBy(sort.column, sort.dir)
        .orderBy('b.created_at', 'desc')
        .limit(capped)
        .offset(offset)
        .select(
            'b.berita_id',
            'b.berita_nomor',
            'b.berita_jenis',
            'b.berita_judul',
            'b.berita_slug',
            'b.berita_ringkasan',
            'b.berita_sampul',
            'b.berita_status',
            'b.berita_sematkan',
            'b.berita_kategori_id',
            'b.berita_terbit_pada',
            'b.berita_tayang_mulai',
            'b.berita_tayang_selesai',
            'b.created_at',
            'k.berita_kategori_kode as kategori_kode',
            'k.berita_kategori_nama as kategori_nama',
            'u.nama as pembuat_nama',
        )) as Record<string, unknown>[];
    const audiensMap = await loadAudiensMap(
        knex,
        tenantId,
        rows.map((row) => String(row.berita_id)),
    );
    const mapped = rows.map((row) => {
        const item = mapBeritaRow(row, audiensMap.get(String(row.berita_id)) ?? []);
        return { ...item, berita_isi: '' };
    });
    return {
        ...listResponse(mapped, total, page, capped),
        summary: {
            total: counts.draf + counts.terbit + counts.arsip,
            draf: counts.draf,
            terbit: counts.terbit,
            arsip: counts.arsip,
            can_manage: manage,
        },
    };
}

/** Detail satu tulisan. Pembaca yang bukan sasaran menerima pesan tidak ditemukan. */
export async function beritaGet(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const beritaId = beritaUuid(params.berita_id);
    if (beritaId === null) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const row = (await knex('berita as b')
        .leftJoin('berita_kategori as k', 'k.berita_kategori_id', 'b.berita_kategori_id')
        .leftJoin('fw_users as u', 'u.user_id', 'b.created_by')
        .where('b.instansi_id', tenantId)
        .where('b.berita_id', beritaId)
        .first(
            'b.*',
            'k.berita_kategori_kode as kategori_kode',
            'k.berita_kategori_nama as kategori_nama',
            'u.nama as pembuat_nama',
        )) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const audiens = (await loadAudiensMap(knex, tenantId, [beritaId])).get(beritaId) ?? [];
    const manage = await userCanManageBerita(knex, ctx);
    if (!manage) {
        const lens = await loadReaderLens(knex, tenantId, ctx.userId);
        const mulai = row.berita_tayang_mulai ? new Date(String(row.berita_tayang_mulai)) : null;
        const selesai = row.berita_tayang_selesai ? new Date(String(row.berita_tayang_selesai)) : null;
        const now = Date.now();
        const inWindow = (mulai === null || mulai.getTime() <= now) && (selesai === null || selesai.getTime() >= now);
        if (String(row.berita_status) !== 'terbit' || !inWindow || !beritaVisibleToReader(audiens, lens)) {
            throw errValidate(BERITA_MSG.NOT_FOUND);
        }
    }
    return mapBeritaRow(row, audiens);
}

/** Tolak mutasi bila pengguna bukan pengelola. */
async function assertManage(knex: Knex, ctx: BeritaCtx): Promise<string> {
    if (!(await userCanManageBerita(knex, ctx))) {
        throw errRbac(BERITA_MSG.AKSES);
    }
    return await instansiOf(knex, ctx, {});
}

/** Simpan tulisan baru. */
export async function beritaInsert(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await assertManage(knex, ctx);
    const mode = beritaTrim(params.mode) === 'terbit' ? 'terbit' : 'draf';
    const body = readBody(params, mode);
    await assertKategori(knex, tenantId, body.kategoriId);
    const labeled = await labelAudiens(knex, tenantId, body.audiens);
    const beritaId = randomUUID();
    const slug = await pickSlug(knex, tenantId, slugifyBerita(body.judul), null);
    await knex.transaction(async (trx) => {
        const nomor = await nextNomor(trx, tenantId);
        await trx('berita').insert({
            berita_id: beritaId,
            instansi_id: tenantId,
            berita_kategori_id: body.kategoriId,
            berita_nomor: nomor,
            berita_jenis: body.jenis,
            berita_judul: body.judul,
            berita_slug: slug,
            berita_ringkasan: body.ringkasan || null,
            berita_isi: body.isiHtml,
            berita_status: mode,
            berita_sematkan: body.sematkan,
            berita_terbit_pada: mode === 'terbit' ? trx.fn.now() : null,
            berita_tayang_mulai: body.mulai,
            berita_tayang_selesai: body.selesai,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: trx.fn.now(),
            updated_at: trx.fn.now(),
        });
        await replaceAudiens(trx, tenantId, beritaId, labeled);
        await writeAudit(trx, {
            tenantId,
            entity: 'berita',
            id: beritaId,
            action: mode === 'terbit' ? 'terbit' : 'buat',
            after: { judul: body.judul, status: mode },
            userId: ctx.userId,
        });
    });
    return { result: { berita_id: beritaId }, message: mode === 'terbit' ? 'Berita diterbitkan.' : 'Draf berita disimpan.' };
}

/** Ubah tulisan yang sudah ada. */
export async function beritaUpdate(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await assertManage(knex, ctx);
    const beritaId = beritaUuid(params.berita_id);
    if (beritaId === null) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const current = await knex('berita').where({ instansi_id: tenantId, berita_id: beritaId }).first('berita_id', 'berita_status', 'berita_judul');
    if (!current) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const mode = beritaTrim(params.mode) === 'terbit' ? 'terbit' : 'draf';
    const body = readBody(params, mode);
    await assertKategori(knex, tenantId, body.kategoriId);
    const labeled = await labelAudiens(knex, tenantId, body.audiens);
    const slug = await pickSlug(knex, tenantId, slugifyBerita(body.judul), beritaId);
    await knex.transaction(async (trx) => {
        const patch: Record<string, unknown> = {
            berita_kategori_id: body.kategoriId,
            berita_jenis: body.jenis,
            berita_judul: body.judul,
            berita_slug: slug,
            berita_ringkasan: body.ringkasan || null,
            berita_isi: body.isiHtml,
            berita_status: mode,
            berita_sematkan: body.sematkan,
            berita_tayang_mulai: body.mulai,
            berita_tayang_selesai: body.selesai,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        };
        if (body.hapusSampul) {
            patch.berita_sampul = null;
        }
        if (mode === 'terbit') {
            patch.berita_terbit_pada = trx.fn.now();
        }
        await trx('berita').where({ instansi_id: tenantId, berita_id: beritaId }).update(patch);
        await replaceAudiens(trx, tenantId, beritaId, labeled);
        await writeAudit(trx, {
            tenantId,
            entity: 'berita',
            id: beritaId,
            action: mode === 'terbit' ? 'terbit' : 'ubah',
            before: { judul: (current as { berita_judul?: string }).berita_judul, status: (current as { berita_status?: string }).berita_status },
            after: { judul: body.judul, status: mode },
            userId: ctx.userId,
        });
    });
    return { result: { berita_id: beritaId }, message: mode === 'terbit' ? 'Berita diterbitkan.' : 'Draf berita disimpan.' };
}

/** Hapus tulisan beserta sasarannya. */
export async function beritaDelete(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await assertManage(knex, ctx);
    const beritaId = beritaUuid(params.berita_id);
    if (beritaId === null) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const current = await knex('berita').where({ instansi_id: tenantId, berita_id: beritaId }).first('berita_judul');
    if (!current) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    await knex.transaction(async (trx) => {
        await trx('berita').where({ instansi_id: tenantId, berita_id: beritaId }).delete();
        await writeAudit(trx, {
            tenantId,
            entity: 'berita',
            id: beritaId,
            action: 'hapus',
            before: { judul: (current as { berita_judul?: string }).berita_judul },
            userId: ctx.userId,
        });
    });
    return { result: { ok: true }, message: 'Berita dihapus.' };
}

/** Ubah status menjadi terbit atau arsip tanpa membuka seluruh form. */
async function setStatus(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>, status: 'terbit' | 'arsip') {
    const tenantId = await assertManage(knex, ctx);
    const beritaId = beritaUuid(params.berita_id);
    if (beritaId === null) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const row = await knex('berita').where({ instansi_id: tenantId, berita_id: beritaId }).first('berita_id', 'berita_isi', 'berita_status');
    if (!row) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    if (status === 'terbit') {
        if (richTextPlain((row as { berita_isi?: string }).berita_isi) === '') {
            throw errValidate(BERITA_MSG.ISI);
        }
        const audiens = (await loadAudiensMap(knex, tenantId, [beritaId])).get(beritaId) ?? [];
        if (audiens.length === 0) {
            throw errValidate(BERITA_MSG.AUDIENS);
        }
    }
    await knex.transaction(async (trx) => {
        const patch: Record<string, unknown> = {
            berita_status: status,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        };
        if (status === 'terbit') {
            patch.berita_terbit_pada = trx.fn.now();
            patch.berita_tayang_mulai = trx.raw('COALESCE(berita_tayang_mulai, NOW())');
        }
        await trx('berita').where({ instansi_id: tenantId, berita_id: beritaId }).update(patch);
        await writeAudit(trx, {
            tenantId,
            entity: 'berita',
            id: beritaId,
            action: status,
            before: { status: (row as { berita_status?: string }).berita_status },
            after: { status },
            userId: ctx.userId,
        });
    });
    return { result: { berita_id: beritaId }, message: status === 'terbit' ? 'Berita diterbitkan.' : 'Berita diarsipkan.' };
}

/** Terbitkan dari halaman baca. */
export async function beritaTerbitkan(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    return setStatus(knex, ctx, params, 'terbit');
}

/** Arsipkan dari halaman baca. */
export async function beritaArsip(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    return setStatus(knex, ctx, params, 'arsip');
}

/** Unggah sampul setelah tulisan punya identitas. */
export async function beritaSampulUpload(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await assertManage(knex, ctx);
    const beritaId = beritaUuid(params.berita_id);
    if (beritaId === null) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const row = await knex('berita').where({ instansi_id: tenantId, berita_id: beritaId }).first('berita_id');
    if (!row) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    const checked = validateBeritaCover(params.file_name, params.file);
    const url = await saveBeritaCover(beritaId, checked.ext, params.file as Buffer);
    await knex('berita').where({ instansi_id: tenantId, berita_id: beritaId }).update({
        berita_sampul: url,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    return { result: { berita_id: beritaId, berita_sampul: url }, message: 'Sampul disimpan.' };
}

/** Pilihan form: kategori, unit, kategori vendor, dan pengadaan. */
export async function beritaPicklist(knex: Knex, ctx: BeritaCtx) {
    const tenantId = await assertManage(knex, ctx);
    const kategori = (await knex('berita_kategori')
        .where({ instansi_id: tenantId, berita_kategori_aktif: 1 })
        .orderBy('berita_kategori_kode', 'asc')
        .select('berita_kategori_id', 'parent_id', 'berita_kategori_kode', 'berita_kategori_nama')) as Record<string, unknown>[];
    const unit = (await knex.schema.hasTable('organisasi'))
        ? await knex('organisasi')
            .where({ instansi_id: tenantId, active: 1 })
            .orderBy('organisasi_kode', 'asc')
            .select('organisasi_id', 'parent_id', 'organisasi_kode', 'organisasi_nama')
        : [];
    const kategoriVendor = new Set<string>();
    if (await knex.schema.hasTable('vendor')) {
        const vendors = (await knex('vendor').where({ instansi_id: tenantId }).whereNotNull('vendor_kategori').select('vendor_kategori')) as {
            vendor_kategori?: unknown;
        }[];
        for (const vendor of vendors) {
            if (!Array.isArray(vendor.vendor_kategori)) continue;
            for (const item of vendor.vendor_kategori) {
                const text = beritaTrim(item);
                if (text !== '') kategoriVendor.add(text);
            }
        }
    }
    const paket = (await knex.schema.hasTable('paket'))
        ? await knex('paket').where('instansi_id', tenantId)
            .whereNotIn('paket_status', ['draft', 'ditolak', 'dibatalkan'])
            .orderBy('updated_at', 'desc')
            .limit(150)
            .select('paket_id', 'paket_kode', 'paket_judul', 'paket_status')
        : [];
    return {
        kategori: kategori.map((row) => ({
            id: row.berita_kategori_id,
            parent_id: row.parent_id,
            kode: row.berita_kategori_kode,
            nama: row.berita_kategori_nama,
        })),
        unit,
        vendor_kategori: [...kategoriVendor].sort((a, b) => a.localeCompare(b, 'id')),
        paket,
    };
}

/** Daftar kategori beserta kode saran untuk tingkat berikutnya. */
export async function kategoriList(knex: Knex, ctx: BeritaCtx) {
    const tenantId = await assertManage(knex, ctx);
    const rows = (await knex('berita_kategori')
        .where({ instansi_id: tenantId })
        .orderBy('berita_kategori_kode', 'asc')
        .select(
            'berita_kategori_id',
            'parent_id',
            'berita_kategori_kode',
            'berita_kategori_nama',
            'berita_kategori_aktif',
        )) as Record<string, unknown>[];
    return rows.map((row) => ({
        berita_kategori_id: row.berita_kategori_id,
        parent_id: row.parent_id,
        berita_kategori_kode: row.berita_kategori_kode,
        berita_kategori_nama: row.berita_kategori_nama,
        berita_kategori_aktif: Number(row.berita_kategori_aktif) === 1,
        saran_kode: nextKategoriKode(
            String(row.berita_kategori_kode),
            rows.map((item) => String(item.berita_kategori_kode)),
        ),
    }));
}

/** Simpan kategori baru atau ubah yang sudah ada. */
export async function kategoriSave(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await assertManage(knex, ctx);
    const nama = beritaTrim(params.berita_kategori_nama).slice(0, 200);
    if (nama === '') {
        throw errValidate(BERITA_MSG.KAT_NAMA);
    }
    const parentId = beritaUuid(params.parent_id);
    let parentKode: string | null = null;
    if (parentId !== null) {
        const parent = await knex('berita_kategori')
            .where({ instansi_id: tenantId, berita_kategori_id: parentId })
            .first('berita_kategori_kode');
        if (!parent) {
            throw errValidate(BERITA_MSG.KAT_NOT_FOUND);
        }
        parentKode = String((parent as { berita_kategori_kode: string }).berita_kategori_kode);
    }
    const existing = (await knex('berita_kategori').where({ instansi_id: tenantId }).select('berita_kategori_kode')) as {
        berita_kategori_kode: string;
    }[];
    const kodeInput = beritaTrim(params.berita_kategori_kode);
    const kode = validateKategoriKode(
        kodeInput === '' ? nextKategoriKode(parentKode, existing.map((row) => row.berita_kategori_kode)) : kodeInput,
        parentKode,
    );
    const aktif = params.berita_kategori_aktif === false || params.berita_kategori_aktif === 0 ? 0 : 1;
    const id = beritaUuid(params.berita_kategori_id);
    const clash = knex('berita_kategori').where({ instansi_id: tenantId, berita_kategori_kode: kode });
    if (id !== null) {
        void clash.whereNot('berita_kategori_id', id);
    }
    if (await clash.first('berita_kategori_id')) {
        throw errValidate('Kode kategori sudah dipakai.');
    }
    if (id !== null && id === parentId) {
        throw errValidate(BERITA_MSG.KODE_ANAK);
    }
    if (id === null) {
        const beritaKategoriId = randomUUID();
        await knex('berita_kategori').insert({
            berita_kategori_id: beritaKategoriId,
            instansi_id: tenantId,
            parent_id: parentId,
            berita_kategori_kode: kode,
            berita_kategori_nama: nama,
            berita_kategori_aktif: aktif,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        });
        return { result: { berita_kategori_id: beritaKategoriId }, message: 'Kategori disimpan.' };
    }
    const current = await knex('berita_kategori').where({ instansi_id: tenantId, berita_kategori_id: id }).first('berita_kategori_id');
    if (!current) {
        throw errValidate(BERITA_MSG.KAT_NOT_FOUND);
    }
    await knex('berita_kategori').where({ instansi_id: tenantId, berita_kategori_id: id }).update({
        parent_id: parentId,
        berita_kategori_kode: kode,
        berita_kategori_nama: nama,
        berita_kategori_aktif: aktif,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    return { result: { berita_kategori_id: id }, message: 'Kategori disimpan.' };
}

/** Hapus kategori yang tidak punya anak dan tidak dipakai tulisan. */
export async function kategoriDelete(knex: Knex, ctx: BeritaCtx, params: Record<string, unknown>) {
    const tenantId = await assertManage(knex, ctx);
    const id = beritaUuid(params.berita_kategori_id);
    if (id === null) {
        throw errValidate(BERITA_MSG.KAT_NOT_FOUND);
    }
    const child = await knex('berita_kategori').where({ instansi_id: tenantId, parent_id: id }).first('berita_kategori_id');
    const used = await knex('berita').where({ instansi_id: tenantId, berita_kategori_id: id }).first('berita_id');
    if (child || used) {
        throw errValidate(BERITA_MSG.KAT_PAKAI);
    }
    const n = await knex('berita_kategori').where({ instansi_id: tenantId, berita_kategori_id: id }).delete();
    if (n === 0) {
        throw errValidate(BERITA_MSG.KAT_NOT_FOUND);
    }
    return { result: { ok: true }, message: 'Kategori dihapus.' };
}

/** Meta singkat agar action data_list pada form/detail tetap sah. */
export function beritaMeta() {
    return { siap: true };
}
