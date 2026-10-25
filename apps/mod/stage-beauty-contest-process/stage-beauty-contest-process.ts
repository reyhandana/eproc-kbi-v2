import type { Knex } from 'knex';
import {
    berkasDelete,
    berkasUpload,
    dataList,
    presensiSet,
    presensiVerifikasi,
    sesiTransisi,
    skorSet,
} from '../_shared/eprocBeautyContestService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';
import { chatJawab, chatPesan, chatTanya, presencePing, ruangGet } from './chat-service.js';
import { notifyRoom } from './presence.js';

/** Mulai/selesaikan sesi lalu beri tahu peserta online di ruang agar status chat ikut berubah. */
async function transisiDanSiarkan(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>, aksi: 'mulai' | 'selesai') {
    const hasil = await sesiTransisi(knex, ctx, params, aksi);
    const sesiId = String(params.beauty_contest_sesi_id ?? '').trim();
    if (sesiId !== '') notifyRoom(sesiId, 'sesi', ctx.userId);
    return hasil;
}

/** Handler ruang kerja satu sesi Beauty Contest (mulai/selesai, kehadiran, penilaian, berkas, chat E-Beauty Contest). */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // RBAC wajib di setiap action.
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'beauty_contest_get':
            return ruangGet(knex, ctx, params);
        case 'beauty_contest_mulai':
            return transisiDanSiarkan(knex, ctx, params, 'mulai');
        case 'beauty_contest_selesai':
            return transisiDanSiarkan(knex, ctx, params, 'selesai');
        case 'beauty_contest_presensi_set':
            return presensiSet(knex, ctx, params);
        case 'beauty_contest_presensi_verifikasi':
            return presensiVerifikasi(knex, ctx, params);
        case 'beauty_contest_skor_set':
            return skorSet(knex, ctx, params);
        case 'beauty_contest_berkas_upload':
            return berkasUpload(knex, ctx, { ...params, jenis: params.jenis ?? 'lampiran' });
        case 'beauty_contest_berkas_delete':
            return berkasDelete(knex, ctx, params);
        case 'chat_tanya':
            return chatTanya(knex, ctx, params);
        case 'chat_jawab':
            return chatJawab(knex, ctx, params);
        case 'chat_pesan':
            return chatPesan(knex, ctx, params);
        case 'presence_ping':
            return presencePing(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
