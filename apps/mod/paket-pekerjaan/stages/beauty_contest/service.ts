import { randomUUID } from 'node:crypto';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';
import { auditPp } from '../../common.js';
import { assertBerjalan, textOpt, unggahBerkas, urlMilikSendiri } from '../common.js';
import type { VendorStageContext } from '../types.js';
import { BC_VENDOR_MSG, assertSesiTerbuka } from './helpers.js';

/** Pastikan tabel domain ada. */
async function assertTables(c: VendorStageContext): Promise<void> {
    for (const t of ['beauty_contest_sesi', 'beauty_contest', 'beauty_contest_berkas']) {
        if (!(await c.knex.schema.hasTable(t))) {
            throw errValidate(BC_VENDOR_MSG.NOT_AVAILABLE);
        }
    }
}

/**
 * Sesi beauty contest penyedia ini pada tahap (null bila belum dijadwalkan panitia):
 * sesi aktif lebih dulu, lalu sesi selesai terbaru; sesi dibatalkan tidak ditampilkan.
 */
async function findSesi(c: VendorStageContext): Promise<Record<string, unknown> | null> {
    const rows = (await c.knex('beauty_contest_sesi')
        .where({ paket_tahap_id: c.paketTahapId, tenant_id: c.tenantId, vendor_id: c.vendorId })
        .whereNot('sesi_status', 'dibatalkan')
        .orderBy('created_at', 'desc')
        .select('beauty_contest_sesi_id', 'sesi_nomor', 'sesi_keterangan', 'sesi_mulai', 'sesi_selesai', 'sesi_metode', 'sesi_lokasi', 'sesi_link', 'sesi_map_url', 'sesi_pic', 'sesi_pic_wa', 'sesi_catatan', 'sesi_status')) as Record<string, unknown>[];
    return rows.find((r) => ['dijadwalkan', 'berlangsung'].includes(String(r.sesi_status))) ?? rows[0] ?? null;
}

/** Sesi wajib ada (galat ramah bila belum). */
async function requireSesi(c: VendorStageContext): Promise<Record<string, unknown>> {
    const s = await findSesi(c);
    if (!s) {
        throw errValidate(BC_VENDOR_MSG.BELUM_ADA);
    }
    return s;
}

/** Tampilan beauty contest milik penyedia: sesi, jadwal & kehadiran saya, berkas BA (tanpa skor). */
export async function sesiGet(c: VendorStageContext) {
    await assertTables(c);
    const s = await findSesi(c);
    if (!s) {
        return { sesi: null, kehadiran: null, berkas: [], bisa_kirim: false };
    }
    const kehadiran = ((await c.knex('beauty_contest')
        .where({ beauty_contest_sesi_id: s.beauty_contest_sesi_id })
        .first('beauty_contest_jadwal as jadwal', 'beauty_contest_presensi_status as status', 'beauty_contest_presensi_waktu as waktu', 'beauty_contest_presensi_keterangan as keterangan', 'beauty_contest_presensi_bukti_url as bukti_url', 'beauty_contest_presensi_alasan as alasan')) as Record<string, unknown> | undefined) ?? null;
    const berkas = await c.knex('beauty_contest_berkas')
        .where({ beauty_contest_sesi_id: s.beauty_contest_sesi_id, tenant_id: c.tenantId })
        .orderBy('created_at', 'desc')
        .select('berkas_jenis as jenis', 'berkas_nama as nama', 'berkas_url as url', 'created_at');
    const { beauty_contest_sesi_id: _id, ...sesi } = s;
    return { sesi, kehadiran, berkas, bisa_kirim: c.tahapStatus === 'ongoing' && String(s.sesi_status) !== 'selesai' };
}

/** Unggah bukti kehadiran ke folder penyedia. */
export async function buktiUpload(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    await requireSesi(c);
    const f = await unggahBerkas(c);
    return { result: { ok: true, url: f.url, nama: f.nama }, message: 'Berkas diunggah.' };
}

/** Kirim/perbarui kehadiran saya (menunggu verifikasi panitia). */
export async function presensi(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    const s = await requireSesi(c);
    assertSesiTerbuka(s.sesi_status);
    const found = (await c.knex('beauty_contest').where({ beauty_contest_sesi_id: s.beauty_contest_sesi_id }).first('beauty_contest_id')) as { beauty_contest_id?: string } | undefined;
    const id = found?.beauty_contest_id ?? randomUUID();
    if (!found) {
        await c.knex('beauty_contest').insert({
            beauty_contest_id: id,
            tenant_id: c.tenantId,
            paket_tahap_id: c.paketTahapId,
            beauty_contest_sesi_id: s.beauty_contest_sesi_id,
            vendor_id: c.vendorId,
            created_by: c.ctx.userId,
            updated_by: c.ctx.userId,
            created_at: c.knex.fn.now(),
            updated_at: c.knex.fn.now(),
        });
    }
    await c.knex('beauty_contest').where({ beauty_contest_id: id }).update({
        beauty_contest_presensi_status: 'menunggu',
        beauty_contest_presensi_waktu: c.knex.fn.now(),
        beauty_contest_presensi_keterangan: textOpt(c.params.keterangan, 4000),
        beauty_contest_presensi_bukti_url: urlMilikSendiri(c, c.params.bukti_url),
        beauty_contest_presensi_alasan: null,
        beauty_contest_diverifikasi_oleh: null,
        beauty_contest_diverifikasi_pada: null,
        updated_by: c.ctx.userId,
        updated_at: c.knex.fn.now(),
    });
    await auditPp(c.knex, c.ctx, c.tenantId, 'beauty_contest', id, 'presensi_vendor', null, { vendor_id: c.vendorId });
    return { result: { ok: true }, message: 'Kehadiran terkirim, menunggu verifikasi.' };
}
