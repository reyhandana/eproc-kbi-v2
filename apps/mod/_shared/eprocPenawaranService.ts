import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    instansiOf,
    auditSafe as audit,
    isVendorActor,
    notifyPaketPic,
    notifyVendorUser,
    requireOwnVendorId,
    requireUuid,
    TAHAP_MSG,
    urlInVendorFolder,
    type TahapCtx as AanwijzingCtx,
} from './eprocTahapContext.js';
import { optText, pickEnum } from './eprocAanwijzingHelpers.js';
import { createPendingVersionFromBid } from './eprocVendorRequirementService.js';
import { evaluateTenderRequirements, type TenderEvidence, type TenderNeed } from './eprocVendorRequirementRules.js';
import { isWithinRoundWindow, parseBool, parseOptionalHarga, parseOptionalTkdn } from './eprocBiddingRules.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import {
    DOKUMEN_STATUS,
    PEMERIKSAAN_STATUS,
    PNW_MSG,
    SPH_DOKUMEN_JENIS,
    SPH_MSG,
    TAHAP_SPH_STATUS,
    bolehLengkap,
    cekSelisih,
    evaluasiPengiriman,
    maskTersegel,
    defaultKerahasiaanDariMetode,
    parseHarga,
    parseCsvRincian,
    parseKerahasiaan,
    parseRincian,
    parseSphStatus,
    parseTabelRincian,
    parseTkdn,
    persenDariHps,
    requireAlasanDokumen,
    requireAlasanKeputusan,
    resolveSphSort,
    totalRincian,
} from './eprocPenawaranHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import type { EprocCtx } from './eprocTenant.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

/** Context dispatcher modul (sama dengan modul tahap lain). */
export type PnwCtx = AanwijzingCtx;

/** Notifikasi non-kritis ke penyedia; tautan membuka modul Bidding. */
async function notifyVendor(knex: Knex, vendorId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    await notifyVendorUser(knex, { vendorId, moduleId: 'stage-bidding', entityType: 'penawaran', entityId, judul, pesan });
}

/** vendor_id penyedia pemanggil (galat bila akun belum terhubung ke penyedia). */
async function requireOwnVendor(knex: Knex, ctx: PnwCtx): Promise<string> {
    return requireOwnVendorId(knex, ctx.userId, SPH_MSG.OWN_ONLY);
}

/** Ekspresi SQL status tahap SPH dari kolom penyedia_masuk & lengkap. */
const STATUS_EXPR = "CASE WHEN x.penyedia_masuk <= 0 THEN 'belum' WHEN x.lengkap >= x.penyedia_masuk THEN 'selesai' ELSE 'diperiksa' END";

/** Status tahap SPH versi penyedia: hanya dari penawaran dan pemeriksaan miliknya sendiri (tanpa data pesaing). */
const STATUS_EXPR_SAYA = "CASE WHEN NOT x.saya_kirim THEN 'belum' WHEN x.saya_status = 'lengkap' THEN 'selesai' ELSE 'diperiksa' END";

