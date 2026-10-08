import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { audit, isVendorActor, notifyVendor, tenantOf, type DispatchCtx as AanwijzingCtx } from '../common.js';
import { optText, pickEnum } from '../aanwijzing/helpers.js';
import { MD_TABLE } from '../../../_shared/eprocMdHelpers.js';
import { requireUuid } from '../../helpers.js';
import {
    DOKUMEN_STATUS,
    PEMERIKSAAN_STATUS,
    PNW_MSG,
    TAHAP_SPH_STATUS,
    bolehLengkap,
    cekSelisih,
    maskTersegel,
    parseHarga,
    parseRincian,
    parseTkdn,
    persenDariHps,
    requireAlasanDokumen,
    requireAlasanKeputusan,
    resolveSphSort,
    totalRincian,
} from './helpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../../../_shared/fwModuleHelpers.js';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (sama dengan aanwijzing). */
export type PnwCtx = AanwijzingCtx;

/** Ekspresi SQL status tahap SPH dari kolom penyedia_masuk & lengkap. */
const STATUS_EXPR = "CASE WHEN x.penyedia_masuk <= 0 THEN 'belum' WHEN x.lengkap >= x.penyedia_masuk THEN 'selesai' ELSE 'diperiksa' END";

/** CTE penawaran terbaru tiap penyedia pada seluruh ronde paket (bindings: paket_id, tenant_id). */
const LAST_CTE = `last AS (
    SELECT DISTINCT ON (s.vendor_id) s.*, r.bidding_ronde_label
      FROM bidding_submission s
      JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
      JOIN paket_tahap pt ON pt.paket_tahap_id = r.paket_tahap_id
     WHERE pt.paket_id = ? AND s.tenant_id = ?
     ORDER BY s.vendor_id, s.bidding_submission_dikirim_pada DESC NULLS LAST
)`;

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['penawaran_pemeriksaan', 'penawaran_rincian', 'bidding_submission', 'bidding_ronde', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PNW_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: PnwCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(PNW_MSG.STAFF_ONLY);
    }
}

