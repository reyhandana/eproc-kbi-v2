import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {instansiOf, audit, isVendorActor, type DispatchCtx as AanwijzingCtx } from '../common.js';
import { loadFlags } from '../../../_shared/eprocFlags.js';
import { MD_TABLE } from '../../../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../../../_shared/eprocNotify.js';
import { requireUuid } from '../../helpers.js';
import { SPK_MSG, bisaDiubah, bisaUbahTermin, cekTerminNominal, parseDokumenSpk, parseKontrakData, parsePoSpk, parseTermin, resolvePola, ringkasTermin, terminDariDb } from './helpers.js';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from '../../../_shared/vendorFileStorage.js';

/** Context dispatcher modul (sama dengan aanwijzing). */
export type SpkCtx = AanwijzingCtx;

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['contract', 'contract_version', 'po_spk', 'penetapan', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(SPK_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: SpkCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(SPK_MSG.STAFF_ONLY);
    }
}

/** Tahap po_spk milik tenant beserta data paket. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 't.tahap_kode': 'po_spk' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'p.paket_judul', 'p.paket_kode', 'p.paket_deskripsi', 'p.paket_hps')) as
        | { paket_tahap_id: string; paket_id: string; paket_judul: string; paket_kode: string | null; paket_deskripsi: string | null; paket_hps: string | null }
        | undefined;
    if (!row) {
        throw errValidate(SPK_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Grup pengguna (untuk izin ubah termin). */
async function groupIds(knex: Knex, userId: string): Promise<string[]> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) {
        return [];
    }
    return (await knex('fw_group_has_users').where({ user_id: userId }).pluck('group_id')) as string[];
}

/** Kontrak paket (null bila belum ada). */
async function loadKontrak(knex: Knex, tenantId: string, paketId: string): Promise<Record<string, unknown> | null> {
    return ((await knex('contract').where({ paket_id: paketId, instansi_id: tenantId }).first()) as Record<string, unknown> | undefined) ?? null;
}

/** Kontrak wajib ada dan masih dapat diubah. */
function assertEditable(k: Record<string, unknown> | null): Record<string, unknown> {
    if (!k) {
        throw errValidate(SPK_MSG.KONTRAK_BELUM);
    }
    if (!bisaDiubah(k.contract_status)) {
        throw errValidate(SPK_MSG.KONTRAK_TERKUNCI);
    }
    return k;
}

/** Detail PO/SPK paket: penetapan, kontrak, PO/SPK + termin, dokumen, dan izin pengguna. */
export async function spkGet(knex: Knex, ctx: SpkCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SPK_MSG.REQUIRED));
    const pen = (await knex('penetapan as pn')
        .leftJoin('vendor as v', 'v.vendor_id', 'pn.vendor_id_pemenang')
        .where({ 'pn.paket_id': tahap.paket_id, 'pn.instansi_id': tenantId })
        .first('pn.penetapan_status', 'pn.vendor_id_pemenang', 'v.vendor_nama')) as { penetapan_status: string; vendor_id_pemenang: string; vendor_nama: string | null } | undefined;
    const kontrak = await loadKontrak(knex, tenantId, tahap.paket_id);
    let vendorNama: string | null = pen?.vendor_nama ?? null;
    let po: Record<string, unknown> | null = null;
    let dokumen: Record<string, unknown>[] = [];
    if (kontrak) {
        const v = (await knex('vendor').where({ vendor_id: kontrak.vendor_id }).first('vendor_nama')) as { vendor_nama?: string } | undefined;
        vendorNama = v?.vendor_nama ?? vendorNama;
        po = ((await knex('po_spk').where({ contract_id: kontrak.contract_id }).first()) as Record<string, unknown> | undefined) ?? null;
        dokumen = await knex('contract_version')
            .where({ contract_id: kontrak.contract_id, instansi_id: tenantId })
            .orderBy('contract_version_nomor', 'asc')
            .select('contract_version_id', 'contract_version_nomor', 'contract_version_tipe', 'contract_version_url', 'contract_version_nama', 'contract_version_ket', 'created_at');
    }
    const termin = po ? terminDariDb(po.po_spk_termin) : [];
    const nominalPo = po && po.po_spk_nominal !== null ? Number(po.po_spk_nominal) : null;
    const grup = await groupIds(knex, ctx.userId);
    return {
        paket: { paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, lingkup: tahap.paket_deskripsi, paket_hps: tahap.paket_hps },
        penetapan: pen ? { status: pen.penetapan_status, vendor_nama: pen.vendor_nama } : null,
        bisa_buat: !kontrak && pen?.penetapan_status === 'ditetapkan',
        kontrak: kontrak
            ? { contract_id: kontrak.contract_id, vendor_nama: vendorNama, nomor: kontrak.contract_nomor, nilai: kontrak.contract_nilai, mulai: kontrak.contract_mulai, selesai: kontrak.contract_selesai, status: kontrak.contract_status, pola: kontrak.contract_pola_penutupan, terkunci: !bisaDiubah(kontrak.contract_status) }
            : null,
        po_spk: po ? { po_spk_id: po.po_spk_id, nominal: po.po_spk_nominal, status: po.po_spk_status, ruang_lingkup: po.po_spk_ruang_lingkup } : null,
        termin,
        ringkas_termin: ringkasTermin(termin, nominalPo),
        dokumen,
        bisa_ubah_termin: bisaUbahTermin(grup),
    };
}

