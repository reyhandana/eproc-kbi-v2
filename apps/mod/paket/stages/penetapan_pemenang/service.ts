import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { audit, isVendorActor, tenantOf, type DispatchCtx as AanwijzingCtx } from '../common.js';
import { MD_TABLE } from '../../../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../../../_shared/eprocNotify.js';
import { requireUuid } from '../../helpers.js';
import { PTP_MSG, bisaBatal, bisaRekomendasi, bisaTetapkan, buildDasarRanking, parseBatal, parseTetapkan, type RankingRow } from './helpers.js';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from '../../../_shared/vendorFileStorage.js';

/** Context dispatcher modul (sama dengan aanwijzing). */
export type PtpCtx = AanwijzingCtx;

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['penetapan', 'evaluasi_hasil', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PTP_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: PtpCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(PTP_MSG.STAFF_ONLY);
    }
}

/** Tahap penetapan_pemenang milik tenant beserta data paket. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'penetapan_pemenang' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'p.paket_judul', 'p.paket_kode', 'p.paket_deskripsi')) as
        | { paket_tahap_id: string; paket_id: string; paket_judul: string; paket_kode: string | null; paket_deskripsi: string | null }
        | undefined;
    if (!row) {
        throw errValidate(PTP_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Ranking evaluasi paket (terurut) beserta nama penyedia; harga tidak ikut dibaca. */
async function loadRanking(knex: Knex, tenantId: string, paketId: string): Promise<(RankingRow & { vendor_nama: string })[]> {
    return (await knex('evaluasi_hasil as h')
        .join('vendor as v', 'v.vendor_id', 'h.vendor_id')
        .where({ 'h.paket_id': paketId, 'h.tenant_id': tenantId })
        .orderByRaw('h.evaluasi_hasil_rank ASC NULLS LAST, v.vendor_nama ASC')
        .select('h.evaluasi_hasil_id', 'h.vendor_id', 'v.vendor_nama', 'h.evaluasi_hasil_rank', 'h.evaluasi_hasil_nilai_akhir')) as (RankingRow & { vendor_nama: string })[];
}

