import type { Knex } from 'knex';
import { randomUUID } from 'node:crypto';
import { resolveMasterDataInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { listResponse } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Konteks dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Instansi actor. */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    return resolveMasterDataInstansiId(knex, ctx.userId, params);
}

/** Kode jenis dokumen milik instansi dengan flag pemakaian tertentu. Kosong bila tidak diisi. */
async function resolveJenisKode(
    knex: Knex,
    instansiId: string,
    raw: unknown,
    flag: string,
    aktif: boolean,
): Promise<string | null> {
    if (!aktif) return null;
    const kode = String(raw ?? '').trim().toUpperCase();
    if (kode === '') return null;
    const row = await knex('md_jenis_dokumen as j')
        .where({ 'j.instansi_id': instansiId, 'j.jenis_dokumen_kode': kode })
        .whereIn(
            'j.jenis_dokumen_id',
            knex('md_jenis_dokumen_flag')
                .where({ instansi_id: instansiId, jenis_dokumen_flag: flag })
                .select('jenis_dokumen_id'),
        )
        .first();
    if (!row) throw errValidate('Jenis dokumen tidak ditemukan untuk pemakaian ini.');
    return kode;
}

/** Daftar jenis dokumen untuk persyaratan yang diunggah. */
async function listJenisDokumen(knex: Knex, instansiId: string) {
    if (!(await knex.schema.hasColumn('md_jenis_dokumen', 'jenis_dokumen_kode'))) return [];
    return knex('md_jenis_dokumen as j')
        .where({ 'j.instansi_id': instansiId })
        .whereNotNull('j.jenis_dokumen_kode')
        .whereIn(
            'j.jenis_dokumen_id',
            knex('md_jenis_dokumen_flag')
                .where({ instansi_id: instansiId, jenis_dokumen_flag: 'persyaratan-tender' })
                .select('jenis_dokumen_id'),
        )
        .orderBy('j.jenis_dokumen_nama')
        .select('j.jenis_dokumen_kode', 'j.jenis_dokumen_nama');
}

/** Daftar persyaratan beserta sumber kelengkapan yang dipetakan. */
async function listTypes(knex: Knex, instansiId: string) {
    const q = knex('tender_requirement_type as t')
        .join('tender_requirement_group as g', 'g.tender_requirement_group_id', 't.tender_requirement_group_id')
        .where('t.instansi_id', instansiId)
        .orderBy('g.sort_order')
        .orderBy('t.nama');
    const cols = [
        't.tender_requirement_type_id',
        't.tender_requirement_group_id',
        't.kode',
        't.nama',
        't.source_mode',
        't.default_required',
        't.submission_envelope',
        't.is_active',
        'g.nama as group_nama',
    ];
    if (await knex.schema.hasColumn('tender_requirement_type', 'jenis_dokumen_kode')) {
        void q.leftJoin('md_jenis_dokumen as jd', function joinJenis() {
            this.on('jd.instansi_id', '=', 't.instansi_id').andOn('jd.jenis_dokumen_kode', '=', 't.jenis_dokumen_kode');
        });
        cols.push('t.jenis_dokumen_kode', 'jd.jenis_dokumen_nama');
    }
    const types = await q.select(cols);
    const groups = await knex('tender_requirement_group')
        .where({ instansi_id: instansiId, is_active: true })
        .orderBy('sort_order')
        .select('tender_requirement_group_id', 'kode', 'nama');
    const vendorTypes = await knex('vendor_requirement_type')
        .where({ instansi_id: instansiId, is_active: true })
        .orderBy('nama')
        .select('vendor_requirement_type_id', 'kode', 'nama');
    const maps = await knex('tender_requirement_vendor_map as m')
        .join('vendor_requirement_type as v', 'v.vendor_requirement_type_id', 'm.vendor_requirement_type_id')
        .where('m.instansi_id', instansiId)
        .select('m.tender_requirement_type_id', 'm.vendor_requirement_type_id', 'm.match_operator', 'v.kode as vendor_kode', 'v.nama as vendor_nama');
    const rows = types.map((row) => ({
        ...row,
        maps: maps.filter((m) => m.tender_requirement_type_id === row.tender_requirement_type_id),
    }));
    return {
        ...listResponse(rows, rows.length, 1, Math.max(rows.length, 1)),
        summary: { groups, vendor_types: vendorTypes },
    };
}