/** CTE penawaran terbaru tiap penyedia pada seluruh ronde paket (bindings: paket_id, instansi_id). */
const LAST_CTE = `last AS (
    SELECT DISTINCT ON (s.vendor_id) s.*, r.bidding_ronde_label
      FROM bidding_submission s
      JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
      JOIN paket_tahap pt ON pt.paket_tahap_id = r.paket_tahap_id
     WHERE pt.paket_id = ? AND s.instansi_id = ?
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
        .where({ 'pt.paket_tahap_id': paketTahapId, 't.tahap_kode': 'penawaran_harga' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'pt.paket_tahap_status', 'p.paket_kode', 'p.paket_judul', 'p.paket_status', 'p.paket_hps', 'p.paket_pagu', 'p.tahun_anggaran')) as
        | { paket_tahap_id: string; paket_id: string; paket_tahap_status: string; paket_kode: string | null; paket_judul: string; paket_status: string; paket_hps: string | null; paket_pagu: string | null; tahun_anggaran: number | null }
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
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    const vendorId = requireUuid(params.vendor_id, PNW_MSG.REQUIRED_FIELD);
    const sub = await loadLastSubmission(knex, tenantId, tahap.paket_id, vendorId);
    const pem = await loadPemeriksaan(knex, tahap.paket_tahap_id, vendorId);
    return { tenantId, tahap, vendorId, sub, pem };
}

/** Daftar tahap pemasukan SPH lintas paket + kartu ringkasan (mengikuti filter kecuali status). */
export async function tahapList(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params, 10);
    const keyword = String(params.keyword ?? '').trim();
    const tahun = Number(params.tahun) || null;
    const status = parseSphStatus(params.status);
    const paketId = String(params.paket_id ?? '').trim();
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await requireOwnVendor(knex, ctx) : null;

    /** Subquery dasar: satu baris per tahap SPH dengan hitungan penyedia. */
    const inner = knex.raw(
        `(SELECT pt.paket_tahap_id, pt.paket_id, pt.paket_tahap_status, p.paket_kode, p.paket_judul, p.paket_status, p.tahun_anggaran, p.paket_hps,
                 (SELECT COUNT(DISTINCT s.vendor_id)::int FROM bidding_submission s
                    JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
                    JOIN paket_tahap t2 ON t2.paket_tahap_id = r.paket_tahap_id
                   WHERE t2.paket_id = pt.paket_id) AS penyedia_masuk,
                 (SELECT COUNT(*)::int FROM penawaran_pemeriksaan pp WHERE pp.paket_tahap_id = pt.paket_tahap_id AND pp.pemeriksaan_status = 'lengkap') AS lengkap,
                 (SELECT COUNT(*)::int FROM penawaran_pemeriksaan pp WHERE pp.paket_tahap_id = pt.paket_tahap_id AND pp.pemeriksaan_status IN ('revisi', 'tidak_lengkap')) AS perlu_revisi,
                 EXISTS (SELECT 1 FROM bidding_submission s JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
                          JOIN paket_tahap t3 ON t3.paket_tahap_id = r.paket_tahap_id
                         WHERE t3.paket_id = pt.paket_id AND s.vendor_id = ?::uuid) AS saya_kirim,
                 (SELECT pp.pemeriksaan_status FROM penawaran_pemeriksaan pp WHERE pp.paket_tahap_id = pt.paket_tahap_id AND pp.vendor_id = ?::uuid) AS saya_status
            FROM paket_tahap pt
            JOIN ${MD_TABLE.tahap} t ON t.tahap_id = pt.tahap_id
            JOIN paket p ON p.paket_id = pt.paket_id
           WHERE t.tahap_kode = 'penawaran_harga'
             AND p.instansi_id IN (SELECT instansi_id FROM instansi WHERE instansi_id = ?)) AS x`,
        [ownId, ownId, tenantId],
    );
    /** Filter dasar (tanpa status) dipakai juga untuk ringkasan. */
    const base = () => {
        let q = knex.from(inner);
        q = applyKeywordIlike(q, keyword, ['x.paket_judul', 'x.paket_kode']);
        if (tahun) q = q.andWhere('x.tahun_anggaran', tahun);
        if (paketId) q = q.andWhere('x.paket_id', paketId);
        // Penyedia: hanya paket yang diikuti dan tahap yang sudah dimulai.
        if (vendorActor) {
            q = q.whereIn('x.paket_id', knex('tender_undangan').where({ vendor_id: ownId, instansi_id: tenantId }).select('paket_id')).whereNot('x.paket_tahap_status', 'pending');
        }
        return q;
    };
    /** Ekspresi status sesuai peran: penyedia memakai status pribadi, bukan agregat seluruh penyedia. */
    const statusExpr = vendorActor ? STATUS_EXPR_SAYA : STATUS_EXPR;
    let filtered = base();
    if (status !== '') filtered = filtered.whereRaw(`${statusExpr} = ?`, [status]);

    const total = Number(((await filtered.clone().count({ c: '*' }).first()) as { c?: string | number })?.c ?? 0);
    const sort = resolveSphSort(params.sort_field, params.sort_order);
    let rowsQ = filtered.clone().select('x.*', knex.raw(`${statusExpr} AS status_sph`));
    rowsQ = sort ? rowsQ.orderBy(`x.${sort.column}`, sort.dir) : rowsQ.orderBy('x.paket_judul', 'asc');
    const rawRows = (await rowsQ.limit(limit).offset(offset)) as Record<string, unknown>[];
    // HPS rahasia dan hitungan pesaing: tidak pernah dikirim ke penyedia.
    const rows = vendorActor ? rawRows.map((r) => ({ ...r, paket_hps: null, penyedia_masuk: 0, lengkap: 0, perlu_revisi: 0 })) : rawRows;

    const counts = (await base().select(knex.raw(`${statusExpr} AS status`)).count({ c: '*' }).groupByRaw(statusExpr)) as { status: string; c: string }[];
    const sums = (await base().sum({ masuk: 'x.penyedia_masuk', lengkap: 'x.lengkap', revisi: 'x.perlu_revisi' }).first()) as { masuk?: string; lengkap?: string; revisi?: string };
    /** Penyedia: ringkasan hanya milik sendiri (paket dengan penawaran saya / perlu revisi saya). */
    const saya = vendorActor
        ? ((await base().select(knex.raw("COUNT(*) FILTER (WHERE x.saya_kirim)::int AS kirim"), knex.raw("COUNT(*) FILTER (WHERE x.saya_status IN ('revisi', 'tidak_lengkap'))::int AS revisi")).first()) as { kirim?: number; revisi?: number })
        : null;
    const tahunRows = (await knex.from(inner).whereNotNull('x.tahun_anggaran').distinct('x.tahun_anggaran').orderBy('x.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];
    const statusCounts: Record<string, number> = { belum: 0, diperiksa: 0, selesai: 0 };
    for (const c of counts) statusCounts[c.status] = Number(c.c);

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            penyedia_masuk: saya ? Number(saya.kirim ?? 0) : Number(sums?.masuk ?? 0),
            lengkap: saya ? 0 : Number(sums?.lengkap ?? 0),
            perlu_revisi: saya ? Number(saya.revisi ?? 0) : Number(sums?.revisi ?? 0),
            tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)),
            peran: vendorActor ? 'penyedia' : 'panitia',
        },
    };
}

/** Tahap berjalan atau tidak (aksi tulis penyedia hanya saat `ongoing`). */
function assertTahapBerjalan(status: unknown): void {
    if (String(status ?? '') !== 'ongoing') {
        throw errValidate(SPH_MSG.RONDE_TUTUP);
    }
}

/** Penyedia wajib terdaftar pada paket (undangan/apply) untuk membuka tahap. */
async function assertIkut(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<void> {
    const ikut = await knex('tender_undangan').where({ paket_id: paketId, vendor_id: vendorId, instansi_id: tenantId }).first('vendor_id');
    if (!ikut) {
        throw errValidate(TAHAP_MSG.BUKAN_PESERTA);
    }
}

/** Satu syarat penawaran beserta apakah profil sudah memenuhinya. */
type KelengkapanUnggah = {
    tender_requirement_type_id: string;
    kode: string;
    nama: string;
    terpenuhi: boolean;
    via: 'profile' | 'upload' | null;
    vendor_dokumen_id: string | null;
};

/** Syarat paket yang boleh diunggah ke profil, atau yang sudah terpenuhi dari profil. */
async function loadKelengkapanUnggah(knex: Knex, instansiId: string, vendorId: string, paketId: string): Promise<KelengkapanUnggah[]> {
    if (!(await knex.schema.hasTable('tender_requirement_type')) || !(await knex.schema.hasTable('tender_requirement_vendor_map'))) {
        return [];
    }
    let typeIds: string[] = [];
    if (paketId && (await knex.schema.hasTable('paket_persyaratan')) && (await knex.schema.hasColumn('paket_persyaratan', 'requirement_type_id'))) {
        typeIds = (await knex('paket_persyaratan')
            .where({ paket_id: paketId, dipilih: true })
            .whereNotNull('requirement_type_id')
            .pluck('requirement_type_id')) as string[];
    }
    const q = knex('tender_requirement_type as t')
        .where({ 't.instansi_id': instansiId, 't.is_active': true })
        .whereIn('t.source_mode', ['profile_or_upload', 'profile_only'])
        .orderBy('t.nama', 'asc');
    if (typeIds.length) q.whereIn('t.tender_requirement_type_id', typeIds);
    const hasJenisTender = await knex.schema.hasColumn('tender_requirement_type', 'jenis_dokumen_kode');
    const types = (await q.select(
        't.tender_requirement_type_id',
        't.kode',
        't.nama',
        't.source_mode',
        ...(hasJenisTender ? ['t.jenis_dokumen_kode'] : []),
    )) as Array<{
        tender_requirement_type_id: string;
        kode: string;
        nama: string;
        source_mode: string;
        jenis_dokumen_kode: string | null;
    }>;
    if (!types.length) return [];
    const maps = (await knex('tender_requirement_vendor_map as m')
        .join('vendor_requirement_type as v', 'v.vendor_requirement_type_id', 'm.vendor_requirement_type_id')
        .whereIn(
            'm.tender_requirement_type_id',
            types.map((row) => row.tender_requirement_type_id),
        )
        .select('m.tender_requirement_type_id', 'm.match_operator', 'v.kode as kelengkapan_kode')) as Array<{
        tender_requirement_type_id: string;
        match_operator: 'all' | 'any' | 'conditional';
        kelengkapan_kode: string;
    }>;
    const evidence: TenderEvidence[] = [];
    if (vendorId && (await knex.schema.hasColumn('vendor_dokumen', 'requirement_type_id'))) {
        const hasJenisVendor = await knex.schema.hasColumn('vendor_requirement_type', 'jenis_dokumen_kode');
        const hasReview = await knex.schema.hasColumn('vendor_dokumen', 'review_status');
        const docQuery = knex('vendor_dokumen as d')
            .leftJoin('vendor_requirement_type as v', 'v.vendor_requirement_type_id', 'd.requirement_type_id')
            .where({ 'd.vendor_id': vendorId });
        if (hasReview) docQuery.whereNot('d.review_status', 'rejected');
        const docs = (await docQuery.select(
            'd.vendor_dokumen_id',
            'd.vendor_dokumen_url',
            'd.vendor_dokumen_berlaku_sampai',
            'v.kode',
            ...(hasJenisVendor ? ['v.jenis_dokumen_kode'] : []),
        )) as Array<Record<string, unknown>>;
        const today = new Date().toISOString().slice(0, 10);
        for (const doc of docs) {
            const until = String(doc.vendor_dokumen_berlaku_sampai ?? '').slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(until) && until < today) continue;
            if (!String(doc.vendor_dokumen_url ?? '').trim() || !doc.kode) continue;
            evidence.push({
                kelengkapanKode: String(doc.kode),
                jenisDokumenKode: doc.jenis_dokumen_kode ? String(doc.jenis_dokumen_kode) : null,
                vendorDokumenId: String(doc.vendor_dokumen_id),
                usable: true,
                origin: 'profile',
            });
        }
    }
    const needs: TenderNeed[] = types.map((row) => ({
        kode: row.kode,
        sourceMode: row.source_mode,
        jenisDokumenKode: row.jenis_dokumen_kode,
        maps: maps
            .filter((map) => map.tender_requirement_type_id === row.tender_requirement_type_id)
            .map((map) => ({ kelengkapanKode: map.kelengkapan_kode, operator: map.match_operator })),
    }));
    const fulfilled = evaluateTenderRequirements(needs, evidence);
    return types
        .filter((row) => row.source_mode === 'profile_or_upload')
        .map((row) => {
            const hit = fulfilled.find((item) => item.kode === row.kode);
            const nama = hit?.satisfied ? `${row.nama} (sudah ada di profil)` : row.nama;
            return {
                tender_requirement_type_id: row.tender_requirement_type_id,
                kode: row.kode,
                nama,
                terpenuhi: Boolean(hit?.satisfied),
                via: hit?.via ?? null,
                vendor_dokumen_id: hit?.vendorDokumenId ?? null,
            };
        });
}

/** Tampilan penyedia: ronde, penawaran saya, syarat yang boleh masuk profil. Tanpa HPS. */
async function tahapGetPenyedia(knex: Knex, ctx: PnwCtx, tenantId: string, tahap: Awaited<ReturnType<typeof loadTahap>>) {
    const own = await requireOwnVendor(knex, ctx);
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    const rondes = (await knex('bidding_ronde as r')
        .leftJoin('bidding_ronde_peserta as p', function joinP() {
            this.on('p.bidding_ronde_id', '=', 'r.bidding_ronde_id').andOn('p.vendor_id', '=', knex.raw('?', [own]));
        })
        .where({ 'r.paket_tahap_id': tahap.paket_tahap_id, 'r.instansi_id': tenantId })
        .orderBy('r.bidding_ronde_urutan', 'asc')
        .select(
            'r.bidding_ronde_id',
            'r.bidding_ronde_urutan as urutan',
            'r.bidding_ronde_label as label',
            'r.bidding_ronde_status as status',
            'r.bidding_ronde_mulai as mulai',
            'r.bidding_ronde_selesai as selesai',
            'r.bidding_ronde_wajib_dokumen as wajib_dokumen',
            'r.bidding_ronde_wajib_harga as wajib_harga',
            'r.bidding_ronde_ceiling_otomatis as ceiling',
            'r.bidding_ronde_wajib_perbaikan_harga as perbaikan',
            'p.bidding_ronde_peserta_status as peserta_status',
        )) as Record<string, unknown>[];
    const hasil = [];
    for (const r of rondes) {
        const sub = (await knex('bidding_submission')
            .where({ bidding_ronde_id: r.bidding_ronde_id, vendor_id: own })
            .first('bidding_submission_id', 'bidding_submission_harga as harga', 'bidding_submission_tkdn as tkdn', 'bidding_submission_dikirim_pada as dikirim_pada')) as Record<string, unknown> | undefined;
        const dokumen = sub
            ? await knex('bidding_submission_dokumen')
                  .where({ bidding_submission_id: sub.bidding_submission_id })
                  .orderBy('created_at', 'asc')
                  .select('bidding_submission_dokumen_jenis as jenis', 'bidding_submission_dokumen_url as url', 'verifikasi_status', 'verifikasi_alasan')
            : [];
        // Rincian harga milik penyedia sendiri (bukan data pesaing, bukan HPS).
        const rincian = sub
            ? await knex('penawaran_rincian')
                  .where({ bidding_submission_id: sub.bidding_submission_id })
                  .orderBy('rincian_urutan', 'asc')
                  .select('paket_item_id', 'rincian_nama as nama', 'rincian_spesifikasi as spesifikasi', 'rincian_wilayah as wilayah', 'rincian_qty as qty', 'rincian_satuan as satuan', 'rincian_harga_satuan as harga_satuan', 'rincian_subtotal as subtotal')
            : [];
        hasil.push({
            ...r,
            penawaran: sub ? { harga: sub.harga, tkdn: sub.tkdn, dikirim_pada: sub.dikirim_pada, dokumen, rincian } : null,
            bisa_kirim: tahap.paket_tahap_status === 'ongoing' && r.peserta_status === 'included' && r.status === 'ongoing' && isWithinRoundWindow(r.mulai, r.selesai, new Date()),
        });
    }
    const periksa = ((await knex('penawaran_pemeriksaan')
        .where({ paket_tahap_id: tahap.paket_tahap_id, vendor_id: own })
        .first('pemeriksaan_status as status', 'pemeriksaan_alasan as alasan', 'diperiksa_pada')) as Record<string, unknown> | undefined) ?? null;
    // Daftar item paket sebagai kerangka rincian: hanya nama, spesifikasi, jumlah, satuan (harga satuan = HPS, rahasia).
    const itemPaket = (await knex.schema.hasTable('paket_item'))
        ? await knex('paket_item').where({ paket_id: tahap.paket_id }).orderBy('urutan', 'asc').select('paket_item_id', 'nama', 'spesifikasi', 'qty', 'satuan')
        : [];
    const kelengkapanUnggah = await loadKelengkapanUnggah(knex, tenantId, own, tahap.paket_id);
    return {
        peran: 'penyedia',
        item_paket: itemPaket,
        kelengkapan_unggah: kelengkapanUnggah,
        tahap: { paket_tahap_id: tahap.paket_tahap_id, paket_id: tahap.paket_id },
        paket: { paket_kode: tahap.paket_kode, paket_judul: tahap.paket_judul, paket_status: tahap.paket_status },
        tahap_status: tahap.paket_tahap_status,
        ronde: hasil,
        pemeriksaan: periksa,
    };
}

/** Penyedia mengunggah dokumen penawaran ke folder sendiri (belum terkait penawaran sampai dikirim). */
export async function penawaranDokumenUpload(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(SPH_MSG.VENDOR_ONLY);
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const own = await requireOwnVendor(knex, ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    assertTahapBerjalan(tahap.paket_tahap_status);
    // Hanya peserta ronde yang sedang berjalan yang boleh mengunggah (cegah berkas yatim).
    const pesertaAktif = await knex('bidding_ronde as r')
        .join('bidding_ronde_peserta as p', 'p.bidding_ronde_id', 'r.bidding_ronde_id')
        .where({ 'r.paket_tahap_id': tahap.paket_tahap_id, 'r.instansi_id': tenantId, 'r.bidding_ronde_status': 'ongoing', 'p.vendor_id': own, 'p.bidding_ronde_peserta_status': 'included' })
        .first('r.bidding_ronde_id');
    if (!pesertaAktif) {
        throw errValidate(SPH_MSG.BUKAN_PESERTA);
    }
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(own, info.purpose, info.ext, params.file as Buffer);
    const nama = String(params.file_name ?? '').trim().slice(0, 255) || null;
    return { result: { ok: true, url, nama }, message: 'Berkas diunggah.' };
}

/** Penyedia mengirim penawaran (harga tersegel + dokumen); dapat dikirim ulang selama jendela buka. */
export async function penawaranSubmit(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(SPH_MSG.VENDOR_ONLY);
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const own = await requireOwnVendor(knex, ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    assertTahapBerjalan(tahap.paket_tahap_status);
    const rondeId = requireUuid(params.bidding_ronde_id, SPH_MSG.RONDE_NOT_FOUND);
    const tkdn = parseOptionalTkdn(params.tkdn);
    // Rincian harga: bila dikirim, total rincian menjadi harga penawaran (klien tidak menentukan harga sendiri); kunci tidak dikirim → rincian lama dipertahankan.
    const kirimRincian = Object.prototype.hasOwnProperty.call(params, 'rincian');
    const rincian = kirimRincian ? parseRincian(params.rincian) : [];
    let harga = parseOptionalHarga(params.harga);
    if (kirimRincian && rincian.length > 0) {
        harga = totalRincian(rincian);
        if (harga <= 0) {
            throw errValidate(SPH_MSG.RINCIAN_NOL);
        }
        const idItem = new Set(((await knex('paket_item').where({ paket_id: tahap.paket_id }).pluck('paket_item_id')) as string[]).map(String));
        for (const r of rincian) {
            if (r.paket_item_id !== null && !idItem.has(r.paket_item_id)) {
                r.paket_item_id = null;
            }
        }
    }
    const dokRaw = Array.isArray(params.dokumen) ? (params.dokumen as Record<string, unknown>[]) : [];
    const dokumen = dokRaw
        .map((d) => {
            const jenis = String(d.jenis ?? '').trim().toLowerCase();
            if (!(SPH_DOKUMEN_JENIS as readonly string[]).includes(jenis)) {
                throw errValidate(SPH_MSG.DOKUMEN_JENIS);
            }
            const url = optText(d.url, 1000);
            if (url !== null && !urlInVendorFolder(url, own)) {
                throw errValidate(SPH_MSG.BERKAS_INVALID);
            }
            return {
                jenis,
                url,
                nama: optText(d.nama, 255),
                tender_requirement_type_id: optText(d.tender_requirement_type_id, 64),
                profil_vendor_dokumen_id: optText(d.profil_vendor_dokumen_id, 64),
            };
        })
        .filter((d) => d.url !== null) as {
        jenis: string;
        url: string;
        nama: string | null;
        tender_requirement_type_id: string | null;
        profil_vendor_dokumen_id: string | null;
    }[];

    let submissionId = '';
    await knex.transaction(async (trx) => {
        const ronde = (await trx('bidding_ronde').where({ bidding_ronde_id: rondeId, paket_tahap_id: tahap.paket_tahap_id, instansi_id: tenantId }).forUpdate().first()) as Record<string, unknown> | undefined;
        if (!ronde) {
            throw errValidate(SPH_MSG.RONDE_NOT_FOUND);
        }
        const peserta = (await trx('bidding_ronde_peserta').where({ bidding_ronde_id: rondeId, vendor_id: own }).first('bidding_ronde_peserta_status')) as { bidding_ronde_peserta_status?: string } | undefined;
        // Ronde sebelumnya (urutan lebih kecil di tahap yang sama) untuk aturan ceiling/perbaikan harga.
        const prev = (await trx('bidding_ronde')
            .where({ paket_tahap_id: tahap.paket_tahap_id, instansi_id: tenantId })
            .where('bidding_ronde_urutan', '<', Number(ronde.bidding_ronde_urutan))
            .orderBy('bidding_ronde_urutan', 'desc')
            .first('bidding_ronde_id', 'bidding_ronde_status')) as { bidding_ronde_id: string; bidding_ronde_status: string } | undefined;
        let hargaTerendah: number | null = null;
        let hargaSaya: number | null = null;
        if (prev) {
            if (prev.bidding_ronde_status === 'closed') {
                const m = (await trx('bidding_submission').where({ bidding_ronde_id: prev.bidding_ronde_id }).whereNotNull('bidding_submission_harga').min({ v: 'bidding_submission_harga' }).first()) as { v?: string | number | null } | undefined;
                hargaTerendah = m?.v == null ? null : Number(m.v);
            }
            const mine = (await trx('bidding_submission').where({ bidding_ronde_id: prev.bidding_ronde_id, vendor_id: own }).first('bidding_submission_harga')) as { bidding_submission_harga?: string | number | null } | undefined;
            hargaSaya = mine?.bidding_submission_harga == null ? null : Number(mine.bidding_submission_harga);
        }
        const galat = evaluasiPengiriman({
            rondeStatus: String(ronde.bidding_ronde_status),
            mulai: ronde.bidding_ronde_mulai,
            selesai: ronde.bidding_ronde_selesai,
            pesertaStatus: peserta?.bidding_ronde_peserta_status ?? null,
            wajibDokumen: parseBool(ronde.bidding_ronde_wajib_dokumen),
            wajibHarga: parseBool(ronde.bidding_ronde_wajib_harga),
            harga,
            jumlahDokumen: dokumen.length,
            ceilingAktif: parseBool(ronde.bidding_ronde_ceiling_otomatis),
            hargaTerendahSebelumnya: hargaTerendah,
            perbaikanAktif: parseBool(ronde.bidding_ronde_wajib_perbaikan_harga),
            hargaSayaSebelumnya: hargaSaya,
            now: new Date(),
        });
        if (galat) {
            throw errValidate(galat);
        }
        // Mode terbuka: penawaran tidak disegel (terlihat panitia + boleh revisi sampai deadline).
        let disegel = true;
        if (await trx.schema.hasTable('bidding_pengaturan')) {
            const cfg = (await trx('bidding_pengaturan').where({ paket_tahap_id: tahap.paket_tahap_id, instansi_id: tenantId }).first('bidding_pengaturan_kerahasiaan')) as
                | { bidding_pengaturan_kerahasiaan?: string }
                | undefined;
            if (cfg && Object.prototype.hasOwnProperty.call(cfg, 'bidding_pengaturan_kerahasiaan')) {
                disegel = parseKerahasiaan(cfg.bidding_pengaturan_kerahasiaan) !== 'terbuka';
            } else {
                const metode = (await trx('paket as p')
                    .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
                    .where({ 'p.paket_id': tahap.paket_id })
                    .first('m.metode_kode')) as { metode_kode?: string } | undefined;
                disegel = defaultKerahasiaanDariMetode(metode?.metode_kode) !== 'terbuka';
            }
        }
        const now = new Date();
        const ada = (await trx('bidding_submission').where({ bidding_ronde_id: rondeId, vendor_id: own }).first('bidding_submission_id')) as { bidding_submission_id?: string } | undefined;
        if (ada?.bidding_submission_id) {
            submissionId = ada.bidding_submission_id;
            await trx('bidding_submission').where({ bidding_submission_id: submissionId }).update({ bidding_submission_harga: harga, bidding_submission_tkdn: tkdn, bidding_submission_disegel: disegel, bidding_submission_dikirim_pada: now, updated_by: ctx.userId, updated_at: now });
            await trx('bidding_submission_dokumen').where({ bidding_submission_id: submissionId }).del();
        } else {
            submissionId = randomUUID();
            await trx('bidding_submission').insert({ bidding_submission_id: submissionId, instansi_id: tenantId, bidding_ronde_id: rondeId, vendor_id: own, bidding_submission_harga: harga, bidding_submission_tkdn: tkdn, bidding_submission_disegel: disegel, bidding_submission_dikirim_pada: now, created_by: ctx.userId, updated_by: ctx.userId, created_at: now, updated_at: now });
        }
        if (dokumen.length > 0) {
            const hasLink = await trx.schema.hasColumn('bidding_submission_dokumen', 'vendor_dokumen_id');
            const rows = [];
            for (const d of dokumen) {
                let vendorDokumenId: string | null = null;
                if (hasLink && d.profil_vendor_dokumen_id) {
                    vendorDokumenId = d.profil_vendor_dokumen_id;
                } else if (hasLink && d.tender_requirement_type_id) {
                    vendorDokumenId = await createPendingVersionFromBid(trx, ctx as unknown as EprocCtx, {
                        instansiId: tenantId,
                        vendorId: own,
                        tenderRequirementTypeId: d.tender_requirement_type_id,
                        url: d.url,
                        nama: d.nama,
                    });
                }
                rows.push({
                    bidding_submission_dokumen_id: randomUUID(),
                    instansi_id: tenantId,
                    bidding_submission_id: submissionId,
                    bidding_submission_dokumen_jenis: d.jenis,
                    bidding_submission_dokumen_url: d.url,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    ...(hasLink ? { vendor_dokumen_id: vendorDokumenId } : {}),
                });
            }
            await trx('bidding_submission_dokumen').insert(rows);
        }
        // Rincian dikirim → ganti seluruh rincian lama dalam transaksi yang sama (harga sudah dihitung dari total rincian).
        if (kirimRincian) {
            await trx('penawaran_rincian').where({ bidding_submission_id: submissionId }).del();
            if (rincian.length > 0) {
                await trx('penawaran_rincian').insert(
                    rincian.map((r) => ({
                        penawaran_rincian_id: randomUUID(),
                        instansi_id: tenantId,
                        bidding_submission_id: submissionId,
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
        }
        // Kirim ulang membuka kembali pemeriksaan panitia.
        if (await trx.schema.hasTable('penawaran_pemeriksaan')) {
            await trx('penawaran_pemeriksaan').where({ paket_tahap_id: tahap.paket_tahap_id, vendor_id: own }).update({ pemeriksaan_status: 'menunggu', updated_by: ctx.userId, updated_at: now });
        }
        await audit(trx, ctx, tenantId, 'bidding_submission', submissionId, 'submit_vendor', null, { bidding_ronde_id: rondeId, vendor_id: own, jumlah_dokumen: dokumen.length, jumlah_rincian: rincian.length });
    });
    await notifyPaketPic(knex, { paketId: tahap.paket_id, fallbackUserId: ctx.userId, moduleId: 'stage-bidding', entityType: 'penawaran', entityId: submissionId, judul: 'Penawaran SPH masuk', pesan: 'Ada penyedia yang mengirim atau memperbarui penawaran SPH.' });
    return { result: { ok: true, bidding_submission_id: submissionId }, message: 'Penawaran terkirim.' };
}

/** Nilai sel Excel → primitif (hasil rumus, teks tautan, rich text); sel error dikosongkan. */
function nilaiSel(v: unknown): unknown {
    if (v === null || typeof v !== 'object' || v instanceof Date) {
        return v;
    }
    const o = v as Record<string, unknown>;
    if ('result' in o) {
        return nilaiSel(o.result);
    }
    if (Array.isArray(o.richText)) {
        return (o.richText as { text?: string }[]).map((t) => t.text ?? '').join('');
    }
    if ('text' in o) {
        return nilaiSel(o.text);
    }
    return null;
}

/** Penyedia mengimpor rincian dari berkas Excel/CSV; hanya mem-parse dan mengembalikan baris (belum disimpan, baru tersimpan saat penawaran dikirim). */
export async function penawaranRincianImport(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(SPH_MSG.VENDOR_ONLY);
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const own = await requireOwnVendor(knex, ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    assertTahapBerjalan(tahap.paket_tahap_status);
    const nama = String(params.file_name ?? '').toLowerCase();
    const buf = params.file;
    if (!Buffer.isBuffer(buf) || buf.length === 0 || buf.length > 5 * 1024 * 1024 || !/\.(xlsx|csv)$/.test(nama)) {
        throw errValidate(SPH_MSG.RINCIAN_FILE);
    }
    let tabel: unknown[][];
    try {
        if (nama.endsWith('.csv')) {
            tabel = parseCsvRincian(buf.toString('utf8'));
        } else {
            const ExcelJS = (await import('exceljs')).default;
            const wb = new ExcelJS.Workbook();
            await wb.xlsx.load(buf as unknown as ArrayBuffer);
            const ws = wb.worksheets[0];
            tabel = [];
            ws?.eachRow({ includeEmpty: false }, (row, no) => {
                // Batas baris baca agar berkas besar tidak menghabiskan memori.
                if (no > 600) {
                    return;
                }
                const sel: unknown[] = [];
                row.eachCell({ includeEmpty: true }, (c, idx) => {
                    sel[idx - 1] = nilaiSel(c.value);
                });
                tabel.push(sel);
            });
        }
    } catch (e) {
        if ((e as { code?: string })?.code === 'ERR_VALIDATE_422' || (e as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw e;
        }
        throw errValidate(SPH_MSG.RINCIAN_BACA);
    }
    const baris = parseTabelRincian(tabel);
    return { result: { baris }, message: `${baris.length} baris rincian terbaca.` };
}

/** Template Excel rincian harga berisi item paket (tanpa harga satuan HPS), dikembalikan base64. */
export async function penawaranRincianTemplate(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(SPH_MSG.VENDOR_ONLY);
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const own = await requireOwnVendor(knex, ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    const item = (await knex('paket_item').where({ paket_id: tahap.paket_id }).orderBy('urutan', 'asc').select('nama', 'spesifikasi', 'qty', 'satuan')) as Record<string, unknown>[];
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Rincian Harga');
    ws.addRow(['Nama', 'Spesifikasi', 'Wilayah', 'Qty', 'Satuan', 'Harga Satuan']);
    ws.getRow(1).font = { bold: true };
    ws.columns = [{ width: 40 }, { width: 40 }, { width: 18 }, { width: 10 }, { width: 12 }, { width: 18 }];
    for (const it of item) {
        ws.addRow([it.nama, it.spesifikasi ?? '', '', Number(it.qty ?? 0), it.satuan ?? '', null]);
    }
    const out = Buffer.from(await wb.xlsx.writeBuffer());
    return { result: { file_name: 'template-rincian-harga.xlsx', base64: out.toString('base64') } };
}

/** Pintu masuk modul: tidak ada data selain izin akses. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Detail tahap: paket, ronde, dan peserta + status pemeriksaan (harga disamarkan selama tersegel). */
export async function tahapGet(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    if (await isVendorActor(knex, ctx.userId)) {
        return tahapGetPenyedia(knex, ctx, tenantId, tahap);
    }
    const ronde = (await knex('bidding_ronde as r')
        .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
        .where({ 'pt.paket_id': tahap.paket_id, 'r.instansi_id': tenantId })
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
          WHERE v.instansi_id = ? AND v.vendor_id IN (
                SELECT vendor_id FROM last
                UNION SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND instansi_id = ?
                UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ?)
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
        peran: 'panitia',
        tahap_status: tahap.paket_tahap_status,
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
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PNW_MSG.REQUIRED_FIELD));
    const closed = (await knex('bidding_ronde as r')
        .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
        .where({ 'pt.paket_id': tahap.paket_id, 'r.instansi_id': tenantId, 'r.bidding_ronde_status': 'closed' })
        .pluck('r.bidding_ronde_id')) as string[];
    if (closed.length === 0) {
        throw errValidate(PNW_MSG.NO_CLOSED_RONDE);
    }
    const n = await knex('bidding_submission')
        .whereIn('bidding_ronde_id', closed)
        .where({ instansi_id: tenantId, bidding_submission_disegel: true })
        .update({ bidding_submission_disegel: false, updated_by: ctx.userId, updated_at: knex.fn.now(), approved_by: ctx.userId });
    await audit(knex, ctx, tenantId, 'bidding_submission', tahap.paket_tahap_id, 'buka', null, { unsealed: n });
    return { result: { ok: true, unsealed: n }, message: n > 0 ? 'Penawaran dibuka.' : 'Tidak ada penawaran yang tersegel.' };
}

/** Detail pemeriksaan satu penyedia: identitas, dokumen + verifikasi, rincian harga sebelum/sesudah. */
export async function periksaGet(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    const { tenantId, tahap, vendorId, sub, pem } = await workContext(knex, ctx, params);
    const vendor = (await knex('vendor as v')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 'v.vendor_id')
        .where({ 'v.vendor_id': vendorId, 'v.instansi_id': tenantId })
        .first('v.vendor_nama', 'v.vendor_npwp', 'v.vendor_alamat', 'v.vendor_kategori', 'v.vendor_klasifikasi_usaha', 'v.vendor_email', 'v.vendor_telp', 'vd.vendor_nib', 'vd.vendor_kbli', 'vd.vendor_bidang_usaha', 'vd.vendor_wilayah_layanan')) as Record<string, unknown> | undefined;
    if (!vendor) {
        throw errValidate(PNW_MSG.NO_SUBMISSION);
    }
    const sebelum = (await knex('paket_item')
        .where({ paket_id: tahap.paket_id })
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
        const kelengkapanSyarat = await loadKelengkapanUnggah(knex, tenantId, vendorId, tahap.paket_id);
        return { ...base, penawaran: null, dokumen: [], sesudah: [], total_sesudah: 0, selisih: null, kelengkapan_syarat: kelengkapanSyarat };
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
    const kelengkapanSyarat = await loadKelengkapanUnggah(knex, tenantId, vendorId, tahap.paket_id);
    return {
        ...base,
        penawaran,
        dokumen,
        sesudah,
        total_sesudah: totalSesudah,
        selisih: disegel ? null : cekSelisih(totalSesudah, harga).selisih,
        kelengkapan_syarat: kelengkapanSyarat,
    };
}

/** Verifikasi satu dokumen penawaran: terverifikasi / ditolak (+ alasan) / menunggu (batal). */
export async function dokumenVerifikasi(knex: Knex, ctx: PnwCtx, params: Record<string, unknown>) {
    const { tenantId, sub, pem } = await workContext(knex, ctx, params);
    assertEditable(sub, pem);
    const id = requireUuid(params.bidding_submission_dokumen_id, PNW_MSG.REQUIRED_FIELD);
    const status = pickEnum(params.status, DOKUMEN_STATUS, 'terverifikasi', PNW_MSG.STATUS_INVALID);
    const alasan = String(params.alasan ?? '').trim();
    requireAlasanDokumen(status, alasan);
    const doc = (await knex('bidding_submission_dokumen')
        .where({ bidding_submission_dokumen_id: id, bidding_submission_id: sub!.bidding_submission_id })
        .first()) as Record<string, unknown> | undefined;
    if (!doc) {
        throw errValidate(PNW_MSG.DOKUMEN_NOT_FOUND);
    }
    const patch: Record<string, unknown> = {
        verifikasi_status: status,
        verifikasi_alasan: status === 'ditolak' ? alasan : null,
        verifikasi_oleh: status === 'menunggu' ? null : ctx.userId,
        verifikasi_pada: status === 'menunggu' ? null : knex.fn.now(),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (await knex.schema.hasColumn('bidding_submission_dokumen', 'verifikasi_status_snapshot')) {
        patch.verifikasi_status_snapshot = status;
    }
    await knex('bidding_submission_dokumen').where({ bidding_submission_dokumen_id: id }).update(patch);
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
                    instansi_id: tenantId,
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
        await knex('penawaran_pemeriksaan').insert({ penawaran_pemeriksaan_id: randomUUID(), instansi_id: tenantId, paket_tahap_id: tahap.paket_tahap_id, vendor_id: vendorId, ...values, created_by: ctx.userId });
    }
    await audit(knex, ctx, tenantId, 'penawaran_pemeriksaan', tahap.paket_tahap_id, 'periksa', { status: pem?.pemeriksaan_status ?? null }, { vendor_id: vendorId, status, alasan });
    if (status !== 'menunggu') {
        const label = status === 'lengkap' ? 'dinyatakan lengkap' : status === 'revisi' ? 'perlu direvisi' : 'dinyatakan tidak lengkap';
        await notifyVendor(knex, vendorId, 'Pemeriksaan penawaran harga', `Penawaran Anda ${label}${alasan ? ` — ${alasan}` : ''}`, tahap.paket_tahap_id);
    }
    return { result: { ok: true, status }, message: 'Keputusan pemeriksaan disimpan.' };
}
