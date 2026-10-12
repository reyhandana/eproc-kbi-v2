import type { VendorStageContext } from '../types.js';

/** Keterangan ramah per tahap untuk penyedia (tahap lihat-saja). */
export const KETERANGAN: Record<string, string> = {
    pengumuman: 'Paket diumumkan kepada calon penyedia beserta persyaratan dan dokumen pengadaan.',
    undangan: 'Panitia mengundang penyedia yang memenuhi syarat untuk mengikuti pengadaan.',
    evaluasi_teknis: 'Panitia menilai penawaran penyedia. Hasil penilaian tidak ditampilkan pada tahap ini.',
    klarifikasi_negosiasi: 'Panitia dapat meminta klarifikasi atau bernegosiasi dengan penyedia yang memenuhi syarat. Anda akan dihubungi panitia bila dibutuhkan.',
    penetapan_pemenang: 'Panitia menetapkan pemenang pengadaan. Hasil akan tampil di sini setelah ditetapkan.',
    po_spk: 'Kontrak dan PO/SPK diterbitkan untuk penyedia pemenang.',
    kontrak: 'Kontrak diterbitkan dan dikelola untuk penyedia pemenang.',
    agreement: 'Persetujuan dan penandatanganan perjanjian dengan penyedia pemenang.',
    bast: 'Berita acara serah terima pekerjaan.',
    e_bidding: 'Pemasukan penawaran bertahap dilakukan di menu e-Bidding & Lelang.',
    reverse_auction: 'Lelang dilakukan di menu e-Bidding & Lelang.',
};

/** Hasil penetapan pemenang menurut sudut pandang penyedia (tanpa nilai penawaran). */
export async function hasilPenetapan(c: VendorStageContext) {
    if (!(await c.knex.schema.hasTable('penetapan'))) {
        return { hasil: 'belum', ditetapkan_pada: null, surat_url: null };
    }
    const p = (await c.knex('penetapan').where({ paket_id: c.paketId, tenant_id: c.tenantId }).first('penetapan_status', 'vendor_id_pemenang', 'penetapan_tanggal', 'spp_url')) as { penetapan_status?: string; vendor_id_pemenang?: string; penetapan_tanggal?: Date | null; spp_url?: string | null } | undefined;
    if (!p || p.penetapan_status !== 'ditetapkan') {
        return { hasil: 'belum', ditetapkan_pada: null, surat_url: null };
    }
    const menang = p.vendor_id_pemenang === c.vendorId;
    return { hasil: menang ? 'menang' : 'tidak_terpilih', ditetapkan_pada: p.penetapan_tanggal ?? null, surat_url: menang ? p.spp_url ?? null : null };
}

/** Kontrak dan PO/SPK milik penyedia pemenang (null bila bukan pemenang / belum ada). */
export async function kontrakSaya(c: VendorStageContext) {
    if (!(await c.knex.schema.hasTable('kontrak'))) {
        return null;
    }
    const k = (await c.knex('kontrak')
        .where({ paket_id: c.paketId, tenant_id: c.tenantId, vendor_id: c.vendorId })
        .first('kontrak_id', 'kontrak_nomor', 'kontrak_nilai', 'kontrak_mulai', 'kontrak_selesai', 'kontrak_status')) as Record<string, unknown> | undefined;
    if (!k) {
        return null;
    }
    const po = (await c.knex.schema.hasTable('po_spk'))
        ? ((await c.knex('po_spk').where({ kontrak_id: k.kontrak_id, tenant_id: c.tenantId }).first('po_spk_status', 'po_spk_ruang_lingkup')) as Record<string, unknown> | undefined)
        : undefined;
    const dokumen = (await c.knex.schema.hasTable('kontrak_versi'))
        ? await c.knex('kontrak_versi').where({ kontrak_id: k.kontrak_id, tenant_id: c.tenantId }).orderBy('kontrak_versi_nomor', 'asc').select('kontrak_versi_nomor as versi', 'kontrak_versi_tipe as tipe', 'kontrak_versi_nama as nama', 'kontrak_versi_url as url')
        : [];
    return {
        nomor: k.kontrak_nomor,
        nilai: k.kontrak_nilai,
        mulai: k.kontrak_mulai,
        selesai: k.kontrak_selesai,
        status: k.kontrak_status,
        po_spk: po ? { status: po.po_spk_status, ruang_lingkup: po.po_spk_ruang_lingkup } : null,
        dokumen,
    };
}

/** Peran penyedia pada tahap undangan: sumber keikutsertaan. */
export async function sumberKeikutsertaan(c: VendorStageContext) {
    const r = (await c.knex('tender_undangan').where({ paket_id: c.paketId, vendor_id: c.vendorId }).first('tender_undangan_sumber', 'tender_undangan_diundang_pada')) as { tender_undangan_sumber?: string; tender_undangan_diundang_pada?: Date | null } | undefined;
    return { sumber: r?.tender_undangan_sumber ?? null, pada: r?.tender_undangan_diundang_pada ?? null };
}

/** Penyedia ikut negosiasi (punya baris negosiasi pada paket)? */
export async function ikutNegosiasi(c: VendorStageContext): Promise<boolean> {
    if (!(await c.knex.schema.hasTable('negosiasi'))) {
        return false;
    }
    const r = await c.knex('negosiasi').where({ paket_id: c.paketId, tenant_id: c.tenantId, vendor_id: c.vendorId }).first('vendor_id');
    return Boolean(r);
}
