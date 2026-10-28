import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    AANWIJZING_MSG,
    AANWIJZING_METODE,
    AANWIJZING_STATUS,
    AANWIJZING_STATUS_AKTIF,
    BERKAS_JENIS,
    assertBolehDibatalkan,
    assertBolehDitandaiSelesai,
    PRESENSI_STATUS,
    formatAanwijzingNomor,
    isAanwijzingAktif,
    isHadirStatus,
    needText,
    normalizeAanwijzingAkses,
    optText,
    parseWaktu,
    pickEnum,
    parseStatusFilter,
    requireAlasanFor,
    resolveAanwijzingSort,
    validateJadwal,
} from './eprocAanwijzingHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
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
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

/** Notifikasi non-kritis ke penyedia; tautan membuka modul aanwijzing. */
async function notifyVendor(knex: Knex, vendorId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    await notifyVendorUser(knex, { vendorId, moduleId: 'stage-aanwijzing', entityType: 'aanwijzing', entityId, judul, pesan });
}

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['aanwijzing', 'aanwijzing_presensi', 'aanwijzing_tanya_jawab', 'aanwijzing_berkas', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(AANWIJZING_MSG.NOT_AVAILABLE);
        }
    }
}

/** Meeting aanwijzing milik tenant (galat bila belum ada). */
async function loadMeeting(knex: Knex, tenantId: string, aanwijzingId: string): Promise<Record<string, unknown>> {
    const m = (await knex('aanwijzing').where({ aanwijzing_id: aanwijzingId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!m) {
        throw errValidate(AANWIJZING_MSG.NOT_FOUND);
    }
    return m;
}

/** Aanwijzing selesai/dibatalkan tidak menerima presensi/pertanyaan baru. */
function assertOpen(meeting: Record<string, unknown>): void {
    const st = String(meeting.aanwijzing_status);
    if (st === 'selesai') throw errValidate(AANWIJZING_MSG.SELESAI);
    if (st === 'dibatalkan') throw errValidate(AANWIJZING_MSG.DIBATALKAN);
}

/** Meeting aktif (dijadwalkan|berlangsung) untuk satu tahap, atau undefined. */
async function loadActiveMeeting(
    knex: Knex,
    tenantId: string,
    paketTahapId: string,
): Promise<Record<string, unknown> | undefined> {
    return (await knex('aanwijzing')
        .where({ paket_tahap_id: paketTahapId, tenant_id: tenantId })
        .whereIn('aanwijzing_status', [...AANWIJZING_STATUS_AKTIF])
        .orderBy('created_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
}

/** Semua meeting tahap (aktif + riwayat), terbaru dulu. */
async function listMeetingsByTahap(
    knex: Knex,
    tenantId: string,
    paketTahapId: string,
): Promise<Record<string, unknown>[]> {
    return (await knex('aanwijzing')
        .where({ paket_tahap_id: paketTahapId, tenant_id: tenantId })
        .orderBy('created_at', 'desc')) as Record<string, unknown>[];
}

/** Bentuk ringkas baris aanwijzing untuk API. */
function mapMeetingBrief(aw: Record<string, unknown>) {
    return {
        ada: true,
        aanwijzing_id: String(aw.aanwijzing_id),
        nomor: aw.aanwijzing_nomor ?? null,
        keterangan: aw.aanwijzing_keterangan ?? null,
        mulai: aw.aanwijzing_mulai ?? null,
        selesai: aw.aanwijzing_selesai ?? null,
        metode: aw.aanwijzing_metode ? String(aw.aanwijzing_metode) : null,
        lokasi: aw.aanwijzing_lokasi ?? null,
        link: aw.aanwijzing_link ?? null,
        map_url: aw.aanwijzing_map_url ?? null,
        pic: aw.aanwijzing_pic ?? null,
        pic_wa: aw.aanwijzing_pic_wa ?? null,
        status: aw.aanwijzing_status ? String(aw.aanwijzing_status) : null,
        catatan: aw.aanwijzing_catatan ?? null,
        dibatalkan_pada: aw.dibatalkan_pada ?? null,
        dibatalkan_alasan: aw.dibatalkan_alasan ?? null,
        created_at: aw.created_at ?? null,
    };
}

/** Detail aanwijzing satu tahap: jadwal, daftar hadir (undangan ∪ kandidat ∪ presensi), forum, finalisasi, berkas. */
export async function aanwijzingGet(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const paketTahapId = requireUuid(params.paket_tahap_id, AANWIJZING_MSG.REQUIRED_FIELD);
    const tahap = (await knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId })
        .first('pt.paket_id', 'pt.paket_tahap_status', 'p.paket_judul', 'p.paket_kode', 'p.paket_status')) as
        | { paket_id: string; paket_tahap_status: string; paket_judul?: string; paket_kode?: string; paket_status?: string }
        | undefined;
    if (!tahap) {
        throw errValidate(AANWIJZING_MSG.TAHAP_NOT_FOUND);
    }
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    // Own-data: penyedia hanya boleh membuka tahap paket yang ia ikuti (undangan/apply).
    if (vendorActor) {
        const ikut = ownId ? await knex('tender_undangan').where({ paket_id: tahap.paket_id, vendor_id: ownId, tenant_id: tenantId }).first('vendor_id') : undefined;
        if (!ikut) {
            throw errValidate(TAHAP_MSG.BUKAN_PESERTA);
        }
    }
    const paket = { paket_id: tahap.paket_id, paket_judul: tahap.paket_judul ?? '', paket_kode: tahap.paket_kode ?? '', paket_status: tahap.paket_status ?? '' };
    const semua = await listMeetingsByTahap(knex, tenantId, paketTahapId);
    const meeting = semua.find((m) => isAanwijzingAktif(m.aanwijzing_status)) ?? undefined;
    const riwayat = semua
        .filter((m) => !isAanwijzingAktif(m.aanwijzing_status))
        .map((m) => mapMeetingBrief(m));
    if (!meeting) {
        return {
            aanwijzing: null,
            riwayat,
            paket,
            paket_id: tahap.paket_id,
            tahap_status: tahap.paket_tahap_status,
            hadir: [],
            forum: [],
            finalisasi: [],
            berkas: [],
        };
    }
    const mid = String(meeting.aanwijzing_id);

    // Peserta: penyedia diundang + kandidat paket + yang sudah presensi (tanpa duplikat).
    const peserta = await knex.raw(
        `SELECT v.vendor_id, v.vendor_nama, vd.vendor_nib, v.vendor_alamat,
                p.aanwijzing_presensi_id, p.aanwijzing_presensi_status AS status, p.aanwijzing_presensi_hadir AS hadir,
                p.aanwijzing_presensi_waktu AS waktu, p.aanwijzing_presensi_keterangan AS keterangan,
                p.aanwijzing_presensi_bukti_url AS bukti_url, p.aanwijzing_presensi_alasan AS alasan
           FROM vendor v
           LEFT JOIN vendor_detail vd ON vd.vendor_id = v.vendor_id
           LEFT JOIN aanwijzing_presensi p ON p.vendor_id = v.vendor_id AND p.aanwijzing_id = ?
          WHERE v.tenant_id = ? AND v.vendor_id IN (
                SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM aanwijzing_presensi WHERE aanwijzing_id = ?)
          ORDER BY v.vendor_nama ASC`,
        [mid, tenantId, tahap.paket_id, tenantId, tahap.paket_id, tenantId, mid],
    );
    let hadir = (peserta.rows ?? []) as Record<string, unknown>[];
    if (vendorActor) {
        hadir = hadir.filter((r) => String(r.vendor_id) === ownId);
    }

    let forumQ = knex('aanwijzing_tanya_jawab as tj')
        .leftJoin('vendor as v', 'v.vendor_id', 'tj.vendor_id')
        .where({ 'tj.aanwijzing_id': mid, 'tj.tenant_id': tenantId });
    if (vendorActor) {
        // Penyedia melihat pertanyaannya sendiri dan butir yang sudah difinalisasi.
        forumQ = forumQ.andWhere((b) => {
            void b.where('tj.vendor_id', ownId).orWhere('tj.aanwijzing_final', true);
        });
    }
    const forum = await forumQ.orderBy('tj.created_at', 'asc').select(
        'tj.aanwijzing_tanya_jawab_id',
        'tj.vendor_id',
        'v.vendor_nama',
        'tj.aanwijzing_pertanyaan',
        'tj.aanwijzing_jawaban',
        'tj.aanwijzing_dijawab_pada',
        'tj.aanwijzing_dijawab_oleh',
        'tj.aanwijzing_final',
        'tj.aanwijzing_final_pertanyaan',
        'tj.aanwijzing_final_jawaban',
        'tj.created_at',
    );
    const finalisasi = (forum as Record<string, unknown>[]).filter((f) => f.aanwijzing_final === true);
    const berkas = await knex('aanwijzing_berkas')
        .where({ aanwijzing_id: mid, tenant_id: tenantId })
        .orderBy('created_at', 'desc')
        .select('aanwijzing_berkas_id', 'aanwijzing_berkas_jenis', 'aanwijzing_berkas_nama', 'aanwijzing_berkas_url', 'created_at');

    return {
        aanwijzing: meeting,
        riwayat,
        paket,
        paket_id: tahap.paket_id,
        tahap_status: tahap.paket_tahap_status,
        hadir,
        forum,
        finalisasi,
        berkas,
    };
}

/**
 * Buat/ubah jadwal & acara aanwijzing aktif per tahap.
 * Bila meeting aktif ada → update; bila tidak (baru / setelah batal) → insert baru (riwayat tetap).
 */
export async function aanwijzingUpsert(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const paketTahapId = requireUuid(params.paket_tahap_id, AANWIJZING_MSG.REQUIRED_FIELD);
    const tahap = (await knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId })
        .first('pt.paket_id', 'p.tahun_anggaran')) as { paket_id: string; tahun_anggaran?: number } | undefined;
    if (!tahap) {
        throw errValidate(AANWIJZING_MSG.TAHAP_NOT_FOUND);
    }
    const mulai = parseWaktu(params.aanwijzing_mulai);
    const selesai = parseWaktu(params.aanwijzing_selesai);
    validateJadwal(mulai, selesai);
    // Meeting aktif saat ini (bila ada); statusnya dipertahankan ketika form tidak mengirim status.
    const existing = await loadActiveMeeting(knex, tenantId, paketTahapId);
    const statusIn = pickEnum(
        params.aanwijzing_status ?? existing?.aanwijzing_status,
        AANWIJZING_STATUS,
        'dijadwalkan',
        AANWIJZING_MSG.STATUS_INVALID,
    );
    // Upsert hanya untuk status aktif — jangan set dibatalkan/selesai lewat form setup.
    const statusAktif = isAanwijzingAktif(statusIn) ? statusIn : 'dijadwalkan';
    const metode = pickEnum(params.aanwijzing_metode, AANWIJZING_METODE, 'offline', AANWIJZING_MSG.METODE_INVALID);
    const akses = normalizeAanwijzingAkses(metode, {
        lokasi: params.aanwijzing_lokasi,
        link: params.aanwijzing_link,
        map_url: params.aanwijzing_map_url,
    });
    const values = {
        aanwijzing_keterangan: optText(params.aanwijzing_keterangan),
        aanwijzing_mulai: mulai,
        aanwijzing_jadwal: mulai,
        aanwijzing_selesai: selesai,
        aanwijzing_metode: metode,
        aanwijzing_lokasi: akses.lokasi,
        aanwijzing_link: akses.link,
        aanwijzing_map_url: akses.map_url,
        aanwijzing_pic: optText(params.aanwijzing_pic, 150),
        aanwijzing_pic_wa: optText(params.aanwijzing_pic_wa, 40),
        aanwijzing_catatan: optText(params.aanwijzing_catatan),
        aanwijzing_status: statusAktif,
    };
    const now = knex.fn.now();
    if (existing) {
        const id = String(existing.aanwijzing_id);
        await knex('aanwijzing').where({ aanwijzing_id: id }).update({ ...values, updated_by: ctx.userId, updated_at: now });
        await audit(knex, ctx, tenantId, 'aanwijzing', id, 'update', existing, values);
        return { result: { ok: true, aanwijzing_id: id }, message: 'Aanwijzing diperbarui.' };
    }
    const id = randomUUID();
    await knex.transaction(async (trx) => {
        // Urut nomor per tenant+tahun, dikunci agar tidak bentrok saat dibuat bersamaan.
        const tahun = Number(tahap.tahun_anggaran) || new Date().getFullYear();
        await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`aanwijzing:${tenantId}:${String(tahun)}`]);
        const row = (await trx('aanwijzing').where({ tenant_id: tenantId }).whereRaw("aanwijzing_nomor LIKE ?", [`AANW-${String(tahun)}-%`]).count({ c: '*' }).first()) as { c?: string | number };
        const nomor = formatAanwijzingNomor(tahun, Number(row?.c ?? 0) + 1);
        await trx('aanwijzing').insert({
            aanwijzing_id: id,
            tenant_id: tenantId,
            paket_tahap_id: paketTahapId,
            aanwijzing_nomor: nomor,
            ...values,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    });
    await audit(knex, ctx, tenantId, 'aanwijzing', id, 'insert', null, values);
    return { result: { ok: true, aanwijzing_id: id }, message: 'Aanwijzing dijadwalkan.' };
}

