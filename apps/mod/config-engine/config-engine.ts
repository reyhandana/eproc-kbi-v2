import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    assertValidFlags,
    buildTenantConfigJson,
    defaultFlags,
    extractExtensions,
    parseFlagsFromJson,
    type EprocFlags,
} from '../_shared/eprocFlags.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Pesan domain konfigurasi mesin. */
const CONFIG_ENGINE_MSG = {
    NOT_AVAILABLE: 'Fitur konfigurasi mesin belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    EXTENSIONS: 'Data tambahan konfigurasi harus berupa objek.',
    SAVED: 'Konfigurasi mesin pengadaan berhasil disimpan.',
} as const;

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    return resolveActorInstansiId(knex, ctx.userId, params);
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(CONFIG_ENGINE_MSG.NOT_AVAILABLE);
    }
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    entityId: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity: 'tenant_config',
        id: entityId,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Bentuk respons get/list untuk UI. */
type ConfigView = {
    tenant_config_id: string | null;
    flags: EprocFlags;
    is_default: boolean;
    extensions: Record<string, unknown>;
};

/** Bangun view dari baris DB atau default. */
function viewFromRow(row: Record<string, unknown> | undefined): ConfigView {
    if (!row) {
        return {
            tenant_config_id: null,
            flags: defaultFlags(),
            is_default: true,
            extensions: {},
        };
    }
    const json = row.tenant_config_json;
    const flags = parseFlagsFromJson(json);
    if (!flags) {
        return {
            tenant_config_id: String(row.tenant_config_id ?? '') || null,
            flags: defaultFlags(),
            is_default: true,
            extensions: {},
        };
    }
    return {
        tenant_config_id: String(row.tenant_config_id),
        flags,
        is_default: false,
        extensions: extractExtensions(json),
    };
}

/** Ambil baris config tenant (atau undefined). */
async function fetchRow(knex: Knex, tenantId: string): Promise<Record<string, unknown> | undefined> {
    const row = await knex('tenant_config').where({ instansi_id: tenantId }).first();
    return row as Record<string, unknown> | undefined;
}

/** Ringkasan buka modul. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<ConfigView> {
    await assertTable(knex, 'tenant_config');
    const tenantId = await instansiOf(knex, ctx, params);
    return viewFromRow(await fetchRow(knex, tenantId));
}

/** Ambil konfigurasi tenant sesi. */
async function configGet(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<ConfigView> {
    await assertTable(knex, 'tenant_config');
    const tenantId = await instansiOf(knex, ctx, params);
    return viewFromRow(await fetchRow(knex, tenantId));
}

/** Ambil object flags dari payload (root atau data.flags). */
function flagsInputFromParams(params: Record<string, unknown>): unknown {
    if (params.flags !== undefined && typeof params.flags === 'object' && params.flags !== null) {
        return params.flags;
    }
    return {
        plan_type: params.plan_type,
        request_form: params.request_form,
        verification_model: params.verification_model,
        contract_closure_pattern: params.contract_closure_pattern,
        require_ba_approval: params.require_ba_approval,
        prinsip_enabled: params.prinsip_enabled,
        anggaran_enabled: params.anggaran_enabled,
        inventory_enabled: params.inventory_enabled,
        customer_enabled: params.customer_enabled,
        tte_enabled: params.tte_enabled,
        blast_vendor_enabled: params.blast_vendor_enabled,
        katalog_enabled: params.katalog_enabled,
    };
}

/** Parse extensions opsional dari payload. */
function extensionsFromParams(params: Record<string, unknown>): Record<string, unknown> | undefined {
    if (params.extensions === undefined) {
        return undefined;
    }
    if (
        params.extensions === null ||
        typeof params.extensions !== 'object' ||
        Array.isArray(params.extensions)
    ) {
        throw errValidate(CONFIG_ENGINE_MSG.EXTENSIONS);
    }
    return params.extensions as Record<string, unknown>;
}

/** Upsert konfigurasi tenant sesi. */
async function configUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'tenant_config');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = assertValidFlags(flagsInputFromParams(params));
    const incomingExt = extensionsFromParams(params);

    const existing = await fetchRow(knex, tenantId);
    const beforeJson = existing?.tenant_config_json ?? null;
    const prevExt = existing ? extractExtensions(existing.tenant_config_json) : {};
    const mergedExt = incomingExt !== undefined ? { ...prevExt, ...incomingExt } : prevExt;
    const json = buildTenantConfigJson(flags, mergedExt);
    const now = knex.fn.now();

    let tenantConfigId: string;

    if (existing) {
        tenantConfigId = String(existing.tenant_config_id);
        await knex('tenant_config').where({ tenant_config_id: tenantConfigId }).update({
            tenant_config_json: json,
            updated_by: ctx.userId,
            updated_at: now,
        });
    } else {
        tenantConfigId = randomUUID();
        await knex('tenant_config').insert({
            tenant_config_id: tenantConfigId,
            instansi_id: tenantId,
            tenant_config_json: json,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    }

    await audit(knex, ctx, tenantId, tenantConfigId, existing ? 'update' : 'insert', beforeJson, json);

    return {
        result: {
            ok: true,
            tenant_config_id: tenantConfigId,
            flags,
            is_default: false,
            extensions: extractExtensions(json),
        },
        message: CONFIG_ENGINE_MSG.SAVED,
    };
}

const eprocConfigEngineModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'config.get':
                return configGet(knex, ctx, params);
            case 'config.update':
                return configUpdate(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default eprocConfigEngineModule;