/** Tahap penawaran_harga milik tenant beserta data paket (HPS/pagu). */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'penawaran_harga' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'p.paket_kode', 'p.paket_judul', 'p.paket_status', 'p.paket_hps', 'p.paket_pagu', 'p.tahun_anggaran')) as
        | { paket_tahap_id: string; paket_id: string; paket_kode: string | null; paket_judul: string; paket_status: string; paket_hps: string | null; paket_pagu: string | null; tahun_anggaran: number | null }
        | undefined;
    if (!row) {
        throw errValidate(PNW_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Penawaran terbaru satu penyedia pada paket (null bila belum mengirim). */
async function loadLastSubmission(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<Record<string, unknown> | null> {
    const res = await knex.raw(`WITH ${LAST_CTE} SELECT * FROM last WHERE vendor_id = ?`, [paketId, tenantId, vendorId]);
    return ((res.rows ?? [])[0] as Record<string, unknown> | undefined) ?? null;
}

/** Baris pemeriksaan satu penyedia (null bila belum ada). */
async function loadPemeriksaan(knex: Knex, paketTahapId: string, vendorId: string): Promise<Record<string, unknown> | null> {
    return ((await knex('penawaran_pemeriksaan').where({ paket_tahap_id: paketTahapId, vendor_id: vendorId }).first()) as Record<string, unknown> | undefined) ?? null;
}

/** Penawaran harus ada, sudah dibuka, dan keputusan belum "lengkap" (kecuali `allowLocked`). */
function assertEditable(sub: Record<string, unknown> | null, pem: Record<string, unknown> | null, allowLocked = false): Record<string, unknown> {
    if (!sub) {
        throw errValidate(PNW_MSG.NO_SUBMISSION);
    }
    if (sub.bidding_submission_disegel !== false) {
        throw errValidate(PNW_MSG.SEALED);
    }
    if (!allowLocked && pem && pem.pemeriksaan_status === 'lengkap') {
        throw errValidate(PNW_MSG.LOCKED);
    }
    return sub;
}

/** Konteks kerja satu penyedia: tahap, penawaran terbaru, pemeriksaan. */
async function workContext(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    const vendorId = requireUuid(params.vendor_id, PNW_MSG.REQUIRED_FIELD);
    const sub = await loadLastSubmission(knex, tenantId, tahap.paket_id, vendorId);
    const pem = await loadPemeriksaan(knex, tahap.paket_tahap_id, vendorId);
    return { tenantId, tahap, vendorId, sub, pem };
}

/** Daftar tahap pemasukan SPH lintas paket + kartu ringkasan (mengikuti filter kecuali status). */
export async function tahapList(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params, 10);
    const keyword = String(params.keyword ?? '').trim();
    const tahun = Number(params.tahun) || null;
    const status = String(params.status ?? '').trim().toLowerCase();
    const paketId = String(params.paket_id ?? '').trim();

    /** Subquery dasar: satu baris per tahap SPH dengan hitungan penyedia. */
    const inner = knex.raw(
        `(SELECT pt.paket_tahap_id, pt.paket_id, pt.paket_tahap_status, p.paket_kode, p.paket_judul, p.paket_status, p.tahun_anggaran, p.paket_hps,
                 (SELECT COUNT(DISTINCT s.vendor_id)::int FROM bidding_submission s
                    JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
                    JOIN paket_tahap t2 ON t2.paket_tahap_id = r.paket_tahap_id
                   WHERE t2.paket_id = pt.paket_id AND s.tenant_id = pt.tenant_id) AS penyedia_masuk,
                 (SELECT COUNT(*)::int FROM penawaran_pemeriksaan pp WHERE pp.paket_tahap_id = pt.paket_tahap_id AND pp.pemeriksaan_status = 'lengkap') AS lengkap,
                 (SELECT COUNT(*)::int FROM penawaran_pemeriksaan pp WHERE pp.paket_tahap_id = pt.paket_tahap_id AND pp.pemeriksaan_status IN ('revisi', 'tidak_lengkap')) AS perlu_revisi
            FROM paket_tahap pt
            JOIN ${MD_TABLE.tahap} t ON t.tahap_id = pt.tahap_id
            JOIN paket p ON p.paket_id = pt.paket_id
           WHERE pt.tenant_id = ? AND t.tahap_kode = 'penawaran_harga') AS x`,
        [tenantId],
    );
    /** Filter dasar (tanpa status) dipakai juga untuk ringkasan. */
    const base = () => {
        let q = knex.from(inner);
        q = applyKeywordIlike(q, keyword, ['x.paket_judul', 'x.paket_kode']);
        if (tahun) q = q.andWhere('x.tahun_anggaran', tahun);
        if (paketId) q = q.andWhere('x.paket_id', paketId);
        return q;
    };
    let filtered = base();
    if ((TAHAP_SPH_STATUS as readonly string[]).includes(status)) filtered = filtered.whereRaw(`${STATUS_EXPR} = ?`, [status]);

    const total = Number(((await filtered.clone().count({ c: '*' }).first()) as { c?: string | number })?.c ?? 0);
    const sort = resolveSphSort(params.sort_field, params.sort_order);
    let rowsQ = filtered.clone().select('x.*', knex.raw(`${STATUS_EXPR} AS status_sph`));
    rowsQ = sort ? rowsQ.orderBy(`x.${sort.column}`, sort.dir) : rowsQ.orderBy('x.paket_judul', 'asc');
    const rows = await rowsQ.limit(limit).offset(offset);

    const counts = (await base().select(knex.raw(`${STATUS_EXPR} AS status`)).count({ c: '*' }).groupByRaw(STATUS_EXPR)) as { status: string; c: string }[];
    const sums = (await base().sum({ masuk: 'x.penyedia_masuk', lengkap: 'x.lengkap', revisi: 'x.perlu_revisi' }).first()) as { masuk?: string; lengkap?: string; revisi?: string };
    const tahunRows = (await knex.from(inner).whereNotNull('x.tahun_anggaran').distinct('x.tahun_anggaran').orderBy('x.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];
    const statusCounts: Record<string, number> = { belum: 0, diperiksa: 0, selesai: 0 };
    for (const c of counts) statusCounts[c.status] = Number(c.c);

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            penyedia_masuk: Number(sums?.masuk ?? 0),
            lengkap: Number(sums?.lengkap ?? 0),
            perlu_revisi: Number(sums?.revisi ?? 0),
            tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)),
        },
    };
}

