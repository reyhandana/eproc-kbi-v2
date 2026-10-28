import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    LELANG_MSG,
    canBukaLelang,
    canKonfigurasiLelang,
    canTutupLelang,
    computeMinNextBid,
    extendSelesaiAktual,
    foldLelangCounts,
    isBidBelowMinimum,
    optHarga,
    parseLelangFilter,
    parseWaktuLelang,
    requireHarga,
    requireLelangFormat,
    requirePenurunanTipe,
    requireVisibilitas,
    resolveLelangSort,
    shapeLeaderboard,
    shouldExtendAuction,
    sudahBerakhir,
    validateJadwalLelang,
    type LelangBidRow,
} from './eprocLelangHelpers.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import {
    auditSafe as audit,
    isVendorActor,
    ownVendorId,
    requireUuid,
    tenantOf,
    TAHAP_MSG,
    type TahapCtx,
} from './eprocTahapContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher modul reverse-auction (subset FwDispatchCtx). */
export type LelangCtx = TahapCtx;

/** Pintu masuk modul: tidak ada data selain izin akses. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['lelang', 'lelang_bid', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(LELANG_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: LelangCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(LELANG_MSG.OWN_ONLY);
    }
}

/** vendor_id penyedia pemanggil (galat bila akun belum terhubung ke penyedia). */
async function requireOwnVendor(knex: Knex, ctx: LelangCtx): Promise<string> {
    const own = await ownVendorId(knex, ctx.userId);
    if (!own) {
        throw errValidate(LELANG_MSG.OWN_ONLY);
    }
    return own;
}

