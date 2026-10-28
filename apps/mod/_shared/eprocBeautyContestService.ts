import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    AANWIJZING_METODE,
    PRESENSI_STATUS,
    isHadirStatus,
    needText,
    optText,
    parseWaktu,
    pickEnum,
    requireAlasanFor,
    validateJadwal,
} from './eprocAanwijzingHelpers.js';
import {
    assertVendorActive,
    assertTahapOngoing,
    auditSafe as audit,
    isVendorActor,
    notifyVendorUser,
    ownVendorId,
    requireUuid,
    resolveActorVendor,
    tenantOf,
    TAHAP_MSG,
    urlInVendorFolder,
    type TahapCtx as AanwijzingCtx,
} from './eprocTahapContext.js';
import {
    BC_BERKAS_JENIS,
    BC_MSG,
    SESI_STATUS,
    assertBolehDibatalkan,
    assertSesiBisaDiubah,
    foldStatusCounts,
    formatBcNomor,
    isSesiAktif,
    nextSesiStatus,
    normalizeBcAkses,
    parseSkor,
    resolveSesiSort,
} from './eprocBeautyContestHelpers.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

/** Status paket yang mengizinkan penjadwalan sesi. */
const PAKET_AKTIF = ['published', 'berjalan', 'evaluasi'];

/** Notifikasi non-kritis ke penyedia; tautan membuka modul beauty-contest. */
async function notifyVendor(knex: Knex, vendorId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    await notifyVendorUser(knex, { vendorId, moduleId: 'stage-beauty-contest', entityType: 'beauty_contest', entityId, judul, pesan });
}

/** Context dispatcher modul (sama dengan aanwijzing). */
export type BcCtx = AanwijzingCtx;

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['beauty_contest_sesi', 'beauty_contest', 'beauty_contest_berkas', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(BC_MSG.NOT_AVAILABLE);
        }
    }
    // Skema per penyedia (skrip 256): tanpa kolom ini sesi tidak bisa dikaitkan ke penyedia.
    if (!(await knex.schema.hasColumn('beauty_contest_sesi', 'vendor_id'))) {
        throw errValidate(BC_MSG.NOT_AVAILABLE);
    }
}

/** Baris tahap beauty contest + header paket. */
type TahapBc = { paket_id: string; paket_tahap_id: string; paket_tahap_status: string; tahun_anggaran: number | null; paket_status: string };