/** Buat kontrak dari penetapan pemenang `ditetapkan` (nilai awal HPS; pola dari flag tenant). */
export async function spkKontrakBuat(knex: Knex, ctx: SpkCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SPK_MSG.REQUIRED));
    const pen = (await knex('penetapan').where({ paket_id: tahap.paket_id, instansi_id: tenantId }).first('penetapan_status', 'vendor_id_pemenang')) as { penetapan_status: string; vendor_id_pemenang: string } | undefined;
    if (!pen || pen.penetapan_status !== 'ditetapkan') {
        throw errValidate(SPK_MSG.PENETAPAN_BELUM);
    }
    if (await loadKontrak(knex, tenantId, tahap.paket_id)) {
        throw errValidate(SPK_MSG.KONTRAK_SUDAH_ADA);
    }
    const data = parseKontrakData(params);
    const flags = await loadFlags(knex, tenantId);
    const pola = resolvePola(flags.contract_closure_pattern);
    const id = randomUUID();
    await knex('contract').insert({
        contract_id: id,
        instansi_id: tenantId,
        paket_id: tahap.paket_id,
        vendor_id: pen.vendor_id_pemenang,
        contract_pola_penutupan: pola,
        contract_nomor: data.contract_nomor,
        contract_nilai: data.contract_nilai ?? (tahap.paket_hps === null ? null : Number(tahap.paket_hps)),
        contract_mulai: data.contract_mulai,
        contract_selesai: data.contract_selesai,
        contract_status: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
    });
    await audit(knex, ctx, tenantId, 'kontrak', id, 'insert', null, { paket_id: tahap.paket_id, vendor_id: pen.vendor_id_pemenang, contract_pola_penutupan: pola });
    try {
        await eprocNotify(knex, { user_id: ctx.userId, jenis: 'info', judul: 'Kontrak dibuat', pesan: 'Kontrak baru dibuat dari penetapan pemenang.', module_id: 'paket', entity_type: 'kontrak', entity_id: id });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
    return { result: { ok: true, contract_id: id, contract_pola_penutupan: pola }, message: 'Kontrak dibuat.' };
}

/** Ubah nomor, nilai, dan tanggal kontrak (selama belum selesai/dibatalkan). */
export async function spkKontrakUbah(knex: Knex, ctx: SpkCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SPK_MSG.REQUIRED));
    const k = assertEditable(await loadKontrak(knex, tenantId, tahap.paket_id));
    const data = parseKontrakData(params);
    await knex('contract').where({ contract_id: k.contract_id }).update({ ...data, updated_by: ctx.userId, updated_at: knex.fn.now() });
    await audit(knex, ctx, tenantId, 'kontrak', String(k.contract_id), 'update', k, data);
    return { result: { ok: true, contract_id: k.contract_id }, message: 'Data kontrak disimpan.' };
}