/** Detail tahap: paket, ronde, dan peserta + status pemeriksaan (harga disamarkan selama tersegel). */
export async function tahapGet(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    const ronde = (await knex('bidding_ronde as r')
        .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
        .where({ 'pt.paket_id': tahap.paket_id, 'r.tenant_id': tenantId })
        .orderBy('r.bidding_ronde_urutan', 'asc')
        .select(
            'r.bidding_ronde_id',
            'r.bidding_ronde_label as label',
            'r.bidding_ronde_status as status',
            'r.bidding_ronde_mulai as mulai',
            'r.bidding_ronde_selesai as selesai',
            knex.raw('(SELECT COUNT(*)::int FROM bidding_submission s WHERE s.bidding_ronde_id = r.bidding_ronde_id) AS jumlah_penawaran'),
            knex.raw('(SELECT COUNT(*)::int FROM bidding_submission s WHERE s.bidding_ronde_id = r.bidding_ronde_id AND s.bidding_submission_disegel = true) AS jumlah_tersegel'),
        )) as Record<string, unknown>[];
    const res = await knex.raw(
        `WITH ${LAST_CTE}
         SELECT v.vendor_id, v.vendor_nama, vd.vendor_nib, v.vendor_alamat,
                l.bidding_submission_id, l.bidding_submission_harga AS harga, l.bidding_submission_tkdn AS tkdn,
                l.bidding_submission_disegel AS disegel, l.bidding_submission_dikirim_pada AS dikirim_pada, l.bidding_ronde_label AS ronde_label,
                pp.pemeriksaan_status AS status, pp.pemeriksaan_alasan AS alasan,
                (SELECT COUNT(*)::int FROM bidding_submission_dokumen d WHERE d.bidding_submission_id = l.bidding_submission_id) AS dokumen_total,
                (SELECT COUNT(*)::int FROM bidding_submission_dokumen d WHERE d.bidding_submission_id = l.bidding_submission_id AND d.verifikasi_status = 'terverifikasi') AS dokumen_ok
           FROM vendor v
           LEFT JOIN vendor_detail vd ON vd.vendor_id = v.vendor_id
           LEFT JOIN last l ON l.vendor_id = v.vendor_id
           LEFT JOIN penawaran_pemeriksaan pp ON pp.vendor_id = v.vendor_id AND pp.paket_tahap_id = ?
          WHERE v.tenant_id = ? AND v.vendor_id IN (
                SELECT vendor_id FROM last
                UNION SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?)
          ORDER BY v.vendor_nama ASC`,
        [tahap.paket_id, tenantId, tahap.paket_tahap_id, tenantId, tahap.paket_id, tenantId, tahap.paket_id, tenantId],
    );
    const peserta = ((res.rows ?? []) as Record<string, unknown>[]).map((r) => {
        const sudahKirim = r.bidding_submission_id !== null;
        const withPersen = { ...r, sudah_kirim: sudahKirim, persen_hps: persenDariHps(r.harga, tahap.paket_hps) };
        return sudahKirim ? maskTersegel(withPersen, r.disegel !== false) : { ...withPersen, terbuka: false };
    });
    const bisaDibuka = ronde.some((r) => r.status === 'closed' && Number(r.jumlah_tersegel) > 0);
    return {
        tahap: { paket_tahap_id: tahap.paket_tahap_id, paket_id: tahap.paket_id },
        paket: { paket_kode: tahap.paket_kode, paket_judul: tahap.paket_judul, paket_status: tahap.paket_status, paket_hps: tahap.paket_hps, paket_pagu: tahap.paket_pagu, tahun_anggaran: tahap.tahun_anggaran },
        ronde,
        peserta,
        bisa_dibuka: bisaDibuka,
    };
}

