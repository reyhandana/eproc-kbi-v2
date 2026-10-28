import { resolveActorInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assertFlagEnabled,
    isPgCheckViolation,
    mapApprovalMatrixError,
    mapInstanceStatusToPrakondisi,
    parseOptionalNumber,
    PRAKONDISI_EDITABLE_STATUS,
    PRAKONDISI_MSG,
    PRAKONDISI_SUBMITTABLE_STATUS,
    requireText,
    requireUuid,
    type PrakondisiFlagKey,
    type PrakondisiStatus,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Konfigurasi entitas prinsip / anggaran. */
type EntityConfig = {
    flagKey: PrakondisiFlagKey;
    table: string;
    dokumenTable: string;
    idField: string;
    statusField: string;
    tipeDokumen: string;
    entityAudit: string;
    dokumenAudit: string;
};

/** Meta entitas izin prinsip. */
const PRINSIP_CFG: EntityConfig = {
    flagKey: 'prinsip',
    table: 'prinsip',
    dokumenTable: 'prinsip_dokumen',
    idField: 'prinsip_id',
    statusField: 'prinsip_status',
    tipeDokumen: 'prinsip',
    entityAudit: 'prinsip',
    dokumenAudit: 'prinsip_dokumen',
};

/** Meta entitas persetujuan anggaran. */
const ANGGARAN_CFG: EntityConfig = {
    flagKey: 'anggaran',
    table: 'anggaran',
    dokumenTable: 'anggaran_dokumen',
    idField: 'anggaran_id',
    statusField: 'anggaran_status',
    tipeDokumen: 'anggaran',
    entityAudit: 'anggaran',
    dokumenAudit: 'anggaran_dokumen',
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch {
        throw errValidate(PRAKONDISI_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(PRAKONDISI_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgCheckViolation(err)) {
        throw errValidate(PRAKONDISI_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    entity: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Pastikan status boleh diedit. */
function assertEditableStatus(status: unknown, message: string = PRAKONDISI_MSG.STATUS_EDIT): void {
    const s = String(status ?? '') as PrakondisiStatus;
    if (!(PRAKONDISI_EDITABLE_STATUS as readonly string[]).includes(s)) {
        throw errValidate(message);
    }
}

/** Ambil header entitas milik tenant atau 422. */
async function fetchEntity(
    knex: Knex,
    cfg: EntityConfig,
    tenantId: string,
    entityId: string,
): Promise<Record<string, unknown>> {
    const row = await knex(cfg.table)
        .where({ [cfg.idField]: entityId, instansi_id: tenantId })
        .first();
    if (!row) {
        throw errValidate(PRAKONDISI_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/**
 * Selaraskan status header dengan instance approval terminal.
 * Dipanggil saat get/list detail menunggu_approval.
 */
async function syncApprovalStatus(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    cfg: EntityConfig,
    row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const status = String(row[cfg.statusField] ?? '');
    if (status !== 'menunggu_approval') {
        return row;
    }
    if (!(await knex.schema.hasTable('approval_instance'))) {
        return row;
    }

    const instance = await knex('approval_instance')
        .where({
            instansi_id: tenantId,
            approval_instance_tipe_dokumen: cfg.tipeDokumen,
            approval_instance_dokumen_id: String(row[cfg.idField]),
        })
        .orderBy('updated_at', 'desc')
        .first();

    if (!instance) {
        return row;
    }

    const mapped = mapInstanceStatusToPrakondisi(
        String((instance as { approval_instance_status?: string }).approval_instance_status ?? ''),
    );
    if (!mapped || mapped === row[cfg.statusField]) {
        return row;
    }

    const now = knex.fn.now();
    const patch: Record<string, unknown> = {
        [cfg.statusField]: mapped,
        updated_by: ctx.userId,
        updated_at: now,
    };
    if (mapped === 'ditandatangani') {
        patch.approved_by = ctx.userId;
    }

    await knex(cfg.table).where({ [cfg.idField]: row[cfg.idField] }).update(patch);

    return { ...row, ...patch };
}

/** Ringkasan buka modul + meta flag prakondisi. */
async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = await instansiOf(knex, ctx, {});
    const flags = await loadFlags(knex, tenantId);
    return {
        prinsip_enabled: flags.prinsip_enabled,
        anggaran_enabled: flags.anggaran_enabled,
    };
}

/** Daftar entitas paginasi. */
async function entityList(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.table);
    const tenantId = await instansiOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const unitId = String(params.unit_id ?? '').trim();
    const status = String(params[cfg.statusField] ?? params.status ?? '').trim();

    let q = knex(cfg.table).where({ instansi_id: tenantId });
    if (unitId !== '') {
        q = q.andWhere({ unit_id: unitId });
    }
    if (status !== '') {
        q = q.andWhere({ [cfg.statusField]: status });
    }

    const keywordFields =
        cfg.flagKey === 'prinsip'
            ? ['unit_id', 'prinsip_judul', 'prinsip_lokasi', cfg.statusField]
            : ['unit_id', 'anggaran_judul', cfg.statusField];
    q = applyKeywordIlike(q, keyword, keywordFields);

    const countRow = await q.clone().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = (await q
        .clone()
        .orderBy('updated_at', 'desc')
        .limit(limit)
        .offset(offset)
        .select('*')) as Record<string, unknown>[];

    const synced = [];
    for (const row of rows) {
        synced.push(await syncApprovalStatus(knex, ctx, tenantId, cfg, row));
    }

    return listResponse(synced, total, page, limit);
}

/** Detail entitas + dokumen. */
async function entityGet(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.table);
    const tenantId = await instansiOf(knex, ctx, params);
    const entityId = requireUuid(params[cfg.idField]);
    let row = await fetchEntity(knex, cfg, tenantId, entityId);
    row = await syncApprovalStatus(knex, ctx, tenantId, cfg, row);

    const dokumen = (await knex.schema.hasTable(cfg.dokumenTable))
        ? await knex(cfg.dokumenTable)
              .where({ [cfg.idField]: entityId, instansi_id: tenantId })
              .orderBy('created_at', 'asc')
              .select('*')
        : [];

    const flags = await loadFlags(knex, tenantId);
    return {
        ...row,
        dokumen,
        prinsip_enabled: flags.prinsip_enabled,
        anggaran_enabled: flags.anggaran_enabled,
    };
}

/** Buat draf entitas. */
async function entityInsert(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.table);
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertFlagEnabled(flags, cfg.flagKey);

    const unitId = String(params.unit_id ?? '').trim() || null;
    const entityId = randomUUID();
    const now = knex.fn.now();

    const row: Record<string, unknown> = {
        [cfg.idField]: entityId,
        instansi_id: tenantId,
        unit_id: unitId,
        [cfg.statusField]: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };

    if (cfg.flagKey === 'prinsip') {
        row.prinsip_judul = requireText(params.prinsip_judul, PRAKONDISI_MSG.JUDUL_REQUIRED);
        row.prinsip_deskripsi = String(params.prinsip_deskripsi ?? '').trim() || null;
        row.prinsip_lokasi = String(params.prinsip_lokasi ?? '').trim() || null;
        row.prinsip_pagu = parseOptionalNumber(params.prinsip_pagu);
    } else {
        row.anggaran_judul = requireText(params.anggaran_judul, PRAKONDISI_MSG.JUDUL_REQUIRED);
        row.anggaran_deskripsi = String(params.anggaran_deskripsi ?? '').trim() || null;
        row.anggaran_nilai = parseOptionalNumber(params.anggaran_nilai);
    }

    try {
        await knex(cfg.table).insert(row);
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, cfg.entityAudit, entityId, 'insert', null, row);

    const label = cfg.flagKey === 'prinsip' ? 'Izin prinsip' : 'Persetujuan anggaran';
    return {
        result: { ok: true, [cfg.idField]: entityId },
        message: `${label} berhasil dibuat.`,
    };
}

/** Ubah draf/koreksi. */
async function entityUpdate(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.table);
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertFlagEnabled(flags, cfg.flagKey);

    const entityId = requireUuid(params[cfg.idField]);
    const before = await fetchEntity(knex, cfg, tenantId, entityId);
    assertEditableStatus(before[cfg.statusField]);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    if (params.unit_id !== undefined) {
        patch.unit_id = String(params.unit_id ?? '').trim() || null;
    }

    if (cfg.flagKey === 'prinsip') {
        if (params.prinsip_judul !== undefined) {
            patch.prinsip_judul = requireText(params.prinsip_judul, PRAKONDISI_MSG.JUDUL_REQUIRED);
        }
        if (params.prinsip_deskripsi !== undefined) {
            patch.prinsip_deskripsi = String(params.prinsip_deskripsi ?? '').trim() || null;
        }
        if (params.prinsip_lokasi !== undefined) {
            patch.prinsip_lokasi = String(params.prinsip_lokasi ?? '').trim() || null;
        }
        if (params.prinsip_pagu !== undefined) {
            patch.prinsip_pagu = parseOptionalNumber(params.prinsip_pagu);
        }
    } else {
        if (params.anggaran_judul !== undefined) {
            patch.anggaran_judul = requireText(params.anggaran_judul, PRAKONDISI_MSG.JUDUL_REQUIRED);
        }
        if (params.anggaran_deskripsi !== undefined) {
            patch.anggaran_deskripsi = String(params.anggaran_deskripsi ?? '').trim() || null;
        }
        if (params.anggaran_nilai !== undefined) {
            patch.anggaran_nilai = parseOptionalNumber(params.anggaran_nilai);
        }
    }

    if (String(before[cfg.statusField]) === 'koreksi') {
        patch[cfg.statusField] = 'draft';
    }

    try {
        await knex(cfg.table).where({ [cfg.idField]: entityId, instansi_id: tenantId }).update(patch);
    } catch (err) {
        reraiseDb(err);
    }

    const after = await fetchEntity(knex, cfg, tenantId, entityId);
    await audit(knex, ctx, tenantId, cfg.entityAudit, entityId, 'update', before, after);

    const label = cfg.flagKey === 'prinsip' ? 'Izin prinsip' : 'Persetujuan anggaran';
    return {
        result: { ok: true, [cfg.idField]: entityId },
        message: `${label} berhasil diperbarui.`,
    };
}

/** Ajukan approval. */
async function entitySubmit(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.table);
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertFlagEnabled(flags, cfg.flagKey);

    const entityId = requireUuid(params[cfg.idField]);
    const header = await fetchEntity(knex, cfg, tenantId, entityId);
    const status = String(header[cfg.statusField] ?? '') as PrakondisiStatus;
    if (!(PRAKONDISI_SUBMITTABLE_STATUS as readonly string[]).includes(status)) {
        throw errValidate(PRAKONDISI_MSG.STATUS_SUBMIT);
    }

    const dokumen = (await knex.schema.hasTable(cfg.dokumenTable))
        ? await knex(cfg.dokumenTable).where({ [cfg.idField]: entityId, instansi_id: tenantId }).select('*')
        : [];

    const now = knex.fn.now();

    try {
        await knex.transaction(async (trx) => {
            await startApproval(trx, ctx as unknown as EprocCtx, {
                tipeDokumen: cfg.tipeDokumen,
                dokumenId: entityId,
                snapshot: { header, dokumen },
            });
            await trx(cfg.table).where({ [cfg.idField]: entityId }).update({
                [cfg.statusField]: 'menunggu_approval',
                updated_by: ctx.userId,
                updated_at: now,
            });
        });
    } catch (err) {
        mapApprovalMatrixError(err);
    }

    await audit(knex, ctx, tenantId, cfg.entityAudit, entityId, 'submit', header, {
        ...header,
        [cfg.statusField]: 'menunggu_approval',
    });

    const label = cfg.flagKey === 'prinsip' ? 'Izin prinsip' : 'Persetujuan anggaran';
    return {
        result: { ok: true, [cfg.idField]: entityId, [cfg.statusField]: 'menunggu_approval' },
        message: `${label} diajukan untuk persetujuan.`,
    };
}

/** Daftar dokumen entitas. */
async function dokumenList(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.dokumenTable);
    const tenantId = await instansiOf(knex, ctx, params);
    const entityId = requireUuid(params[cfg.idField]);
    await fetchEntity(knex, cfg, tenantId, entityId);

    const rows = await knex(cfg.dokumenTable)
        .where({ [cfg.idField]: entityId, instansi_id: tenantId })
        .orderBy('created_at', 'asc')
        .select('*');

    return rows;
}

/** Tambah/ubah dokumen. */
async function dokumenUpsert(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.dokumenTable);
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertFlagEnabled(flags, cfg.flagKey);

    const entityId = requireUuid(params[cfg.idField]);
    const header = await fetchEntity(knex, cfg, tenantId, entityId);
    assertEditableStatus(header[cfg.statusField], PRAKONDISI_MSG.STATUS_DOKUMEN);

    const jenisField =
        cfg.flagKey === 'prinsip' ? 'prinsip_dokumen_jenis' : 'anggaran_dokumen_jenis';
    const urlField = cfg.flagKey === 'prinsip' ? 'prinsip_dokumen_url' : 'anggaran_dokumen_url';
    const namaField = cfg.flagKey === 'prinsip' ? 'prinsip_dokumen_nama' : 'anggaran_dokumen_nama';
    const idDokField =
        cfg.flagKey === 'prinsip' ? 'prinsip_dokumen_id' : 'anggaran_dokumen_id';

    const jenis = requireText(params[jenisField], PRAKONDISI_MSG.DOKUMEN_REQUIRED);
    const url = requireText(params[urlField], PRAKONDISI_MSG.DOKUMEN_REQUIRED);
    const nama = String(params[namaField] ?? '').trim() || null;
    const now = knex.fn.now();

    const existingId = String(params[idDokField] ?? '').trim();
    if (existingId !== '') {
        const dokId = requireUuid(existingId);
        const before = await knex(cfg.dokumenTable)
            .where({ [idDokField]: dokId, instansi_id: tenantId })
            .first();
        if (!before) {
            throw errValidate(PRAKONDISI_MSG.NOT_FOUND);
        }

        const patch = {
            [jenisField]: jenis,
            [urlField]: url,
            [namaField]: nama,
            updated_by: ctx.userId,
            updated_at: now,
        };

        await knex(cfg.dokumenTable).where({ [idDokField]: dokId }).update(patch);
        const after = await knex(cfg.dokumenTable).where({ [idDokField]: dokId }).first();
        await audit(knex, ctx, tenantId, cfg.dokumenAudit, dokId, 'update', before, after);

        return {
            result: { ok: true, [idDokField]: dokId },
            message: 'Dokumen berhasil diperbarui.',
        };
    }

    const dokId = randomUUID();
    const row: Record<string, unknown> = {
        [idDokField]: dokId,
        [cfg.idField]: entityId,
        instansi_id: tenantId,
        [jenisField]: jenis,
        [urlField]: url,
        [namaField]: nama,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };

    await knex(cfg.dokumenTable).insert(row);
    await audit(knex, ctx, tenantId, cfg.dokumenAudit, dokId, 'insert', null, row);

    return {
        result: { ok: true, [idDokField]: dokId },
        message: 'Dokumen berhasil ditambahkan.',
    };
}

/** Hapus dokumen. */
async function dokumenDelete(
    knex: Knex,
    ctx: Ctx,
    cfg: EntityConfig,
    params: Record<string, unknown>,
) {
    await assertTable(knex, cfg.dokumenTable);
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertFlagEnabled(flags, cfg.flagKey);

    const idDokField =
        cfg.flagKey === 'prinsip' ? 'prinsip_dokumen_id' : 'anggaran_dokumen_id';
    const dokId = requireUuid(params[idDokField]);
    const before = await knex(cfg.dokumenTable)
        .where({ [idDokField]: dokId, instansi_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(PRAKONDISI_MSG.NOT_FOUND);
    }

    const entityId = String((before as Record<string, unknown>)[cfg.idField]);
    const header = await fetchEntity(knex, cfg, tenantId, entityId);
    assertEditableStatus(header[cfg.statusField], PRAKONDISI_MSG.STATUS_DOKUMEN);

    await knex(cfg.dokumenTable).where({ [idDokField]: dokId }).del();
    await audit(knex, ctx, tenantId, cfg.dokumenAudit, dokId, 'delete', before, null);

    return {
        result: { ok: true, [idDokField]: dokId },
        message: 'Dokumen dihapus.',
    };
}

/** Handler modul prakondisi. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList(knex, ctx);
        case 'prinsip_list':
            return entityList(knex, ctx, PRINSIP_CFG, params);
        case 'prinsip_get':
            return entityGet(knex, ctx, PRINSIP_CFG, params);
        case 'prinsip_insert':
            return entityInsert(knex, ctx, PRINSIP_CFG, params);
        case 'prinsip_update':
            return entityUpdate(knex, ctx, PRINSIP_CFG, params);
        case 'prinsip_submit':
            return entitySubmit(knex, ctx, PRINSIP_CFG, params);
        case 'prinsip_dokumen_list':
            return dokumenList(knex, ctx, PRINSIP_CFG, params);
        case 'prinsip_dokumen_upsert':
            return dokumenUpsert(knex, ctx, PRINSIP_CFG, params);
        case 'prinsip_dokumen_delete':
            return dokumenDelete(knex, ctx, PRINSIP_CFG, params);
        case 'anggaran_list':
            return entityList(knex, ctx, ANGGARAN_CFG, params);
        case 'anggaran_get':
            return entityGet(knex, ctx, ANGGARAN_CFG, params);
        case 'anggaran_insert':
            return entityInsert(knex, ctx, ANGGARAN_CFG, params);
        case 'anggaran_update':
            return entityUpdate(knex, ctx, ANGGARAN_CFG, params);
        case 'anggaran_submit':
            return entitySubmit(knex, ctx, ANGGARAN_CFG, params);
        case 'anggaran_dokumen_list':
            return dokumenList(knex, ctx, ANGGARAN_CFG, params);
        case 'anggaran_dokumen_upsert':
            return dokumenUpsert(knex, ctx, ANGGARAN_CFG, params);
        case 'anggaran_dokumen_delete':
            return dokumenDelete(knex, ctx, ANGGARAN_CFG, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