/** Penyedia wajib terdaftar pada paket (undangan/apply) untuk membuka tahap. */
async function assertIkut(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<void> {
    const ikut = await knex('tender_undangan').where({ paket_id: paketId, vendor_id: vendorId, tenant_id: tenantId }).first('vendor_id');
    if (!ikut) {
        throw errValidate(TAHAP_MSG.BUKAN_PESERTA);
    }
}

/** Tahap reverse_auction milik tenant beserta ringkas paket. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'reverse_auction' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'pt.paket_tahap_status', 'p.paket_judul', 'p.paket_kode', 'p.paket_status', 'p.tahun_anggaran')) as
        | { paket_tahap_id: string; paket_id: string; paket_tahap_status: string; paket_judul: string; paket_kode: string; paket_status: string; tahun_anggaran: number | null }
        | undefined;
    if (!row) {
        throw errValidate(LELANG_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Ringkas paket untuk header detail. */
function paketOf(t: { paket_id: string; paket_judul: string; paket_kode: string; paket_status: string }) {
    return { paket_id: t.paket_id, paket_judul: t.paket_judul ?? '', paket_kode: t.paket_kode ?? '', paket_status: t.paket_status ?? '' };
}

/** Konfigurasi lelang satu tahap (null bila belum dibuat). */
async function fetchLelang(knex: Knex, tenantId: string, paketTahapId: string): Promise<Record<string, unknown> | null> {
    return ((await knex('lelang').where({ tenant_id: tenantId, paket_tahap_id: paketTahapId }).first()) as Record<string, unknown> | undefined) ?? null;
}

/** Penyedia lolos evaluasi bila ada hasil evaluasi paket dan ia termasuk; bila belum ada hasil sama sekali, diizinkan. */
async function isEligible(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<boolean> {
    if (!(await knex.schema.hasTable('evaluasi_hasil'))) {
        return true;
    }
    const jumlah = (await knex('evaluasi_hasil').where({ tenant_id: tenantId, paket_id: paketId }).count({ c: '*' }).first()) as { c?: string | number } | undefined;
    if (Number(jumlah?.c ?? 0) === 0) {
        return true;
    }
    return (await knex('evaluasi_hasil').where({ tenant_id: tenantId, paket_id: paketId, vendor_id: vendorId }).first('vendor_id')) !== undefined;
}

/** Tutup lelang berjalan yang waktunya sudah habis (dipanggil saat dibaca / saat bid). */
async function tutupJikaBerakhir(knex: Knex, lelang: Record<string, unknown>): Promise<void> {
    if (sudahBerakhir(lelang.lelang_status, lelang.lelang_selesai_aktual)) {
        await knex('lelang').where({ lelang_id: lelang.lelang_id }).update({ lelang_status: 'closed', updated_at: knex.fn.now() });
        lelang.lelang_status = 'closed';
    }
}

/**
 * Daftar lelang per paket (baris = satu tahap reverse_auction).
 * Staf melihat semua paket diumumkan; penyedia hanya paket yang diikuti dan sudah dikonfigurasi (tanpa harga reserve dan jumlah bid pesaing).
 */
export async function lelangList(knex: Knex, ctx: LelangCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params, 20);
    const keyword = String(params.keyword ?? '').trim();
    const status = parseLelangFilter(params.status);
    const tahun = Number(params.tahun) || 0;
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await requireOwnVendor(knex, ctx) : null;

    /** Query dasar tanpa filter status (dipakai daftar + ringkasan). */
    const base = () => {
        let q = knex('paket_tahap as pt')
            .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .leftJoin('lelang as l', 'l.paket_tahap_id', 'pt.paket_tahap_id')
            .where('pt.tenant_id', tenantId)
            .where('t.tahap_kode', 'reverse_auction')
            .whereNotIn('p.paket_status', ['draft', 'dibatalkan']);
        if (tahun > 0) q = q.where('p.tahun_anggaran', tahun);
        if (vendorActor) {
            q = q.whereNotNull('l.lelang_id').whereIn('p.paket_id', knex('tender_undangan').where({ vendor_id: ownId, tenant_id: tenantId }).select('paket_id'));
        }
        return applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode']);
    };
    const withStatus = <T extends Knex.QueryBuilder>(q: T): T => (status === '' ? q : status === 'belum' ? (q.whereNull('l.lelang_id') as T) : (q.where('l.lelang_status', status) as T));

    const totalRow = (await withStatus(base()).count({ c: '*' }).first()) as { c?: string | number } | undefined;
    const total = Number(totalRow?.c ?? 0);
    const sort = resolveLelangSort(params.sort_field, params.sort_order);
    let q = withStatus(base()).select(
        'pt.paket_tahap_id',
        'pt.paket_tahap_status',
        'p.paket_id',
        'p.paket_kode',
        'p.paket_judul',
        'p.paket_status',
        'p.tahun_anggaran',
        'l.lelang_id',
        'l.lelang_status',
        'l.lelang_format',
        'l.lelang_harga_pembuka',
        'l.lelang_mulai',
        'l.lelang_selesai_aktual',
        knex.raw('(SELECT COUNT(*)::int FROM lelang_bid b WHERE b.lelang_id = l.lelang_id) AS jumlah_bid'),
        knex.raw('(SELECT COUNT(DISTINCT b.vendor_id)::int FROM lelang_bid b WHERE b.lelang_id = l.lelang_id) AS jumlah_penawar'),
        knex.raw('(SELECT MIN(b.lelang_bid_harga) FROM lelang_bid b WHERE b.lelang_id = l.lelang_id) AS harga_terendah'),
        knex.raw('(SELECT MIN(b.lelang_bid_rank)::int FROM lelang_bid b WHERE b.lelang_id = l.lelang_id AND b.vendor_id = ?::uuid) AS saya_rank', [ownId]),
    );
    q = sort ? q.orderBy(sort.column, sort.dir) : q.orderByRaw('l.lelang_mulai DESC NULLS LAST, p.created_at DESC');
    const rawRows = (await q.limit(limit).offset(offset)) as Record<string, unknown>[];
    // Penyedia: jumlah bid dan harga terendah pesaing tidak dikirim (visibilitas mengikuti leaderboard di detail).
    const rows = vendorActor ? rawRows.map((r) => ({ ...r, jumlah_bid: 0, jumlah_penawar: 0, harga_terendah: null })) : rawRows;

    const grouped = (await base().select(knex.raw("COALESCE(l.lelang_status, 'belum') AS st"), knex.raw('COUNT(*)::int AS c')).groupByRaw("COALESCE(l.lelang_status, 'belum')")) as { st: string; c: number }[];
    const tahunRows = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where('pt.tenant_id', tenantId)
        .where('t.tahap_kode', 'reverse_auction')
        .whereNotNull('p.tahun_anggaran')
        .distinct('p.tahun_anggaran')
        .orderBy('p.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];
    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: foldLelangCounts(grouped.map((g) => ({ status: g.st === 'belum' ? null : g.st, c: g.c }))),
            tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)),
            peran: vendorActor ? 'penyedia' : 'panitia',
        },
    };
}

/**
 * Detail lelang satu paket-tahap: konfigurasi + leaderboard menurut visibilitas.
 * Dipanggil berkala (polling) oleh UI. Harga reserve tidak dikirim ke penyedia.
 */