/** Buka (unseal) semua penawaran pada ronde yang sudah ditutup. */
export async function submissionBuka(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    const closed = (await knex('bidding_ronde as r')
        .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
        .where({ 'pt.paket_id': tahap.paket_id, 'r.tenant_id': tenantId, 'r.bidding_ronde_status': 'closed' })
        .pluck('r.bidding_ronde_id')) as string[];
    if (closed.length === 0) {
        throw errValidate(PNW_MSG.NO_CLOSED_RONDE);
    }
    const n = await knex('bidding_submission')
        .whereIn('bidding_ronde_id', closed)
        .where({ tenant_id: tenantId, bidding_submission_disegel: true })
        .update({ bidding_submission_disegel: false, updated_by: ctx.userId, updated_at: knex.fn.now(), approved_by: ctx.userId });
    await audit(knex, ctx, tenantId, 'bidding_submission', tahap.paket_tahap_id, 'buka', null, { unsealed: n });
    return { result: { ok: true, unsealed: n }, message: n > 0 ? 'Penawaran dibuka.' : 'Tidak ada penawaran yang tersegel.' };
}

/** Detail pemeriksaan satu penyedia: identitas, dokumen + verifikasi, rincian harga sebelum/sesudah. */
export async function periksaGet(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    const { tenantId, tahap, vendorId, sub, pem } = await workContext(knex, ctx, params);
    const vendor = (await knex('vendor as v')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 'v.vendor_id')
        .where({ 'v.vendor_id': vendorId, 'v.tenant_id': tenantId })
        .first('v.vendor_nama', 'v.vendor_npwp', 'v.vendor_alamat', 'v.vendor_kategori', 'v.vendor_klasifikasi_usaha', 'v.vendor_email', 'v.vendor_telp', 'vd.vendor_nib', 'vd.vendor_kbli', 'vd.vendor_bidang_usaha', 'vd.vendor_wilayah_layanan')) as Record<string, unknown> | undefined;
    if (!vendor) {
        throw errValidate(PNW_MSG.NO_SUBMISSION);
    }
    const sebelum = (await knex('paket_item')
        .where({ paket_id: tahap.paket_id, tenant_id: tenantId })
        .orderBy('urutan', 'asc')
        .select('paket_item_id', 'nama', 'spesifikasi', 'qty', 'satuan', 'harga_satuan', 'subtotal')) as Record<string, unknown>[];
    const base = {
        tahap: { paket_tahap_id: tahap.paket_tahap_id, paket_id: tahap.paket_id },
        paket: { paket_judul: tahap.paket_judul, paket_hps: tahap.paket_hps, paket_pagu: tahap.paket_pagu },
        vendor,
        pemeriksaan: pem,
        sebelum,
        total_sebelum: totalRincian(sebelum as { subtotal: number }[]),
    };
    if (!sub) {
        return { ...base, penawaran: null, dokumen: [], sesudah: [], total_sesudah: 0, selisih: null };
    }
    const disegel = sub.bidding_submission_disegel !== false;
    const harga = sub.bidding_submission_harga === null ? null : Number(sub.bidding_submission_harga);
    const penawaran = maskTersegel(
        { bidding_submission_id: sub.bidding_submission_id, harga, tkdn: sub.bidding_submission_tkdn, persen_hps: persenDariHps(harga, tahap.paket_hps), dikirim_pada: sub.bidding_submission_dikirim_pada, ronde_label: sub.bidding_ronde_label },
        disegel,
    );
    const dokumenRows = (await knex('bidding_submission_dokumen')
        .where({ bidding_submission_id: sub.bidding_submission_id })
        .orderBy('created_at', 'asc')
        .select('bidding_submission_dokumen_id', 'bidding_submission_dokumen_jenis as jenis', 'bidding_submission_dokumen_url as url', 'verifikasi_status', 'verifikasi_alasan', 'verifikasi_pada')) as Record<string, unknown>[];
    const dokumen = dokumenRows.map((d) => (disegel ? { ...d, url: null } : d));
    const sesudah = disegel
        ? []
        : ((await knex('penawaran_rincian')
              .where({ bidding_submission_id: sub.bidding_submission_id })
              .orderBy('rincian_urutan', 'asc')
              .select('paket_item_id', 'rincian_nama as nama', 'rincian_spesifikasi as spesifikasi', 'rincian_wilayah as wilayah', 'rincian_qty as qty', 'rincian_satuan as satuan', 'rincian_harga_satuan as harga_satuan', 'rincian_subtotal as subtotal')) as Record<string, unknown>[]);
    const totalSesudah = totalRincian(sesudah as { subtotal: number }[]);
    return { ...base, penawaran, dokumen, sesudah, total_sesudah: totalSesudah, selisih: disegel ? null : cekSelisih(totalSesudah, harga).selisih };
}