/** Baris penetapan paket (null bila belum ada). */
async function loadPenetapan(knex: Knex, tenantId: string, paketId: string): Promise<Record<string, unknown> | null> {
    return ((await knex('penetapan').where({ paket_id: paketId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined) ?? null;
}

/** Notifikasi non-kritis ke satu pengguna. */
async function notify(knex: Knex, userId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    try {
        await eprocNotify(knex, { user_id: userId, jenis: 'info', judul, pesan, module_id: 'paket', entity_type: 'penetapan', entity_id: entityId });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Detail penetapan: ranking evaluasi, penetapan, dan detail pemenang (tanpa harga). */
export async function penetapanGet(knex: Knex, ctx: PtpCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PTP_MSG.REQUIRED));
    const ranking = await loadRanking(knex, tenantId, tahap.paket_id);
    const pen = await loadPenetapan(knex, tenantId, tahap.paket_id);
    const user = (await knex('fw_users').where({ user_id: ctx.userId }).first('nama')) as { nama?: string } | undefined;
    let pemenang: Record<string, unknown> | null = null;
    if (pen) {
        const v = (await knex('vendor').where({ vendor_id: pen.vendor_id_pemenang, tenant_id: tenantId }).first('vendor_id', 'vendor_nama', 'vendor_alamat', 'vendor_npwp', 'vendor_email', 'vendor_telp', 'vendor_wa')) as Record<string, unknown> | undefined;
        let pic: string | null = null;
        if (v && (await knex.schema.hasTable('vendor_user'))) {
            const u = (await knex('vendor_user as vu').join('fw_users as u', 'u.user_id', 'vu.user_id').where({ 'vu.vendor_id': v.vendor_id }).orderBy('vu.created_at', 'asc').first('u.nama')) as { nama?: string } | undefined;
            pic = u?.nama ?? null;
        }
        pemenang = v ? { ...v, pic_nama: pic, peringkat: ranking.find((r) => r.vendor_id === v.vendor_id)?.evaluasi_hasil_rank ?? null } : null;
    }
    return {
        paket: { paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, lingkup: tahap.paket_deskripsi },
        ranking: ranking.map((r) => ({ vendor_id: r.vendor_id, vendor_nama: r.vendor_nama, rank: r.evaluasi_hasil_rank, nilai: r.evaluasi_hasil_nilai_akhir === null ? null : Number(r.evaluasi_hasil_nilai_akhir) })),
        penetapan: pen
            ? {
                  penetapan_id: pen.penetapan_id,
                  status: pen.penetapan_status,
                  vendor_id_pemenang: pen.vendor_id_pemenang,
                  tanggal: pen.penetapan_tanggal,
                  spp_nomor: pen.spp_nomor,
                  spp_tanggal: pen.spp_tanggal,
                  spp_url: pen.spp_url,
                  penetap_nama: pen.penetap_nama,
                  penetap_jabatan: pen.penetap_jabatan,
                  catatan: pen.penetapan_catatan,
                  batal_alasan: pen.penetapan_batal_alasan,
              }
            : null,
        pemenang,
        pengguna_nama: user?.nama ?? null,
    };
}

/** Rekomendasikan pemenang dari ranking evaluasi (membuat/mengubah baris penetapan); salinan dasar ranking disimpan. */
export async function penetapanRekomendasi(knex: Knex, ctx: PtpCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PTP_MSG.REQUIRED));
    const vendorId = requireUuid(params.vendor_id, PTP_MSG.VENDOR_REQUIRED);
    const ranking = await loadRanking(knex, tenantId, tahap.paket_id);
    if (ranking.length === 0) {
        throw errValidate(PTP_MSG.HASIL_KOSONG);
    }
    if (!ranking.some((r) => r.vendor_id === vendorId)) {
        throw errValidate(PTP_MSG.VENDOR_BUKAN_HASIL);
    }
    const pen = await loadPenetapan(knex, tenantId, tahap.paket_id);
    if (pen && !bisaRekomendasi(pen.penetapan_status)) {
        throw errValidate(pen.penetapan_status === 'ditetapkan' ? PTP_MSG.SUDAH_DITETAPKAN : PTP_MSG.STATUS_ILLEGAL);
    }
    const dasar = JSON.stringify(buildDasarRanking(ranking, tahap.paket_id));
    let id: string;
    if (pen) {
        id = String(pen.penetapan_id);
        await knex('penetapan').where({ penetapan_id: id }).update({
            vendor_id_pemenang: vendorId,
            penetapan_dasar_ranking: dasar,
            penetapan_status: 'direkomendasikan',
            penetapan_batal_alasan: null,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    } else {
        id = randomUUID();
        await knex('penetapan').insert({ penetapan_id: id, tenant_id: tenantId, paket_id: tahap.paket_id, vendor_id_pemenang: vendorId, penetapan_dasar_ranking: dasar, penetapan_status: 'direkomendasikan', created_by: ctx.userId, updated_by: ctx.userId });
    }
    await audit(knex, ctx, tenantId, 'penetapan', id, 'rekomendasi', pen ?? null, { vendor_id_pemenang: vendorId, penetapan_status: 'direkomendasikan' });
    return { result: { ok: true, penetapan_id: id, penetapan_status: 'direkomendasikan' }, message: 'Rekomendasi pemenang disimpan.' };
}

/** Unggah berkas Surat Penetapan Pemenang (hanya mengembalikan URL; disimpan saat tetapkan). */
export async function penetapanSppUpload(knex: Knex, ctx: PtpCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PTP_MSG.REQUIRED));
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(`spp_${tahap.paket_id}`, info.purpose, info.ext, params.file as Buffer);
    return { result: { ok: true, url, nama: String(params.file_name ?? '') }, message: 'Berkas diunggah.' };
}

/** Tetapkan pemenang: wajib sudah direkomendasikan, ada hasil evaluasi, dan data surat penetapan lengkap. */
export async function penetapanTetapkan(knex: Knex, ctx: PtpCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PTP_MSG.REQUIRED));
    const pen = await loadPenetapan(knex, tenantId, tahap.paket_id);
    if (!pen) {
        throw errValidate(PTP_MSG.BELUM_REKOMENDASI);
    }
    if (pen.penetapan_status === 'ditetapkan') {
        throw errValidate(PTP_MSG.SUDAH_DITETAPKAN);
    }
    if (!bisaTetapkan(pen.penetapan_status)) {
        throw errValidate(PTP_MSG.BELUM_REKOMENDASI);
    }
    const data = parseTetapkan(params);
    const ranking = await loadRanking(knex, tenantId, tahap.paket_id);
    if (ranking.length === 0) {
        throw errValidate(PTP_MSG.HASIL_KOSONG);
    }
    if (!ranking.some((r) => r.vendor_id === pen.vendor_id_pemenang)) {
        throw errValidate(PTP_MSG.VENDOR_BUKAN_HASIL);
    }
    const id = String(pen.penetapan_id);
    await knex('penetapan').where({ penetapan_id: id }).update({
        penetapan_status: 'ditetapkan',
        penetapan_dasar_ranking: JSON.stringify(buildDasarRanking(ranking, tahap.paket_id)),
        penetapan_tanggal: knex.fn.now(),
        penetapan_oleh: ctx.userId,
        ...data,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'penetapan', id, 'tetapkan', pen, { penetapan_status: 'ditetapkan', vendor_id_pemenang: pen.vendor_id_pemenang, spp_nomor: data.spp_nomor });
    await notify(knex, ctx.userId, 'Pemenang ditetapkan', 'Pemenang paket telah ditetapkan berdasarkan hasil evaluasi.', id);
    if (await knex.schema.hasTable('pic')) {
        const pics = (await knex('pic').where({ paket_id: tahap.paket_id, tenant_id: tenantId, pic_status: 'aktif' }).pluck('user_id')) as string[];
        for (const u of pics) {
            if (u && u !== ctx.userId) await notify(knex, u, 'Pemenang ditetapkan', 'Pemenang paket yang Anda tangani telah ditetapkan.', id);
        }
    }
    return { result: { ok: true, penetapan_id: id, penetapan_status: 'ditetapkan', vendor_id_pemenang: pen.vendor_id_pemenang }, message: 'Pemenang ditetapkan.' };
}