/** Simpan persyaratan. Unggahan tender tidak boleh punya peta. */
async function saveType(knex: Knex, instansiId: string, params: Record<string, unknown>) {
    const nama = String(params.nama ?? '').trim();
    const kode = String(params.kode ?? '').trim().toUpperCase();
    const groupId = String(params.tender_requirement_group_id ?? '').trim();
    const source = String(params.source_mode ?? '');
    if (!nama || !kode || !groupId) throw errValidate('Kode, nama, dan kelompok wajib diisi.');
    if (!['profile_only', 'profile_or_upload', 'tender_upload'].includes(source)) {
        throw errValidate('Strategi sumber tidak dikenal.');
    }
    const id = String(params.tender_requirement_type_id ?? '').trim() || randomUUID();
    const row = {
        tender_requirement_type_id: id,
        instansi_id: instansiId,
        tender_requirement_group_id: groupId,
        kode,
        nama,
        source_mode: source,
        default_required: params.default_required !== false,
        submission_envelope: String(params.submission_envelope ?? 'admin'),
        is_active: params.is_active !== false,
        updated_at: knex.fn.now(),
    };
    const unggah = source === 'profile_or_upload' || source === 'tender_upload';
    const jenisKode = await resolveJenisKode(knex, instansiId, params.jenis_dokumen_kode, 'persyaratan-tender', unggah);
    if (await knex.schema.hasColumn('tender_requirement_type', 'jenis_dokumen_kode')) {
        Object.assign(row, { jenis_dokumen_kode: jenisKode });
    } else if (jenisKode) {
        throw errValidate('Tautan jenis dokumen belum tersedia. Hubungi administrator.');
    }
    const exists = await knex('tender_requirement_type').where({ tender_requirement_type_id: id }).first();
    try {
        if (exists) await knex('tender_requirement_type').where({ tender_requirement_type_id: id, instansi_id: instansiId }).update(row);
        else await knex('tender_requirement_type').insert({ ...row, created_at: knex.fn.now() });
    } catch (e) {
        if ((e as { code?: string }).code === '23505') throw errValidate('Kode sudah dipakai.');
        throw e;
    }
    if (source === 'tender_upload') {
        await knex('tender_requirement_vendor_map').where({ tender_requirement_type_id: id }).del();
    }
    return { result: { ok: true, tender_requirement_type_id: id }, message: 'Persyaratan disimpan.' };
}

/** Ganti peta kelengkapan untuk satu persyaratan. */
async function saveMap(knex: Knex, instansiId: string, params: Record<string, unknown>) {
    const typeId = String(params.tender_requirement_type_id ?? '').trim();
    const type = await knex('tender_requirement_type').where({ tender_requirement_type_id: typeId, instansi_id: instansiId }).first();
    if (!type) throw errValidate('Persyaratan tidak ditemukan.');
    if (String((type as { source_mode?: string }).source_mode) === 'tender_upload') {
        throw errValidate('Persyaratan unggahan tender tidak dipetakan ke profil.');
    }
    const items = Array.isArray(params.maps) ? params.maps : [];
    const seen = new Set<string>();
    await knex('tender_requirement_vendor_map').where({ tender_requirement_type_id: typeId }).del();
    for (const item of items as Array<Record<string, unknown>>) {
        const vendorTypeId = String(item.vendor_requirement_type_id ?? '').trim();
        const op = String(item.match_operator ?? 'all');
        if (!vendorTypeId || seen.has(vendorTypeId)) continue;
        seen.add(vendorTypeId);
        if (!['all', 'any', 'conditional'].includes(op)) throw errValidate('Operator pemetaan tidak dikenal.');
        await knex('tender_requirement_vendor_map').insert({
            tender_requirement_vendor_map_id: randomUUID(),
            instansi_id: instansiId,
            tender_requirement_type_id: typeId,
            vendor_requirement_type_id: vendorTypeId,
            match_operator: op,
            created_at: knex.fn.now(),
        });
    }
    return { result: { ok: true }, message: 'Pemetaan disimpan.' };
}

/** Handler master persyaratan tender. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);
    const instansiId = await instansiOf(knex, ctx, params);
    switch (key) {
        case 'data_list':
            return listTypes(knex, instansiId);
        case 'jenis_dokumen_list':
            return listJenisDokumen(knex, instansiId);
        case 'type_save':
            return saveType(knex, instansiId, params);
        case 'map_save':
            return saveMap(knex, instansiId, params);
        default: {
            const unknown: never = key as never;
            throw new Error(`ERR_ACTION_404: ${unknown}`);
        }
    }
}

export default { handle };
