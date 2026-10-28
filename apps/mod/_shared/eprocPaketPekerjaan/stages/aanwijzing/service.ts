import { randomUUID } from 'node:crypto';
import { errValidate } from '../../../fwUserFacingErrors.js';
import { auditPp } from '../../common.js';
import { assertBerjalan, textNeed, textOpt, unggahBerkas, urlMilikSendiri } from '../common.js';
import type { VendorStageContext } from '../types.js';
import { AW_MSG, MAX_PERTANYAAN, assertAanwijzingTerbuka } from './helpers.js';

/** Pastikan tabel domain ada. */
async function assertTables(c: VendorStageContext): Promise<void> {
    for (const t of ['aanwijzing', 'aanwijzing_presensi', 'aanwijzing_tanya_jawab', 'aanwijzing_berkas']) {
        if (!(await c.knex.schema.hasTable(t))) {
            throw errValidate(AW_MSG.NOT_AVAILABLE);
        }
    }
}

/** Meeting aanwijzing tahap ini (null bila belum dibuat panitia). */
async function findMeeting(c: VendorStageContext): Promise<Record<string, unknown> | null> {
    const m = (await c.knex('aanwijzing')
        .where({ paket_tahap_id: c.paketTahapId, instansi_id: c.tenantId })
        .first('aanwijzing_id', 'aanwijzing_nomor', 'aanwijzing_keterangan', 'aanwijzing_mulai', 'aanwijzing_selesai', 'aanwijzing_metode', 'aanwijzing_lokasi', 'aanwijzing_pic', 'aanwijzing_pic_wa', 'aanwijzing_catatan', 'aanwijzing_status')) as Record<string, unknown> | undefined;
    return m ?? null;
}

/** Meeting wajib ada (galat ramah bila belum). */
async function requireMeeting(c: VendorStageContext): Promise<Record<string, unknown>> {
    const m = await findMeeting(c);
    if (!m) {
        throw errValidate(AW_MSG.BELUM_ADA);
    }
    return m;
}

/** Tampilan aanwijzing milik penyedia: jadwal, kehadiran saya, forum (pertanyaan saya + butir final), berkas. */
export async function aanwijzingGet(c: VendorStageContext) {
    await assertTables(c);
    const m = await findMeeting(c);
    if (!m) {
        return { aanwijzing: null, kehadiran: null, forum: [], berkas: [], bisa_kirim: false };
    }
    const mid = String(m.aanwijzing_id);
    const kehadiran = ((await c.knex('aanwijzing_presensi')
        .where({ aanwijzing_id: mid, vendor_id: c.vendorId })
        .first('aanwijzing_presensi_status as status', 'aanwijzing_presensi_waktu as waktu', 'aanwijzing_presensi_keterangan as keterangan', 'aanwijzing_presensi_bukti_url as bukti_url', 'aanwijzing_presensi_alasan as alasan')) as Record<string, unknown> | undefined) ?? null;
    // Penyedia melihat pertanyaannya sendiri dan butir yang sudah difinalisasi (tanpa identitas penyedia lain).
    const rows = (await c.knex('aanwijzing_tanya_jawab')
        .where({ aanwijzing_id: mid, instansi_id: c.tenantId })
        .where((b) => void b.where('vendor_id', c.vendorId).orWhere('aanwijzing_final', true))
        .orderBy('created_at', 'asc')
        .select('aanwijzing_tanya_jawab_id', 'vendor_id', 'aanwijzing_pertanyaan', 'aanwijzing_jawaban', 'aanwijzing_dijawab_pada', 'aanwijzing_final', 'aanwijzing_final_pertanyaan', 'aanwijzing_final_jawaban', 'created_at')) as Record<string, unknown>[];
    const forum = rows.map((r) => {
        const milik = String(r.vendor_id) === c.vendorId;
        return {
            id: r.aanwijzing_tanya_jawab_id,
            milik_saya: milik,
            pertanyaan: milik ? r.aanwijzing_pertanyaan : r.aanwijzing_final_pertanyaan || r.aanwijzing_pertanyaan,
            jawaban: milik ? r.aanwijzing_jawaban : r.aanwijzing_final_jawaban || r.aanwijzing_jawaban,
            dijawab_pada: r.aanwijzing_dijawab_pada,
            final: r.aanwijzing_final === true,
            dikirim_pada: r.created_at,
        };
    });
    const berkas = await c.knex('aanwijzing_berkas')
        .where({ aanwijzing_id: mid, instansi_id: c.tenantId })
        .orderBy('created_at', 'desc')
        .select('aanwijzing_berkas_jenis as jenis', 'aanwijzing_berkas_nama as nama', 'aanwijzing_berkas_url as url', 'created_at');
    const { aanwijzing_id: _id, ...jadwal } = m;
    return { aanwijzing: jadwal, kehadiran, forum, berkas, bisa_kirim: c.tahapStatus === 'ongoing' && String(m.aanwijzing_status) !== 'selesai' };
}

