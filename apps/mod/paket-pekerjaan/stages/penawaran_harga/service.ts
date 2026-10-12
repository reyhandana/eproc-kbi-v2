import { randomUUID } from 'node:crypto';
import { parseBool, parseOptionalHarga, parseOptionalTkdn } from '../../../_shared/eprocBiddingRules.js';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';
import { auditPp, needUuid, notifyPic } from '../../common.js';
import { assertBerjalan, textOpt, unggahBerkas, urlMilikSendiri } from '../common.js';
import type { VendorStageContext } from '../types.js';
import { SPH_DOKUMEN_JENIS, SPH_MSG, evaluasiPengiriman } from './helpers.js';

/** Pastikan tabel domain ada. */
async function assertTables(c: VendorStageContext): Promise<void> {
    for (const t of ['bidding_ronde', 'bidding_ronde_peserta', 'bidding_submission', 'bidding_submission_dokumen']) {
        if (!(await c.knex.schema.hasTable(t))) {
            throw errValidate(SPH_MSG.NOT_AVAILABLE);
        }
    }
}

/** Tampilan SPH milik penyedia: ronde, penawaran saya (harga milik sendiri), status pemeriksaan + dokumen. */
export async function sphGet(c: VendorStageContext) {
    await assertTables(c);
    const rondes = (await c.knex('bidding_ronde as r')
        .leftJoin('bidding_ronde_peserta as p', function joinP() {
            this.on('p.bidding_ronde_id', '=', 'r.bidding_ronde_id').andOn('p.vendor_id', '=', c.knex.raw('?', [c.vendorId]));
        })
        .where({ 'r.paket_tahap_id': c.paketTahapId, 'r.tenant_id': c.tenantId })
        .orderBy('r.bidding_ronde_urutan', 'asc')
        .select(
            'r.bidding_ronde_id',
            'r.bidding_ronde_urutan as urutan',
            'r.bidding_ronde_label as label',
            'r.bidding_ronde_status as status',
            'r.bidding_ronde_mulai as mulai',
            'r.bidding_ronde_selesai as selesai',
            'r.bidding_ronde_wajib_dokumen as wajib_dokumen',
            'r.bidding_ronde_wajib_harga as wajib_harga',
            'r.bidding_ronde_ceiling_otomatis as ceiling',
            'r.bidding_ronde_wajib_perbaikan_harga as perbaikan',
            'p.bidding_ronde_peserta_status as peserta_status',
        )) as Record<string, unknown>[];
    const hasil = [];
    for (const r of rondes) {
        const sub = (await c.knex('bidding_submission')
            .where({ bidding_ronde_id: r.bidding_ronde_id, vendor_id: c.vendorId })
            .first('bidding_submission_id', 'bidding_submission_harga as harga', 'bidding_submission_tkdn as tkdn', 'bidding_submission_dikirim_pada as dikirim_pada')) as Record<string, unknown> | undefined;
        const dokumen = sub
            ? await c.knex('bidding_submission_dokumen')
                  .where({ bidding_submission_id: sub.bidding_submission_id })
                  .orderBy('created_at', 'asc')
                  .select('bidding_submission_dokumen_jenis as jenis', 'bidding_submission_dokumen_url as url', 'verifikasi_status', 'verifikasi_alasan')
            : [];
        hasil.push({
            ...r,
            penawaran: sub ? { harga: sub.harga, tkdn: sub.tkdn, dikirim_pada: sub.dikirim_pada, dokumen } : null,
            bisa_kirim: c.tahapStatus === 'ongoing' && r.peserta_status === 'included' && r.status === 'ongoing',
        });
    }
    const periksa = ((await c.knex('penawaran_pemeriksaan')
        .where({ paket_tahap_id: c.paketTahapId, vendor_id: c.vendorId })
        .first('pemeriksaan_status as status', 'pemeriksaan_alasan as alasan', 'diperiksa_pada')) as Record<string, unknown> | undefined) ?? null;
    return { ronde: hasil, pemeriksaan: periksa, tahap_status: c.tahapStatus };
}

/** Unggah dokumen penawaran ke folder penyedia (belum terkait penawaran sampai dikirim). */
export async function dokumenUpload(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    const f = await unggahBerkas(c);
    return { result: { ok: true, url: f.url, nama: f.nama }, message: 'Berkas diunggah.' };
}

