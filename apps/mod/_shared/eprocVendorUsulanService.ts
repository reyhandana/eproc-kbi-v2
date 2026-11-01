import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import {
    assertVendorDeletable,
    assertVendorSubmittable,
    formatVendorKode,
    isPgUniqueViolation,
    isValidNpwp,
    parseOptionalText,
    parseTextList,
    requireText,
    requireUuid,
    VENDOR_MSG,
} from './eprocVendorHelpers.js';
import { getActorInstansiId } from './eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { startVendorOnboarding } from './eprocVendorApproval.js';
import { type EprocCtx } from './eprocTenant.js';

/** Context dispatcher subset. */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Instansi actor untuk baris `vendor*`. */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate(VENDOR_MSG.TENANT);
    }
    return instansiId;
}

/** Angka count. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(VENDOR_MSG.NOT_AVAILABLE);
    }
}

/** Kode VND berikutnya per tenant. */
async function nextVendorKode(knex: Knex, instansiId: string): Promise<string> {
    const res = await knex.raw(
        `SELECT COALESCE(MAX(NULLIF(regexp_replace(vendor_kode, '\\D', '', 'g'), '')::int), 0) AS maks
         FROM vendor WHERE instansi_id = ? AND vendor_kode ~ '^VND-[0-9]+$'`,
        [instansiId],
    );
    return formatVendorKode(Number(res.rows?.[0]?.maks ?? 0) + 1);
}

/** Apakah user hanya unit-pemohon (bukan tim/admin/developer). */
async function isUnitPemohonOnly(knex: Knex, userId: string): Promise<boolean> {
    const rows = (await knex('fw_group_has_users').where({ user_id: userId }).select('group_id')) as {
        group_id: string;
    }[];
    const ids = new Set(rows.map((r) => r.group_id));
    if (ids.has('developer') || ids.has('tim-pengadaan') || ids.has('admin-master-data')) {
        return false;
    }
    const u = (await knex('fw_users').where({ user_id: userId }).first('isadmin')) as { isadmin?: number } | undefined;
    if (u && Number(u.isadmin) !== 0) return false;
    return ids.has('unit-pemohon');
}

/** Muat baris usulan (sumber usulan) milik tenant. */
async function loadUsulan(
    knex: Knex,
    instansiId: string,
    vendorId: string,
): Promise<Record<string, unknown>> {
    const q = knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId });
    if (await knex.schema.hasColumn('vendor', 'vendor_sumber')) {
        void q.andWhere({ vendor_sumber: 'usulan' });
    }
    const row = await q.first();
    if (!row) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Patch field usulan dari payload. */
function usulanPatch(params: Record<string, unknown>): Record<string, unknown> {
    const patch: Record<string, unknown> = {};
    if (params.vendor_nama !== undefined) {
        patch.vendor_nama = requireText(params.vendor_nama, 'Nama penyedia wajib diisi.');
    }
    if (params.vendor_tipe !== undefined) {
        const tipe = String(params.vendor_tipe ?? 'badan').trim();
        if (tipe !== 'badan' && tipe !== 'perorangan') {
            throw errValidate(VENDOR_MSG.TIPE_INVALID);
        }
        patch.vendor_tipe = tipe;
    }
    if (params.vendor_npwp !== undefined) {
        const npwp = String(params.vendor_npwp ?? '').trim();
        if (!isValidNpwp(npwp)) {
            throw errValidate(VENDOR_MSG.NPWP_INVALID);
        }
        patch.vendor_npwp = npwp === '' ? null : npwp;
    }
    if (params.vendor_alamat !== undefined) patch.vendor_alamat = parseOptionalText(params.vendor_alamat);
    if (params.vendor_email !== undefined) patch.vendor_email = parseOptionalText(params.vendor_email);
    if (params.vendor_telp !== undefined) patch.vendor_telp = parseOptionalText(params.vendor_telp);
    if (params.vendor_kategori !== undefined) patch.vendor_kategori = parseTextList(params.vendor_kategori);
    if (params.vendor_pic_nama !== undefined) patch.vendor_pic_nama = parseOptionalText(params.vendor_pic_nama);
    if (params.vendor_pic_telp !== undefined) patch.vendor_pic_telp = parseOptionalText(params.vendor_pic_telp);
    if (params.vendor_pic_email !== undefined) patch.vendor_pic_email = parseOptionalText(params.vendor_pic_email);
    if (params.vendor_usulan_justifikasi !== undefined) {
        // Kolom ditambahkan skrip 273; patch tetap diisi — insert/update cek hasColumn.
        patch.vendor_usulan_justifikasi = parseOptionalText(params.vendor_usulan_justifikasi);
    }
    return patch;
}

