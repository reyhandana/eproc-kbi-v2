import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { BC_MSG } from '../_shared/eprocBeautyContestHelpers.js';
import { sesiGet } from '../_shared/eprocBeautyContestService.js';
import { instansiOf, isVendorActor, requireOwnVendorId, requireUuid, type TahapCtx } from '../_shared/eprocTahapContext.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { assertChatTerbuka, BC_CHAT_MSG, BERKAS_JENIS_PENYEDIA, chatState, normalizePesan } from './chat-rules.js';
import { joinPresence, leavePresence, listOnline, notifyRoom, refreshPresence, type PresenceEntry } from './presence.js';

/** Satu baris pesan chat hasil query. */
type PesanRow = Record<string, unknown>;

/** Sesi milik tenant; penyedia hanya boleh menyentuh sesi miliknya (galat pengguna bila bukan). */
async function loadSesiRuang(
    knex: Knex,
    ctx: TahapCtx,
    sesiId: unknown,
    params: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(sesiId, BC_MSG.REQUIRED_FIELD);
    const sesi = (await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: id, instansi_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!sesi) throw errValidate(BC_MSG.SESI_NOT_FOUND);
    if (await isVendorActor(knex, ctx.userId)) {
        const own = await requireOwnVendorId(knex, ctx.userId, BC_MSG.OWN_ONLY);
        if (String(sesi.vendor_id ?? '') !== own) throw errValidate(BC_MSG.OWN_ONLY);
    }
    return sesi;
}

/** Tabel pesan chat tersedia (skrip 259); bila belum → galat ramah tanpa istilah teknis. */
async function assertTabelPesan(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('beauty_contest_pesan'))) throw errValidate(BC_CHAT_MSG.CHAT_BELUM_SIAP);
}

/** Daftar peserta online untuk pemirsa (hanya peserta ruang ini: panitia + penyedia pemilik sesi). */
function onlineView(entries: PresenceEntry[]) {
    return entries.map((e) => ({ user_id: e.userId, nama: e.nama, tipe: e.tipe, vendor_id: e.vendorId }));
}

/**
 * Bundel ruang kerja: detail sesi (dari layanan Beauty Contest) + pesan chat + peserta online + identitas pemirsa.
 * Untuk penyedia, data internal panitia (catatan sesi, berita acara/berkas internal, peserta lain) disaring.
 */
export async function ruangGet(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const bundle = (await sesiGet(knex, ctx, params)) as Record<string, unknown>;
    const sesi = bundle.sesi as Record<string, unknown> | null;
    const tenantId = await instansiOf(knex, ctx, params);
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const sayaVendorId = vendorActor ? await requireOwnVendorId(knex, ctx.userId, BC_MSG.OWN_ONLY) : null;
    if (!sesi) return { ...bundle, pesan: [], online: [], saya: { user_id: ctx.userId, vendor_id: sayaVendorId } };
    const sesiId = String(sesi.beauty_contest_sesi_id);

    // Pesan chat kronologis; tabel baru → tolerir bila skrip 259 belum dijalankan.
    const pesanRows: PesanRow[] = (await knex.schema.hasTable('beauty_contest_pesan'))
        ? ((await knex('beauty_contest_pesan')
              .where({ beauty_contest_sesi_id: sesiId, instansi_id: tenantId })
              .orderBy('created_at', 'asc')
              .select('beauty_contest_pesan_id', 'pesan_jenis', 'pesan_teks', 'pesan_balas_ke', 'created_by', 'created_at')) as PesanRow[])
        : [];

    // Nama pengirim untuk bubble chat.
    const userIds = [...new Set(pesanRows.map((p) => String(p.created_by ?? '').trim()).filter(Boolean))];
    const users = userIds.length ? ((await knex('fw_users').whereIn('user_id', userIds).select('user_id', 'nama', 'username')) as Record<string, unknown>[]) : [];
    /** Nama tampilan pengguna (fallback ke id). */
    const namaUser = (id: unknown): string => {
        const key = String(id ?? '').trim();
        const u = users.find((r) => String(r.user_id) === key);
        return String(u?.nama || u?.username || key);
    };

    // Logo penyedia untuk avatar (kolom opsional; kosong → avatar inisial).
    const logoRow = (await knex('vendor')
        .where({ vendor_id: sesi.vendor_id })
        .first('vendor_logo_url')
        .catch(() => undefined)) as Record<string, unknown> | undefined;

    // Penyedia tidak melihat catatan internal sesi, berita acara/berkas internal, maupun peserta lain.
    const sesiOut = vendorActor ? { ...sesi, sesi_catatan: null } : sesi;
    const berkasOut = vendorActor
        ? ((bundle.berkas as Record<string, unknown>[]) ?? []).filter((b) => (BERKAS_JENIS_PENYEDIA as readonly string[]).includes(String(b.berkas_jenis ?? '')))
        : bundle.berkas;

    return {
        ...bundle,
        sesi: sesiOut,
        berkas: berkasOut,
        peserta: vendorActor ? [] : bundle.peserta,
        pesan: pesanRows.map((p) => ({
            beauty_contest_pesan_id: String(p.beauty_contest_pesan_id),
            jenis: String(p.pesan_jenis ?? 'pesan'),
            teks: String(p.pesan_teks ?? ''),
            balas_ke: p.pesan_balas_ke ? String(p.pesan_balas_ke) : null,
            oleh: String(p.created_by ?? ''),
            oleh_nama: namaUser(p.created_by),
            created_at: p.created_at ?? null,
        })),
        chat: {
            state: chatState(sesi.sesi_metode, sesi.sesi_status),
            vendor_logo_url: String(logoRow?.vendor_logo_url ?? '').trim() || null,
        },
        online: onlineView(listOnline(sesiId)),
        saya: { user_id: ctx.userId, vendor_id: sayaVendorId },
    };
}