/** Kirim penawaran (harga tersegel + dokumen); dapat dikirim ulang selama jendela buka. */
export async function submit(c: VendorStageContext) {
    await assertTables(c);
    assertBerjalan(c);
    const rondeId = needUuid(c.params.bidding_ronde_id, SPH_MSG.RONDE_NOT_FOUND);
    const harga = parseOptionalHarga(c.params.harga);
    const tkdn = parseOptionalTkdn(c.params.tkdn);
    const dokRaw = Array.isArray(c.params.dokumen) ? (c.params.dokumen as Record<string, unknown>[]) : [];
    const dokumen = dokRaw
        .map((d) => {
            const jenis = String(d.jenis ?? '').trim().toLowerCase();
            if (!(SPH_DOKUMEN_JENIS as readonly string[]).includes(jenis)) {
                throw errValidate(SPH_MSG.DOKUMEN_JENIS);
            }
            return { jenis, url: urlMilikSendiri(c, d.url), nama: textOpt(d.nama, 255) };
        })
        .filter((d) => d.url !== null) as { jenis: string; url: string; nama: string | null }[];

    let submissionId = '';
    await c.knex.transaction(async (trx) => {
        const ronde = (await trx('bidding_ronde').where({ bidding_ronde_id: rondeId, paket_tahap_id: c.paketTahapId, tenant_id: c.tenantId }).forUpdate().first()) as Record<string, unknown> | undefined;
        if (!ronde) {
            throw errValidate(SPH_MSG.RONDE_NOT_FOUND);
        }
        const peserta = (await trx('bidding_ronde_peserta').where({ bidding_ronde_id: rondeId, vendor_id: c.vendorId }).first('bidding_ronde_peserta_status')) as { bidding_ronde_peserta_status?: string } | undefined;
        // Ronde sebelumnya (urutan lebih kecil di tahap yang sama) untuk aturan ceiling/perbaikan harga.
        const prev = (await trx('bidding_ronde')
            .where({ paket_tahap_id: c.paketTahapId })
            .where('bidding_ronde_urutan', '<', Number(ronde.bidding_ronde_urutan))
            .orderBy('bidding_ronde_urutan', 'desc')
            .first('bidding_ronde_id', 'bidding_ronde_status')) as { bidding_ronde_id: string; bidding_ronde_status: string } | undefined;
        let hargaTerendah: number | null = null;
        let hargaSaya: number | null = null;
        if (prev) {
            if (prev.bidding_ronde_status === 'closed') {
                const m = (await trx('bidding_submission').where({ bidding_ronde_id: prev.bidding_ronde_id }).whereNotNull('bidding_submission_harga').min({ v: 'bidding_submission_harga' }).first()) as { v?: string | number | null } | undefined;
                hargaTerendah = m?.v == null ? null : Number(m.v);
            }
            const own = (await trx('bidding_submission').where({ bidding_ronde_id: prev.bidding_ronde_id, vendor_id: c.vendorId }).first('bidding_submission_harga')) as { bidding_submission_harga?: string | number | null } | undefined;
            hargaSaya = own?.bidding_submission_harga == null ? null : Number(own.bidding_submission_harga);
        }
        const galat = evaluasiPengiriman({
            rondeStatus: String(ronde.bidding_ronde_status),
            mulai: ronde.bidding_ronde_mulai,
            selesai: ronde.bidding_ronde_selesai,
            pesertaStatus: peserta?.bidding_ronde_peserta_status ?? null,
            wajibDokumen: parseBool(ronde.bidding_ronde_wajib_dokumen),
            wajibHarga: parseBool(ronde.bidding_ronde_wajib_harga),
            harga,
            jumlahDokumen: dokumen.length,
            ceilingAktif: parseBool(ronde.bidding_ronde_ceiling_otomatis),
            hargaTerendahSebelumnya: hargaTerendah,
            perbaikanAktif: parseBool(ronde.bidding_ronde_wajib_perbaikan_harga),
            hargaSayaSebelumnya: hargaSaya,
            now: new Date(),
        });
        if (galat) {
            throw errValidate(galat);
        }
        const now = new Date();
        const ada = (await trx('bidding_submission').where({ bidding_ronde_id: rondeId, vendor_id: c.vendorId }).first('bidding_submission_id')) as { bidding_submission_id?: string } | undefined;
        if (ada?.bidding_submission_id) {
            submissionId = ada.bidding_submission_id;
            await trx('bidding_submission').where({ bidding_submission_id: submissionId }).update({ bidding_submission_harga: harga, bidding_submission_tkdn: tkdn, bidding_submission_disegel: true, bidding_submission_dikirim_pada: now, updated_by: c.ctx.userId, updated_at: now });
            await trx('bidding_submission_dokumen').where({ bidding_submission_id: submissionId }).del();
        } else {
            submissionId = randomUUID();
            await trx('bidding_submission').insert({ bidding_submission_id: submissionId, tenant_id: c.tenantId, bidding_ronde_id: rondeId, vendor_id: c.vendorId, bidding_submission_harga: harga, bidding_submission_tkdn: tkdn, bidding_submission_disegel: true, bidding_submission_dikirim_pada: now, created_by: c.ctx.userId, updated_by: c.ctx.userId, created_at: now, updated_at: now });
        }
        if (dokumen.length > 0) {
            await trx('bidding_submission_dokumen').insert(
                dokumen.map((d) => ({ bidding_submission_dokumen_id: randomUUID(), tenant_id: c.tenantId, bidding_submission_id: submissionId, bidding_submission_dokumen_jenis: d.jenis, bidding_submission_dokumen_url: d.url, created_by: c.ctx.userId, updated_by: c.ctx.userId })),
            );
        }
        // Kirim ulang membuka kembali pemeriksaan panitia.
        if (await trx.schema.hasTable('penawaran_pemeriksaan')) {
            await trx('penawaran_pemeriksaan').where({ paket_tahap_id: c.paketTahapId, vendor_id: c.vendorId }).update({ pemeriksaan_status: 'menunggu', updated_by: c.ctx.userId, updated_at: now });
        }
        await auditPp(trx, c.ctx, c.tenantId, 'bidding_submission', submissionId, 'submit_vendor', null, { bidding_ronde_id: rondeId, vendor_id: c.vendorId, jumlah_dokumen: dokumen.length });
    });
    await notifyPic(c.knex, c.ctx, c.paketId, 'Penawaran SPH masuk', 'Ada penyedia yang mengirim atau memperbarui penawaran SPH.', 'bidding_submission', submissionId);
    return { result: { ok: true, bidding_submission_id: submissionId }, message: 'Penawaran terkirim.' };
}

