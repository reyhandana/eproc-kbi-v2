import type { Knex } from 'knex';
import { randomUUID } from 'node:crypto';
import { resolveMasterDataInstansiId } from '../_shared/eprocRequestWorkContext.js';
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

/** Daftar jenis dokumen berkas kelengkapan. */
async function listJenisDokumen(knex: Knex, instansiId: string) {
    if (!(await knex.schema.hasColumn('md_jenis_dokumen', 'jenis_dokumen_kode'))) return [];
    return knex('md_jenis_dokumen as j')
        .where({ 'j.instansi_id': instansiId })
        .whereNotNull('j.jenis_dokumen_kode')
        .whereIn(
            'j.jenis_dokumen_id',
            knex('md_jenis_dokumen_flag')
                .where({ instansi_id: instansiId, jenis_dokumen_flag: 'kelengkapan-vendor' })
                .select('jenis_dokumen_id'),
        )
        .orderBy('j.jenis_dokumen_nama')
        .select('j.jenis_dokumen_kode', 'j.jenis_dokumen_nama');
}

/** Daftar jenis kelengkapan beserta kelompoknya. */
async function listTypes(knex: Knex, instansiId: string) {
    const q = knex('vendor_requirement_type as t')
        .join('vendor_requirement_group as g', 'g.vendor_requirement_group_id', 't.vendor_requirement_group_id')
        .where('t.instansi_id', instansiId)
        .orderBy('g.sort_order')
        .orderBy('t.nama');
    const cols = [
        't.vendor_requirement_type_id',
        't.kode',
        't.nama',
        't.input_type',
        't.is_repeatable',
        't.validity_type',
        't.is_onboarding_required',
        't.is_counted',
        't.default_weight',
        't.is_critical',
        't.perlu_review',
        't.is_active',
        'g.nama as group_nama',
        'g.vendor_requirement_group_id',
    ];
    if (await knex.schema.hasColumn('vendor_requirement_type', 'berlaku_tipe')) {
        cols.push('t.berlaku_tipe');
    }
    if (await knex.schema.hasColumn('vendor_requirement_type', 'jenis_dokumen_kode')) {
        void q.leftJoin('md_jenis_dokumen as jd', function joinJenis() {
            this.on('jd.instansi_id', '=', 't.instansi_id').andOn('jd.jenis_dokumen_kode', '=', 't.jenis_dokumen_kode');
        });
        cols.push('t.jenis_dokumen_kode', 'jd.jenis_dokumen_nama');
    }
    return q.select(cols);
}

/** Simpan jenis kelengkapan. */
async function saveType(knex: Knex, instansiId: string, params: Record<string, unknown>) {
    const nama = String(params.nama ?? '').trim();
    const kode = String(params.kode ?? '').trim().toUpperCase();
    const groupId = String(params.vendor_requirement_group_id ?? '').trim();
    if (!nama || !kode || !groupId) throw errValidate('Kode, nama, dan kelompok wajib diisi.');
    const id = String(params.vendor_requirement_type_id ?? '').trim() || randomUUID();
    const row = {
        vendor_requirement_type_id: id,
        instansi_id: instansiId,
        vendor_requirement_group_id: groupId,
        kode,
        nama,
        input_type: ['form', 'file', 'form_file'].includes(String(params.input_type ?? ''))
            ? String(params.input_type)
            : 'form_file',
        is_repeatable: Boolean(params.is_repeatable),
        validity_type: ['NONE', 'EXPIRY_DATE', 'PERIOD'].includes(String(params.validity_type ?? ''))
            ? String(params.validity_type)
            : 'NONE',
        is_onboarding_required: Boolean(params.is_onboarding_required),
        is_counted: params.is_counted !== false,
        default_weight: Number(params.default_weight ?? 1) || 1,
        is_critical: Boolean(params.is_critical),
        perlu_review: params.perlu_review !== false,
        is_active: params.is_active !== false,
        updated_at: knex.fn.now(),
    };
    if (await knex.schema.hasColumn('vendor_requirement_type', 'berlaku_tipe')) {
        const berlaku = String(params.berlaku_tipe ?? '');
        Object.assign(row, { berlaku_tipe: berlaku === 'perorangan' || berlaku === 'badan' ? berlaku : 'semua' });
    }
    const berkas = row.input_type === 'file' || row.input_type === 'form_file';
    const jenisKode = await resolveJenisKode(knex, instansiId, params.jenis_dokumen_kode, 'kelengkapan-vendor', berkas);
    if (await knex.schema.hasColumn('vendor_requirement_type', 'jenis_dokumen_kode')) {
        Object.assign(row, { jenis_dokumen_kode: jenisKode });
    } else if (jenisKode) {
        throw errValidate('Tautan jenis dokumen belum tersedia. Hubungi administrator.');
    }
    const exists = await knex('vendor_requirement_type').where({ vendor_requirement_type_id: id }).first();
    try {
        if (exists) {
            await knex('vendor_requirement_type').where({ vendor_requirement_type_id: id, instansi_id: instansiId }).update(row);
        } else {
            await knex('vendor_requirement_type').insert({ ...row, created_at: knex.fn.now() });
        }
    } catch (e) {
        if ((e as { code?: string }).code === '23505') throw errValidate('Kode sudah dipakai.');
        throw e;
    }
    return { result: { ok: true, vendor_requirement_type_id: id }, message: 'Jenis kelengkapan disimpan.' };
}

/** Handler master kelengkapan penyedia. */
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
        case 'group_list':
            return knex('vendor_requirement_group').where({ instansi_id: instansiId }).orderBy('sort_order').select('*');
        case 'jenis_dokumen_list':
            return listJenisDokumen(knex, instansiId);
        case 'type_save':
            return saveType(knex, instansiId, params);
        default: {
            const unknown: never = key as never;
            throw new Error(`ERR_ACTION_404: ${unknown}`);
        }
    }
}

export default { handle };
