import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { alokasiStatus, PROC_REQ_STATUS_LEPAS_ALOKASI } from './eprocProcReqHelpers.js';
import { hasSaldoReservedCol, releaseSaldoIfNeeded } from './eprocRequestApproval.js';
import {
    approvedRequestsAtInstansi,
    resolveRequestWorkContext,
    type RequestWorkContext,
} from './eprocRequestWorkContext.js';
import { STR_TABLE } from './eprocStruktur.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher minimal untuk aksi review inbox. */
export type InboxReviewCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Payload bisnis. */
type Params = Record<string, unknown>;

/** Pesan user-facing review PR di Request Masuk / request-view. */
export const INBOX_REVIEW_MSG = {
    NOT_AVAILABLE: 'Fitur Request Masuk belum tersedia. Hubungi administrator.',
    NOT_FOUND: 'Purchase Request tidak ditemukan atau belum disetujui.',
    NOT_APPROVED: 'Hanya Purchase Request yang sudah disetujui yang dapat diproses di sini.',
    ALREADY_READY: 'Purchase Request ini sudah ditandai siap dikonsolidasi.',
    ALREADY_ALLOCATED: 'Purchase Request ini sudah dialokasikan ke permintaan pengadaan.',
    CHECK_FAILED: 'Filter atau parameter tidak valid.',
    TENANT_MISSING: 'Instansi pada penempatan jabatan Anda belum terpasang. Hubungi administrator.',
    CATATAN_WAJIB: 'Catatan wajib diisi (minimal 3 karakter) untuk menolak Purchase Request.',
    SUDAH_DIREVIEW: 'Purchase Request ini sudah ditinjau pengadaan.',
} as const;

/** Status inbox turunan (selaras request-inbox/helpers). */
export type InboxReviewStatus = 'menunggu_review' | 'siap_dikonsolidasi' | 'diproses';

/** Turunkan status inbox dari flag review + alokasi. */
export function resolveInboxReviewStatus(
    reviewedAt: unknown,
    alokasi: 'belum' | 'sebagian' | 'penuh' | string,
): InboxReviewStatus {
    if (alokasi === 'sebagian' || alokasi === 'penuh') return 'diproses';
    if (reviewedAt != null && String(reviewedAt).trim() !== '') return 'siap_dikonsolidasi';
    return 'menunggu_review';
}

/** Konteks kerja dari payload. */
async function workOf(knex: Knex, ctx: InboxReviewCtx, params: Params): Promise<RequestWorkContext> {
    return resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
}

/** Map alokasi qty aktif per request (untuk gate review). */
async function loadAlokasiStatus(
    knex: Knex,
    tenantId: string,
    requestId: string,
): Promise<'belum' | 'sebagian' | 'penuh'> {
    let total = 0;
    if (await knex.schema.hasTable('request_lingkup_item')) {
        const tot = (await knex('request_lingkup_item as li')
            .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
            .where('l.request_id', requestId)
            .sum({ t: 'li.request_lingkup_item_qty' })
            .first()) as { t?: unknown } | undefined;
        total = Number(tot?.t ?? 0);
    }
    let qty = 0;
    if (await knex.schema.hasTable('paket_item_source')) {
        let aq = knex('paket_item_source as s')
            .join('paket_item as i', 'i.paket_item_id', 's.paket_item_id')
            .join('paket as p', 'p.paket_id', 'i.paket_id')
            .join('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
            .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
            .where('l.request_id', requestId)
            .whereNotIn('p.paket_status', [...PROC_REQ_STATUS_LEPAS_ALOKASI]);
        if (await knex.schema.hasColumn('paket', 'tenant_id')) {
            aq = aq.andWhere({ 'p.tenant_id': tenantId });
        }
        const row = (await aq.sum({ q: 's.qty_alokasi' }).first()) as { q?: unknown } | undefined;
        qty = Number(row?.q ?? 0);
    }
    return alokasiStatus(total, qty);
}

/** Muat header PR disetujui se-instansi atau 422. */
async function loadApprovedInInstansi(
    knex: Knex,
    work: RequestWorkContext,
    requestId: string,
): Promise<Record<string, unknown>> {
    if (!work.instansi_id) throw errValidate(INBOX_REVIEW_MSG.TENANT_MISSING);
    if (!(await knex.schema.hasTable('request')) || !(await knex.schema.hasTable(STR_TABLE.organisasi))) {
        throw errValidate(INBOX_REVIEW_MSG.NOT_AVAILABLE);
    }
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
        throw errValidate(INBOX_REVIEW_MSG.CHECK_FAILED);
    }
    const row = (await approvedRequestsAtInstansi(knex, work.instansi_id)
        .where({ 'r.request_id': requestId })
        .first('r.*', knex.raw('org.organisasi_nama as unit_nama'))) as Record<string, unknown> | undefined;
    if (!row) throw errValidate(INBOX_REVIEW_MSG.NOT_FOUND);
    return row;
}