/** Batalkan meeting aktif → status dibatalkan (riwayat); boleh buat aanwijzing baru. */
export async function aanwijzingBatal(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const alasan = needText(params.alasan ?? params.dibatalkan_alasan, AANWIJZING_MSG.BATAL_ALASAN);
    let meeting: Record<string, unknown> | undefined;
    const idParam = String(params.aanwijzing_id ?? '').trim();
    if (idParam) {
        meeting = await loadMeeting(knex, tenantId, requireUuid(params.aanwijzing_id, AANWIJZING_MSG.REQUIRED_FIELD));
    } else {
        const paketTahapId = requireUuid(params.paket_tahap_id, AANWIJZING_MSG.REQUIRED_FIELD);
        meeting = await loadActiveMeeting(knex, tenantId, paketTahapId);
    }
    if (!meeting) throw errValidate(AANWIJZING_MSG.NOT_FOUND);
    // Hanya aktif & belum dimulai (sesi belum pernah dibuka, status belum berlangsung).
    assertBolehDibatalkan(meeting);
    const id = String(meeting.aanwijzing_id);
    const now = knex.fn.now();
    const patch = {
        aanwijzing_status: 'dibatalkan',
        dibatalkan_pada: now,
        dibatalkan_oleh: ctx.userId,
        dibatalkan_alasan: alasan,
        updated_by: ctx.userId,
        updated_at: now,
    };
    await knex('aanwijzing').where({ aanwijzing_id: id }).update(patch);
    await audit(knex, ctx, tenantId, 'aanwijzing', id, 'batal', meeting, patch);
    return {
        result: { ok: true, aanwijzing_id: id, status: 'dibatalkan' },
        message: 'Aanwijzing dibatalkan. Anda dapat membuat aanwijzing baru; riwayat tetap tersimpan.',
    };
}

