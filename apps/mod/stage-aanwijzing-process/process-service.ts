import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import {
    AANWIJZING_MSG,
    needText,
    assertSesiBolehDibuka,
    assertSesiBolehDitutup,
    assertSesiForumTerbuka,
    sesiStatusOf,
} from '../_shared/eprocAanwijzingHelpers.js';
import { aanwijzingGet, jawab, sesiTandaiSelesai as tandaiSelesaiShared, tanyaInsert } from '../_shared/eprocAanwijzingService.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { auditSafe, isVendorActor, ownVendorId, requireUuid, type TahapCtx } from '../_shared/eprocTahapContext.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { joinPresence, leavePresence, listOnline, notifyRoom, refreshPresence, type PresenceEntry } from './presence.js';

/** Pesan pengguna ruang E-Aanwijzing. */
export const SAP_MSG = {
    PAKET_REQUIRED: 'Pilih paket pengadaan terlebih dahulu.',
    PAKET_NOT_FOUND: 'Paket pengadaan tidak ditemukan.',
    TAHAP_NOT_FOUND: 'Tahap aanwijzing tidak ditemukan pada paket ini.',
    MEETING_REQUIRED: 'Jadwal aanwijzing belum diatur. Lengkapi setup terlebih dahulu.',
    PESAN_REQUIRED: 'Pesan wajib diisi.',
    RIWAYAT_BELUM_SIAP: 'Riwayat sesi belum siap dipakai. Hubungi administrator.',
    PESAN_BELUM_SIAP: 'Fitur pesan panitia belum siap dipakai. Hubungi administrator.',
} as const;

/** Format UUID v1–v5. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Pintu masuk modul. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/**
 * Bundel ruang kerja: paket + tahap + meeting aktif + bahan materi + peserta + forum.
 */