/** Simpan PO/SPK (+ termin bila pengguna berhak); kontrak draft naik ke berjalan. */
export async function spkSimpan(knex: Knex, ctx: SpkCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SPK_MSG.REQUIRED));
    const k = assertEditable(await loadKontrak(knex, tenantId, tahap.paket_id));
    const data = parsePoSpk(params);
    const hasTermin = Object.prototype.hasOwnProperty.call(params, 'po_spk_termin');
    let termin: ReturnType<typeof parseTermin> | undefined;
    if (hasTermin) {
        if (!bisaUbahTermin(await groupIds(knex, ctx.userId))) {
            throw errValidate(SPK_MSG.TOP_FORBIDDEN);
        }
        termin = parseTermin(params.po_spk_termin);
        cekTerminNominal(termin, data.po_spk_nominal);
    }
    const existing = (await knex('po_spk').where({ contract_id: k.contract_id }).first('po_spk_id')) as { po_spk_id: string } | undefined;
    const values = { ...data, ...(termin !== undefined ? { po_spk_termin: termin.length ? JSON.stringify(termin) : null } : {}), updated_by: ctx.userId, updated_at: knex.fn.now() };
    let id: string;
    await knex.transaction(async (trx) => {
        if (existing) {
            id = existing.po_spk_id;
            await trx('po_spk').where({ po_spk_id: id }).update(values);
        } else {
            id = randomUUID();
            await trx('po_spk').insert({ po_spk_id: id, instansi_id: tenantId, contract_id: k.contract_id, ...values, created_by: ctx.userId });
        }
        await trx('contract').where({ contract_id: k.contract_id, contract_status: 'draft' }).update({ contract_status: 'active', updated_by: ctx.userId, updated_at: knex.fn.now() });
    });
    await audit(knex, ctx, tenantId, 'po_spk', id!, existing ? 'update' : 'insert', null, { nominal: data.po_spk_nominal, status: data.po_spk_status, termin: termin?.length ?? null });
    return { result: { ok: true, po_spk_id: id!, contract_id: k.contract_id }, message: existing ? 'PO/SPK diperbarui.' : 'PO/SPK disimpan.' };
}

/** Unggah dokumen SPK sebagai versi kontrak baru (nomor otomatis). */
export async function spkDokumenUpload(knex: Knex, ctx: SpkCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SPK_MSG.REQUIRED));
    const k = assertEditable(await loadKontrak(knex, tenantId, tahap.paket_id));
    const data = parseDokumenSpk(params);
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(`spk_${String(k.contract_id)}`, info.purpose, info.ext, params.file as Buffer);
    const max = (await knex('contract_version').where({ contract_id: k.contract_id }).max('contract_version_nomor as m').first()) as { m?: number | string | null };
    const nomor = Number(max?.m ?? 0) + 1;
    const id = randomUUID();
    await knex('contract_version').insert({
        contract_version_id: id,
        instansi_id: tenantId,
        contract_id: k.contract_id,
        contract_version_nomor: nomor,
        contract_version_tipe: data.tipe,
        contract_version_url: url,
        contract_version_nama: data.nama ?? (String(params.file_name ?? '').trim() || null),
        contract_version_ket: data.ket,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    });
    await audit(knex, ctx, tenantId, 'kontrak_versi', id, 'versi_add', null, { contract_id: k.contract_id, nomor, tipe: data.tipe });
    return { result: { ok: true, contract_version_id: id, nomor, url }, message: 'Dokumen SPK ditambahkan.' };
}

/** Hapus dokumen SPK (selama kontrak belum selesai/dibatalkan). */
export async function spkDokumenDelete(knex: Knex, ctx: SpkCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SPK_MSG.REQUIRED));
    const k = assertEditable(await loadKontrak(knex, tenantId, tahap.paket_id));
    const n = await knex('contract_version').where({ contract_version_id: requireUuid(params.contract_version_id, SPK_MSG.REQUIRED), contract_id: k.contract_id }).del();
    if (!n) {
        throw errValidate(SPK_MSG.VERSI_NOT_FOUND);
    }
    return { result: { ok: true }, message: 'Dokumen SPK dihapus.' };
}
