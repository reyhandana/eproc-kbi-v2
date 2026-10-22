import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    AANWIJZING_METODE,
    BERKAS_JENIS,
    PRESENSI_STATUS,
    isHadirStatus,
    optText,
    parseWaktu,
    pickEnum,
    requireAlasanFor,
    validateJadwal,
} from './eprocAanwijzingHelpers.js';
import {
    assertVendorActive,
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
import { BC_MSG, SESI_STATUS, foldStatusCounts, formatBcNomor, parseSkor, resolveSesiSort } from './eprocBeautyContestHelpers.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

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
}

/** Tahap beauty contest milik tenant (galat bila bukan). */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string): Promise<{ paket_id: string; paket_tahap_id: string; tahun_anggaran: number | null }> {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'beauty_contest' })
        .first('pt.paket_id', 'pt.paket_tahap_id', 'p.tahun_anggaran')) as { paket_id: string; paket_tahap_id: string; tahun_anggaran: number | null } | undefined;
    if (!row) {
        throw errValidate(BC_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Sesi milik tenant (galat bila belum dibuat). */
async function loadSesi(knex: Knex, tenantId: string, sesiId: string): Promise<Record<string, unknown>> {
    const s = (await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: sesiId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!s) {
        throw errValidate(BC_MSG.SESI_NOT_FOUND);
    }
    return s;
}

/** Sesi selesai tidak menerima presensi/skor baru. */
function assertOpen(sesi: Record<string, unknown>): void {
    if (String(sesi.sesi_status) === 'selesai') {
        throw errValidate(BC_MSG.SELESAI);
    }
}

/** Daftar tahap beauty contest lintas paket + status sesi + kartu ringkasan (mengikuti filter kecuali status). */
export async function sesiList(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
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

    /** Dasar query: tahap beauty_contest + paket + sesi (opsional). */
    const base = () => {
        let q = knex('paket_tahap as pt')
            .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .leftJoin('beauty_contest_sesi as s', 's.paket_tahap_id', 'pt.paket_tahap_id')
            .where({ 'pt.tenant_id': tenantId, 't.tahap_kode': 'beauty_contest' });
        q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 's.sesi_nomor']);
        if (tahun) q = q.andWhere('p.tahun_anggaran', tahun);
        if (paketId) q = q.andWhere('pt.paket_id', paketId);
        // Penyedia: hanya paket yang diikuti dan sesi yang sudah dijadwalkan.
        if (vendorActor) {
            q = q.whereNotNull('s.beauty_contest_sesi_id').whereIn('pt.paket_id', knex('tender_undangan').where({ vendor_id: ownId, tenant_id: tenantId }).select('paket_id'));
        }
        return q;
    };

    let filtered = base();
    if (status === 'belum') filtered = filtered.whereNull('s.beauty_contest_sesi_id');
    else if ((SESI_STATUS as readonly string[]).includes(status)) filtered = filtered.andWhere('s.sesi_status', status);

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
            's.sesi_nomor',
            's.sesi_mulai',
            's.sesi_selesai',
            's.sesi_metode',
            's.sesi_lokasi',
            's.sesi_status',
            knex.raw('(SELECT COUNT(*)::int FROM tender_undangan tu WHERE tu.paket_id = pt.paket_id AND tu.tenant_id = pt.tenant_id) AS jumlah_peserta'),
            knex.raw("(SELECT COUNT(*)::int FROM beauty_contest b WHERE b.paket_tahap_id = pt.paket_tahap_id AND b.beauty_contest_presensi_status = 'hadir') AS jumlah_hadir"),
        );
    rowsQ = sort ? rowsQ.orderBy(sort.column, sort.dir) : rowsQ.orderBy('p.paket_judul', 'asc');
    const rows = await rowsQ.limit(limit).offset(offset);

    const counts = (await base().groupBy('s.sesi_status').select('s.sesi_status as status').count({ c: '*' })) as { status: string | null; c: string }[];
    const hadirTotal = Number(
        ((await base()
            .join('beauty_contest as b', 'b.paket_tahap_id', 'pt.paket_tahap_id')
            .where('b.beauty_contest_presensi_status', 'hadir')
            .count({ c: '*' })
            .first()) as { c?: string | number })?.c ?? 0,
    );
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