/** Tahap beauty contest milik tenant (galat bila bukan). */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string): Promise<TahapBc> {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'beauty_contest' })
        .first('pt.paket_id', 'pt.paket_tahap_id', 'pt.paket_tahap_status', 'p.tahun_anggaran', 'p.paket_status')) as TahapBc | undefined;
    if (!row) {
        throw errValidate(BC_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Sesi milik tenant (galat bila tidak ditemukan). */
async function loadSesi(knex: Knex, tenantId: string, sesiId: string): Promise<Record<string, unknown>> {
    const s = (await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: sesiId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!s) {
        throw errValidate(BC_MSG.SESI_NOT_FOUND);
    }
    return s;
}

/** Penyedia (aktor penyedia) hanya boleh menyentuh sesi miliknya; staf bebas. */
async function assertSesiAkses(knex: Knex, ctx: BcCtx, sesi: Record<string, unknown>): Promise<void> {
    if (!(await isVendorActor(knex, ctx.userId))) {
        return;
    }
    const own = await ownVendorId(knex, ctx.userId);
    if (!own || String(sesi.vendor_id ?? '') !== own) {
        throw errValidate(BC_MSG.OWN_ONLY);
    }
}

/** Penyedia peserta paket: diundang ∪ paket_vendor (id string). */
async function pesertaPaketIds(knex: Knex, tenantId: string, paketId: string): Promise<Set<string>> {
    const res = await knex.raw(
        `SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
         UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?`,
        [paketId, tenantId, paketId, tenantId],
    );
    return new Set(((res.rows ?? []) as { vendor_id: string }[]).map((r) => String(r.vendor_id)));
}

/** Daftar tahap beauty contest → baris sesi (satu baris per penyedia) + kartu ringkasan (mengikuti filter kecuali status). */
export async function sesiList(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params, 10);
    const keyword = String(params.keyword ?? '').trim();
    const tahun = Number(params.tahun) || null;
    const status = String(params.status ?? '').trim().toLowerCase();
    const paketId = String(params.paket_id ?? '').trim();
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    if (vendorActor && !ownId) {
        throw errValidate(BC_MSG.OWN_ONLY);
    }

    /** Dasar query: sesi + tahap + paket + penyedia + kehadiran/skor sesi. */
    const base = () => {
        let q = knex('beauty_contest_sesi as s')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 's.paket_tahap_id')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .leftJoin('vendor as v', 'v.vendor_id', 's.vendor_id')
            .leftJoin('beauty_contest as b', 'b.beauty_contest_sesi_id', 's.beauty_contest_sesi_id')
            .where({ 's.tenant_id': tenantId });
        q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 's.sesi_nomor', 'v.vendor_nama']);
        if (tahun) q = q.andWhere('p.tahun_anggaran', tahun);
        if (paketId) q = q.andWhere('pt.paket_id', paketId);
        // Penyedia: hanya sesi miliknya.
        if (vendorActor) q = q.andWhere('s.vendor_id', ownId as string);
        return q;
    };

    let filtered = base();
    if ((SESI_STATUS as readonly string[]).includes(status)) filtered = filtered.andWhere('s.sesi_status', status);

    const total = Number(((await filtered.clone().count({ c: '*' }).first()) as { c?: string | number })?.c ?? 0);
    const sort = resolveSesiSort(params.sort_field, params.sort_order);
    let rowsQ = filtered
        .clone()
        .select(
            'pt.paket_tahap_id',
            'pt.paket_id',
            'pt.paket_tahap_status',
            'p.paket_kode',
            'p.paket_judul',
            'p.paket_status',
            'p.tahun_anggaran',
            's.beauty_contest_sesi_id',
            's.vendor_id',
            'v.vendor_nama',
            's.sesi_nomor',
            's.sesi_mulai',
            's.sesi_selesai',
            's.sesi_metode',
            's.sesi_lokasi',
            's.sesi_status',
            'b.beauty_contest_id',
            'b.beauty_contest_presensi_status as presensi_status',
            'b.beauty_contest_presensi_keterangan as presensi_keterangan',
            'b.beauty_contest_presensi_bukti_url as presensi_bukti_url',
            // Penyedia tidak melihat skor.
            vendorActor ? knex.raw('NULL::numeric AS skor') : knex.raw('b.beauty_contest_skor AS skor'),
        );
    rowsQ = sort ? rowsQ.orderBy(sort.column, sort.dir) : rowsQ.orderBy('s.created_at', 'desc');
    const rows = await rowsQ.limit(limit).offset(offset);

    const counts = (await base().groupBy('s.sesi_status').select('s.sesi_status as status').count({ c: '*' })) as { status: string | null; c: string }[];
    const hadirTotal = Number(((await base().where('b.beauty_contest_presensi_status', 'hadir').count({ c: '*' }).first()) as { c?: string | number })?.c ?? 0);
    const tahunRows = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.tenant_id': tenantId, 't.tahap_kode': 'beauty_contest' })
        .whereNotNull('p.tahun_anggaran')
        .distinct('p.tahun_anggaran')
        .orderBy('p.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: { status_counts: foldStatusCounts(counts), total_hadir: hadirTotal, tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)), peran: vendorActor ? 'penyedia' : 'panitia' },
    };
}

/** Sesi terpilih satu tahap: aktif (terbaru) → selesai terbaru → null (dibatalkan tidak dipilih otomatis). */
async function pilihSesiTahap(knex: Knex, tenantId: string, paketTahapId: string, vendorId: string | null): Promise<Record<string, unknown> | null> {
    let q = knex('beauty_contest_sesi').where({ paket_tahap_id: paketTahapId, tenant_id: tenantId }).whereNot('sesi_status', 'dibatalkan');
    if (vendorId) q = q.andWhere('vendor_id', vendorId);
    const rows = (await q.orderBy('created_at', 'desc')) as Record<string, unknown>[];
    return rows.find((r) => isSesiAktif(r.sesi_status)) ?? rows[0] ?? null;
}

/**
 * Detail sesi: parameter `beauty_contest_sesi_id` (satu sesi) atau `paket_tahap_id` (sesi terpilih tahap).
 * Mengembalikan jadwal, penyedia, kehadiran + skor (`peserta`, satu baris per sesi tahap bila tanpa id), dan berkas.
 */