export async function lelangGet(knex: Knex, ctx: LelangCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, LELANG_MSG.REQUIRED_FIELD));
    const paket = paketOf(tahap);
    const vendorView = await isVendorActor(knex, ctx.userId);
    const own = vendorView ? await requireOwnVendor(knex, ctx) : null;
    if (own) {
        await assertIkut(knex, tenantId, tahap.paket_id, own);
    }
    const lelang = await fetchLelang(knex, tenantId, tahap.paket_tahap_id);
    const now = new Date();
    if (!lelang) {
        return { peran: vendorView ? 'penyedia' : 'panitia', paket, tahap_status: tahap.paket_tahap_status, lelang: null, view: null, server_now: now.toISOString(), bisa_konfigurasi: !vendorView };
    }
    await tutupJikaBerakhir(knex, lelang);

    const semuaBid = (await knex('lelang_bid as b')
        .leftJoin('vendor as v', 'v.vendor_id', 'b.vendor_id')
        .where({ 'b.lelang_id': lelang.lelang_id })
        .orderBy('b.lelang_bid_harga', 'asc')
        .orderBy('b.lelang_bid_waktu', 'asc')
        .select('b.vendor_id', 'b.lelang_bid_harga', 'b.lelang_bid_rank', 'b.lelang_bid_waktu', 'v.vendor_nama')) as LelangBidRow[];
    // Leaderboard: satu baris per penyedia (bid terendahnya) dengan peringkat berurutan; riwayat bid lain tidak ditampilkan.
    const sudahAda = new Set<string>();
    const bids = semuaBid
        .filter((b) => (sudahAda.has(String(b.vendor_id)) ? false : (sudahAda.add(String(b.vendor_id)), true)))
        .map((b, i) => ({ ...b, lelang_bid_rank: i + 1 }));
    const view = shapeLeaderboard({
        bids: bids.map((b) => ({ ...b, lelang_bid_harga: Number(b.lelang_bid_harga), vendor_nama: vendorView ? undefined : b.vendor_nama })),
        mode: String(lelang.lelang_mode_visibilitas) as 'harga_penuh' | 'rank_saja' | 'anonim',
        isVendor: vendorView,
        ownVendorId: own,
        hargaPembuka: Number(lelang.lelang_harga_pembuka),
        hargaReserve: lelang.lelang_harga_reserve === null || lelang.lelang_harga_reserve === undefined ? null : Number(lelang.lelang_harga_reserve),
    });
    // Penyedia: tandai baris miliknya (urutan baris view sama dengan urutan bid) tanpa membuka identitas lain.
    if (vendorView && Array.isArray(view.bids)) {
        view.bids = (view.bids as Record<string, unknown>[]).map((b, i) => ({ ...b, milik_saya: bids[i]?.vendor_id === own }));
    }
    const publik = { ...lelang };
    if (vendorView) {
        delete publik.lelang_harga_reserve;
    }
    const eligible = own ? await isEligible(knex, tenantId, tahap.paket_id, own) : null;
    const berjalan = String(lelang.lelang_status) === 'ongoing';
    // Batas bid berikutnya (penyedia diberi tahu agar bid sah; berasal dari harga terendah sesungguhnya, bukan dari tampilan yang disamarkan).
    const terendahAsli = bids[0] ? Number(bids[0].lelang_bid_harga) : Number(lelang.lelang_harga_pembuka);
    const batasBid = computeMinNextBid(terendahAsli, String(lelang.lelang_penurunan_tipe) as 'nominal' | 'persentase', Number(lelang.lelang_penurunan_minimal));
    // Batas bid mengungkap harga terendah pesaing: hanya dikirim pada mode harga_penuh (server tetap memvalidasi saat bid).
    const batasTampil = String(lelang.lelang_mode_visibilitas) === 'harga_penuh';
    return {
        peran: vendorView ? 'penyedia' : 'panitia',
        paket,
        tahap_status: tahap.paket_tahap_status,
        lelang: publik,
        view,
        server_now: now.toISOString(),
        bisa_konfigurasi: !vendorView && canKonfigurasiLelang(lelang.lelang_status),
        bisa_buka: !vendorView && canBukaLelang(lelang.lelang_status),
        bisa_tutup: !vendorView && canTutupLelang(lelang.lelang_status),
        eligible,
        bisa_bid: vendorView ? berjalan && eligible === true : false,
        batas_bid: vendorView && batasTampil ? Math.max(0, Math.round(batasBid * 100) / 100) : null,
    };
}