/** Detail sesi satu tahap: jadwal, peserta (diundang ∪ kandidat ∪ baris BC) + presensi/skor, berkas. */
export async function sesiGet(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, BC_MSG.REQUIRED_FIELD));
    const paket = (await knex('paket').where({ paket_id: tahap.paket_id }).first('paket_kode', 'paket_judul', 'paket_status', 'tahun_anggaran')) as Record<string, unknown>;
    // Own-data: penyedia hanya boleh membuka tahap paket yang ia ikuti (undangan/apply).
    if (await isVendorActor(knex, ctx.userId)) {
        const me = await ownVendorId(knex, ctx.userId);
        const ikut = me ? await knex('tender_undangan').where({ paket_id: tahap.paket_id, vendor_id: me, tenant_id: tenantId }).first('vendor_id') : undefined;
        if (!ikut) {
            throw errValidate(TAHAP_MSG.BUKAN_PESERTA);
        }
    }
    const sesi = (await knex('beauty_contest_sesi').where({ paket_tahap_id: tahap.paket_tahap_id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!sesi) {
        return { sesi: null, paket, paket_id: tahap.paket_id, paket_tahap_id: tahap.paket_tahap_id, peserta: [], berkas: [] };
    }
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;

    const res = await knex.raw(
        `SELECT v.vendor_id, v.vendor_nama, vd.vendor_nib, v.vendor_alamat,
                b.beauty_contest_id, b.beauty_contest_jadwal AS jadwal, b.beauty_contest_skor AS skor, b.beauty_contest_catatan AS catatan,
                b.beauty_contest_presensi_status AS status, b.beauty_contest_presensi_waktu AS waktu,
                b.beauty_contest_presensi_keterangan AS keterangan, b.beauty_contest_presensi_bukti_url AS bukti_url,
                b.beauty_contest_presensi_alasan AS alasan
           FROM vendor v
           LEFT JOIN vendor_detail vd ON vd.vendor_id = v.vendor_id
           LEFT JOIN beauty_contest b ON b.vendor_id = v.vendor_id AND b.paket_tahap_id = ?
          WHERE v.tenant_id = ? AND v.vendor_id IN (
                SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM beauty_contest WHERE paket_tahap_id = ?)
          ORDER BY v.vendor_nama ASC`,
        [tahap.paket_tahap_id, tenantId, tahap.paket_id, tenantId, tahap.paket_id, tenantId, tahap.paket_tahap_id],
    );
    let peserta = (res.rows ?? []) as Record<string, unknown>[];
    if (vendorActor) {
        // Penyedia hanya melihat dirinya sendiri dan tanpa skor penyedia lain.
        peserta = peserta.filter((r) => String(r.vendor_id) === ownId).map((r) => ({ ...r, skor: null, catatan: null }));
    }
    const berkas = await knex('beauty_contest_berkas')
        .where({ beauty_contest_sesi_id: sesi.beauty_contest_sesi_id, tenant_id: tenantId })
        .orderBy('created_at', 'desc')
        .select('beauty_contest_berkas_id', 'berkas_jenis', 'berkas_nama', 'berkas_url', 'created_at');
    return { sesi, paket, paket_id: tahap.paket_id, paket_tahap_id: tahap.paket_tahap_id, peserta, berkas };
}

/** Buat/ubah sesi (1:1 per tahap); nomor BC otomatis saat dibuat. */
export async function sesiUpsert(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, BC_MSG.REQUIRED_FIELD));
    const mulai = parseWaktu(params.sesi_mulai);
    const selesai = parseWaktu(params.sesi_selesai);
    validateJadwal(mulai, selesai);
    const values = {
        sesi_keterangan: optText(params.sesi_keterangan),
        sesi_mulai: mulai,
        sesi_selesai: selesai,
        sesi_metode: pickEnum(params.sesi_metode, AANWIJZING_METODE, 'offline', 'Metode tidak dikenal.'),
        sesi_lokasi: optText(params.sesi_lokasi, 255),
        sesi_pic: optText(params.sesi_pic, 150),
        sesi_pic_wa: optText(params.sesi_pic_wa, 40),
        sesi_catatan: optText(params.sesi_catatan),
        sesi_status: pickEnum(params.sesi_status, SESI_STATUS, 'dijadwalkan', BC_MSG.STATUS_INVALID),
    };
    const existing = (await knex('beauty_contest_sesi').where({ paket_tahap_id: tahap.paket_tahap_id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (existing) {
        const id = String(existing.beauty_contest_sesi_id);
        await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: id }).update({ ...values, updated_by: ctx.userId, updated_at: knex.fn.now() });
        await audit(knex, ctx, tenantId, 'beauty_contest_sesi', id, 'update', existing, values);
        return { result: { ok: true, beauty_contest_sesi_id: id }, message: 'Beauty contest diperbarui.' };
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
            sesi_nomor: formatBcNomor(tahun, Number(row?.c ?? 0) + 1),
            ...values,
            created_by: ctx.userId,
            updated_by: ctx.userId,
        });
    });
    await audit(knex, ctx, tenantId, 'beauty_contest_sesi', id, 'insert', null, values);
    return { result: { ok: true, beauty_contest_sesi_id: id }, message: 'Beauty contest dijadwalkan.' };
}