/** Buang field yang belum ada di skema. */
async function stripMissingVendorCols(knex: Knex, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = { ...patch };
    for (const key of Object.keys(out)) {
        if (!(await knex.schema.hasColumn('vendor', key))) {
            delete out[key];
        }
    }
    return out;
}

/** Audit bila tabel ada. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, {
        tenantId,
        entity: 'vendor',
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Daftar usulan (sumber=usulan). */
export async function usulanList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = String(params.status ?? params.vendor_status ?? '').trim();
    const ownOnly = await isUnitPemohonOnly(knex, ctx.userId);

    let q = knex('vendor as v').where('v.instansi_id', instansiId);
    if (await knex.schema.hasColumn('vendor', 'vendor_sumber')) {
        q = q.andWhere('v.vendor_sumber', 'usulan');
    }
    // Usulan: tampilkan siklus pra-manajemen (+ pending di antrian).
    q = q.whereIn('v.vendor_status', ['onboarding', 'draft']);
    if (ownOnly) {
        q = q.andWhere('v.created_by', ctx.userId);
    }
    if (status && ['onboarding', 'draft'].includes(status)) {
        q = q.andWhere('v.vendor_status', status);
    }
    const kwCols = ['v.vendor_nama', 'v.vendor_kode', 'v.vendor_npwp', 'v.vendor_email', 'v.vendor_pic_nama'];
    if (await knex.schema.hasColumn('vendor', 'vendor_usulan_justifikasi')) {
        kwCols.push('v.vendor_usulan_justifikasi');
    }
    q = applyKeywordIlike(q, keyword, kwCols);

    let countBase = knex('vendor as v')
        .where('v.instansi_id', instansiId)
        .whereIn('v.vendor_status', ['onboarding', 'draft']);
    if (await knex.schema.hasColumn('vendor', 'vendor_sumber')) {
        countBase = countBase.andWhere('v.vendor_sumber', 'usulan');
    }
    if (ownOnly) countBase = countBase.andWhere('v.created_by', ctx.userId);
    const countsGrouped = (await countBase
        .clone()
        .groupBy('v.vendor_status')
        .select('v.vendor_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const status_counts: Record<string, number> = { onboarding: 0, draft: 0 };
    for (const r of countsGrouped) {
        status_counts[String(r.vendor_status)] = countNum(r);
    }

    const total = countNum(
        (await q.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as Record<string, unknown> | undefined,
    );
    const rows = await q
        .clone()
        .select(
            'v.vendor_id',
            'v.vendor_kode',
            'v.vendor_nama',
            'v.vendor_tipe',
            'v.vendor_npwp',
            'v.vendor_email',
            'v.vendor_telp',
            'v.vendor_status',
            'v.vendor_pic_nama',
            'v.vendor_pic_telp',
            'v.vendor_pic_email',
            'v.vendor_usulan_justifikasi',
            'v.created_by',
            'v.created_at',
            'v.updated_at',
        )
        .orderBy('v.updated_at', 'desc')
        .offset(offset)
        .limit(limit);

    return {
        ...listResponse(rows, total, page, limit),
        summary: { status_counts },
    };
}

/** Detail satu usulan. */
export async function usulanGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id, VENDOR_MSG.NOT_FOUND);
    const row = await loadUsulan(knex, instansiId, vendorId);
    if (await isUnitPemohonOnly(knex, ctx.userId)) {
        if (String(row.created_by ?? '') !== ctx.userId) {
            throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
        }
    }
    return row;
}

/** Buat usulan (draft + sumber usulan). */
export async function usulanInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    if (!(await knex.schema.hasColumn('vendor', 'vendor_sumber'))) {
        throw errValidate('Fitur usulan vendor belum tersedia. Hubungi administrator.');
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const patch = await stripMissingVendorCols(knex, usulanPatch(params));
    if (patch.vendor_nama === undefined) {
        throw errValidate('Nama penyedia wajib diisi.');
    }
    if (patch.vendor_tipe === undefined) patch.vendor_tipe = 'badan';
    const vendorId = randomUUID();
    const now = knex.fn.now();
    try {
        await knex.transaction(async (trx) => {
            const row: Record<string, unknown> = {
                ...patch,
                vendor_id: vendorId,
                instansi_id: instansiId,
                vendor_kode: await nextVendorKode(trx, instansiId),
                vendor_status: 'onboarding',
                vendor_sumber: 'usulan',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            };
            if (await trx.schema.hasColumn('vendor', 'vendor_pengajuan_status')) {
                row.vendor_pengajuan_status = 'belum_diajukan';
            }
            await trx('vendor').insert(row);
        });
    } catch (err) {
        if (isPgUniqueViolation(err)) {
            throw errValidate(VENDOR_MSG.DUPLICATE_KODE);
        }
        throw err;
    }
    await audit(knex, ctx, tenantId, vendorId, 'usulan_insert', null, { vendor_id: vendorId, ...patch });
    return { result: { ok: true, vendor_id: vendorId }, message: 'Usulan penyedia disimpan sebagai draft.' };
}