/** Unggah bukti kehadiran ke folder penyedia (belum tersimpan di kehadiran sampai dikirim). */
export async function buktiUpload(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    await requireMeeting(c);
    const f = await unggahBerkas(c);
    return { result: { ok: true, url: f.url, nama: f.nama }, message: 'Berkas diunggah.' };
}

/** Kirim/perbarui kehadiran saya (menunggu verifikasi panitia). */
export async function presensi(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    const m = await requireMeeting(c);
    assertAanwijzingTerbuka(m.aanwijzing_status);
    const mid = String(m.aanwijzing_id);
    const values = {
        aanwijzing_presensi_hadir: true,
        aanwijzing_presensi_status: 'menunggu',
        aanwijzing_presensi_waktu: c.knex.fn.now(),
        aanwijzing_presensi_keterangan: textOpt(c.params.keterangan, 4000),
        aanwijzing_presensi_bukti_url: urlMilikSendiri(c, c.params.bukti_url),
        aanwijzing_presensi_alasan: null,
        aanwijzing_presensi_diverifikasi_oleh: null,
        aanwijzing_presensi_diverifikasi_pada: null,
        updated_by: c.ctx.userId,
        updated_at: c.knex.fn.now(),
    };
    const ada = (await c.knex('aanwijzing_presensi').where({ aanwijzing_id: mid, vendor_id: c.vendorId }).first('aanwijzing_presensi_id')) as { aanwijzing_presensi_id?: string } | undefined;
    if (ada?.aanwijzing_presensi_id) {
        await c.knex('aanwijzing_presensi').where({ aanwijzing_presensi_id: ada.aanwijzing_presensi_id }).update(values);
        await auditPp(c.knex, c.ctx, c.tenantId, 'aanwijzing_presensi', ada.aanwijzing_presensi_id, 'presensi_vendor', null, { vendor_id: c.vendorId });
        return { result: { ok: true }, message: 'Kehadiran diperbarui, menunggu verifikasi.' };
    }
    const id = randomUUID();
    await c.knex('aanwijzing_presensi').insert({ aanwijzing_presensi_id: id, instansi_id: c.tenantId, aanwijzing_id: mid, vendor_id: c.vendorId, ...values, created_by: c.ctx.userId, created_at: c.knex.fn.now() });
    await auditPp(c.knex, c.ctx, c.tenantId, 'aanwijzing_presensi', id, 'presensi_vendor', null, { vendor_id: c.vendorId });
    return { result: { ok: true }, message: 'Kehadiran terkirim, menunggu verifikasi.' };
}

/** Ajukan pertanyaan ke forum aanwijzing. */
export async function tanya(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    const m = await requireMeeting(c);
    assertAanwijzingTerbuka(m.aanwijzing_status);
    const pertanyaan = textNeed(c.params.pertanyaan, MAX_PERTANYAAN, AW_MSG.PERTANYAAN_REQUIRED);
    const id = randomUUID();
    await c.knex('aanwijzing_tanya_jawab').insert({
        aanwijzing_tanya_jawab_id: id,
        instansi_id: c.tenantId,
        aanwijzing_id: m.aanwijzing_id,
        vendor_id: c.vendorId,
        aanwijzing_pertanyaan: pertanyaan,
        created_by: c.ctx.userId,
        updated_by: c.ctx.userId,
        created_at: c.knex.fn.now(),
        updated_at: c.knex.fn.now(),
    });
    await auditPp(c.knex, c.ctx, c.tenantId, 'aanwijzing_tanya_jawab', id, 'tanya_vendor', null, { vendor_id: c.vendorId });
    return { result: { ok: true, id }, message: 'Pertanyaan terkirim.' };
}