/** Verifikasi satu dokumen penawaran: terverifikasi / ditolak (+ alasan) / menunggu (batal). */
export async function dokumenVerifikasi(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    const { tenantId, sub, pem } = await workContext(knex, ctx, params);
    assertEditable(sub, pem);
    const id = requireUuid(params.bidding_submission_dokumen_id, PNW_MSG.REQUIRED_FIELD);
    const status = pickEnum(params.status, DOKUMEN_STATUS, 'terverifikasi', PNW_MSG.STATUS_INVALID);
    const alasan = String(params.alasan ?? '').trim();
    requireAlasanDokumen(status, alasan);
    const doc = await knex('bidding_submission_dokumen').where({ bidding_submission_dokumen_id: id, bidding_submission_id: sub!.bidding_submission_id }).first('bidding_submission_dokumen_id');
    if (!doc) {
        throw errValidate(PNW_MSG.DOKUMEN_NOT_FOUND);
    }
    await knex('bidding_submission_dokumen').where({ bidding_submission_dokumen_id: id }).update({
        verifikasi_status: status,
        verifikasi_alasan: status === 'ditolak' ? alasan : null,
        verifikasi_oleh: status === 'menunggu' ? null : ctx.userId,
        verifikasi_pada: status === 'menunggu' ? null : knex.fn.now(),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'bidding_submission_dokumen', id, 'verifikasi', null, { status, alasan });
    return { result: { ok: true, status }, message: 'Verifikasi dokumen disimpan.' };
}

/** Ganti seluruh rincian harga penyedia (disalin dari SPH); subtotal dihitung server. */
export async function rincianSet(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    const { tenantId, sub, pem } = await workContext(knex, ctx, params);
    assertEditable(sub, pem);
    const rows = parseRincian(params.rincian);
    const subId = String(sub!.bidding_submission_id);
    await knex.transaction(async (trx) => {
        await trx('penawaran_rincian').where({ bidding_submission_id: subId }).del();
        if (rows.length > 0) {
            await trx('penawaran_rincian').insert(
                rows.map((r) => ({
                    penawaran_rincian_id: randomUUID(),
                    tenant_id: tenantId,
                    bidding_submission_id: subId,
                    paket_item_id: r.paket_item_id,
                    rincian_nama: r.nama,
                    rincian_spesifikasi: r.spesifikasi,
                    rincian_wilayah: r.wilayah,
                    rincian_qty: r.qty,
                    rincian_satuan: r.satuan,
                    rincian_harga_satuan: r.harga_satuan,
                    rincian_subtotal: r.subtotal,
                    rincian_urutan: r.urutan,
                    created_by: ctx.userId,
                })),
            );
        }
    });
    const total = totalRincian(rows);
    await audit(knex, ctx, tenantId, 'penawaran_rincian', subId, 'set', null, { baris: rows.length, total });
    return { result: { ok: true, total, selisih: cekSelisih(total, sub!.bidding_submission_harga === null ? null : Number(sub!.bidding_submission_harga)).selisih }, message: 'Rincian harga disimpan.' };
}

/** Koreksi harga & TKDN penyedia oleh panitia (tercatat di audit dengan nilai sebelumnya). */
export async function hargaKoreksi(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    const { tenantId, tahap, sub, pem } = await workContext(knex, ctx, params);
    assertEditable(sub, pem);
    const harga = parseHarga(params.harga);
    const tkdn = parseTkdn(params.tkdn);
    const subId = String(sub!.bidding_submission_id);
    await knex('bidding_submission').where({ bidding_submission_id: subId }).update({ bidding_submission_harga: harga, bidding_submission_tkdn: tkdn, updated_by: ctx.userId, updated_at: knex.fn.now() });
    await audit(knex, ctx, tenantId, 'bidding_submission', subId, 'koreksi_harga', { harga: sub!.bidding_submission_harga, tkdn: sub!.bidding_submission_tkdn }, { harga, tkdn });
    return { result: { ok: true, harga, tkdn, persen_hps: persenDariHps(harga, tahap.paket_hps) }, message: 'Harga penawaran disimpan.' };
}

/** Keputusan pemeriksaan: lengkap / revisi / tidak lengkap / menunggu (batalkan); penyedia diberi tahu. */
export async function periksaSet(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    const { tenantId, tahap, vendorId, sub, pem } = await workContext(knex, ctx, params);
    assertEditable(sub, pem, true);
    const status = pickEnum(params.status, PEMERIKSAAN_STATUS, 'lengkap', PNW_MSG.STATUS_INVALID);
    const alasan = String(params.alasan ?? '').trim();
    requireAlasanKeputusan(status, alasan);
    if (status === 'lengkap') {
        const docs = (await knex('bidding_submission_dokumen').where({ bidding_submission_id: sub!.bidding_submission_id }).pluck('verifikasi_status')) as string[];
        const cek = bolehLengkap(docs, sub!.bidding_submission_harga === null ? null : Number(sub!.bidding_submission_harga));
        if (!cek.ok) {
            throw errValidate(cek.alasan ?? PNW_MSG.DOKUMEN_BELUM);
        }
    }
    const values = {
        pemeriksaan_status: status,
        pemeriksaan_alasan: alasan === '' ? null : alasan,
        pemeriksaan_catatan: optText(params.catatan),
        diperiksa_oleh: status === 'menunggu' ? null : ctx.userId,
        diperiksa_pada: status === 'menunggu' ? null : knex.fn.now(),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (pem) {
        await knex('penawaran_pemeriksaan').where({ penawaran_pemeriksaan_id: pem.penawaran_pemeriksaan_id }).update(values);
    } else {
        await knex('penawaran_pemeriksaan').insert({ penawaran_pemeriksaan_id: randomUUID(), tenant_id: tenantId, paket_tahap_id: tahap.paket_tahap_id, vendor_id: vendorId, ...values, created_by: ctx.userId });
    }
    await audit(knex, ctx, tenantId, 'penawaran_pemeriksaan', tahap.paket_tahap_id, 'periksa', { status: pem?.pemeriksaan_status ?? null }, { vendor_id: vendorId, status, alasan });
    if (status !== 'menunggu') {
        const label = status === 'lengkap' ? 'dinyatakan lengkap' : status === 'revisi' ? 'perlu direvisi' : 'dinyatakan tidak lengkap';
        await notifyVendor(knex, vendorId, 'Pemeriksaan penawaran harga', `Penawaran Anda ${label}${alasan ? ` — ${alasan}` : ''}`, tahap.paket_tahap_id);
    }
    return { result: { ok: true, status }, message: 'Keputusan pemeriksaan disimpan.' };
}