/** Batalkan penetapan: hanya dari `ditetapkan`, alasan wajib, ditolak bila paket sudah punya kontrak aktif. */
export async function penetapanBatal(knex: Knex, ctx: PtpCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PTP_MSG.REQUIRED));
    const pen = await loadPenetapan(knex, tenantId, tahap.paket_id);
    if (!pen || !bisaBatal(pen.penetapan_status)) {
        throw errValidate(PTP_MSG.BELUM_DITETAPKAN);
    }
    const alasan = parseBatal(params);
    if ((await knex.schema.hasTable('contract')) && (await knex('contract').where({ paket_id: tahap.paket_id, tenant_id: tenantId }).whereNot({ contract_status: 'cancelled' }).first('contract_id'))) {
        throw errValidate(PTP_MSG.SUDAH_ADA_KONTRAK);
    }
    const id = String(pen.penetapan_id);
    await knex('penetapan').where({ penetapan_id: id }).update({
        penetapan_status: 'dibatalkan',
        penetapan_batal_alasan: alasan,
        penetapan_batal_oleh: ctx.userId,
        penetapan_batal_pada: knex.fn.now(),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'penetapan', id, 'batal', pen, { penetapan_status: 'dibatalkan', alasan });
    return { result: { ok: true, penetapan_id: id, penetapan_status: 'dibatalkan' }, message: 'Penetapan dibatalkan.' };
}
