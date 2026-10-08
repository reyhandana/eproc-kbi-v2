import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { audit, isVendorActor, notifyVendor, tenantOf, type DispatchCtx as AanwijzingCtx } from '../common.js';
import { MD_TABLE } from '../../../_shared/eprocMdHelpers.js';
import { requireUuid } from '../../helpers.js';
import { SGH_MSG, bisaDiubah, hitungStatus, parseAlasan, parseDokumen, parseKeputusan } from './helpers.js';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from '../../../_shared/vendorFileStorage.js';

/** Context dispatcher modul (sama dengan aanwijzing). */
export type SgCtx = AanwijzingCtx;

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['sanggah', 'sanggah_dokumen', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(SGH_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: SgCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(SGH_MSG.STAFF_ONLY);
    }
}

/** Tahap masa_sanggah milik tenant beserta status tahap. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'masa_sanggah' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'pt.paket_tahap_status')) as { paket_tahap_id: string; paket_id: string; paket_tahap_status: string } | undefined;
    if (!row) {
        throw errValidate(SGH_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Sanggah milik paket tahap ini (galat bila tidak ada). */
async function loadSanggah(knex: Knex, tenantId: string, paketId: string, sanggahId: string): Promise<Record<string, unknown>> {
    const s = (await knex('sanggah').where({ sanggah_id: sanggahId, paket_id: paketId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!s) {
        throw errValidate(SGH_MSG.NOT_FOUND);
    }
    return s;
}

/** Peserta pengadaan: hasil evaluasi ∪ negosiasi ∪ yang pernah menyanggah. */
async function loadPeserta(knex: Knex, tenantId: string, paketId: string): Promise<{ vendor_id: string; vendor_nama: string }[]> {
    const ids = new Set<string>();
    if (await knex.schema.hasTable('evaluasi_hasil')) {
        for (const r of (await knex('evaluasi_hasil').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    }
    if (await knex.schema.hasTable('negosiasi')) {
        for (const r of (await knex('negosiasi').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    }
    for (const r of (await knex('sanggah').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    if (ids.size === 0) {
        return [];
    }
    return (await knex('vendor').whereIn('vendor_id', [...ids]).where({ tenant_id: tenantId }).orderBy('vendor_nama', 'asc').select('vendor_id', 'vendor_nama')) as { vendor_id: string; vendor_nama: string }[];
}

/** Daftar sanggah paket + hitungan per status + status tahap + calon penyedia untuk dicatat. */
export async function sanggahGet(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const rows = (await knex('sanggah as s')
        .join('vendor as v', 'v.vendor_id', 's.vendor_id')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 's.vendor_id')
        .where({ 's.paket_id': tahap.paket_id, 's.tenant_id': tenantId })
        .orderBy('s.created_at', 'desc')
        .select(
            's.sanggah_id',
            's.vendor_id',
            'v.vendor_nama',
            'vd.vendor_nib',
            's.sanggah_alasan',
            's.sanggah_status',
            's.sanggah_tindak_lanjut',
            's.created_at',
            knex.raw('(SELECT COUNT(*)::int FROM sanggah_dokumen d WHERE d.sanggah_id = s.sanggah_id) AS jumlah_dokumen'),
        )) as Record<string, unknown>[];
    return {
        tahap_status: tahap.paket_tahap_status,
        sanggah: rows,
        status_counts: hitungStatus(rows.map((r) => ({ status: String(r.sanggah_status), c: 1 }))),
        peserta: await loadPeserta(knex, tenantId, tahap.paket_id),
    };
}

/** Detail satu sanggah: penyedia (identitas + klasifikasi usaha), alasan, status, dokumen. */
export async function sanggahDetail(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const s = await loadSanggah(knex, tenantId, tahap.paket_id, requireUuid(params.sanggah_id, SGH_MSG.REQUIRED));
    const vendor = (await knex('vendor as v')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 'v.vendor_id')
        .where({ 'v.vendor_id': s.vendor_id, 'v.tenant_id': tenantId })
        .first('v.vendor_nama', 'v.vendor_alamat', 'v.vendor_npwp', 'v.vendor_email', 'v.vendor_telp', 'v.vendor_kategori', 'v.vendor_klasifikasi_usaha', 'vd.vendor_nib', 'vd.vendor_kbli', 'vd.vendor_bidang_usaha', 'vd.vendor_wilayah_layanan')) as Record<string, unknown> | undefined;
    const dokumen = await knex('sanggah_dokumen')
        .where({ sanggah_id: s.sanggah_id })
        .orderBy('created_at', 'asc')
        .select('sanggah_dokumen_id', 'dokumen_jenis', 'dokumen_nama', 'dokumen_nomor', 'dokumen_tanggal', 'dokumen_url', 'created_at');
    return {
        sanggah: {
            sanggah_id: s.sanggah_id,
            vendor_id: s.vendor_id,
            status: s.sanggah_status,
            alasan: s.sanggah_alasan,
            tindak_lanjut: s.sanggah_tindak_lanjut,
            dibuat_pada: s.created_at,
            diputuskan_pada: s.sanggah_diputuskan_pada,
            terkunci: !bisaDiubah(s.sanggah_status),
        },
        vendor: vendor ?? null,
        dokumen,
        tahap_status: tahap.paket_tahap_status,
    };
}

/** Catat sanggah atas nama penyedia: hanya saat masa sanggah berjalan dan penyedia adalah peserta pengadaan. */
export async function sanggahCatat(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    if (tahap.paket_tahap_status !== 'ongoing') {
        throw errValidate(SGH_MSG.BUKAN_MASA);
    }
    const vendorId = requireUuid(params.vendor_id, SGH_MSG.REQUIRED);
    const alasan = parseAlasan(params.alasan);
    const peserta = await loadPeserta(knex, tenantId, tahap.paket_id);
    if (!peserta.some((p) => p.vendor_id === vendorId)) {
        throw errValidate(SGH_MSG.VENDOR_BUKAN_PESERTA);
    }
    const id = randomUUID();
    await knex('sanggah').insert({ sanggah_id: id, tenant_id: tenantId, paket_id: tahap.paket_id, vendor_id: vendorId, sanggah_alasan: alasan, sanggah_status: 'diajukan', created_by: ctx.userId, updated_by: ctx.userId });
    await audit(knex, ctx, tenantId, 'sanggah', id, 'catat', null, { vendor_id: vendorId });
    return { result: { ok: true, sanggah_id: id }, message: 'Sanggah dicatat.' };
}

/** Unggah dokumen sanggah (hanya selama belum diputuskan). */
export async function sanggahDokumenUpload(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const s = await loadSanggah(knex, tenantId, tahap.paket_id, requireUuid(params.sanggah_id, SGH_MSG.REQUIRED));
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SGH_MSG.TERKUNCI);
    }
    const data = parseDokumen(params);
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(`sanggah_${String(s.sanggah_id)}`, info.purpose, info.ext, params.file as Buffer);
    const id = randomUUID();
    await knex('sanggah_dokumen').insert({ sanggah_dokumen_id: id, tenant_id: tenantId, sanggah_id: s.sanggah_id, dokumen_jenis: data.jenis, dokumen_nama: data.nama ?? (String(params.file_name ?? '').trim() || null), dokumen_nomor: data.nomor, dokumen_tanggal: data.tanggal, dokumen_url: url, created_by: ctx.userId });
    return { result: { ok: true, sanggah_dokumen_id: id, url }, message: 'Dokumen sanggah ditambahkan.' };
}

/** Hapus dokumen sanggah (hanya selama belum diputuskan). */
export async function sanggahDokumenDelete(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const id = requireUuid(params.sanggah_dokumen_id, SGH_MSG.REQUIRED);
    const doc = (await knex('sanggah_dokumen').where({ sanggah_dokumen_id: id, tenant_id: tenantId }).first('sanggah_id')) as { sanggah_id: string } | undefined;
    if (!doc) {
        throw errValidate(SGH_MSG.DOKUMEN_NOT_FOUND);
    }
    const s = await loadSanggah(knex, tenantId, tahap.paket_id, doc.sanggah_id);
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SGH_MSG.TERKUNCI);
    }
    await knex('sanggah_dokumen').where({ sanggah_dokumen_id: id }).del();
    return { result: { ok: true }, message: 'Dokumen sanggah dihapus.' };
}

/** Putuskan sanggah: mulai tinjau / diterima / ditolak; opsi batalkan penetapan pemenang saat diterima; penyedia diberi tahu. */
export async function sanggahPutuskan(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const s = await loadSanggah(knex, tenantId, tahap.paket_id, requireUuid(params.sanggah_id, SGH_MSG.REQUIRED));
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SGH_MSG.TERKUNCI);
    }
    const k = parseKeputusan(params);
    const final = k.status !== 'diproses';
    let penetapanDibatalkan = false;
    await knex.transaction(async (trx) => {
        await trx('sanggah').where({ sanggah_id: s.sanggah_id }).update({
            sanggah_status: k.status,
            sanggah_tindak_lanjut: k.tindak_lanjut,
            ...(final ? { sanggah_diputuskan_oleh: ctx.userId, sanggah_diputuskan_pada: knex.fn.now() } : {}),
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
        if (k.batalkan_penetapan && (await trx.schema.hasTable('penetapan'))) {
            const pen = (await trx('penetapan').where({ paket_id: tahap.paket_id, tenant_id: tenantId, penetapan_status: 'ditetapkan' }).first('penetapan_id')) as { penetapan_id: string } | undefined;
            if (pen) {
                if ((await trx.schema.hasTable('kontrak')) && (await trx('kontrak').where({ paket_id: tahap.paket_id, tenant_id: tenantId }).whereNot({ kontrak_status: 'dibatalkan' }).first('kontrak_id'))) {
                    throw errValidate(SGH_MSG.SUDAH_ADA_KONTRAK);
                }
                await trx('penetapan').where({ penetapan_id: pen.penetapan_id }).update({
                    penetapan_status: 'dibatalkan',
                    penetapan_batal_alasan: `Sanggah diterima: ${k.tindak_lanjut ?? ''}`.slice(0, 2000),
                    penetapan_batal_oleh: ctx.userId,
                    penetapan_batal_pada: knex.fn.now(),
                    updated_by: ctx.userId,
                    updated_at: knex.fn.now(),
                });
                penetapanDibatalkan = true;
            }
        }
    });
    await audit(knex, ctx, tenantId, 'sanggah', String(s.sanggah_id), 'putuskan', { status: s.sanggah_status }, { status: k.status, penetapan_dibatalkan: penetapanDibatalkan });
    if (final) {
        await notifyVendor(knex, String(s.vendor_id), 'Keputusan sanggah', `Sanggah Anda ${k.status === 'diterima' ? 'diterima' : 'ditolak'}${k.tindak_lanjut ? ` — ${k.tindak_lanjut}` : ''}`, String(s.sanggah_id));
    }
    return { result: { ok: true, sanggah_id: s.sanggah_id, status: k.status, penetapan_dibatalkan: penetapanDibatalkan }, message: final ? 'Keputusan sanggah disimpan.' : 'Sanggah mulai ditinjau.' };
}