/** Ubah usulan (hanya draft/rejected). */
export async function usulanUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id, VENDOR_MSG.NOT_FOUND);
    const existing = await loadUsulan(knex, instansiId, vendorId);
    if (await isUnitPemohonOnly(knex, ctx.userId)) {
        if (String(existing.created_by ?? '') !== ctx.userId) {
            throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
        }
    }
    const st = String(existing.vendor_status ?? '');
    if (st !== 'onboarding' && st !== 'draft' && st !== 'rejected') {
        throw errValidate(VENDOR_MSG.STATUS_EDIT);
    }
    const patch = await stripMissingVendorCols(knex, usulanPatch(params));
    if (Object.keys(patch).length === 0) {
        return { result: { ok: true, vendor_id: vendorId }, message: 'Tidak ada perubahan.' };
    }
    await knex('vendor')
        .where({ vendor_id: vendorId, instansi_id: instansiId })
        .update({ ...patch, updated_by: ctx.userId, updated_at: knex.fn.now() });
    await audit(knex, ctx, tenantId, vendorId, 'usulan_update', existing, patch);
    return { result: { ok: true, vendor_id: vendorId }, message: 'Usulan diperbarui.' };
}

/** Ajukan usulan ke onboarding (pending + approval bertahap). */
export async function usulanSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id, VENDOR_MSG.NOT_FOUND);
    const vendor = await loadUsulan(knex, instansiId, vendorId);
    if (await isUnitPemohonOnly(knex, ctx.userId)) {
        if (String(vendor.created_by ?? '') !== ctx.userId) {
            throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
        }
    }
    assertVendorSubmittable(vendor.vendor_status);
    if (String(vendor.vendor_nama ?? '').trim() === '') {
        throw errValidate(`${VENDOR_MSG.SUBMIT_INCOMPLETE}: nama penyedia.`);
    }
    if (String(vendor.vendor_usulan_justifikasi ?? '').trim() === '') {
        throw errValidate(`${VENDOR_MSG.SUBMIT_INCOMPLETE}: justifikasi usulan.`);
    }
    await knex.transaction(async (trx) => {
        await trx('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
            vendor_status: 'pending',
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
            ...(await trx.schema.hasColumn('vendor', 'vendor_pengajuan_status') ? { vendor_pengajuan_status: 'diajukan' } : {}),
        });
        if (await trx.schema.hasTable('vendor_verifikasi')) {
            await trx('vendor_verifikasi').insert({
                vendor_verifikasi_id: randomUUID(),
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_verifikasi_model: 'staged_onboarding',
                vendor_verifikasi_status: 'in_review',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: trx.fn.now(),
                updated_at: trx.fn.now(),
            });
        }
        await startVendorOnboarding(trx, ctx as unknown as EprocCtx, {
            ...vendor,
            vendor_status: 'pending',
        });
        if (await trx.schema.hasTable('vendor_riwayat')) {
            await trx('vendor_riwayat').insert({
                vendor_riwayat_id: randomUUID(),
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_riwayat_kejadian: 'ajukan_usulan',
                vendor_riwayat_catatan: 'Usulan unit diajukan ke onboarding penyedia',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: trx.fn.now(),
                updated_at: trx.fn.now(),
            });
        }
    });
    await audit(knex, ctx, tenantId, vendorId, 'usulan_submit', vendor, { vendor_status: 'pending' });
    return {
        result: { ok: true, vendor_id: vendorId, vendor_status: 'pending' },
        message: 'Usulan diajukan ke onboarding penyedia.',
    };
}

/** Hapus usulan draft. */
export async function usulanDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id, VENDOR_MSG.NOT_FOUND);
    const vendor = await loadUsulan(knex, instansiId, vendorId);
    if (await isUnitPemohonOnly(knex, ctx.userId)) {
        if (String(vendor.created_by ?? '') !== ctx.userId) {
            throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
        }
    }
    assertVendorDeletable(vendor.vendor_status);
    await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).del();
    await audit(knex, ctx, tenantId, vendorId, 'usulan_delete', vendor, null);
    return { result: { ok: true }, message: 'Usulan dihapus.' };
}

/** Metadata modul untuk data_list edit. */
export async function dataList(_knex: Knex, _ctx: Ctx) {
    return { ok: true };
}