export async function sesiGet(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;

    const sesiParam = String(params.beauty_contest_sesi_id ?? '').trim();
    let sesi: Record<string, unknown> | null = null;
    let tahap: TahapBc;
    if (sesiParam) {
        sesi = await loadSesi(knex, tenantId, requireUuid(sesiParam, BC_MSG.REQUIRED_FIELD));
        await assertSesiAkses(knex, ctx, sesi);
        tahap = await loadTahap(knex, tenantId, String(sesi.paket_tahap_id));
    } else {
        tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, BC_MSG.REQUIRED_FIELD));
        // Own-data: penyedia hanya boleh membuka tahap paket yang ia ikuti (undangan/apply).
        if (vendorActor) {
            const ikut = ownId ? await knex('tender_undangan').where({ paket_id: tahap.paket_id, vendor_id: ownId, tenant_id: tenantId }).first('vendor_id') : undefined;
            if (!ikut) {
                throw errValidate(TAHAP_MSG.BUKAN_PESERTA);
            }
        }
        sesi = await pilihSesiTahap(knex, tenantId, tahap.paket_tahap_id, ownId);
    }
    const paket = (await knex('paket').where({ paket_id: tahap.paket_id }).first('paket_kode', 'paket_judul', 'paket_status', 'tahun_anggaran')) as Record<string, unknown>;
    const dasar = { paket, paket_id: tahap.paket_id, paket_tahap_id: tahap.paket_tahap_id, tahap_status: tahap.paket_tahap_status };
    if (!sesi) {
        return { sesi: null, ...dasar, peserta: [], kehadiran: null, berkas: [] };
    }

    // Satu baris per sesi (non-batal) bila dibuka per tahap; satu baris saja bila dibuka per sesi.
    let pq = knex('beauty_contest_sesi as s')
        .join('vendor as v', 'v.vendor_id', 's.vendor_id')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 'v.vendor_id')
        .leftJoin('beauty_contest as b', 'b.beauty_contest_sesi_id', 's.beauty_contest_sesi_id')
        .where('s.tenant_id', tenantId)
        .select(
            's.beauty_contest_sesi_id',
            's.sesi_status',
            'v.vendor_id',
            'v.vendor_nama',
            'vd.vendor_nib',
            'v.vendor_alamat',
            'b.beauty_contest_id',
            'b.beauty_contest_jadwal as jadwal',
            'b.beauty_contest_skor as skor',
            'b.beauty_contest_catatan as catatan',
            'b.beauty_contest_presensi_status as status',
            'b.beauty_contest_presensi_waktu as waktu',
            'b.beauty_contest_presensi_keterangan as keterangan',
            'b.beauty_contest_presensi_bukti_url as bukti_url',
            'b.beauty_contest_presensi_alasan as alasan',
            'b.beauty_contest_diverifikasi_pada as diverifikasi_pada',
        )
        .orderBy('v.vendor_nama', 'asc');
    pq = sesiParam
        ? pq.andWhere('s.beauty_contest_sesi_id', String(sesi.beauty_contest_sesi_id))
        : pq.andWhere('s.paket_tahap_id', tahap.paket_tahap_id).whereNot('s.sesi_status', 'dibatalkan');
    if (vendorActor && ownId) pq = pq.andWhere('s.vendor_id', ownId);
    let peserta = (await pq) as Record<string, unknown>[];
    // Penyedia tidak melihat skor/catatan penilaian.
    if (vendorActor) peserta = peserta.map((r) => ({ ...r, skor: null, catatan: null }));
    const kehadiran = peserta.find((r) => String(r.beauty_contest_sesi_id) === String(sesi.beauty_contest_sesi_id)) ?? null;

    const vendor = (await knex('vendor').where({ vendor_id: sesi.vendor_id }).first('vendor_id', 'vendor_nama')) as Record<string, unknown> | undefined;
    const berkas = await knex('beauty_contest_berkas')
        .where({ beauty_contest_sesi_id: sesi.beauty_contest_sesi_id, tenant_id: tenantId })
        .orderBy('created_at', 'desc')
        .select('beauty_contest_berkas_id', 'berkas_jenis', 'berkas_nama', 'berkas_url', 'created_at');
    return { sesi: { ...sesi, vendor_nama: vendor?.vendor_nama ?? null }, ...dasar, peserta, kehadiran, berkas };
}

