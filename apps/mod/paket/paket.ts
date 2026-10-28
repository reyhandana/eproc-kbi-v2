import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { isPlanItemSiap, PLAN_ITEM_STATUSES_SIAP } from '../_shared/eprocPlanApproval.js';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
    resolveRequestWorkContext,
    stampPaketWorkContext,
} from '../_shared/eprocRequestWorkContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    buildStageActionId,
    canSkipOptionalTahap,
    PAKET_MSG,
    isEvaluasiMetodeLocked,
    isPgCheckViolation,
    isPgUniqueViolation,
    materializePaketTahapRows,
    parseOptionalUuid,
    requireText,
    requireUuid,
    resolveEvaluasiMetodeId,
    resolvePaketMetodeId,
    resolveNextPendingTahap,
    shouldMarkPaketSelesai,
    toBool,
    type StageLifecycleAction,
    type TahapWajibStatus,
} from './helpers.js';
import {
    paketCancel,
    paketExtras,
    paketInsertFromProcReq,
    paketListPage,
    paketProcReqPicklist,
    paketRetender,
    paketUpdateDraft,
} from '../_shared/eprocPaketService.js';
import { prosesGet, publishPaket, tahapGet } from './proses-service.js';
import { handleStage } from './stage-service.js';
import { stageRegistry } from './stages/registry.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch {
        throw errValidate(PAKET_MSG.TENANT);
    }
}