/** Buat/ubah konfigurasi lelang (hanya baris baru atau yang masih terjadwal). */
export async function lelangKonfigurasi(knex: Knex, ctx: LelangCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, LELANG_MSG.REQUIRED_FIELD));
    const existing = await fetchLelang(knex, tenantId, tahap.paket_tahap_id);
    if (existing && !canKonfigurasiLelang(existing.lelang_status)) {
        throw errValidate(LELANG_MSG.NOT_SCHEDULED);
    }
    const hargaPembuka = requireHarga(params.lelang_harga_pembuka);
    const reserve = optHarga(params.lelang_harga_reserve);
    const penurunanTipe = requirePenurunanTipe(params.lelang_penurunan_tipe);
    const penurunanMinimal = requireHarga(params.lelang_penurunan_minimal, LELANG_MSG.PENURUNAN_MINIMAL);
    if (penurunanMinimal <= 0) {
        throw errValidate(LELANG_MSG.PENURUNAN_MINIMAL);
    }
    const mulai = parseWaktuLelang(params.lelang_mulai);
    const selesai = parseWaktuLelang(params.lelang_selesai_terjadwal);
    validateJadwalLelang(mulai, selesai);
    const patch = {
        lelang_format: requireLelangFormat(params.lelang_format),
        lelang_harga_pembuka: hargaPembuka,
        lelang_harga_reserve: reserve,
        lelang_penurunan_tipe: penurunanTipe,
        lelang_penurunan_minimal: penurunanMinimal,
        lelang_mulai: mulai,
        lelang_selesai_terjadwal: selesai,
        lelang_selesai_aktual: selesai,
        lelang_perpanjangan_menit: Math.max(0, Math.floor(Number(params.lelang_perpanjangan_menit ?? 0)) || 0),
        lelang_mode_visibilitas: requireVisibilitas(params.lelang_mode_visibilitas),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    let lelangId: string;
    if (existing) {
        lelangId = String(existing.lelang_id);
        await knex('lelang').where({ lelang_id: lelangId }).update(patch);
    } else {
        lelangId = randomUUID();
        await knex('lelang').insert({ lelang_id: lelangId, tenant_id: tenantId, paket_tahap_id: tahap.paket_tahap_id, lelang_status: 'scheduled', created_by: ctx.userId, ...patch });
    }
    await audit(knex, ctx, tenantId, 'lelang', lelangId, existing ? 'update' : 'insert', existing, patch);
    return { result: { ok: true, lelang_id: lelangId }, message: existing ? 'Konfigurasi lelang diperbarui.' : 'Konfigurasi lelang disimpan.' };
}

/** Buka lelang: terjadwal → berjalan. */
export async function lelangBuka(knex: Knex, ctx: LelangCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, LELANG_MSG.REQUIRED_FIELD));
    const before = await fetchLelang(knex, tenantId, tahap.paket_tahap_id);
    if (!before) {
        throw errValidate(LELANG_MSG.NOT_FOUND);
    }
    if (!canBukaLelang(before.lelang_status)) {
        throw errValidate(LELANG_MSG.NOT_SCHEDULED);
    }
    await knex('lelang').where({ lelang_id: before.lelang_id }).update({ lelang_status: 'ongoing', updated_by: ctx.userId, updated_at: knex.fn.now() });
    await audit(knex, ctx, tenantId, 'lelang', String(before.lelang_id), 'buka', { lelang_status: before.lelang_status }, { lelang_status: 'ongoing' });
    return { result: { ok: true, lelang_id: before.lelang_id }, message: 'Lelang dibuka.' };
}

/** Tutup lelang (manual oleh panitia): terjadwal/berjalan → selesai. */
export async function lelangTutup(knex: Knex, ctx: LelangCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, LELANG_MSG.REQUIRED_FIELD));
    const before = await fetchLelang(knex, tenantId, tahap.paket_tahap_id);
    if (!before) {
        throw errValidate(LELANG_MSG.NOT_FOUND);
    }
    if (String(before.lelang_status) === 'closed') {
        return { result: { ok: true, lelang_id: before.lelang_id }, message: 'Lelang sudah ditutup.' };
    }
    await knex('lelang').where({ lelang_id: before.lelang_id }).update({ lelang_status: 'closed', updated_by: ctx.userId, updated_at: knex.fn.now() });
    await audit(knex, ctx, tenantId, 'lelang', String(before.lelang_id), 'tutup', { lelang_status: before.lelang_status }, { lelang_status: 'closed' });
    return { result: { ok: true, lelang_id: before.lelang_id }, message: 'Lelang ditutup.' };
}