/** Isian jadwal sesi yang sudah divalidasi. */
function nilaiSesi(params: Record<string, unknown>) {
    const mulai = parseWaktu(params.sesi_mulai);
    const selesai = parseWaktu(params.sesi_selesai);
    validateJadwal(mulai, selesai);
    const metode = pickEnum(params.sesi_metode, AANWIJZING_METODE, 'offline', 'Metode tidak dikenal.');
    const akses = normalizeBcAkses(metode, { lokasi: params.sesi_lokasi, link: params.sesi_link, map_url: params.sesi_map_url });
    return {
        sesi_keterangan: optText(params.sesi_keterangan),
        sesi_mulai: mulai,
        sesi_selesai: selesai,
        sesi_metode: metode,
        sesi_lokasi: akses.lokasi,
        sesi_link: akses.link,
        sesi_map_url: akses.map_url,
        sesi_pic: optText(params.sesi_pic, 150),
        sesi_pic_wa: optText(params.sesi_pic_wa, 40),
        sesi_catatan: optText(params.sesi_catatan),
    };
}

/**
 * Buat sesi baru untuk satu penyedia, atau ubah sesi aktif (`beauty_contest_sesi_id`).
 * Penyedia wajib peserta paket dan belum punya sesi aktif di tahap ini; nomor BC otomatis saat dibuat.
 */
export async function sesiUpsert(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const sesiParam = String(params.beauty_contest_sesi_id ?? '').trim();

    if (sesiParam) {
        const existing = await loadSesi(knex, tenantId, requireUuid(sesiParam, BC_MSG.REQUIRED_FIELD));
        // Hanya sesi aktif yang boleh diubah (riwayat tetap utuh).
        if (!isSesiAktif(existing.sesi_status)) {
            throw errValidate(String(existing.sesi_status) === 'dibatalkan' ? BC_MSG.DIBATALKAN : BC_MSG.SELESAI);
        }
        const values = nilaiSesi(params);
        const id = String(existing.beauty_contest_sesi_id);
        await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: id }).update({ ...values, updated_by: ctx.userId, updated_at: knex.fn.now() });
        await audit(knex, ctx, tenantId, 'beauty_contest_sesi', id, 'update', existing, values);
        return { result: { ok: true, beauty_contest_sesi_id: id }, message: 'Sesi beauty contest diperbarui.' };
    }

    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, BC_MSG.REQUIRED_FIELD));
    if (!PAKET_AKTIF.includes(tahap.paket_status) || ['closed', 'skipped'].includes(tahap.paket_tahap_status)) {
        throw errValidate(BC_MSG.TAHAP_BUKAN_BERJALAN);
    }
    const vendorId = requireUuid(params.vendor_id, BC_MSG.VENDOR_REQUIRED);
    await assertVendorActive(knex, tenantId, vendorId);
    if (!(await pesertaPaketIds(knex, tenantId, tahap.paket_id)).has(vendorId)) {
        throw errValidate(BC_MSG.VENDOR_BUKAN_PESERTA);
    }
    const values = nilaiSesi(params);
    const aktif = await knex('beauty_contest_sesi')
        .where({ paket_tahap_id: tahap.paket_tahap_id, vendor_id: vendorId, tenant_id: tenantId })
        .whereIn('sesi_status', ['dijadwalkan', 'berlangsung'])
        .first('beauty_contest_sesi_id');
    if (aktif) {
        throw errValidate(BC_MSG.VENDOR_SESI_AKTIF);
    }
    const id = randomUUID();
    await knex.transaction(async (trx) => {
        // Urut nomor per tenant+tahun, dikunci agar tidak bentrok saat dibuat bersamaan.
        const tahun = Number(tahap.tahun_anggaran) || new Date().getFullYear();
        await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`bc:${tenantId}:${String(tahun)}`]);
        const row = (await trx('beauty_contest_sesi').where({ tenant_id: tenantId }).whereRaw('sesi_nomor LIKE ?', [`BC-${String(tahun)}-%`]).count({ c: '*' }).first()) as { c?: string | number };
        await trx('beauty_contest_sesi').insert({
            beauty_contest_sesi_id: id,
            tenant_id: tenantId,
            paket_tahap_id: tahap.paket_tahap_id,
            vendor_id: vendorId,
            sesi_nomor: formatBcNomor(tahun, Number(row?.c ?? 0) + 1),
            sesi_status: 'dijadwalkan',
            ...values,
            created_by: ctx.userId,
            updated_by: ctx.userId,
        });
    });
    await audit(knex, ctx, tenantId, 'beauty_contest_sesi', id, 'insert', null, { ...values, vendor_id: vendorId });
    await notifyVendor(knex, vendorId, 'Jadwal beauty contest', 'Anda dijadwalkan mengikuti beauty contest. Periksa jadwal dan konfirmasi kehadiran.', id);
    return { result: { ok: true, beauty_contest_sesi_id: id }, message: 'Sesi beauty contest dijadwalkan.' };
}

