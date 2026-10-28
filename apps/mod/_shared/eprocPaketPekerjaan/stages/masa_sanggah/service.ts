import { randomUUID } from 'node:crypto';
import { errValidate } from '../../../fwUserFacingErrors.js';
import { auditPp, needUuid, notifyPic } from '../../common.js';
import { assertBerjalan, textNeed, textOpt, unggahBerkas } from '../common.js';
import type { VendorStageContext } from '../types.js';
import { MAX_ALASAN, SG_MSG, bisaDiubah, parseTanggal, pilihJenis } from './helpers.js';

/** Pastikan tabel domain ada. */
async function assertTables(c: VendorStageContext): Promise<void> {
    for (const t of ['sanggah', 'sanggah_dokumen']) {
        if (!(await c.knex.schema.hasTable(t))) {
            throw errValidate(SG_MSG.NOT_AVAILABLE);
        }
    }
}

/** Penyedia peserta pengadaan: punya hasil evaluasi atau negosiasi pada paket ini. */
async function adalahPeserta(c: VendorStageContext): Promise<boolean> {
    if (await c.knex.schema.hasTable('evaluasi_hasil')) {
        const r = await c.knex('evaluasi_hasil').where({ paket_id: c.paketId, instansi_id: c.tenantId, vendor_id: c.vendorId }).first('vendor_id');
        if (r) return true;
    }
    if (await c.knex.schema.hasTable('negosiasi')) {
        const r = await c.knex('negosiasi').where({ paket_id: c.paketId, instansi_id: c.tenantId, vendor_id: c.vendorId }).first('vendor_id');
        if (r) return true;
    }
    return false;
}

/** Sanggah milik penyedia ini pada paket (galat bila bukan miliknya). */
async function sanggahSaya(c: VendorStageContext, sanggahId: string): Promise<Record<string, unknown>> {
    const s = (await c.knex('sanggah').where({ sanggah_id: sanggahId, paket_id: c.paketId, instansi_id: c.tenantId, vendor_id: c.vendorId }).first()) as Record<string, unknown> | undefined;
    if (!s) {
        throw errValidate(SG_MSG.NOT_FOUND);
    }
    return s;
}

/** Tampilan sanggah milik penyedia: status masa sanggah, sanggah saya + dokumen + keputusan. */
export async function sanggahGet(c: VendorStageContext) {
    await assertTables(c);
    const rows = (await c.knex('sanggah')
        .where({ paket_id: c.paketId, instansi_id: c.tenantId, vendor_id: c.vendorId })
        .orderBy('created_at', 'desc')
        .select('sanggah_id', 'sanggah_alasan', 'sanggah_status', 'sanggah_tindak_lanjut', 'created_at')) as Record<string, unknown>[];
    const sanggah = [];
    for (const s of rows) {
        const dokumen = await c.knex('sanggah_dokumen')
            .where({ sanggah_id: s.sanggah_id })
            .orderBy('created_at', 'asc')
            .select('sanggah_dokumen_id', 'dokumen_jenis as jenis', 'dokumen_nama as nama', 'dokumen_nomor as nomor', 'dokumen_tanggal as tanggal', 'dokumen_url as url');
        sanggah.push({ id: s.sanggah_id, alasan: s.sanggah_alasan, status: s.sanggah_status, keputusan: s.sanggah_tindak_lanjut, diajukan_pada: s.created_at, bisa_diubah: c.tahapStatus === 'ongoing' && bisaDiubah(s.sanggah_status), dokumen });
    }
    const peserta = await adalahPeserta(c);
    const masa = c.tahapStatus === 'ongoing';
    const terbuka = sanggah.some((s) => bisaDiubah(s.status));
    return { masa_berjalan: masa, peserta, sanggah, bisa_ajukan: masa && peserta && !terbuka };
}

/** Ajukan sanggah (satu yang aktif per penyedia) selama masa sanggah berjalan. */
export async function ajukan(c: VendorStageContext) {
    await assertTables(c);
    if (c.tahapStatus !== 'ongoing') {
        throw errValidate(SG_MSG.BUKAN_MASA);
    }
    if (!(await adalahPeserta(c))) {
        throw errValidate(SG_MSG.BUKAN_PESERTA);
    }
    const alasan = textNeed(c.params.alasan, MAX_ALASAN, SG_MSG.ALASAN_REQUIRED);
    const aktif = (await c.knex('sanggah').where({ paket_id: c.paketId, instansi_id: c.tenantId, vendor_id: c.vendorId }).whereIn('sanggah_status', ['diajukan', 'diproses']).first('sanggah_id')) as { sanggah_id?: string } | undefined;
    if (aktif) {
        throw errValidate(SG_MSG.SUDAH_ADA);
    }
    const id = randomUUID();
    await c.knex('sanggah').insert({ sanggah_id: id, instansi_id: c.tenantId, paket_id: c.paketId, vendor_id: c.vendorId, sanggah_alasan: alasan, sanggah_status: 'diajukan', created_by: c.ctx.userId, updated_by: c.ctx.userId });
    await auditPp(c.knex, c.ctx, c.tenantId, 'sanggah', id, 'ajukan_vendor', null, { vendor_id: c.vendorId });
    await notifyPic(c.knex, c.ctx, c.paketId, 'Sanggah diajukan', 'Ada penyedia yang mengajukan sanggah.', 'sanggah', id);
    return { result: { ok: true, sanggah_id: id }, message: 'Sanggah diajukan.' };
}

/** Unggah dokumen pada sanggah milik sendiri (selama belum diputuskan). */
export async function dokumenUpload(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    const s = await sanggahSaya(c, needUuid(c.params.sanggah_id, SG_MSG.NOT_FOUND));
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SG_MSG.TERKUNCI);
    }
    const f = await unggahBerkas(c);
    const id = randomUUID();
    await c.knex('sanggah_dokumen').insert({
        sanggah_dokumen_id: id,
        instansi_id: c.tenantId,
        sanggah_id: s.sanggah_id,
        dokumen_jenis: pilihJenis(c.params.jenis),
        dokumen_nama: textOpt(c.params.nama, 255) ?? f.nama,
        dokumen_nomor: textOpt(c.params.nomor, 128),
        dokumen_tanggal: parseTanggal(c.params.tanggal),
        dokumen_url: f.url,
        created_by: c.ctx.userId,
    });
    return { result: { ok: true, sanggah_dokumen_id: id, url: f.url }, message: 'Dokumen sanggah ditambahkan.' };
}

/** Hapus dokumen pada sanggah milik sendiri (selama belum diputuskan). */
export async function dokumenHapus(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    const docId = needUuid(c.params.sanggah_dokumen_id, SG_MSG.DOKUMEN_NOT_FOUND);
    const doc = (await c.knex('sanggah_dokumen').where({ sanggah_dokumen_id: docId, instansi_id: c.tenantId }).first('sanggah_id')) as { sanggah_id?: string } | undefined;
    if (!doc?.sanggah_id) {
        throw errValidate(SG_MSG.DOKUMEN_NOT_FOUND);
    }
    const s = await sanggahSaya(c, doc.sanggah_id);
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SG_MSG.TERKUNCI);
    }
    await c.knex('sanggah_dokumen').where({ sanggah_dokumen_id: docId }).del();
    return { result: { ok: true }, message: 'Dokumen sanggah dihapus.' };
}