/** Baris BC per penyedia (dibuat bila belum ada) untuk sesi ini. */
async function ensurePesertaRow(knex: Knex, ctx: BcCtx, tenantId: string, sesi: Record<string, unknown>, vendorId: string): Promise<string> {
    const found = (await knex('beauty_contest').where({ paket_tahap_id: sesi.paket_tahap_id, vendor_id: vendorId }).first('beauty_contest_id')) as { beauty_contest_id: string } | undefined;
    if (found) {
        return found.beauty_contest_id;
    }
    const id = randomUUID();
    await knex('beauty_contest').insert({
        beauty_contest_id: id,
        tenant_id: tenantId,
        paket_tahap_id: sesi.paket_tahap_id,
        vendor_id: vendorId,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    return id;
}

/** Kirim kehadiran (penyedia: miliknya; staf: atas nama penyedia) dengan keterangan + bukti; menunggu verifikasi. */
export async function presensiSet(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
    assertOpen(sesi);
    const vendorId = await resolveActorVendor(knex, ctx, params.vendor_id);
    await assertVendorActive(knex, tenantId, vendorId);
    const buktiUrl = optText(params.bukti_url, 1000);
    // Penyedia hanya boleh melampirkan berkas dari folder penyimpanannya sendiri.
    if (buktiUrl !== null && (await isVendorActor(knex, ctx.userId)) && !urlInVendorFolder(buktiUrl, vendorId)) {
        throw errValidate(BC_MSG.BERKAS_INVALID);
    }
    const id = await ensurePesertaRow(knex, ctx, tenantId, sesi, vendorId);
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

/** Panitia memverifikasi kehadiran: hadir / tidak hadir / ditolak (+ alasan). */
export async function presensiVerifikasi(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.beauty_contest_id, BC_MSG.REQUIRED_FIELD);
    const status = pickEnum(params.status, PRESENSI_STATUS.filter((s) => s !== 'menunggu'), 'hadir', BC_MSG.STATUS_INVALID);
    const alasan = String(params.alasan ?? '').trim();
    requireAlasanFor(status, alasan);
    const row = (await knex('beauty_contest').where({ beauty_contest_id: id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(BC_MSG.PESERTA_NOT_FOUND);
    }
    await knex('beauty_contest').where({ beauty_contest_id: id }).update({
        beauty_contest_presensi_status: status,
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

/** Panitia mengisi skor penyedia (opsional, ≥ 0) dan catatan/slot presentasi; baris dibuat bila penyedia belum punya. */
export async function skorSet(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    let id = String(params.beauty_contest_id ?? '').trim();
    if (id === '') {
        const sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
        const vendorId = requireUuid(params.vendor_id, BC_MSG.REQUIRED_FIELD);
        await assertVendorActive(knex, tenantId, vendorId);
        id = await ensurePesertaRow(knex, ctx, tenantId, sesi, vendorId);
    }
    const row = (await knex('beauty_contest').where({ beauty_contest_id: id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(BC_MSG.PESERTA_NOT_FOUND);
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

/** Unggah berkas: `untuk=bukti` hanya mengembalikan URL (bukti presensi); selain itu disimpan sebagai berkas sesi. */
export async function berkasUpload(knex: Knex, ctx: BcCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const sesi = await loadSesi(knex, tenantId, requireUuid(params.beauty_contest_sesi_id, BC_MSG.REQUIRED_FIELD));
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    // Penyedia: hanya bukti kehadiran, disimpan di folder penyedia sendiri; staf: folder sesi.
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    if (vendorActor && (!ownId || String(params.untuk ?? '') !== 'bukti')) {
        throw errValidate(BC_MSG.OWN_ONLY);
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
        berkas_jenis: pickEnum(params.jenis, BERKAS_JENIS, 'berita_acara', 'Jenis berkas tidak dikenal.'),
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
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.beauty_contest_berkas_id, BC_MSG.REQUIRED_FIELD);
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
