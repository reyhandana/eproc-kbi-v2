import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import {
    buildStageActionId,
    canSkipOptionalTahap,
    PAKET_MSG,
    requireUuid,
    resolveNextPendingTahap,
    shouldMarkPaketSelesai,
    toBool,
    type StageLifecycleAction,
    type TahapWajibStatus,
} from './helpers.js';
import { resolveActorTenantId } from '../_shared/eprocRequestWorkContext.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import './stages/bootstrap.js';
import { stageRegistry } from './stages/registry.js';
import type { StageContext, TenantConfigSnapshot } from './stages/types.js';

/** Context dispatcher modul (subset yang dipakai). */
export type StageCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};
type Ctx = StageCtx;

/** tenant konfigurasi dari penempatan jabatan actor. */
async function tenantOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorTenantId(knex, ctx.userId, params);
    } catch {
        throw errValidate(PAKET_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(PAKET_MSG.NOT_AVAILABLE);
    }
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(knex: Knex, ctx: Ctx, tenantId: string, entity: string, id: string, action: string, before?: unknown, after?: unknown): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, { tenantId, entity, id, action, before: before ?? null, after: after ?? null, userId: ctx.userId });
}

/** Notifikasi non-kritis (tutup tahap / lewati tahap). */
async function notifySafe(
    knex: Knex,
    params: { user_id: string; judul: string; pesan?: string; entity_id?: string; jenis?: string },
): Promise<void> {
    const uid = String(params.user_id ?? '').trim();
    if (uid === '') {
        return;
    }
    try {
        await eprocNotify(knex, {
            user_id: uid,
            jenis: params.jenis ?? 'info',
            judul: params.judul,
            pesan: params.pesan ?? null,
            module_id: 'paket',
            entity_type: 'paket',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Muat group_id user dari fw_group_has_users. */
export async function loadUserGroups(knex: Knex, userId: string): Promise<string[]> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) {
        return [];
    }
    const rows = await knex('fw_group_has_users').where({ user_id: userId }).select('group_id');
    return rows.map((r) => String((r as { group_id: string }).group_id));
}

/** Snapshot tenant_config kosong bila tabel/baris absen. */
export async function loadTenantConfig(knex: Knex, tenantId: string): Promise<TenantConfigSnapshot> {
    if (!(await knex.schema.hasTable('tenant_config'))) {
        return {};
    }
    const row = await knex('tenant_config').where({ tenant_id: tenantId }).first();
    if (!row) {
        return {};
    }
    const raw = (row as { tenant_config_json?: unknown }).tenant_config_json;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        return raw as TenantConfigSnapshot;
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
        try {
            return JSON.parse(raw) as TenantConfigSnapshot;
        } catch {
            return {};
        }
    }
    return {};
}


/** Instance paket_tahap + kode tahap + flag wajib/tampil dari metode_tahap. */
export async function fetchPaketTahapJoined(
    knex: Knex,
    tenantId: string,
    paketTahapId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .leftJoin(`${MD_TABLE.metodeTahap} as mt`, function joinMt() {
            this.on('mt.metode_id', '=', 'p.metode_id').andOn('mt.tahap_id', '=', 'pt.tahap_id');
        })
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId })
        .select(
            'pt.*',
            't.tahap_kode',
            't.tahap_nama',
            'mt.metode_tahap_wajib',
            'mt.metode_tahap_tampil_vendor',
            'p.paket_status',
            'p.paket_judul',
            'p.paket_pic_user_id',
        )
        .first();
    if (!row) {
        throw errValidate(PAKET_MSG.TAHAP_NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Bangun StageContext dari instance tahap. */
export async function buildStageContext(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    instance: Record<string, unknown>,
    params: Record<string, unknown> = {},
): Promise<StageContext> {
    const groups = await loadUserGroups(knex, ctx.userId);
    const tenantConfig = await loadTenantConfig(knex, tenantId);
    return {
        tenantId,
        paketId: String(instance.paket_id),
        paketTahapId: String(instance.paket_tahap_id),
        currentUser: { userId: ctx.userId, groups },
        knex,
        tenantConfig,
        dctx: ctx,
        params,
    };
}

/** Daftar tahap paket + flag wajib (join metode_tahap). */
export async function listTahapWithWajib(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<TahapWajibStatus[]> {
    const rows = await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .leftJoin(`${MD_TABLE.metodeTahap} as mt`, function joinMt() {
            this.on('mt.metode_id', '=', 'p.metode_id').andOn('mt.tahap_id', '=', 'pt.tahap_id');
        })
        .where({ 'pt.paket_id': paketId, 'pt.tenant_id': tenantId })
        .select(
            'pt.paket_tahap_id',
            'pt.paket_tahap_status',
            'pt.paket_tahap_urutan',
            't.tahap_kode',
            'mt.metode_tahap_wajib',
        )
        .orderBy('pt.paket_tahap_urutan', 'asc');

    return (rows as Record<string, unknown>[]).map((r) => ({
        paket_tahap_id: String(r.paket_tahap_id),
        paket_tahap_status: String(r.paket_tahap_status),
        paket_tahap_urutan: Number(r.paket_tahap_urutan),
        metode_tahap_wajib: toBool(r.metode_tahap_wajib, true),
        tahap_kode: String(r.tahap_kode ?? ''),
    }));
}


/**
 * activateNextStage — info tahap pending berikutnya tanpa auto-open.
 * Bila semua wajib closed (+ opsional tidak menggantung) → paket_status=selesai.
 */
export async function activateNextStage(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    paketId: string,
): Promise<{
    next: TahapWajibStatus | null;
    paket_status: string | null;
    auto_opened: false;
}> {
    const tahapan = await listTahapWithWajib(knex, tenantId, paketId);
    const next = resolveNextPendingTahap(tahapan);
    let paketStatus: string | null = null;

    if (shouldMarkPaketSelesai(tahapan)) {
        const now = knex.fn.now();
        await knex('paket').where({ paket_id: paketId }).update({
            paket_status: 'selesai',
            updated_by: ctx.userId,
            updated_at: now,
        });
        await knex('paket_detail').where({ paket_id: paketId }).update({
            paket_tanggal_selesai: now,
            updated_by: ctx.userId,
            updated_at: now,
        });
        paketStatus = 'selesai';
    }

    // Tidak auto-open: tahap berikutnya tetap pending sampai stage.open eksplisit.
    return { next, paket_status: paketStatus, auto_opened: false };
}

/** stage.open|submit|close|summary — otorisasi granular stage_{kode}_{action}. */
export async function handleStage(
    knex: Knex,
    ctx: Ctx,
    action: StageLifecycleAction,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await tenantOf(knex, ctx, params);
    await assertTable(knex, 'paket_tahap');
    const paketTahapId = requireUuid(
        params.paket_tahap_id ?? params.paketTahapId,
        PAKET_MSG.REQUIRED_FIELD,
    );
    const instance = await fetchPaketTahapJoined(knex, tenantId, paketTahapId);
    const tahapKode = String(instance.tahap_kode ?? '').trim();
    if (tahapKode === '') {
        throw errValidate(PAKET_MSG.STAGE_MODULE_MISSING);
    }

    // RBAC granular per tahap — bukan stage_open generik.
    await ctx.authorize(ctx.moduleId, buildStageActionId(tahapKode, action));

    if (!stageRegistry.has(tahapKode)) {
        throw errValidate(PAKET_MSG.STAGE_MODULE_MISSING);
    }
    const stageModule = stageRegistry.get(tahapKode);
    const stageCtx = await buildStageContext(knex, ctx, tenantId, instance, params);
    const now = knex.fn.now();
    const paketId = String(instance.paket_id);
    const skip = toBool(params.skip, false);

    if (action === 'open') {
        if (String(instance.paket_tahap_status) !== 'pending') {
            throw errValidate(PAKET_MSG.STAGE_STATUS_OPEN);
        }
        await stageModule.onOpen(stageCtx);
        await knex('paket_tahap').where({ paket_tahap_id: paketTahapId }).update({
            paket_tahap_status: 'ongoing',
            paket_tahap_dibuka_pada: now,
            updated_by: ctx.userId,
            updated_at: now,
        });

        const paketStatus = String(instance.paket_status);
        let nextPaketStatus: string | null = null;
        if (tahapKode === 'evaluasi') {
            nextPaketStatus = 'evaluasi';
        } else if (paketStatus === 'published' || paketStatus === 'draft') {
            nextPaketStatus = 'berjalan';
        }
        if (nextPaketStatus) {
            await knex('paket').where({ paket_id: paketId }).update({
                paket_status: nextPaketStatus,
                updated_by: ctx.userId,
                updated_at: now,
            });
        }

        return {
            ok: true,
            message: `Tahap ${tahapKode} dibuka`,
            tahap_kode: tahapKode,
            paket_tahap_id: paketTahapId,
            paket_status: nextPaketStatus ?? paketStatus,
        };
    }

    if (action === 'submit') {
        const payload = params.payload ?? params.data ?? params;
        return stageModule.onSubmit(stageCtx, payload);
    }

    if (action === 'summary') {
        return stageModule.getSummary(stageCtx, params);
    }

    // close (+ optional skip) — mutasi DB satu transaksi agar tidak stuck bila activateNextStage gagal
    if (skip) {
        const skipCheck = canSkipOptionalTahap({
            metodeTahapWajib: toBool(instance.metode_tahap_wajib, true),
            status: String(instance.paket_tahap_status),
            skip: true,
        });
        if (!skipCheck.ok) {
            throw errValidate(
                skipCheck.reason && skipCheck.reason !== 'skip_not_requested'
                    ? skipCheck.reason
                    : PAKET_MSG.STAGE_SKIP_NOT_OPTIONAL,
            );
        }

        const activated = await knex.transaction(async (trx) => {
            await trx('paket_tahap').where({ paket_tahap_id: paketTahapId }).update({
                paket_tahap_status: 'skipped',
                paket_tahap_ditutup_pada: now,
                updated_by: ctx.userId,
                updated_at: now,
            });
            return activateNextStage(trx, ctx, tenantId, paketId);
        });

        await notifySafe(knex, {
            user_id: String(instance.paket_pic_user_id ?? ctx.userId),
            judul: `Tahap ${tahapKode} dilewati`,
            pesan: `Tahap opsional "${String(instance.tahap_nama ?? tahapKode)}" dilewati.`,
            entity_id: paketId,
        });

        return {
            ok: true,
            skipped: true,
            message: `Tahap ${tahapKode} dilewati`,
            tahap_kode: tahapKode,
            next_stage: activated.next,
            paket_status: activated.paket_status,
            auto_opened: false,
        };
    }

    const statusNow = String(instance.paket_tahap_status);
    if (statusNow !== 'ongoing') {
        throw errValidate(PAKET_MSG.STAGE_STATUS_CLOSE);
    }

    const activated = await knex.transaction(async (trx) => {
        // Stub onClose no-op; StageContext.knex = trx agar modul nyata ikut transaksi.
        const stageCtxTrx = await buildStageContext(trx, ctx, tenantId, instance);
        const validation = await stageModule.validateCanClose(stageCtxTrx);
        if (!validation.ok) {
            const reasons = validation.reasons?.length
                ? validation.reasons.join('; ')
                : PAKET_MSG.STAGE_VALIDATE;
            throw errValidate(reasons);
        }

        await stageModule.onClose(stageCtxTrx);
        await trx('paket_tahap').where({ paket_tahap_id: paketTahapId }).update({
            paket_tahap_status: 'closed',
            paket_tahap_ditutup_pada: now,
            updated_by: ctx.userId,
            updated_at: now,
        });

        const next = await activateNextStage(trx, ctx, tenantId, paketId);
        await audit(trx, ctx, tenantId, 'paket_tahap', paketTahapId, 'close', instance, {
            paket_tahap_status: 'closed',
        });
        return next;
    });

    // Notifikasi setelah commit — bukan jalur kritis / jangan ikut rollback mutasi utama.
    await notifySafe(knex, {
        user_id: String(instance.paket_pic_user_id ?? ctx.userId),
        judul: `Tahap ${tahapKode} ditutup`,
        pesan: `Tahap "${String(instance.tahap_nama ?? tahapKode)}" pada paket telah ditutup.`,
        entity_id: paketId,
        jenis: 'info',
    });

    return {
        ok: true,
        message: `Tahap ${tahapKode} ditutup`,
        tahap_kode: tahapKode,
        next_stage: activated.next,
        paket_status: activated.paket_status,
        auto_opened: false,
        note: 'activateNextStage mengembalikan tahap pending berikutnya tanpa membuka otomatis',
    };
}