export async function prosesGet(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId) throw errValidate(SAP_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(paketId)) throw errValidate(SAP_MSG.PAKET_NOT_FOUND);

    const paket = (await knex('paket').where({ paket_id: paketId })
        .first('paket_id', 'paket_kode', 'paket_judul', 'paket_status', 'metode_id')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(SAP_MSG.PAKET_NOT_FOUND);

    const metode = paket.metode_id
        ? ((await knex(MD_TABLE.metode)
              .where({ metode_id: paket.metode_id })
              .first('metode_nama', 'metode_kode')) as Record<string, unknown> | undefined)
        : undefined;

    const tahapIdParam = String(params.paket_tahap_id ?? '').trim();
    let tahapRow: Record<string, unknown> | undefined;
    if (tahapIdParam && UUID_RE.test(tahapIdParam)) {
        tahapRow = (await knex('paket_tahap as t')
            .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
            .where('t.paket_tahap_id', tahapIdParam)
            .where('t.paket_id', paketId)
            .first('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown> | undefined;
    }
    if (!tahapRow) {
        tahapRow = (await knex('paket_tahap as t')
            .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
            .where('t.paket_id', paketId)
            .whereRaw(`LOWER(COALESCE(mt.tahap_kode, '')) = 'aanwijzing'`)
            .orderBy('t.paket_tahap_urutan', 'asc')
            .first('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown> | undefined;
    }
    if (!tahapRow) throw errValidate(SAP_MSG.TAHAP_NOT_FOUND);

    const tahapId = String(tahapRow.paket_tahap_id);
    const detail = (await aanwijzingGet(knex, ctx as TahapCtx, { paket_tahap_id: tahapId })) as {
        aanwijzing?: Record<string, unknown> | null;
        hadir?: Record<string, unknown>[];
        forum?: Record<string, unknown>[];
        berkas?: Record<string, unknown>[];
    };
    const aw = detail?.aanwijzing ?? null;
    if (!aw) throw errValidate(SAP_MSG.MEETING_REQUIRED);

    const berkas = Array.isArray(detail?.berkas) ? detail.berkas : [];
    const bahan = berkas
        .filter((b) => String(b.aanwijzing_berkas_jenis ?? '') === 'materi')
        .map((b) => ({
            aanwijzing_berkas_id: String(b.aanwijzing_berkas_id),
            nama: String(b.aanwijzing_berkas_nama ?? 'Bahan'),
            url: String(b.aanwijzing_berkas_url ?? ''),
            created_at: b.created_at ?? null,
        }));

    const forumRows = Array.isArray(detail?.forum) ? detail.forum : [];

    // Pesan bebas panitia (di luar tanya-jawab); tabel baru → tolerir bila skrip 248 belum dijalankan.
    const pesanRows = (await knex.schema.hasTable('aanwijzing_pesan'))
        ? ((await knex('aanwijzing_pesan')
              .where({ aanwijzing_id: aw.aanwijzing_id, instansi_id: tenantId })
              .orderBy('created_at', 'asc')
              .select('aanwijzing_pesan_id', 'aanwijzing_pesan_teks', 'created_by', 'created_at')) as Record<string, unknown>[])
        : [];

    // Riwayat sesi (buka/tutup berulang); sebelum skrip 250 → satu baris turunan dari kolom jejak terakhir.
    const sesiRows = (await knex.schema.hasTable('aanwijzing_sesi'))
        ? ((await knex('aanwijzing_sesi')
              .where({ aanwijzing_id: aw.aanwijzing_id, instansi_id: tenantId })
              .orderBy('aanwijzing_sesi_dibuka_pada', 'asc')
              .select('aanwijzing_sesi_dibuka_pada', 'aanwijzing_sesi_dibuka_oleh', 'aanwijzing_sesi_ditutup_pada', 'aanwijzing_sesi_ditutup_oleh')) as Record<string, unknown>[])
        : aw.aanwijzing_sesi_dibuka_pada
          ? [aw]
          : [];

    // Nama pembuka/penutup sesi + penjawab forum untuk jejak waktu & bubble chat.
    const sesiUserIds = [
        ...new Set(
            [
                aw.aanwijzing_sesi_dibuka_oleh,
                aw.aanwijzing_sesi_ditutup_oleh,
                ...sesiRows.flatMap((r) => [r.aanwijzing_sesi_dibuka_oleh, r.aanwijzing_sesi_ditutup_oleh]),
                ...forumRows.map((f) => f.aanwijzing_dijawab_oleh),
                ...pesanRows.map((p) => p.created_by),
            ]
                .map((v) => String(v ?? '').trim())
                .filter(Boolean),
        ),
    ];
    const sesiUsers = sesiUserIds.length
        ? ((await knex('fw_users').whereIn('user_id', sesiUserIds).select('user_id', 'nama', 'username')) as Record<string, unknown>[])
        : [];

    // Logo penyedia untuk avatar pengirim pertanyaan (kolom opsional; kosong → avatar inisial).
    const forumVendorIds = [...new Set(forumRows.map((f) => String(f.vendor_id ?? '').trim()).filter(Boolean))];
    const logoRows = forumVendorIds.length
        ? ((await knex('vendor')
              .whereIn('vendor_id', forumVendorIds)
              .select('vendor_id', 'vendor_logo_url')
              .catch(() => [])) as Record<string, unknown>[])
        : [];
    const logoByVendor = new Map(logoRows.map((r) => [String(r.vendor_id), String(r.vendor_logo_url ?? '').trim()]));

    // Identitas pemirsa: menentukan bubble "milik saya" (kanan) vs orang lain (kiri).
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const sayaVendorId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    // Berita acara (khusus staf): ringkasan + tautan berkas untuk kartu di ruang; tabel baru → tolerir bila belum ada.
    let beritaAcara: { ada: boolean; nomor?: string; url?: string; nama?: string; diperbarui_pada?: unknown } = { ada: false };
    if (!vendorActor && (await knex.schema.hasTable('aanwijzing_ba'))) {
        const ba = (await knex('aanwijzing_ba as b')
            .leftJoin('aanwijzing_berkas as k', 'k.aanwijzing_berkas_id', 'b.aanwijzing_berkas_id')
            .where({ 'b.aanwijzing_id': aw.aanwijzing_id, 'b.instansi_id': tenantId })
            .first('b.aanwijzing_ba_nomor', 'b.updated_at', 'k.aanwijzing_berkas_url', 'k.aanwijzing_berkas_nama')) as Record<string, unknown> | undefined;
        if (ba) {
            beritaAcara = {
                ada: true,
                nomor: String(ba.aanwijzing_ba_nomor ?? ''),
                url: String(ba.aanwijzing_berkas_url ?? ''),
                nama: String(ba.aanwijzing_berkas_nama ?? ''),
                diperbarui_pada: ba.updated_at ?? null,
            };
        }
    }
    /** Nama tampilan pengguna untuk id (fallback ke id). */
    const namaUser = (id: unknown): string | null => {
        const key = String(id ?? '').trim();
        if (!key) return null;
        const u = sesiUsers.find((r) => String(r.user_id) === key);
        return String(u?.nama || u?.username || key);
    };

    return {
        paket: {
            paket_id: String(paket.paket_id),
            paket_kode: paket.paket_kode ?? null,
            paket_judul: paket.paket_judul ?? null,
            paket_status: paket.paket_status ?? null,
            metode_nama: metode?.metode_nama ?? null,
            metode_kode: metode?.metode_kode ? String(metode.metode_kode) : null,
        },
        tahap: {
            paket_tahap_id: tahapId,
            tahap_kode: tahapRow.tahap_kode ? String(tahapRow.tahap_kode) : 'aanwijzing',
            tahap_nama: String(tahapRow.tahap_nama ?? 'Aanwijzing'),
            status: String(tahapRow.paket_tahap_status ?? 'pending'),
        },
        aanwijzing: {
            ada: true,
            aanwijzing_id: String(aw.aanwijzing_id),
            nomor: aw.aanwijzing_nomor ?? null,
            mulai: aw.aanwijzing_mulai ?? null,
            selesai: aw.aanwijzing_selesai ?? null,
            metode: aw.aanwijzing_metode ? String(aw.aanwijzing_metode) : null,
            lokasi: aw.aanwijzing_lokasi ?? null,
            link: aw.aanwijzing_link ?? null,
            map_url: aw.aanwijzing_map_url ?? null,
            pic: aw.aanwijzing_pic ?? null,
            status: aw.aanwijzing_status ? String(aw.aanwijzing_status) : null,
            keterangan: aw.aanwijzing_keterangan ?? null,
            // Sesi E-Aanwijzing: belum | dibuka | ditutup + waktu & pelaku tercatat.
            sesi: sesiStatusOf(aw),
            sesi_dibuka_pada: aw.aanwijzing_sesi_dibuka_pada ?? null,
            sesi_dibuka_oleh: namaUser(aw.aanwijzing_sesi_dibuka_oleh),
            sesi_ditutup_pada: aw.aanwijzing_sesi_ditutup_pada ?? null,
            sesi_ditutup_oleh: namaUser(aw.aanwijzing_sesi_ditutup_oleh),
        },
        bahan,
        hadir: Array.isArray(detail?.hadir) ? detail.hadir : [],
        forum: forumRows.map((f) => ({
            ...f,
            vendor_logo_url: logoByVendor.get(String(f.vendor_id ?? '')) || null,
            dijawab_oleh_nama: namaUser(f.aanwijzing_dijawab_oleh),
        })),
        pesan: pesanRows.map((p) => ({
            aanwijzing_pesan_id: String(p.aanwijzing_pesan_id),
            teks: String(p.aanwijzing_pesan_teks ?? ''),
            oleh: String(p.created_by ?? ''),
            oleh_nama: namaUser(p.created_by),
            created_at: p.created_at ?? null,
        })),
        riwayat_sesi: sesiRows.map((r, i) => ({
            sesi_ke: i + 1,
            dibuka_pada: r.aanwijzing_sesi_dibuka_pada ?? null,
            dibuka_oleh: namaUser(r.aanwijzing_sesi_dibuka_oleh),
            ditutup_pada: r.aanwijzing_sesi_ditutup_pada ?? null,
            ditutup_oleh: namaUser(r.aanwijzing_sesi_ditutup_oleh),
        })),
        berita_acara: beritaAcara,
        online: onlineView(listOnline(String(aw.aanwijzing_id)), sayaVendorId),
        saya: { user_id: ctx.userId, vendor_id: sayaVendorId },
    };
}

/**
 * Peserta online yang boleh dilihat pemirsa: staf melihat semua; penyedia hanya panitia + dirinya
 * (identitas penyedia pesaing tidak dibuka).
 */
function onlineView(entries: PresenceEntry[], sayaVendorId: string | null) {
    return entries
        .filter((e) => sayaVendorId === null || e.tipe === 'panitia' || e.vendorId === sayaVendorId)
        .map((e) => ({ user_id: e.userId, nama: e.nama, tipe: e.tipe, vendor_id: e.vendorId }));
}

/** Meeting milik tenant berdasarkan id (galat pengguna bila tidak ditemukan). */
async function loadMeetingRuang(knex: Knex, tenantId: string, aanwijzingId: unknown): Promise<Record<string, unknown>> {
    const id = requireUuid(aanwijzingId, AANWIJZING_MSG.REQUIRED_FIELD);
    const m = (await knex('aanwijzing').where({ aanwijzing_id: id, instansi_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!m) throw errValidate(AANWIJZING_MSG.NOT_FOUND);
    return m;
}

/** Penyedia yang kehadirannya sudah dicatat otomatis di proses ini (kunci `aanwijzing:vendor`) — hindari query tiap ping. */
const hadirOtomatisDicatat = new Set<string>();

/**
 * Catat penyedia hadir otomatis saat membuka ruang ketika sesi dibuka (E-Aanwijzing).
 * Keputusan admin (tidak hadir/ditolak) dan status hadir yang sudah ada tidak ditimpa. Gagal dibiarkan senyap.
 */
async function catatHadirOtomatis(knex: Knex, tenantId: string, aanwijzingId: string, vendorId: string, userId: string): Promise<void> {
    const key = `${aanwijzingId}:${vendorId}`;
    if (hadirOtomatisDicatat.has(key)) return;
    try {
        const ada = (await knex('aanwijzing_presensi')
            .where({ aanwijzing_id: aanwijzingId, vendor_id: vendorId })
            .first('aanwijzing_presensi_id', 'aanwijzing_presensi_status')) as Record<string, unknown> | undefined;
        const now = knex.fn.now();
        if (!ada) {
            await knex('aanwijzing_presensi').insert({
                aanwijzing_presensi_id: randomUUID(),
                instansi_id: tenantId,
                aanwijzing_id: aanwijzingId,
                vendor_id: vendorId,
                aanwijzing_presensi_hadir: true,
                aanwijzing_presensi_status: 'hadir',
                aanwijzing_presensi_waktu: now,
                aanwijzing_presensi_keterangan: 'E-Aanwijzing (otomatis)',
                created_by: userId,
                updated_by: userId,
                created_at: now,
                updated_at: now,
            });
        } else if (String(ada.aanwijzing_presensi_status) === 'menunggu') {
            await knex('aanwijzing_presensi').where({ aanwijzing_presensi_id: ada.aanwijzing_presensi_id }).update({
                aanwijzing_presensi_hadir: true,
                aanwijzing_presensi_status: 'hadir',
                aanwijzing_presensi_waktu: now,
                aanwijzing_presensi_keterangan: 'E-Aanwijzing (otomatis)',
                updated_by: userId,
                updated_at: now,
            });
        }
        hadirOtomatisDicatat.add(key);
    } catch {
        // Presensi otomatis tidak boleh mengganggu chat/ping; dicoba lagi pada ping berikutnya.
    }
}

/** Buka sesi (boleh berulang setelah ditutup): periode baru tercatat di riwayat; waktu & pembuka tercatat. */
export async function sesiBuka(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const meeting = await loadMeetingRuang(knex, tenantId, params.aanwijzing_id);
    assertSesiBolehDibuka(meeting);
    // Riwayat sesi wajib ada (skrip 250); tanpa itu buka ulang akan menimpa jejak sebelumnya.
    if (!(await knex.schema.hasTable('aanwijzing_sesi'))) throw errValidate(SAP_MSG.RIWAYAT_BELUM_SIAP);
    const id = String(meeting.aanwijzing_id);
    const bukaLagi = sesiStatusOf(meeting) === 'ditutup';
    const now = knex.fn.now();
    const patch = {
        aanwijzing_status: 'berlangsung',
        aanwijzing_sesi_dibuka_pada: now,
        aanwijzing_sesi_dibuka_oleh: ctx.userId,
        // Buka ulang: kosongkan penutup sesi sebelumnya (penunjuk sesi terakhir).
        aanwijzing_sesi_ditutup_pada: null,
        aanwijzing_sesi_ditutup_oleh: null,
        updated_by: ctx.userId,
        updated_at: now,
    };
    await knex.transaction(async (trx) => {
        await trx('aanwijzing_sesi').insert({
            instansi_id: tenantId,
            aanwijzing_id: id,
            aanwijzing_sesi_dibuka_pada: now,
            aanwijzing_sesi_dibuka_oleh: ctx.userId,
        });
        await trx('aanwijzing').where({ aanwijzing_id: id }).update(patch);
    });
    await auditSafe(knex, ctx as TahapCtx, tenantId, 'aanwijzing', id, bukaLagi ? 'sesi_buka_ulang' : 'sesi_buka', meeting, patch);
    // Penyedia yang sudah menunggu di ruang saat sesi dibuka langsung tercatat hadir.
    for (const e of listOnline(id)) {
        if (e.tipe === 'vendor' && e.vendorId) await catatHadirOtomatis(knex, tenantId, id, e.vendorId, e.userId);
    }
    notifyRoom(id, 'sesi', ctx.userId);
    return {
        result: { ok: true, aanwijzing_id: id, sesi: 'dibuka' },
        message: bukaLagi ? 'Sesi dibuka kembali. Forum sudah dapat dipakai.' : 'Sesi dibuka. Forum sudah dapat dipakai.',
    };
}

/** Tutup sesi: waktu & penutup tercatat di riwayat; forum terkunci sampai sesi dibuka lagi. */
export async function sesiTutup(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const meeting = await loadMeetingRuang(knex, tenantId, params.aanwijzing_id);
    assertSesiBolehDitutup(meeting);
    if (!(await knex.schema.hasTable('aanwijzing_sesi'))) throw errValidate(SAP_MSG.RIWAYAT_BELUM_SIAP);
    const id = String(meeting.aanwijzing_id);
    const now = knex.fn.now();
    const patch = {
        aanwijzing_sesi_ditutup_pada: now,
        aanwijzing_sesi_ditutup_oleh: ctx.userId,
        updated_by: ctx.userId,
        updated_at: now,
    };
    await knex.transaction(async (trx) => {
        // Tutup periode yang masih terbuka (maksimal satu per aanwijzing).
        await trx('aanwijzing_sesi')
            .where({ aanwijzing_id: id, instansi_id: tenantId })
            .whereNull('aanwijzing_sesi_ditutup_pada')
            .update({ aanwijzing_sesi_ditutup_pada: now, aanwijzing_sesi_ditutup_oleh: ctx.userId });
        await trx('aanwijzing').where({ aanwijzing_id: id }).update(patch);
    });
    await auditSafe(knex, ctx as TahapCtx, tenantId, 'aanwijzing', id, 'sesi_tutup', meeting, patch);
    notifyRoom(id, 'sesi', ctx.userId);
    return { result: { ok: true, aanwijzing_id: id, sesi: 'ditutup' }, message: 'Sesi ditutup. Forum tidak dapat dipakai sampai sesi dibuka lagi.' };
}

/** Tandai selesai (tatap muka/daring) dari ruang kerja; berita acara baru dapat dibuat. */
export async function sesiTandaiSelesai(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const hasil = await tandaiSelesaiShared(knex, ctx as TahapCtx, params);
    const id = String((hasil as { result?: { aanwijzing_id?: string } })?.result?.aanwijzing_id ?? params.aanwijzing_id ?? '');
    if (id) notifyRoom(id, 'sesi', ctx.userId);
    return hasil;
}

/** Pertanyaan di ruang: hanya saat sesi dibuka. */
export async function tanyaDiRuang(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const meeting = await loadMeetingRuang(knex, tenantId, params.aanwijzing_id);
    assertSesiForumTerbuka(meeting);
    const hasil = await tanyaInsert(knex, ctx as TahapCtx, params);
    // Penyedia yang bertanya otomatis tercatat hadir (staf yang bertanya atas nama penyedia tidak dihitung).
    if (await isVendorActor(knex, ctx.userId)) {
        const vid = await ownVendorId(knex, ctx.userId);
        if (vid) await catatHadirOtomatis(knex, tenantId, String(meeting.aanwijzing_id), vid, ctx.userId);
    }
    notifyRoom(String(meeting.aanwijzing_id), 'chat', ctx.userId);
    return hasil;
}

/** Jawaban di ruang: hanya saat sesi dibuka (setelah ditutup tidak ada yang dapat menjawab). */
export async function jawabDiRuang(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const tjId = requireUuid(params.aanwijzing_tanya_jawab_id, AANWIJZING_MSG.REQUIRED_FIELD);
    const tj = (await knex('aanwijzing_tanya_jawab')
        .where({ aanwijzing_tanya_jawab_id: tjId, instansi_id: tenantId })
        .first('aanwijzing_id')) as { aanwijzing_id: string } | undefined;
    if (!tj) throw errValidate(AANWIJZING_MSG.TJ_NOT_FOUND);
    const meeting = await loadMeetingRuang(knex, tenantId, tj.aanwijzing_id);
    assertSesiForumTerbuka(meeting);
    const hasil = await jawab(knex, ctx as TahapCtx, params);
    notifyRoom(String(meeting.aanwijzing_id), 'chat', ctx.userId);
    return hasil;
}

/** Pesan bebas panitia di chat (di luar tanya-jawab): hanya saat sesi dibuka. */
export async function pesanKirim(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const meeting = await loadMeetingRuang(knex, tenantId, params.aanwijzing_id);
    assertSesiForumTerbuka(meeting);
    // Tabel baru (skrip 248): bila belum ada, beri pesan ramah tanpa istilah teknis.
    if (!(await knex.schema.hasTable('aanwijzing_pesan'))) throw errValidate(SAP_MSG.PESAN_BELUM_SIAP);
    const teks = needText(params.pesan, SAP_MSG.PESAN_REQUIRED);
    const id = randomUUID();
    await knex('aanwijzing_pesan').insert({
        aanwijzing_pesan_id: id,
        instansi_id: tenantId,
        aanwijzing_id: meeting.aanwijzing_id,
        aanwijzing_pesan_teks: teks,
        created_by: ctx.userId,
        created_at: knex.fn.now(),
    });
    notifyRoom(String(meeting.aanwijzing_id), 'chat', ctx.userId);
    return { result: { ok: true, aanwijzing_pesan_id: id }, message: 'Pesan terkirim.' };
}

/**
 * Heartbeat kehadiran di ruang: `aktif=false` = keluar. Peserta baru/keluar disiarkan ke peserta online lain;
 * balasan memuat daftar online terbaru untuk pemirsa.
 */
export async function presencePing(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const meeting = await loadMeetingRuang(knex, tenantId, params.aanwijzing_id);
    const roomId = String(meeting.aanwijzing_id);
    const aktif = !(params.aktif === false || params.aktif === 'false' || params.aktif === 0 || params.aktif === '0');
    const tc = ctx as TahapCtx;

    const vendorActor = await isVendorActor(knex, ctx.userId);
    const sayaVendorId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;

    if (!aktif) {
        if (leavePresence(roomId, ctx.userId)) notifyRoom(roomId, 'presence', ctx.userId);
        return { ok: true, online: onlineView(listOnline(roomId), sayaVendorId) };
    }

    // Penyedia yang membuka ruang saat sesi dibuka tercatat hadir (idempoten, tidak query ulang per ping).
    if (vendorActor && sayaVendorId && sesiStatusOf(meeting) === 'dibuka') {
        await catatHadirOtomatis(knex, tenantId, roomId, sayaVendorId, ctx.userId);
    }

    // Ping rutin hanya memperpanjang entri; profil (nama/tipe) di-resolve sekali saat masuk.
    if (!refreshPresence(roomId, ctx.userId)) {
        const u = (await knex('fw_users').where({ user_id: ctx.userId }).first('nama', 'username')) as Record<string, unknown> | undefined;
        const baru = joinPresence(roomId, {
            userId: tc.userId,
            nama: String(u?.nama || u?.username || ctx.userId),
            tipe: vendorActor ? 'vendor' : 'panitia',
            vendorId: sayaVendorId,
        });
        if (baru) notifyRoom(roomId, 'presence', ctx.userId);
    }
    return { ok: true, online: onlineView(listOnline(roomId), sayaVendorId) };
}