/** Hitung ulang peringkat semua bid (harga terendah = peringkat 1). */
async function recomputeRanks(trx: Knex, lelangId: string): Promise<void> {
    const bids = (await trx('lelang_bid').where({ lelang_id: lelangId }).orderBy('lelang_bid_harga', 'asc').orderBy('lelang_bid_waktu', 'asc')) as { lelang_bid_id: string }[];
    let rank = 1;
    for (const bid of bids) {
        await trx('lelang_bid').where({ lelang_bid_id: bid.lelang_bid_id }).update({ lelang_bid_rank: rank });
        rank += 1;
    }
}

/** Penyedia mengirim bid (kunci baris lelang, validasi penurunan minimal di server, anti-sniping). */
export async function lelangBidSubmit(knex: Knex, ctx: LelangCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(LELANG_MSG.VENDOR_ONLY);
    }
    const tenantId = await tenantOf(knex, ctx, params);
    const own = await requireOwnVendor(knex, ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, LELANG_MSG.REQUIRED_FIELD));
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    if (!(await isEligible(knex, tenantId, tahap.paket_id, own))) {
        throw errValidate(LELANG_MSG.NOT_ELIGIBLE);
    }
    const harga = requireHarga(params.lelang_bid_harga, LELANG_MSG.BID_INVALID);

    const bidId = randomUUID();
    let terlambat = false;
    try {
        await knex.transaction(async (trx) => {
            const state = (await trx('lelang').where({ tenant_id: tenantId, paket_tahap_id: tahap.paket_tahap_id }).forUpdate().first()) as Record<string, unknown> | undefined;
            if (!state) {
                throw errValidate(LELANG_MSG.NOT_FOUND);
            }
            if (String(state.lelang_status) !== 'ongoing') {
                throw errValidate(LELANG_MSG.NOT_ONGOING);
            }
            const now = new Date();
            const selesai = state.lelang_selesai_aktual ? new Date(String(state.lelang_selesai_aktual)) : null;
            if (selesai && now.getTime() > selesai.getTime()) {
                // Waktu habis: tutup di transaksi ini lalu tandai agar galat dilempar SETELAH commit (penutupan tidak ikut rollback).
                await trx('lelang').where({ lelang_id: state.lelang_id }).update({ lelang_status: 'closed', updated_at: trx.fn.now() });
                terlambat = true;
                return;
            }
            const lowest = (await trx('lelang_bid').where({ lelang_id: state.lelang_id }).orderBy('lelang_bid_harga', 'asc').first()) as { lelang_bid_harga: number | string } | undefined;
            const batasAtas = lowest ? Number(lowest.lelang_bid_harga) : Number(state.lelang_harga_pembuka);
            const minNext = computeMinNextBid(batasAtas, String(state.lelang_penurunan_tipe) as 'nominal' | 'persentase', Number(state.lelang_penurunan_minimal));
            if (!isBidBelowMinimum(harga, minNext)) {
                throw errValidate(LELANG_MSG.BID_TOO_HIGH);
            }
            let memicu = false;
            if (selesai) {
                memicu = shouldExtendAuction(selesai, now, Number(state.lelang_perpanjangan_menit ?? 0));
                if (memicu) {
                    await trx('lelang').where({ lelang_id: state.lelang_id }).update({ lelang_selesai_aktual: extendSelesaiAktual(selesai, Number(state.lelang_perpanjangan_menit)), updated_at: trx.fn.now() });
                }
            }
            await trx('lelang_bid').insert({ lelang_bid_id: bidId, tenant_id: tenantId, lelang_id: state.lelang_id, vendor_id: own, lelang_bid_harga: harga, lelang_bid_waktu: now, lelang_bid_memicu_perpanjangan: memicu, created_by: ctx.userId });
            await recomputeRanks(trx, String(state.lelang_id));
        });
    } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === '23514') {
            throw errValidate(LELANG_MSG.CHECK_FAILED);
        }
        if (code === '23505') {
            throw errValidate(LELANG_MSG.UNIQUE_CONFLICT);
        }
        throw err;
    }
    if (terlambat) {
        throw errValidate(LELANG_MSG.ENDED);
    }
    await audit(knex, ctx, tenantId, 'lelang_bid', bidId, 'submit', null, { vendor_id: own, lelang_bid_harga: harga });
    return { result: { ok: true, lelang_bid_id: bidId }, message: 'Bid tercatat.' };
}