/** Instansi header paket + tenant MD. */
async function scopeOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const work = await resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
    return { work, tenantId: work.config_tenant_id, instansiId: work.instansi_id };
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(PAKET_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(PAKET_MSG.CHECK_FAILED);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(PAKET_MSG.CHECK_FAILED);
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

/** Ambil header paket milik instansi actor. */
async function fetchPaket(
    knex: Knex,
    instansiId: string,
    paketId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('paket').where({ paket_id: paketId, instansi_id: instansiId }).first();
    if (!row) {
        throw errValidate(PAKET_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Notifikasi non-kritis (tutup tahap / publish). */
async function notifySafe(
    knex: Knex,
    params: {
        user_id: string;
        judul: string;
        pesan?: string;
        entity_id?: string;
        jenis?: string;
    },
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

/** data.list — ringkasan akses modul. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    await ctx.authorize(ctx.moduleId, 'data_list');
    const tenantId = await instansiOf(knex, ctx, params);
    await assertTable(knex, 'paket');
    const countRow = await knex('paket').where('instansi_id', tenantId).count({ c: '*' }).first();
    return {
        ok: true,
        total_paket: countNum(countRow as Record<string, unknown>),
        stage_codes: stageRegistry.list().map((m) => m.code),
    };
}

/** paket.list — daftar paginasi dengan filter, urutan server, dan ringkasan (service bersama). */
async function paketList(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await ctx.authorize(ctx.moduleId, 'paket_list');
    return paketListPage(knex, ctx, params);
}

/** paket.get — detail + tahap + dokumen. */
async function paketGet(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    await ctx.authorize(ctx.moduleId, 'paket_get');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    await assertTable(knex, 'paket');
    const paketId = requireUuid(params.paket_id, PAKET_MSG.REQUIRED_FIELD);
    const paket = await fetchPaket(knex, instansiId, paketId);

    const detail = await knex('paket_detail').where({ paket_id: paketId }).first();
    const tahapan = await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as pk', 'pk.paket_id', 'pt.paket_id')
        .leftJoin(`${MD_TABLE.metodeTahap} as mt`, function joinMt() {
            this.on('mt.metode_id', '=', 'pk.metode_id').andOn('mt.tahap_id', '=', 'pt.tahap_id');
        })
        .where({ 'pt.paket_id': paketId })
        .select(
            'pt.*',
            't.tahap_kode',
            't.tahap_nama',
            'mt.metode_tahap_wajib',
            'mt.metode_tahap_tampil_vendor',
        )
        .orderBy('pt.paket_tahap_urutan', 'asc');

    const tahapanEnriched = (tahapan as Record<string, unknown>[]).map((row) => {
        const kode = String(row.tahap_kode ?? '');
        const mod = stageRegistry.has(kode) ? stageRegistry.get(kode) : null;
        return {
            ...row,
            metode_tahap_wajib: toBool(row.metode_tahap_wajib, true),
            metode_tahap_tampil_vendor: toBool(row.metode_tahap_tampil_vendor, true),
            ui_component: mod?.uiComponent ?? 'StageStubPanel',
            stage_registered: Boolean(mod),
            stage_name: mod?.name ?? row.tahap_nama,
        };
    });

    const dokumen = await knex('paket_dokumen')
        .where({ paket_id: paketId })
        .orderBy('created_at', 'desc');

    let metode: Record<string, unknown> | null = null;
    if (paket.metode_id) {
        metode =
            ((await knex(MD_TABLE.metode).where({ metode_id: paket.metode_id }).first()) as Record<
                string,
                unknown
            >) ?? null;
    }

    /** Request sumber lewat junction (boleh kosong bila plan-only). */
    let requests: unknown[] = [];
    if (await knex.schema.hasTable('paket_request')) {
        requests = await knex('paket_request as pr')
            .leftJoin('request as r', 'r.request_id', 'pr.request_id')
            .where({ 'pr.paket_id': paketId })
            .select(
                'pr.paket_request_id',
                'pr.request_id',
                'pr.paket_request_qty',
                'pr.paket_request_nilai',
                'r.request_judul',
                'r.request_hps',
                'r.request_status',
            );
    }

    return {
        ...paket,
        detail: detail ?? null,
        metode,
        tahapan: tahapanEnriched,
        requests,
        dokumen,
        // Data tambahan paket berbasis Procurement Request (kosong untuk paket lama).
        ...(await paketExtras(knex, tenantId, paket)),
    };
}

/** paket.insert — dari request[] dan/atau plan_item + materialisasi tahap. */
async function paketInsert(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    await ctx.authorize(ctx.moduleId, 'paket_insert');
    // Jalur baru: bentuk paket dari Procurement Request disetujui.
    if (Array.isArray(params.proc_req_ids) && params.proc_req_ids.length > 0) {
        await paketInsertFromProcReq(knex, ctx, params);
        return { ok: true };
    }
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    await assertTable(knex, 'paket');
    await assertTable(knex, MD_TABLE.metodeTahap);

    /** Daftar request sumber (kompatibel: request_id tunggal atau request_ids[]). */
    const requestIds: string[] = [];
    const rawIds = params.request_ids;
    if (Array.isArray(rawIds)) {
        for (const x of rawIds) {
            const id = parseOptionalUuid(x);
            if (id && !requestIds.includes(id)) requestIds.push(id);
        }
    }
    const single = parseOptionalUuid(params.request_id);
    if (single && !requestIds.includes(single)) requestIds.push(single);

    const planItemId = parseOptionalUuid(params.plan_item_id);
    if (requestIds.length === 0 && !planItemId) {
        throw errValidate(PAKET_MSG.SOURCE_REQUIRED);
    }

    /** Baris request yang divalidasi. */
    const requests: Record<string, unknown>[] = [];
    if (requestIds.length > 0) {
        await assertTable(knex, 'request');
        for (const requestId of requestIds) {
            const request = await knex('request as r')
                .join('organisasi as o', 'o.organisasi_id', 'r.organisasi_id')
                .where({ 'r.request_id': requestId, 'o.instansi_id': instansiId })
                .first('r.*');
            if (!request) {
                throw errValidate(PAKET_MSG.REQUEST_NOT_FOUND);
            }
            if (String((request as { request_status?: string }).request_status) !== 'disetujui') {
                throw errValidate(PAKET_MSG.REQUEST_STATUS);
            }
            requests.push(request as Record<string, unknown>);
        }
    }

    /** Item rencana untuk jalur plan-only / referensi. */
    let planItem: Record<string, unknown> | null = null;
    if (planItemId) {
        await assertTable(knex, 'plan_item');
        planItem = (await knex('plan_item')
            .where({ plan_item_id: planItemId })
            .first()) as Record<string, unknown> | null;
        if (!planItem) {
            throw errValidate(PAKET_MSG.PLAN_ITEM_NOT_FOUND);
        }
        if (!isPlanItemSiap(planItem.plan_item_status)) {
            throw errValidate(PAKET_MSG.PLAN_ITEM_STATUS);
        }
    }

    const metodeFallback =
        (requests[0] as { metode_id?: unknown } | undefined)?.metode_id ??
        planItem?.metode_id ??
        null;
    const metodeId = resolvePaketMetodeId(params.metode_id, metodeFallback);
    const metode = await knex(MD_TABLE.metode).where({ metode_id: metodeId }).first();
    if (!metode) {
        throw errValidate(PAKET_MSG.METODE_REQUIRED);
    }

    let jenisEvaluasiMetodeId: string | null = null;
    const jenisPengadaanId = parseOptionalUuid(params.jenis_pengadaan_id);
    if (jenisPengadaanId && (await knex.schema.hasTable(MD_TABLE.jenisPengadaan))) {
        const jenis = await knex(MD_TABLE.jenisPengadaan)
            .where({ jenis_pengadaan_id: jenisPengadaanId })
            .first();
        jenisEvaluasiMetodeId = jenis
            ? String((jenis as { evaluasi_metode_id?: string | null }).evaluasi_metode_id ?? '') ||
              null
            : null;
    }

    const evaluasiMetodeId = resolveEvaluasiMetodeId({
        metodeEvaluasiMetodeId: (metode as { evaluasi_metode_id?: string | null })
            .evaluasi_metode_id,
        jenisEvaluasiMetodeId,
        payloadEvaluasiMetodeId: parseOptionalUuid(params.evaluasi_metode_id),
    });

    const mtSelect = [
        'tahap_id',
        'metode_tahap_urutan',
        'metode_tahap_wajib',
        'metode_tahap_tampil_vendor',
    ];
    if (await knex.schema.hasColumn(MD_TABLE.metodeTahap, 'metode_tahap_default')) {
        mtSelect.push('metode_tahap_default');
    }
    const mtRows = await knex(MD_TABLE.metodeTahap)
        .where({ metode_id: metodeId })
        .select(mtSelect)
        .orderBy('metode_tahap_urutan', 'asc');

    const materialized = materializePaketTahapRows(
        mtRows as {
            tahap_id: string;
            metode_tahap_urutan: number;
            metode_tahap_wajib?: boolean;
            metode_tahap_default?: boolean;
            metode_tahap_tampil_vendor?: boolean;
        }[],
    );
    if (materialized.length === 0) {
        throw errValidate(PAKET_MSG.METODE_TAHAP_EMPTY);
    }

    const judulFromParams = String(params.paket_judul ?? '').trim();
    const paketJudul =
        judulFromParams ||
        String(requests[0]?.request_judul ?? planItem?.plan_item_nama ?? 'Paket pengadaan');
    let paketHps: number | null = null;
    if (requests.length > 0) {
        paketHps = requests.reduce((sum, r) => sum + Number(r.request_hps ?? 0), 0);
    } else if (planItem) {
        paketHps = Number(planItem.plan_item_pagu ?? 0) || null;
    }

    const paketId = randomUUID();
    const now = knex.fn.now();
    const pic = parseOptionalUuid(params.paket_pic_user_id);

    try {
        await knex.transaction(async (trx) => {
            const header: Record<string, unknown> = {
                paket_id: paketId,
                plan_item_id: planItemId,
                metode_id: metodeId,
                evaluasi_metode_id: evaluasiMetodeId,
                paket_pic_user_id: pic,
                paket_judul: paketJudul,
                paket_hps: paketHps,
                paket_tkdn: null,
                paket_status: 'draft',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            };
            stampPaketWorkContext(header, work);
            await trx('paket').insert(header);

            await trx('paket_detail').insert({
                paket_id: paketId,
                paket_tanggal_mulai: null,
                paket_tanggal_publish: null,
                paket_tanggal_selesai: null,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });

            if (requests.length > 0 && (await trx.schema.hasTable('paket_request'))) {
                for (const r of requests) {
                    await trx('paket_request').insert({
                        paket_request_id: randomUUID(),
                        paket_id: paketId,
                        request_id: String(r.request_id),
                        paket_request_qty: null,
                        paket_request_nilai: r.request_hps ?? null,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                        created_at: now,
                        updated_at: now,
                    });
                }
            }

            for (const mt of materialized) {
                await trx('paket_tahap').insert({
                    paket_tahap_id: randomUUID(),
                    paket_id: paketId,
                    tahap_id: mt.tahap_id,
                    paket_tahap_urutan: mt.paket_tahap_urutan,
                    paket_tahap_status: 'pending',
                    paket_tahap_dibuka_pada: null,
                    paket_tahap_ditutup_pada: null,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: now,
                    updated_at: now,
                });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'paket', paketId, 'insert', null, {
        paket_id: paketId,
        request_ids: requestIds,
        plan_item_id: planItemId,
    });
    return { result: { ok: true, paket_id: paketId }, message: 'Paket berhasil dibentuk' };
}

/** paket.publish — draft → published (logika bersama di layanan proses). */
async function paketPublish(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    await ctx.authorize(ctx.moduleId, 'paket_publish');
    return publishPaket(knex, ctx, params);
}

/** paket.ubah_evaluasi_metode — sebelum evaluasi berjalan. */
async function paketUbahEvaluasiMetode(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    await ctx.authorize(ctx.moduleId, 'paket_ubah_evaluasi_metode');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const evaluasiMetodeId = requireUuid(
        params.evaluasi_metode_id,
        PAKET_MSG.EVALUASI_METODE_REQUIRED,
    );
    const before = await fetchPaket(knex, instansiId, paketId);

    const evaluasiRows = await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where({ 'pt.paket_id': paketId })
        .where('t.tahap_kode', 'evaluasi')
        .whereIn('pt.paket_tahap_status', ['ongoing', 'closed'])
        .count({ c: '*' })
        .first();

    if (
        isEvaluasiMetodeLocked({
            paketStatus: String(before.paket_status),
            hasEvaluasiTahapOngoingOrClosed: countNum(evaluasiRows as Record<string, unknown>) > 0,
        })
    ) {
        throw errValidate(PAKET_MSG.EVALUASI_METODE_LOCKED);
    }

    if (await knex.schema.hasTable(MD_TABLE.evaluasiMetode)) {
        const em = await knex(MD_TABLE.evaluasiMetode)
            .where({ evaluasi_metode_id: evaluasiMetodeId })
            .first();
        if (!em) {
            throw errValidate(PAKET_MSG.EVALUASI_METODE_REQUIRED);
        }
    }

    const now = knex.fn.now();
    await knex('paket').where({ paket_id: paketId }).update({
        evaluasi_metode_id: evaluasiMetodeId,
        updated_by: ctx.userId,
        updated_at: now,
    });

    await audit(knex, ctx, tenantId, 'paket', paketId, 'ubah_evaluasi_metode', before, {
        evaluasi_metode_id: evaluasiMetodeId,
    });

    return {
        result: { ok: true, paket_id: paketId, evaluasi_metode_id: evaluasiMetodeId },
        message: 'Profil evaluasi diperbarui',
    };
}

/** Picklist request disetujui (boleh sudah terpakai di paket lain — pecah diizinkan). */
async function paketRequestPicklist(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<unknown[]> {
    await ctx.authorize(ctx.moduleId, 'paket_request_picklist');
    const { instansiId } = await scopeOf(knex, ctx, params);
    await assertTable(knex, 'request');
    const q = knex('request as u')
        .join('organisasi as o', 'o.organisasi_id', 'u.organisasi_id')
        .where({ 'u.request_status': 'disetujui', 'o.instansi_id': instansiId })
        .select('u.request_id', 'u.request_judul', 'u.request_hps', 'u.metode_id', 'u.updated_at')
        .orderBy('u.updated_at', 'desc')
        .limit(Math.min(Number(params.limit ?? 100) || 100, 200));

    applyKeywordIlike(q, String(params.keyword ?? params.q ?? ''), ['u.request_judul']);
    return q;
}

/** Picklist plan_item siap pakai — draft atau disetujui (jalur plan-only). */
async function paketPlanItemPicklist(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<unknown[]> {
    await ctx.authorize(ctx.moduleId, 'paket_plan_item_picklist');
    const { instansiId } = await scopeOf(knex, ctx, params);
    if (!(await knex.schema.hasTable('plan_item'))) {
        return [];
    }
    const q = knex('plan_item as pi')
        .where({ 'pi.instansi_id': instansiId })
        .whereIn('pi.plan_item_status', [...PLAN_ITEM_STATUSES_SIAP])
        .select(
            'pi.plan_item_id',
            'pi.plan_item_nama',
            'pi.plan_item_pagu',
            'pi.plan_item_saldo',
            'pi.metode_id',
            'pi.updated_at',
        )
        .orderBy('pi.updated_at', 'desc')
        .limit(Math.min(Number(params.limit ?? 100) || 100, 200));
    applyKeywordIlike(q, String(params.keyword ?? params.q ?? ''), ['pi.plan_item_nama']);
    return q;
}

/** Picklist metode pengadaan tenant (baca lokal, bukan modul request). */
async function paketMetodePicklist(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<unknown[]> {
    await ctx.authorize(ctx.moduleId, 'paket_metode_picklist');
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.metode))) {
        return [];
    }
    let q = knex(MD_TABLE.metode).where({ instansi_id: tenantId });
    if (await knex.schema.hasColumn(MD_TABLE.metode, 'metode_aktif')) {
        q = q.andWhere({ metode_aktif: true });
    }
    applyKeywordIlike(q, String(params.keyword ?? params.q ?? ''), ['metode_nama', 'metode_kode']);
    return q
        .select('metode_id', 'metode_kode', 'metode_nama')
        .orderBy('metode_nama', 'asc')
        .limit(200);
}

/** Picklist profil evaluasi aktif. */
async function paketEvaluasiMetodePicklist(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<unknown[]> {
    await ctx.authorize(ctx.moduleId, 'paket_evaluasi_metode_picklist');
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.evaluasiMetode))) {
        return [];
    }
    return knex(MD_TABLE.evaluasiMetode)
        .where({ instansi_id: tenantId })
        .whereIn('evaluasi_metode_status', ['aktif', 'draft'])
        .select('evaluasi_metode_id', 'evaluasi_metode_nama', 'evaluasi_metode_status')
        .orderBy('evaluasi_metode_nama', 'asc')
        .limit(200);
}

/** paket_dokumen.list */
async function dokumenList(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<unknown[]> {
    await ctx.authorize(ctx.moduleId, 'paket_dokumen_list');
    const { instansiId } = await scopeOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, instansiId, paketId);
    return knex('paket_dokumen')
        .where({ paket_id: paketId })
        .orderBy('created_at', 'desc');
}

/** paket_dokumen.insert — HPS wajib rahasia. */
async function dokumenInsert(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    await ctx.authorize(ctx.moduleId, 'paket_dokumen_insert');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, instansiId, paketId);

    const jenis = requireText(params.paket_dokumen_jenis, PAKET_MSG.DOKUMEN_REQUIRED);
    const url = requireText(params.paket_dokumen_url, PAKET_MSG.DOKUMEN_REQUIRED);
    let rahasia = toBool(params.paket_dokumen_rahasia, false);
    if (jenis === 'hps') {
        rahasia = true;
        if (params.paket_dokumen_rahasia === false || params.paket_dokumen_rahasia === 'false') {
            throw errValidate(PAKET_MSG.DOKUMEN_HPS_RAHASIA);
        }
    }

    const maxVersi = await knex('paket_dokumen')
        .where({ paket_id: paketId, paket_dokumen_jenis: jenis })
        .max('paket_dokumen_versi as v')
        .first();
    const nextVersi = Number((maxVersi as { v?: number } | undefined)?.v ?? 0) + 1;
    const id = randomUUID();
    const now = knex.fn.now();

    try {
        await knex('paket_dokumen').insert({
            paket_dokumen_id: id,
            paket_id: paketId,
            paket_dokumen_jenis: jenis,
            paket_dokumen_versi: nextVersi,
            paket_dokumen_url: url,
            paket_dokumen_nama: String(params.paket_dokumen_nama ?? '').trim() || null,
            paket_dokumen_rahasia: rahasia,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'paket_dokumen', id, 'insert', null, { paket_dokumen_id: id });
    return { result: { ok: true, paket_dokumen_id: id }, message: 'Dokumen ditambahkan' };
}

/** paket_dokumen.delete */
async function dokumenDelete(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    await ctx.authorize(ctx.moduleId, 'paket_dokumen_delete');
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.paket_dokumen_id);
    const row = await knex('paket_dokumen')
        .where({ paket_dokumen_id: id })
        .first();
    if (!row) {
        throw errValidate(PAKET_MSG.DOKUMEN_NOT_FOUND);
    }
    await knex('paket_dokumen').where({ paket_dokumen_id: id }).del();
    await audit(knex, ctx, tenantId, 'paket_dokumen', id, 'delete', row, null);
    return { result: { ok: true }, message: 'Dokumen dihapus' };
}

/** Handler modul paket. */
async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}.${action}`;

    switch (key) {
        case 'user_jabatan.list':
            await ctx.authorize(ctx.moduleId, 'user_jabatan_list');
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'data.list':
            return dataList(knex, ctx, params);
        case 'paket.list':
            return paketList(knex, ctx, params);
        case 'paket.get':
            return paketGet(knex, ctx, params);
        case 'paket.insert':
            return paketInsert(knex, ctx, params);
        case 'paket.publish':
            return paketPublish(knex, ctx, params);
        case 'paket.proses_get':
            await ctx.authorize(ctx.moduleId, 'paket_proses_get');
            return prosesGet(knex, ctx, params);
        case 'paket.tahap_get':
            await ctx.authorize(ctx.moduleId, 'paket_tahap_get');
            return tahapGet(knex, ctx, params);
        case 'paket.ubah_evaluasi_metode':
            return paketUbahEvaluasiMetode(knex, ctx, params);
        case 'paket.update':
            await ctx.authorize(ctx.moduleId, 'paket_update');
            return paketUpdateDraft(knex, ctx, params);
        case 'paket.cancel':
            await ctx.authorize(ctx.moduleId, 'paket_cancel');
            return paketCancel(knex, ctx, params);
        case 'paket.retender':
            await ctx.authorize(ctx.moduleId, 'paket_retender');
            return paketRetender(knex, ctx, params);
        case 'paket.proc_req_picklist':
            await ctx.authorize(ctx.moduleId, 'paket_proc_req_picklist');
            return paketProcReqPicklist(knex, ctx, params);
        case 'paket.request_picklist':
            return paketRequestPicklist(knex, ctx, params);
        case 'paket.plan_item_picklist':
            return paketPlanItemPicklist(knex, ctx, params);
        case 'paket.metode_picklist':
            return paketMetodePicklist(knex, ctx, params);
        case 'paket.evaluasi_metode_picklist':
            return paketEvaluasiMetodePicklist(knex, ctx, params);
        case 'paket_dokumen.list':
            return dokumenList(knex, ctx, params);
        case 'paket_dokumen.insert':
            return dokumenInsert(knex, ctx, params);
        case 'paket_dokumen.delete':
            return dokumenDelete(knex, ctx, params);
        case 'stage.open':
            return handleStage(knex, ctx, 'open', params);
        case 'stage.submit':
            return handleStage(knex, ctx, 'submit', params);
        case 'stage.close':
            return handleStage(knex, ctx, 'close', params);
        case 'stage.summary':
            return handleStage(knex, ctx, 'summary', params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

export default { handle };
export { handle };