/**
 * Tandai sesi tatap muka/daring selesai (mengisi penutup sesi).
 * E-Aanwijzing diselesaikan lewat tutup sesi di ruang. Setelah ini berita acara dapat dibuat.
 */
export async function sesiTandaiSelesai(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const meeting = await loadMeeting(knex, tenantId, requireUuid(params.aanwijzing_id, AANWIJZING_MSG.REQUIRED_FIELD));
    assertBolehDitandaiSelesai(meeting);
    const id = String(meeting.aanwijzing_id);
    const now = knex.fn.now();
    // Belum pernah dibuka → jejak buka memakai waktu mulai jadwal agar riwayat sesi utuh.
    const dibukaPada = meeting.aanwijzing_sesi_dibuka_pada ?? meeting.aanwijzing_mulai ?? now;
    const patch = {
        aanwijzing_status: String(meeting.aanwijzing_status) === 'dijadwalkan' ? 'berlangsung' : meeting.aanwijzing_status,
        aanwijzing_sesi_dibuka_pada: dibukaPada,
        aanwijzing_sesi_dibuka_oleh: meeting.aanwijzing_sesi_dibuka_oleh ?? ctx.userId,
        aanwijzing_sesi_ditutup_pada: now,
        aanwijzing_sesi_ditutup_oleh: ctx.userId,
        updated_by: ctx.userId,
        updated_at: now,
    };
    await knex.transaction(async (trx) => {
        if (await trx.schema.hasTable('aanwijzing_sesi')) {
            await trx('aanwijzing_sesi').insert({
                tenant_id: tenantId,
                aanwijzing_id: id,
                aanwijzing_sesi_dibuka_pada: dibukaPada,
                aanwijzing_sesi_dibuka_oleh: meeting.aanwijzing_sesi_dibuka_oleh ?? ctx.userId,
                aanwijzing_sesi_ditutup_pada: now,
                aanwijzing_sesi_ditutup_oleh: ctx.userId,
            });
        }
        await trx('aanwijzing').where({ aanwijzing_id: id }).update(patch);
    });
    await audit(knex, ctx, tenantId, 'aanwijzing', id, 'sesi_tandai_selesai', meeting, patch);
    return { result: { ok: true, aanwijzing_id: id, sesi: 'ditutup' }, message: 'Sesi ditandai selesai. Berita acara sudah dapat disusun.' };
}