/** Pertanyaan penyedia pemilik sesi (hanya saat E-Beauty Contest berlangsung). */
export async function chatTanya(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const sesi = await loadSesiRuang(knex, ctx, params.beauty_contest_sesi_id, params);
    assertChatTerbuka(sesi.sesi_metode, sesi.sesi_status);
    await assertTabelPesan(knex);
    // Staf tidak bertanya atas nama penyedia; hanya penyedia pemilik sesi.
    if (!(await isVendorActor(knex, ctx.userId))) throw errValidate(BC_CHAT_MSG.TANYA_PENYEDIA);
    const teks = normalizePesan(params.pesan);
    const id = await simpanPesan(knex, ctx, sesi, 'tanya', teks, null, params);
    return { result: { ok: true, beauty_contest_pesan_id: id }, message: 'Pertanyaan terkirim.' };
}

/** Jawaban panitia atas satu pertanyaan penyedia (satu jawaban per pertanyaan). */
export async function chatJawab(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const sesi = await loadSesiRuang(knex, ctx, params.beauty_contest_sesi_id, params);
    assertChatTerbuka(sesi.sesi_metode, sesi.sesi_status);
    await assertTabelPesan(knex);
    if (await isVendorActor(knex, ctx.userId)) throw errValidate(BC_CHAT_MSG.PANITIA_SAJA);
    const teks = normalizePesan(params.pesan);
    const tanyaId = requireUuid(params.balas_ke, BC_CHAT_MSG.TANYA_NOT_FOUND);
    const sesiId = String(sesi.beauty_contest_sesi_id);
    const tanya = await knex('beauty_contest_pesan').where({ beauty_contest_pesan_id: tanyaId, beauty_contest_sesi_id: sesiId, pesan_jenis: 'tanya' }).first('beauty_contest_pesan_id');
    if (!tanya) throw errValidate(BC_CHAT_MSG.TANYA_NOT_FOUND);
    const sudah = await knex('beauty_contest_pesan').where({ pesan_balas_ke: tanyaId, pesan_jenis: 'jawab' }).first('beauty_contest_pesan_id');
    if (sudah) throw errValidate(BC_CHAT_MSG.SUDAH_DIJAWAB);
    const id = await simpanPesan(knex, ctx, sesi, 'jawab', teks, tanyaId, params);
    return { result: { ok: true, beauty_contest_pesan_id: id }, message: 'Jawaban terkirim.' };
}

/** Pesan bebas panitia (bukan jawaban atas pertanyaan tertentu). */
export async function chatPesan(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const sesi = await loadSesiRuang(knex, ctx, params.beauty_contest_sesi_id, params);
    assertChatTerbuka(sesi.sesi_metode, sesi.sesi_status);
    await assertTabelPesan(knex);
    if (await isVendorActor(knex, ctx.userId)) throw errValidate(BC_CHAT_MSG.PANITIA_SAJA);
    const teks = normalizePesan(params.pesan);
    const id = await simpanPesan(knex, ctx, sesi, 'pesan', teks, null, params);
    return { result: { ok: true, beauty_contest_pesan_id: id }, message: 'Pesan terkirim.' };
}

/** Simpan satu pesan lalu beri tahu peserta online lain agar memuat ulang. */
async function simpanPesan(
    knex: Knex,
    ctx: TahapCtx,
    sesi: Record<string, unknown>,
    jenis: 'pesan' | 'tanya' | 'jawab',
    teks: string,
    balasKe: string | null,
    params: Record<string, unknown> = {},
): Promise<string> {
    const id = randomUUID();
    const sesiId = String(sesi.beauty_contest_sesi_id);
    await knex('beauty_contest_pesan').insert({
        beauty_contest_pesan_id: id,
        instansi_id: await instansiOf(knex, ctx, params),
        beauty_contest_sesi_id: sesiId,
        pesan_jenis: jenis,
        pesan_teks: teks,
        pesan_balas_ke: balasKe,
        created_by: ctx.userId,
        created_at: knex.fn.now(),
    });
    notifyRoom(sesiId, 'chat', ctx.userId);
    return id;
}

/**
 * Heartbeat kehadiran di ruang: `aktif=false` = keluar. Peserta baru/keluar disiarkan ke peserta online lain;
 * balasan memuat daftar online terbaru.
 */
export async function presencePing(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const sesi = await loadSesiRuang(knex, ctx, params.beauty_contest_sesi_id, params);
    const roomId = String(sesi.beauty_contest_sesi_id);
    const aktif = !(params.aktif === false || params.aktif === 'false' || params.aktif === 0 || params.aktif === '0');

    if (!aktif) {
        if (leavePresence(roomId, ctx.userId)) notifyRoom(roomId, 'presence', ctx.userId);
        return { ok: true, online: onlineView(listOnline(roomId)) };
    }

    // Ping rutin hanya memperpanjang entri; profil (nama/tipe) di-resolve sekali saat masuk.
    if (!refreshPresence(roomId, ctx.userId)) {
        const vendorActor = await isVendorActor(knex, ctx.userId);
        const u = (await knex('fw_users').where({ user_id: ctx.userId }).first('nama', 'username')) as Record<string, unknown> | undefined;
        const baru = joinPresence(roomId, {
            userId: ctx.userId,
            nama: String(u?.nama || u?.username || ctx.userId),
            tipe: vendorActor ? 'vendor' : 'panitia',
            vendorId: vendorActor ? await requireOwnVendorId(knex, ctx.userId, BC_MSG.OWN_ONLY) : null,
        });
        if (baru) notifyRoom(roomId, 'presence', ctx.userId);
    }
    return { ok: true, online: onlineView(listOnline(roomId)) };
}