/** Batalkan sesi yang masih dijadwalkan: jadi riwayat, penyedia boleh dibuatkan sesi baru. */
export async function sesiBatal(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const alasan = needText(params.alasan ?? params.dibatalkan_alasan, BC_MSG.BATAL_ALASAN);
    const sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
    assertBolehDibatalkan(sesi.sesi_status);
    const id = String(sesi.beauty_contest_sesi_id);
    const now = knex.fn.now();
    const patch = { sesi_status: 'dibatalkan', dibatalkan_pada: now, dibatalkan_oleh: ctx.userId, dibatalkan_alasan: alasan, updated_by: ctx.userId, updated_at: now };
    await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: id }).update(patch);
    await audit(knex, ctx, tenantId, 'beauty_contest_sesi', id, 'batal', sesi, patch);
    if (sesi.vendor_id) {
        await notifyVendor(knex, String(sesi.vendor_id), 'Beauty contest dibatalkan', `Sesi beauty contest dibatalkan — ${alasan}`, id);
    }
    return { result: { ok: true, beauty_contest_sesi_id: id, status: 'dibatalkan' }, message: 'Sesi dibatalkan. Anda dapat membuat sesi baru untuk penyedia ini; riwayat tetap tersimpan.' };
}

/** Mulai (dijadwalkan → berlangsung) atau selesaikan (berlangsung → selesai) sesi dari ruang kerja. */
export async function sesiTransisi(knex: Knex, ctx: BcCtx, params: Record<string, unknown>, aksi: 'mulai' | 'selesai') {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
    const baru = nextSesiStatus(sesi.sesi_status, aksi);
    // Sesi hanya boleh dimulai saat tahap berjalan; menyelesaikan tidak bergantung status tahap.
    if (aksi === 'mulai') {
        const tahap = await loadTahap(knex, tenantId, String(sesi.paket_tahap_id));
        assertTahapOngoing(tahap.paket_tahap_status);
    }
    const id = String(sesi.beauty_contest_sesi_id);
    const now = knex.fn.now();
    const patch = {
        sesi_status: baru,
        ...(aksi === 'mulai' ? { sesi_dimulai_pada: now } : { sesi_diselesaikan_pada: now }),
        updated_by: ctx.userId,
        updated_at: now,
    };
    await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: id }).update(patch);
    await audit(knex, ctx, tenantId, 'beauty_contest_sesi', id, aksi, { status: sesi.sesi_status }, { status: baru });
    return { result: { ok: true, beauty_contest_sesi_id: id, status: baru }, message: aksi === 'mulai' ? 'Sesi dimulai.' : 'Sesi diselesaikan.' };
}