/** Kirim kehadiran (penyedia: miliknya; staf: atas nama penyedia) dengan keterangan + bukti; menunggu verifikasi. */
export async function presensiSet(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const meeting = await loadMeeting(knex, tenantId, requireUuid(params.aanwijzing_id, AANWIJZING_MSG.REQUIRED_FIELD));
    assertOpen(meeting);
    const vendorId = await resolveActorVendor(knex, ctx, params.vendor_id);
    await assertVendorActive(knex, tenantId, vendorId);
    const buktiUrl = optText(params.bukti_url, 1000);
    // Penyedia hanya boleh melampirkan berkas dari folder penyimpanannya sendiri.
    if (buktiUrl !== null && (await isVendorActor(knex, ctx.userId)) && !urlInVendorFolder(buktiUrl, vendorId)) {
        throw errValidate(AANWIJZING_MSG.BERKAS_INVALID);
    }
    const values = {
        aanwijzing_presensi_hadir: true,
        aanwijzing_presensi_status: 'menunggu',
        aanwijzing_presensi_waktu: knex.fn.now(),
        aanwijzing_presensi_keterangan: optText(params.keterangan),
        aanwijzing_presensi_bukti_url: buktiUrl,
        aanwijzing_presensi_alasan: null,
        aanwijzing_presensi_diverifikasi_oleh: null,
        aanwijzing_presensi_diverifikasi_pada: null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    const existing = (await knex('aanwijzing_presensi').where({ aanwijzing_id: meeting.aanwijzing_id, vendor_id: vendorId }).first()) as Record<string, unknown> | undefined;
    if (existing) {
        const pid = String(existing.aanwijzing_presensi_id);
        await knex('aanwijzing_presensi').where({ aanwijzing_presensi_id: pid }).update(values);
        return { result: { ok: true, aanwijzing_presensi_id: pid }, message: 'Kehadiran diperbarui, menunggu verifikasi.' };
    }
    const pid = randomUUID();
    await knex('aanwijzing_presensi').insert({
        aanwijzing_presensi_id: pid,
        tenant_id: tenantId,
        aanwijzing_id: meeting.aanwijzing_id,
        vendor_id: vendorId,
        ...values,
        created_by: ctx.userId,
        created_at: knex.fn.now(),
    });
    return { result: { ok: true, aanwijzing_presensi_id: pid }, message: 'Kehadiran terkirim, menunggu verifikasi.' };
}

/** Panitia memverifikasi kehadiran: hadir / tidak hadir / ditolak (+ alasan). */
export async function presensiVerifikasi(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const pid = requireUuid(params.aanwijzing_presensi_id, AANWIJZING_MSG.REQUIRED_FIELD);
    const status = pickEnum(params.status, PRESENSI_STATUS.filter((s) => s !== 'menunggu'), 'hadir', AANWIJZING_MSG.STATUS_INVALID);
    const alasan = String(params.alasan ?? '').trim();
    requireAlasanFor(status, alasan);
    const row = (await knex('aanwijzing_presensi').where({ aanwijzing_presensi_id: pid, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(AANWIJZING_MSG.PRESENSI_NOT_FOUND);
    }
    await knex('aanwijzing_presensi').where({ aanwijzing_presensi_id: pid }).update({
        aanwijzing_presensi_status: status,
        aanwijzing_presensi_hadir: isHadirStatus(status),
        aanwijzing_presensi_alasan: alasan === '' ? null : alasan,
        aanwijzing_presensi_diverifikasi_oleh: ctx.userId,
        aanwijzing_presensi_diverifikasi_pada: knex.fn.now(),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'aanwijzing_presensi', pid, 'verifikasi', { status: row.aanwijzing_presensi_status }, { status, alasan });
    await notifyVendor(knex, String(row.vendor_id), 'Verifikasi kehadiran aanwijzing', `Kehadiran Anda: ${status.replace('_', ' ')}${alasan ? ` — ${alasan}` : ''}`, pid);
    return { result: { ok: true, aanwijzing_presensi_id: pid, status }, message: 'Verifikasi kehadiran disimpan.' };
}

/** Pertanyaan penyedia di forum (penyedia: miliknya; staf: atas nama penyedia). */
export async function tanyaInsert(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const meeting = await loadMeeting(knex, tenantId, requireUuid(params.aanwijzing_id, AANWIJZING_MSG.REQUIRED_FIELD));
    assertOpen(meeting);
    const vendorId = await resolveActorVendor(knex, ctx, params.vendor_id);
    await assertVendorActive(knex, tenantId, vendorId);
    const pertanyaan = needText(params.pertanyaan, AANWIJZING_MSG.PERTANYAAN_REQUIRED);
    const id = randomUUID();
    await knex('aanwijzing_tanya_jawab').insert({
        aanwijzing_tanya_jawab_id: id,
        tenant_id: tenantId,
        aanwijzing_id: meeting.aanwijzing_id,
        vendor_id: vendorId,
        aanwijzing_pertanyaan: pertanyaan,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    return { result: { ok: true, aanwijzing_tanya_jawab_id: id }, message: 'Pertanyaan terkirim.' };
}

/** Panitia menjawab pertanyaan; mencatat penjawab dan memberi tahu penyedia. */
export async function jawab(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tjId = requireUuid(params.aanwijzing_tanya_jawab_id, AANWIJZING_MSG.REQUIRED_FIELD);
    const jawaban = needText(params.jawaban, AANWIJZING_MSG.JAWABAN_REQUIRED);
    const row = (await knex('aanwijzing_tanya_jawab').where({ aanwijzing_tanya_jawab_id: tjId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(AANWIJZING_MSG.TJ_NOT_FOUND);
    }
    await knex('aanwijzing_tanya_jawab').where({ aanwijzing_tanya_jawab_id: tjId }).update({
        aanwijzing_jawaban: jawaban,
        aanwijzing_dijawab_oleh: ctx.userId,
        aanwijzing_dijawab_pada: knex.fn.now(),
        approved_by: ctx.userId,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await notifyVendor(knex, String(row.vendor_id), 'Jawaban aanwijzing', jawaban, tjId);
    return { result: { ok: true, aanwijzing_tanya_jawab_id: tjId }, message: 'Jawaban disimpan.' };
}

/** Tandai/ubah/cabut butir tanya-jawab final; teks final default dari pertanyaan & jawaban asli. */
export async function finalisasiSet(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tjId = requireUuid(params.aanwijzing_tanya_jawab_id, AANWIJZING_MSG.REQUIRED_FIELD);
    const row = (await knex('aanwijzing_tanya_jawab').where({ aanwijzing_tanya_jawab_id: tjId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(AANWIJZING_MSG.TJ_NOT_FOUND);
    }
    const jadiFinal = params.final === undefined ? true : params.final === true || params.final === 'true' || params.final === 1;
    if (!jadiFinal) {
        await knex('aanwijzing_tanya_jawab').where({ aanwijzing_tanya_jawab_id: tjId }).update({
            aanwijzing_final: false, aanwijzing_final_pertanyaan: null, aanwijzing_final_jawaban: null, updated_by: ctx.userId, updated_at: knex.fn.now(),
        });
        return { result: { ok: true }, message: 'Butir dikeluarkan dari finalisasi.' };
    }
    const fp = optText(params.final_pertanyaan) ?? String(row.aanwijzing_pertanyaan ?? '');
    const fj = optText(params.final_jawaban) ?? String(row.aanwijzing_jawaban ?? '');
    if (fj.trim() === '') {
        throw errValidate(AANWIJZING_MSG.JAWABAN_REQUIRED);
    }
    await knex('aanwijzing_tanya_jawab').where({ aanwijzing_tanya_jawab_id: tjId }).update({
        aanwijzing_final: true, aanwijzing_final_pertanyaan: fp, aanwijzing_final_jawaban: fj, updated_by: ctx.userId, updated_at: knex.fn.now(),
    });
    return { result: { ok: true }, message: 'Finalisasi disimpan.' };
}

/** Unggah berkas: `untuk=bukti` hanya mengembalikan URL (bukti presensi); selain itu disimpan sebagai berkas aanwijzing. */
export async function berkasUpload(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const meeting = await loadMeeting(knex, tenantId, requireUuid(params.aanwijzing_id, AANWIJZING_MSG.REQUIRED_FIELD));
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const buffer = params.file as Buffer;
    // Penyedia: hanya bukti kehadiran, disimpan di folder penyedia sendiri; staf: folder aanwijzing.
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    if (vendorActor && (!ownId || String(params.untuk ?? '') !== 'bukti')) {
        throw errValidate(AANWIJZING_MSG.OWN_ONLY);
    }
    const url = await saveVendorFile(ownId ?? `aanwijzing_${String(meeting.aanwijzing_id)}`, info.purpose, info.ext, buffer);
    const nama = String(params.file_name ?? '').trim() || 'Berkas';
    if (String(params.untuk ?? '') === 'bukti') {
        return { result: { ok: true, url, nama }, message: 'Berkas diunggah.' };
    }
    const jenis = pickEnum(params.jenis, BERKAS_JENIS, 'lainnya', AANWIJZING_MSG.STATUS_INVALID);
    const id = randomUUID();
    await knex('aanwijzing_berkas').insert({
        aanwijzing_berkas_id: id,
        tenant_id: tenantId,
        aanwijzing_id: meeting.aanwijzing_id,
        aanwijzing_berkas_jenis: jenis,
        aanwijzing_berkas_nama: optText(params.nama, 255) ?? nama,
        aanwijzing_berkas_url: url,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    return { result: { ok: true, aanwijzing_berkas_id: id, url }, message: 'Berkas ditambahkan.' };
}

/** Hapus berkas aanwijzing. */
export async function berkasDelete(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const id = requireUuid(params.aanwijzing_berkas_id, AANWIJZING_MSG.REQUIRED_FIELD);
    const n = await knex('aanwijzing_berkas').where({ aanwijzing_berkas_id: id, tenant_id: tenantId }).del();
    if (!n) {
        throw errValidate(AANWIJZING_MSG.BERKAS_NOT_FOUND);
    }
    return { result: { ok: true }, message: 'Berkas dihapus.' };
}

/** Pintu masuk modul: tidak ada data selain izin akses. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/**
 * Daftar aanwijzing per paket (baris = satu tahap aanwijzing).
 * Staf melihat semua paket diumumkan; penyedia hanya paket yang diikuti dan sudah dijadwalkan.
 * Ringkasan (`summary`) mengikuti pencarian + tahun tetapi mengabaikan filter status.
 */
export async function aanwijzingList(knex: Knex, ctx: AanwijzingCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params, 20);
    const keyword = String(params.keyword ?? '').trim();
    const status = parseStatusFilter(params.status);
    const tahun = Number(params.tahun) || 0;
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    if (vendorActor && !ownId) {
        throw errValidate(AANWIJZING_MSG.OWN_ONLY);
    }

    /** Query dasar: 1 baris per tahap; meeting = aktif bila ada, else riwayat terbaru. */
    const base = () => {
        let q = knex('paket_tahap as pt')
            .join('md_tahap as t', 't.tahap_id', 'pt.tahap_id')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .leftJoin(
                knex.raw(`LATERAL (
                    SELECT * FROM aanwijzing ax
                    WHERE ax.paket_tahap_id = pt.paket_tahap_id AND ax.tenant_id = pt.tenant_id
                    ORDER BY CASE WHEN ax.aanwijzing_status IN ('dijadwalkan','berlangsung') THEN 0 ELSE 1 END,
                             ax.created_at DESC
                    LIMIT 1
                ) a ON true`),
            )
            .where('pt.tenant_id', tenantId)
            .where('t.tahap_kode', 'aanwijzing')
            .whereNotIn('p.paket_status', ['draft', 'dibatalkan']);
        if (tahun > 0) {
            q = q.where('p.tahun_anggaran', tahun);
        }
        if (vendorActor) {
            q = q.whereNotNull('a.aanwijzing_id').whereIn('p.paket_id', knex('tender_undangan').where({ vendor_id: ownId, tenant_id: tenantId }).select('paket_id'));
        }
        return applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 'a.aanwijzing_nomor', 'a.aanwijzing_lokasi']);
    };
    /** Terapkan filter status daftar (`belum` = belum pernah ada baris meeting). */
    const withStatus = <T extends Knex.QueryBuilder>(q: T): T =>
        (status === '' ? q : status === 'belum' ? (q.whereNull('a.aanwijzing_id') as T) : (q.where('a.aanwijzing_status', status) as T));

    const totalRow = (await withStatus(base()).count({ c: '*' }).first()) as { c?: string | number } | undefined;
    const total = Number(totalRow?.c ?? 0);

    const sort = resolveAanwijzingSort(params.sort_field, params.sort_order);
    let q = withStatus(base()).select(
        'pt.paket_tahap_id',
        'pt.paket_tahap_status',
        'p.paket_id',
        'p.paket_kode',
        'p.paket_judul',
        'p.paket_status',
        'p.tahun_anggaran',
        'a.aanwijzing_id',
        'a.aanwijzing_nomor',
        'a.aanwijzing_mulai',
        'a.aanwijzing_selesai',
        'a.aanwijzing_metode',
        'a.aanwijzing_lokasi',
        'a.aanwijzing_status',
        knex.raw('(SELECT COUNT(*)::int FROM aanwijzing_presensi ap WHERE ap.aanwijzing_id = a.aanwijzing_id AND ap.aanwijzing_presensi_status = ?) AS jumlah_hadir', ['hadir']),
        knex.raw('(SELECT COUNT(*)::int FROM tender_undangan tu WHERE tu.paket_id = p.paket_id AND tu.tenant_id = pt.tenant_id) AS jumlah_peserta'),
        knex.raw('(SELECT COUNT(*)::int FROM aanwijzing_tanya_jawab tj WHERE tj.aanwijzing_id = a.aanwijzing_id) AS jumlah_pertanyaan'),
        knex.raw('(SELECT COUNT(*)::int FROM aanwijzing_tanya_jawab tj WHERE tj.aanwijzing_id = a.aanwijzing_id AND tj.aanwijzing_jawaban IS NULL) AS belum_dijawab'),
    );
    q = sort ? q.orderBy(sort.column, sort.dir) : q.orderByRaw('a.aanwijzing_mulai DESC NULLS LAST, p.created_at DESC');
    const rows = (await q.limit(limit).offset(offset)) as Record<string, unknown>[];

    // Ringkasan: jumlah per status (tanpa filter status) + total jadwal hari ini.
    const grouped = (await base().select(knex.raw("COALESCE(a.aanwijzing_status, 'belum') AS st"), knex.raw('COUNT(*)::int AS c')).groupByRaw("COALESCE(a.aanwijzing_status, 'belum')")) as { st: string; c: number }[];
    const status_counts: Record<string, number> = {
        belum: 0,
        dijadwalkan: 0,
        berlangsung: 0,
        selesai: 0,
        dibatalkan: 0,
    };
    for (const g of grouped) {
        status_counts[g.st] = Number(g.c);
    }
    const tahunRows = (await knex('paket_tahap as pt')
        .join('md_tahap as t', 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where('pt.tenant_id', tenantId)
        .where('t.tahap_kode', 'aanwijzing')
        .whereNotNull('p.tahun_anggaran')
        .distinct('p.tahun_anggaran')
        .orderBy('p.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: { status_counts, tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)), peran: vendorActor ? 'penyedia' : 'panitia' },
    };
}
