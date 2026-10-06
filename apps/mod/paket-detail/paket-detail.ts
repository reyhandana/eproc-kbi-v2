import type { Knex } from 'knex';
import {
    aanwijzingGet,
    aanwijzingUpsert,
    berkasDelete,
    berkasUpload,
    finalisasiSet,
    jawab,
    presensiSet,
    presensiVerifikasi,
    tanyaInsert,
} from '../_shared/eprocAanwijzingService.js';
import {
    berkasDelete as bcBerkasDelete,
    berkasUpload as bcBerkasUpload,
    presensiSet as bcPresensiSet,
    presensiVerifikasi as bcPresensiVerifikasi,
    sesiGet as bcSesiGet,
    sesiUpsert as bcSesiUpsert,
    skorSet as bcSkorSet,
} from '../_shared/eprocBeautyContestService.js';
import {
    dokumenVerifikasi as pnwDokumenVerifikasi,
    hargaKoreksi as pnwHargaKoreksi,
    periksaGet as pnwPeriksaGet,
    periksaSet as pnwPeriksaSet,
    rincianSet as pnwRincianSet,
    submissionBuka as pnwSubmissionBuka,
    tahapGet as pnwTahapGet,
} from '../_shared/eprocPenawaranService.js';
import { penilaianBuka, penilaianFinal, penilaianGet, penilaianSimpan } from '../_shared/eprocPenilaianTeknisService.js';
import { negoBaAjukan, negoBaUpload, negoDetail, negoGet, negoSimpan } from '../_shared/eprocNegosiasiService.js';
import { penetapanBatal, penetapanGet, penetapanRekomendasi, penetapanSppUpload, penetapanTetapkan } from '../_shared/eprocPenetapanService.js';
import { sanggahCatat, sanggahDetail, sanggahDokumenDelete, sanggahDokumenUpload, sanggahGet, sanggahPutuskan } from '../_shared/eprocSanggahService.js';
import { spkDokumenDelete, spkDokumenUpload, spkGet, spkKontrakBuat, spkKontrakUbah, spkSimpan } from '../_shared/eprocSpkService.js';
import { prosesGet, publishPaket, tahapGet } from '../_shared/eprocPaketProsesService.js';
import { handleStage } from '../_shared/eprocPaketStageService.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler modul Detail Paket — ringkasan proses per tahap + aksi tahap (stage engine bersama di `_shared`). */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}.${action}`;
    switch (key) {
        case 'data.list':
            await ctx.authorize(ctx.moduleId, 'data_list');
            return { ok: true };
        case 'proses.get':
            await ctx.authorize(ctx.moduleId, 'proses_get');
            return prosesGet(knex, ctx, params);
        case 'tahap.get':
            await ctx.authorize(ctx.moduleId, 'tahap_get');
            return tahapGet(knex, ctx, params);
        case 'paket.publish':
            await ctx.authorize(ctx.moduleId, 'paket_publish');
            return publishPaket(knex, ctx, params);
        case 'aanwijzing.get':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_get');
            return aanwijzingGet(knex, ctx, params);
        case 'aanwijzing.upsert':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_upsert');
            return aanwijzingUpsert(knex, ctx, params);
        case 'aanwijzing.presensi_set':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_presensi_set');
            return presensiSet(knex, ctx, params);
        case 'aanwijzing.presensi_verifikasi':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_presensi_verifikasi');
            return presensiVerifikasi(knex, ctx, params);
        case 'aanwijzing.tanya_insert':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_tanya_insert');
            return tanyaInsert(knex, ctx, params);
        case 'aanwijzing.jawab':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_jawab');
            return jawab(knex, ctx, params);
        case 'aanwijzing.finalisasi_set':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_finalisasi_set');
            return finalisasiSet(knex, ctx, params);
        // Bukti presensi diunggah penyedia (hak presensi); berkas aanwijzing oleh panitia.
        case 'aanwijzing.berkas_upload':
            await ctx.authorize(ctx.moduleId, String(params.untuk ?? '') === 'bukti' ? 'aanwijzing_presensi_set' : 'aanwijzing_berkas_upload');
            return berkasUpload(knex, ctx, params);
        case 'aanwijzing.berkas_delete':
            await ctx.authorize(ctx.moduleId, 'aanwijzing_berkas_delete');
            return berkasDelete(knex, ctx, params);
        case 'beauty_contest.get':
            await ctx.authorize(ctx.moduleId, 'beauty_contest_get');
            return bcSesiGet(knex, ctx, params);
        case 'beauty_contest.upsert':
            await ctx.authorize(ctx.moduleId, 'beauty_contest_upsert');
            return bcSesiUpsert(knex, ctx, params);
        case 'beauty_contest.presensi_set':
            await ctx.authorize(ctx.moduleId, 'beauty_contest_presensi_set');
            return bcPresensiSet(knex, ctx, params);
        case 'beauty_contest.presensi_verifikasi':
            await ctx.authorize(ctx.moduleId, 'beauty_contest_presensi_verifikasi');
            return bcPresensiVerifikasi(knex, ctx, params);
        case 'beauty_contest.skor_set':
            await ctx.authorize(ctx.moduleId, 'beauty_contest_skor_set');
            return bcSkorSet(knex, ctx, params);
        case 'beauty_contest.berkas_upload':
            await ctx.authorize(ctx.moduleId, String(params.untuk ?? '') === 'bukti' ? 'beauty_contest_presensi_set' : 'beauty_contest_berkas_upload');
            return bcBerkasUpload(knex, ctx, params);
        case 'beauty_contest.berkas_delete':
            await ctx.authorize(ctx.moduleId, 'beauty_contest_berkas_delete');
            return bcBerkasDelete(knex, ctx, params);
        case 'penawaran.get':
            await ctx.authorize(ctx.moduleId, 'penawaran_get');
            return pnwTahapGet(knex, ctx, params);
        case 'penawaran.submission_buka':
            await ctx.authorize(ctx.moduleId, 'penawaran_submission_buka');
            return pnwSubmissionBuka(knex, ctx, params);
        case 'penawaran.periksa_get':
            await ctx.authorize(ctx.moduleId, 'penawaran_periksa_get');
            return pnwPeriksaGet(knex, ctx, params);
        case 'penawaran.dokumen_verifikasi':
            await ctx.authorize(ctx.moduleId, 'penawaran_dokumen_verifikasi');
            return pnwDokumenVerifikasi(knex, ctx, params);
        case 'penawaran.rincian_set':
            await ctx.authorize(ctx.moduleId, 'penawaran_rincian_set');
            return pnwRincianSet(knex, ctx, params);
        case 'penawaran.harga_koreksi':
            await ctx.authorize(ctx.moduleId, 'penawaran_harga_koreksi');
            return pnwHargaKoreksi(knex, ctx, params);
        case 'penawaran.periksa_set':
            await ctx.authorize(ctx.moduleId, 'penawaran_periksa_set');
            return pnwPeriksaSet(knex, ctx, params);
        case 'penilaian.get':
            await ctx.authorize(ctx.moduleId, 'penilaian_get');
            return penilaianGet(knex, ctx, params);
        case 'penilaian.simpan':
            await ctx.authorize(ctx.moduleId, 'penilaian_simpan');
            return penilaianSimpan(knex, ctx, params);
        case 'penilaian.final':
            await ctx.authorize(ctx.moduleId, 'penilaian_final');
            return penilaianFinal(knex, ctx, params);
        case 'penilaian.buka':
            await ctx.authorize(ctx.moduleId, 'penilaian_buka');
            return penilaianBuka(knex, ctx, params);
        case 'nego.get':
            await ctx.authorize(ctx.moduleId, 'nego_get');
            return negoGet(knex, ctx, params);
        case 'nego.detail':
            await ctx.authorize(ctx.moduleId, 'nego_detail');
            return negoDetail(knex, ctx, params);
        case 'nego.simpan':
            await ctx.authorize(ctx.moduleId, 'nego_simpan');
            return negoSimpan(knex, ctx, params);
        case 'nego.ba_upload':
            await ctx.authorize(ctx.moduleId, 'nego_ba_upload');
            return negoBaUpload(knex, ctx, params);
        case 'nego.ba_ajukan':
            await ctx.authorize(ctx.moduleId, 'nego_ba_ajukan');
            return negoBaAjukan(knex, ctx, params);
        case 'penetapan.get':
            await ctx.authorize(ctx.moduleId, 'penetapan_get');
            return penetapanGet(knex, ctx, params);
        case 'penetapan.rekomendasi':
            await ctx.authorize(ctx.moduleId, 'penetapan_rekomendasi');
            return penetapanRekomendasi(knex, ctx, params);
        case 'penetapan.tetapkan':
            await ctx.authorize(ctx.moduleId, 'penetapan_tetapkan');
            return penetapanTetapkan(knex, ctx, params);
        case 'penetapan.spp_upload':
            await ctx.authorize(ctx.moduleId, 'penetapan_spp_upload');
            return penetapanSppUpload(knex, ctx, params);
        case 'penetapan.batal':
            await ctx.authorize(ctx.moduleId, 'penetapan_batal');
            return penetapanBatal(knex, ctx, params);
        case 'sanggah.get':
            await ctx.authorize(ctx.moduleId, 'sanggah_get');
            return sanggahGet(knex, ctx, params);
        case 'sanggah.detail':
            await ctx.authorize(ctx.moduleId, 'sanggah_detail');
            return sanggahDetail(knex, ctx, params);
        case 'sanggah.catat':
            await ctx.authorize(ctx.moduleId, 'sanggah_catat');
            return sanggahCatat(knex, ctx, params);
        case 'sanggah.dokumen_upload':
            await ctx.authorize(ctx.moduleId, 'sanggah_dokumen_upload');
            return sanggahDokumenUpload(knex, ctx, params);
        case 'sanggah.dokumen_delete':
            await ctx.authorize(ctx.moduleId, 'sanggah_dokumen_delete');
            return sanggahDokumenDelete(knex, ctx, params);
        case 'sanggah.putuskan':
            await ctx.authorize(ctx.moduleId, 'sanggah_putuskan');
            return sanggahPutuskan(knex, ctx, params);
        case 'spk.get':
            await ctx.authorize(ctx.moduleId, 'spk_get');
            return spkGet(knex, ctx, params);
        case 'spk.kontrak_buat':
            await ctx.authorize(ctx.moduleId, 'spk_kontrak_buat');
            return spkKontrakBuat(knex, ctx, params);
        case 'spk.kontrak_ubah':
            await ctx.authorize(ctx.moduleId, 'spk_kontrak_ubah');
            return spkKontrakUbah(knex, ctx, params);
        case 'spk.simpan':
            await ctx.authorize(ctx.moduleId, 'spk_simpan');
            return spkSimpan(knex, ctx, params);
        case 'spk.dokumen_upload':
            await ctx.authorize(ctx.moduleId, 'spk_dokumen_upload');
            return spkDokumenUpload(knex, ctx, params);
        case 'spk.dokumen_delete':
            await ctx.authorize(ctx.moduleId, 'spk_dokumen_delete');
            return spkDokumenDelete(knex, ctx, params);
        // Aksi tahap: otorisasi granular stage_{kode}_{aksi} dilakukan di handleStage.
        case 'stage.open':
            return handleStage(knex, ctx, 'open', params);
        case 'stage.close':
            return handleStage(knex, ctx, 'close', params);
        case 'stage.submit':
            return handleStage(knex, ctx, 'submit', params);
        case 'stage.summary':
            return handleStage(knex, ctx, 'summary', params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