/** Baris BC (kehadiran + skor) milik sesi; dibuat bila belum ada. */
async function ensurePesertaRow(knex: Knex, ctx: BcCtx, tenantId: string, sesi: Record<string, unknown>): Promise<string> {
    const found = (await knex('beauty_contest').where({ beauty_contest_sesi_id: sesi.beauty_contest_sesi_id }).first('beauty_contest_id')) as { beauty_contest_id: string } | undefined;
    if (found) {
        return found.beauty_contest_id;
    }
    const id = randomUUID();
    await knex('beauty_contest').insert({
        beauty_contest_id: id,
        tenant_id: tenantId,
        paket_tahap_id: sesi.paket_tahap_id,
        beauty_contest_sesi_id: sesi.beauty_contest_sesi_id,
        vendor_id: sesi.vendor_id,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    return id;
}

/** Sesi + baris BC dari parameter `beauty_contest_id` atau `beauty_contest_sesi_id` (baris dibuat bila perlu). */
async function resolveBaris(knex: Knex, ctx: BcCtx, tenantId: string, params: Record<string, unknown>): Promise<{ id: string; sesi: Record<string, unknown>; row: Record<string, unknown> }> {
    let id = String(params.beauty_contest_id ?? '').trim();
    let sesi: Record<string, unknown> | undefined;
    if (id === '') {
        sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
        id = await ensurePesertaRow(knex, ctx, tenantId, sesi);
    }
    const row = (await knex('beauty_contest').where({ beauty_contest_id: id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(BC_MSG.PESERTA_NOT_FOUND);
    }
    if (!sesi) {
        // Baris lama tanpa sesi (data warisan) → hanya validasi dasar.
        sesi = row.beauty_contest_sesi_id ? await loadSesi(knex, tenantId, String(row.beauty_contest_sesi_id)) : { sesi_status: 'berlangsung', vendor_id: row.vendor_id };
    }
    return { id, sesi, row };
}

/** Kirim kehadiran (penyedia: miliknya; staf: atas nama penyedia sesi) dengan keterangan + bukti; menunggu verifikasi. */
export async function presensiSet(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
    assertSesiBisaDiubah(sesi.sesi_status);
    // Penyedia hanya untuk sesinya sendiri; staf mengisi atas nama penyedia sesi.
    const vendorId = await resolveActorVendor(knex, ctx, sesi.vendor_id);
    if (vendorId !== String(sesi.vendor_id)) {
        throw errValidate(BC_MSG.OWN_ONLY);
    }
    await assertVendorActive(knex, tenantId, vendorId);
    const buktiUrl = optText(params.bukti_url, 1000);
    // Penyedia hanya boleh melampirkan berkas dari folder penyimpanannya sendiri.
    if (buktiUrl !== null && (await isVendorActor(knex, ctx.userId)) && !urlInVendorFolder(buktiUrl, vendorId)) {
        throw errValidate(BC_MSG.BERKAS_INVALID);
    }
    const id = await ensurePesertaRow(knex, ctx, tenantId, sesi);
    await knex('beauty_contest').where({ beauty_contest_id: id }).update({
        beauty_contest_presensi_status: 'menunggu',
        beauty_contest_presensi_waktu: knex.fn.now(),
        beauty_contest_presensi_keterangan: optText(params.keterangan),
        beauty_contest_presensi_bukti_url: buktiUrl,
        beauty_contest_presensi_alasan: null,
        beauty_contest_diverifikasi_oleh: null,
        beauty_contest_diverifikasi_pada: null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    return { result: { ok: true, beauty_contest_id: id }, message: 'Kehadiran terkirim, menunggu verifikasi.' };
}

/** Panitia memverifikasi kehadiran: hadir / tidak hadir / ditolak (+ alasan); baris dibuat bila penyedia belum mengirim. */
export async function presensiVerifikasi(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const status = pickEnum(params.status, PRESENSI_STATUS.filter((s) => s !== 'menunggu'), 'hadir', BC_MSG.STATUS_INVALID);
    const alasan = String(params.alasan ?? '').trim();
    requireAlasanFor(status, alasan);
    const { id, sesi, row } = await resolveBaris(knex, ctx, tenantId, params);
    assertSesiBisaDiubah(sesi.sesi_status);
    await knex('beauty_contest').where({ beauty_contest_id: id }).update({
        beauty_contest_presensi_status: status,
        beauty_contest_presensi_waktu: row.beauty_contest_presensi_waktu ?? knex.fn.now(),
        beauty_contest_presensi_alasan: alasan === '' ? null : alasan,
        beauty_contest_diverifikasi_oleh: ctx.userId,
        beauty_contest_diverifikasi_pada: knex.fn.now(),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'beauty_contest', id, 'verifikasi', { status: row.beauty_contest_presensi_status }, { status, alasan, hadir: isHadirStatus(status) });
    await notifyVendor(knex, String(row.vendor_id), 'Verifikasi kehadiran beauty contest', `Kehadiran Anda: ${status.replace('_', ' ')}${alasan ? ` — ${alasan}` : ''}`, id);
    return { result: { ok: true, beauty_contest_id: id, status }, message: 'Verifikasi kehadiran disimpan.' };
}

/** Panitia mengisi skor penyedia (opsional, ≥ 0) dan catatan/slot presentasi; baris dibuat bila belum ada. */
export async function skorSet(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const { id, sesi, row } = await resolveBaris(knex, ctx, tenantId, params);
    // Sesi dibatalkan tidak dinilai; sesi selesai masih boleh dikoreksi nilainya sebelum tahap ditutup.
    if (String(sesi.sesi_status) === 'dibatalkan') {
        throw errValidate(BC_MSG.DIBATALKAN);
    }
    const skor = parseSkor(params.skor);
    const jadwal = parseWaktu(params.jadwal);
    await knex('beauty_contest').where({ beauty_contest_id: id }).update({
        beauty_contest_skor: skor,
        beauty_contest_jadwal: jadwal,
        beauty_contest_catatan: optText(params.catatan),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'beauty_contest', id, 'skor', { skor: row.beauty_contest_skor }, { skor });
    return { result: { ok: true, beauty_contest_id: id }, message: 'Penilaian disimpan.' };
}

/** Penyedia boleh mengunggah/menghapus bahan paparan hanya pada sesi E-Beauty Contest yang masih aktif. */
function bolehPaparan(sesi: Record<string, unknown>, jenis: unknown): boolean {
    return String(jenis ?? '') === 'paparan' && String(sesi.sesi_metode ?? '') === 'hybrid' && isSesiAktif(sesi.sesi_status);
}

/** Unggah berkas: `untuk=bukti` hanya mengembalikan URL (bukti presensi); selain itu disimpan sebagai berkas sesi. */
export async function berkasUpload(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    // Penyedia: hanya bukti kehadiran, atau bahan paparan bila sesinya E-Beauty Contest yang masih aktif; folder penyedia sendiri.
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    const untukBukti = String(params.untuk ?? '') === 'bukti';
    if (vendorActor) {
        const milikSendiri = !!ownId && ownId === String(sesi.vendor_id);
        if (!milikSendiri || (!untukBukti && !bolehPaparan(sesi, params.jenis))) {
            throw errValidate(BC_MSG.OWN_ONLY);
        }
    }
    const url = await saveVendorFile(ownId ?? `beautycontest_${String(sesi.beauty_contest_sesi_id)}`, info.purpose, info.ext, params.file as Buffer);
    const nama = String(params.file_name ?? '').trim() || 'Berkas';
    if (String(params.untuk ?? '') === 'bukti') {
        return { result: { ok: true, url, nama }, message: 'Berkas diunggah.' };
    }
    const id = randomUUID();
    await knex('beauty_contest_berkas').insert({
        beauty_contest_berkas_id: id,
        tenant_id: tenantId,
        beauty_contest_sesi_id: sesi.beauty_contest_sesi_id,
        berkas_jenis: pickEnum(params.jenis, BC_BERKAS_JENIS, 'berita_acara', 'Jenis berkas tidak dikenal.'),
        berkas_nama: optText(params.nama, 255) ?? nama,
        berkas_url: url,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    });
    return { result: { ok: true, beauty_contest_berkas_id: id, url }, message: 'Berkas ditambahkan.' };
}

/** Hapus berkas sesi. */
export async function berkasDelete(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const id = requireUuid(params.beauty_contest_berkas_id, BC_MSG.REQUIRED_FIELD);
    // Penyedia hanya boleh menghapus bahan paparan miliknya pada sesi E-Beauty Contest yang masih aktif.
    if (await isVendorActor(knex, ctx.userId)) {
        const berkas = (await knex('beauty_contest_berkas').where({ beauty_contest_berkas_id: id, tenant_id: tenantId }).first('beauty_contest_sesi_id', 'berkas_jenis')) as Record<string, unknown> | undefined;
        if (!berkas) throw errValidate(BC_MSG.BERKAS_NOT_FOUND);
        const sesi = await loadSesi(knex, tenantId, String(berkas.beauty_contest_sesi_id));
        const ownId = await ownVendorId(knex, ctx.userId);
        if (!ownId || ownId !== String(sesi.vendor_id) || !bolehPaparan(sesi, berkas.berkas_jenis)) {
            throw errValidate(BC_MSG.OWN_ONLY);
        }
    }
    const n = await knex('beauty_contest_berkas').where({ beauty_contest_berkas_id: id, tenant_id: tenantId }).del();
    if (!n) {
        throw errValidate(BC_MSG.BERKAS_NOT_FOUND);
    }
    return { result: { ok: true }, message: 'Berkas dihapus.' };
}

/** Pintu masuk modul: tidak ada data selain izin akses. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/**
 * Konteks form setup: header paket + tahap, penyedia yang boleh dijadwalkan (peserta tanpa sesi aktif),
 * tim pengadaan (PIC), dan sesi yang sedang diubah (bila `beauty_contest_sesi_id`).
 */
export async function setupGet(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const sesiParam = String(params.beauty_contest_sesi_id ?? '').trim();
    const sesi = sesiParam ? await loadSesi(knex, tenantId, requireUuid(sesiParam, BC_MSG.REQUIRED_FIELD)) : null;
    const tahap = await loadTahap(knex, tenantId, requireUuid(sesi ? sesi.paket_tahap_id : params.paket_tahap_id, BC_MSG.REQUIRED_FIELD));
    const paket = (await knex('paket').where({ paket_id: tahap.paket_id }).first('paket_id', 'paket_kode', 'paket_judul', 'paket_status', 'metode_id')) as Record<string, unknown>;

    // Peserta paket + status sesi aktif: penyedia yang sudah punya sesi aktif tidak ditawarkan lagi.
    const res = await knex.raw(
        `SELECT v.vendor_id, v.vendor_nama
           FROM vendor v
          WHERE v.tenant_id = ? AND v.vendor_status = 'active' AND v.vendor_id IN (
                SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?)
            AND NOT EXISTS (
                SELECT 1 FROM beauty_contest_sesi s
                 WHERE s.paket_tahap_id = ? AND s.vendor_id = v.vendor_id AND s.sesi_status IN ('dijadwalkan', 'berlangsung'))
          ORDER BY v.vendor_nama ASC`,
        [tenantId, tahap.paket_id, tenantId, tahap.paket_id, tenantId, tahap.paket_tahap_id],
    );
    const vendorOptions = ((res.rows ?? []) as { vendor_id: string; vendor_nama: string }[]).map((r) => ({ vendor_id: String(r.vendor_id), nama: String(r.vendor_nama ?? '') }));

    const timRows = (await knex('paket_tim as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
        .where({ 't.paket_id': tahap.paket_id, 't.peran': 'pengadaan' })
        .orderBy('u.nama', 'asc')
        .select('t.user_id', 'u.nama', 'u.username')) as Record<string, unknown>[];

    const bahan = sesi
        ? await knex('beauty_contest_berkas')
              .where({ beauty_contest_sesi_id: sesi.beauty_contest_sesi_id, tenant_id: tenantId })
              .whereIn('berkas_jenis', ['lampiran', 'materi'])
              .orderBy('created_at', 'asc')
              .select('beauty_contest_berkas_id', 'berkas_nama as nama', 'berkas_url as url', 'created_at')
        : [];
    const vendor = sesi ? ((await knex('vendor').where({ vendor_id: sesi.vendor_id }).first('vendor_id', 'vendor_nama')) as Record<string, unknown> | undefined) : undefined;

    return {
        paket: { paket_id: String(paket.paket_id), paket_kode: paket.paket_kode ?? null, paket_judul: paket.paket_judul ?? null, paket_status: paket.paket_status ?? null },
        tahap: { paket_tahap_id: tahap.paket_tahap_id, status: tahap.paket_tahap_status },
        sesi: sesi
            ? {
                  ada: true,
                  beauty_contest_sesi_id: String(sesi.beauty_contest_sesi_id),
                  nomor: sesi.sesi_nomor ?? null,
                  vendor_id: sesi.vendor_id ? String(sesi.vendor_id) : null,
                  vendor_nama: vendor?.vendor_nama ?? null,
                  keterangan: sesi.sesi_keterangan ?? null,
                  mulai: sesi.sesi_mulai ?? null,
                  selesai: sesi.sesi_selesai ?? null,
                  metode: sesi.sesi_metode ? String(sesi.sesi_metode) : 'offline',
                  lokasi: sesi.sesi_lokasi ?? null,
                  link: sesi.sesi_link ?? null,
                  map_url: sesi.sesi_map_url ?? null,
                  pic: sesi.sesi_pic ?? null,
                  pic_wa: sesi.sesi_pic_wa ?? null,
                  status: String(sesi.sesi_status),
                  catatan: sesi.sesi_catatan ?? null,
              }
            : { ada: false },
        vendor_options: vendorOptions,
        tim_pengadaan: timRows.map((r) => ({ user_id: String(r.user_id), nama: String(r.nama || r.username || r.user_id) })),
        bahan,
    };
}