/** Audit bila tabel ada. */
async function audit(
    knex: Knex,
    ctx: InboxReviewCtx,
    tenantId: string,
    id: string,
    action: string,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, {
        tenantId,
        entity: 'request',
        id,
        action,
        before: null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Konteks tab Peninjauan dari Request Masuk. */
export async function inboxReviewGet(
    knex: Knex,
    ctx: InboxReviewCtx,
    params: Params,
): Promise<Record<string, unknown>> {
    const work = await workOf(knex, ctx, params);
    const requestId = String(params.request_id ?? '').trim();
    const row = await loadApprovedInInstansi(knex, work, requestId);
    const alokasi = await loadAlokasiStatus(knex, work.config_tenant_id, requestId);
    const inboxStatus = resolveInboxReviewStatus(row.request_reviewed_at, alokasi);
    return {
        request_id: String(row.request_id),
        request_judul: row.request_judul ?? null,
        request_status: row.request_status,
        inbox_status: inboxStatus,
        alokasi_status: alokasi,
        request_reviewed_at: row.request_reviewed_at ?? null,
        boleh_memutuskan: inboxStatus === 'menunggu_review',
        unit_nama: row.unit_nama ?? null,
    };
}

/** Tandai PR siap dikonsolidasi. */
export async function inboxMarkReady(
    knex: Knex,
    ctx: InboxReviewCtx,
    params: Params,
): Promise<{ result: { ok: true; request_id: string }; message: string }> {
    if (!(await knex.schema.hasColumn('request', 'request_reviewed_at'))) {
        throw errValidate(INBOX_REVIEW_MSG.NOT_AVAILABLE);
    }
    const work = await workOf(knex, ctx, params);
    const requestId = String(params.request_id ?? '').trim();
    const row = await loadApprovedInInstansi(knex, work, requestId);
    const alokasi = await loadAlokasiStatus(knex, work.config_tenant_id, requestId);
    const inboxStatus = resolveInboxReviewStatus(row.request_reviewed_at, alokasi);
    if (inboxStatus !== 'menunggu_review') {
        if (inboxStatus === 'siap_dikonsolidasi') throw errValidate(INBOX_REVIEW_MSG.ALREADY_READY);
        throw errValidate(INBOX_REVIEW_MSG.ALREADY_ALLOCATED);
    }

    const now = knex.fn.now();
    const patch: Record<string, unknown> = {
        request_reviewed_at: now,
        updated_at: now,
        updated_by: ctx.userId,
    };
    if (await knex.schema.hasColumn('request', 'request_reviewed_by')) {
        patch.request_reviewed_by = ctx.userId;
    }
    await knex('request').where({ request_id: requestId }).update(patch);

    await audit(knex, ctx, work.config_tenant_id, requestId, 'inbox_mark_ready', {
        request_reviewed_by: ctx.userId,
    });

    return { result: { ok: true, request_id: requestId }, message: 'Purchase Request ditandai siap dikonsolidasi.' };
}

/** Tolak PR dari review pengadaan → kembalikan ke unit (status dikembalikan). */
export async function inboxReject(
    knex: Knex,
    ctx: InboxReviewCtx,
    params: Params,
): Promise<{ result: { ok: true; request_id: string }; message: string }> {
    const catatan = String(params.catatan ?? '').trim();
    if (catatan.length < 3) {
        throw errValidate(INBOX_REVIEW_MSG.CATATAN_WAJIB);
    }
    const work = await workOf(knex, ctx, params);
    const requestId = String(params.request_id ?? '').trim();
    const row = await loadApprovedInInstansi(knex, work, requestId);
    const alokasi = await loadAlokasiStatus(knex, work.config_tenant_id, requestId);
    const inboxStatus = resolveInboxReviewStatus(row.request_reviewed_at, alokasi);
    if (inboxStatus === 'diproses') {
        throw errValidate(INBOX_REVIEW_MSG.ALREADY_ALLOCATED);
    }
    if (inboxStatus === 'siap_dikonsolidasi') {
        throw errValidate(INBOX_REVIEW_MSG.SUDAH_DIREVIEW);
    }

    const note = catatan.slice(0, 1000);
    await knex.transaction(async (trx) => {
        const reservedCol = await hasSaldoReservedCol(trx);
        await releaseSaldoIfNeeded(trx, {
            tenantId: work.config_tenant_id,
            row,
            userId: ctx.userId,
            hasReservedCol: reservedCol,
        });
        const now = trx.fn.now();
        const patch: Record<string, unknown> = {
            request_status: 'dikembalikan',
            updated_at: now,
            updated_by: ctx.userId,
        };
        if (await trx.schema.hasColumn('request', 'request_reviewed_at')) {
            patch.request_reviewed_at = null;
        }
        if (await trx.schema.hasColumn('request', 'request_reviewed_by')) {
            patch.request_reviewed_by = null;
        }
        if (await trx.schema.hasColumn('request', 'approved_by')) {
            patch.approved_by = null;
        }
        if (await trx.schema.hasColumn('request', 'approved_at')) {
            patch.approved_at = null;
        }
        await trx('request').where({ request_id: requestId }).update(patch);
        await audit(trx as unknown as Knex, ctx, work.config_tenant_id, requestId, 'inbox_reject', {
            catatan: note,
            request_status: 'dikembalikan',
        });
    });

    return {
        result: { ok: true, request_id: requestId },
        message: 'Purchase Request ditolak dan dikembalikan ke pemohon untuk revisi.',
    };
}
