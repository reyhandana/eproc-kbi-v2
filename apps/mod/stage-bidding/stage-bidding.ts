import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    BIDDING_MSG,
    computeMinNextBid,
    extendSelesaiAktual,
    isBidBelowMinimum,
    isPgCheckViolation,
    isPgUniqueViolation,
    isVendorOwnDataActor,
    isWithinRoundWindow,
    maskSealedHarga,
    parseBool,
    parseOptionalHarga,
    parseOptionalTkdn,
    parseOptionalUuid,
    requireLelangFormat,
    requirePenurunanTipe,
    requirePesertaStatus,
    requireText,
    requireUuid,
    requireVisibilitas,
    resolveVendorId,
    shapeLeaderboard,
    shouldExtendAuction,
    validateCeilingHarga,
    validatePerbaikanHarga,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(BIDDING_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(BIDDING_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(BIDDING_MSG.UNIQUE_CONFLICT);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(BIDDING_MSG.CHECK_FAILED);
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

/** Notifikasi non-kritis. */
async function notifySafe(
    knex: Knex,
    params: {
        user_id: string;
        judul: string;
        pesan?: string;
        entity_type?: string;
        entity_id?: string;
    },
): Promise<void> {
    try {
        await eprocNotify(knex, {
            user_id: params.user_id,
            jenis: 'info',
            judul: params.judul,
            pesan: params.pesan ?? null,
            module_id: 'stage-bidding',
            entity_type: params.entity_type ?? 'bidding_ronde',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Own vendor_id wajib untuk aktor vendor. */
async function requireOwnVendorId(knex: Knex, ctx: Ctx): Promise<string> {
    const own = await resolveVendorId(knex, ctx.userId);
    if (!own) {
        throw errValidate(BIDDING_MSG.OWN_VENDOR_MISSING);
    }
    return own;
}

/** Pastikan paket_tahap adalah reverse_auction milik tenant. */
async function assertPaketTahapLelang(
    knex: Knex,
    tenantId: string,
    paketTahapId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, 'paket_tahap');
    await assertTable(knex, MD_TABLE.tahap);
    const row = await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId })
        .select('pt.*', 't.tahap_kode', 't.tahap_nama', 'pt.paket_id')
        .first();
    if (!row) {
        throw errValidate(BIDDING_MSG.TAHAP_NOT_FOUND);
    }
    if (String((row as { tahap_kode?: unknown }).tahap_kode ?? '') !== 'reverse_auction') {
        throw errValidate(BIDDING_MSG.TAHAP_NOT_LELANG);
    }
    return row as Record<string, unknown>;
}

/** Vendor lolos evaluasi bila ada snapshot hasil; jika belum ada hasil, izinkan. */
async function assertLelangEligible(
    knex: Knex,
    tenantId: string,
    paketId: string,
    vendorId: string,
): Promise<void> {
    if (!(await knex.schema.hasTable('evaluasi_hasil'))) {
        return;
    }
    const countRow = await knex('evaluasi_hasil').where({ tenant_id: tenantId, paket_id: paketId }).count({ c: '*' }).first();
    if (Number(countRow?.c ?? 0) === 0) {
        return;
    }
    const own = await knex('evaluasi_hasil')
        .where({ tenant_id: tenantId, paket_id: paketId, vendor_id: vendorId })
        .first();
    if (!own) {
        throw errValidate(BIDDING_MSG.LELANG_NOT_ELIGIBLE);
    }
}

/** Ambil ronde milik tenant. */
async function fetchRonde(
    knex: Knex,
    tenantId: string,
    biddingRondeId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('bidding_ronde')
        .where({ bidding_ronde_id: biddingRondeId, tenant_id: tenantId })
        .first();
    if (!row) {
        throw errValidate(BIDDING_MSG.RONDE_NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Pastikan paket_tahap adalah e_bidding milik tenant. */
async function assertPaketTahapBidding(
    knex: Knex,
    tenantId: string,
    paketTahapId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, 'paket_tahap');
    await assertTable(knex, MD_TABLE.tahap);
    const row = await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId })
        .select('pt.*', 't.tahap_kode', 't.tahap_nama', 'pt.paket_id')
        .first();
    if (!row) {
        throw errValidate(BIDDING_MSG.TAHAP_NOT_FOUND);
    }
    if (String((row as { tahap_kode?: unknown }).tahap_kode ?? '') !== 'e_bidding') {
        throw errValidate(BIDDING_MSG.TAHAP_NOT_BIDDING);
    }
    return row as Record<string, unknown>;
}

/** Ronde sebelumnya (urutan - 1) pada tahap yang sama. */
async function getPreviousRound(
    knex: Knex,
    ronde: Record<string, unknown>,
): Promise<Record<string, unknown> | null> {
    const urutan = Number(ronde.bidding_ronde_urutan ?? 0);
    if (!Number.isFinite(urutan) || urutan <= 1) {
        return null;
    }
    const prev = await knex('bidding_ronde')
        .where({
            paket_tahap_id: ronde.paket_tahap_id,
            tenant_id: ronde.tenant_id,
            bidding_ronde_urutan: urutan - 1,
        })
        .first();
    return (prev as Record<string, unknown> | undefined) ?? null;
}

/** Min harga unsealed di ronde (untuk ceiling). */
async function getLowestPriceInRound(knex: Knex, biddingRondeId: string): Promise<number | null> {
    const row = await knex('bidding_submission')
        .where({ bidding_ronde_id: biddingRondeId })
        .whereNotNull('bidding_submission_harga')
        .min('bidding_submission_harga as m')
        .first();
    const m = (row as { m?: unknown } | undefined)?.m;
    if (m === null || m === undefined || String(m).trim() === '') {
        return null;
    }
    return Number(m);
}

/** Harga sendiri di ronde sebelumnya. */
async function getOwnPreviousPrice(
    knex: Knex,
    ronde: Record<string, unknown>,
    vendorId: string,
): Promise<number | null> {
    const prev = await getPreviousRound(knex, ronde);
    if (!prev) {
        return null;
    }
    const sub = await knex('bidding_submission')
        .where({
            bidding_ronde_id: prev.bidding_ronde_id,
            vendor_id: vendorId,
        })
        .first();
    if (!sub) {
        return null;
    }
    const h = (sub as { bidding_submission_harga?: unknown }).bidding_submission_harga;
    if (h === null || h === undefined || String(h).trim() === '') {
        return null;
    }
    return Number(h);
}

/** PIC utama vendor (user_id) bila ada. */
async function primaryVendorUserId(knex: Knex, vendorId: string): Promise<string | null> {
    if (!(await knex.schema.hasTable('vendor_user'))) {
        return null;
    }
    const row = await knex('vendor_user')
        .where({ vendor_id: vendorId })
        .orderByRaw('vendor_user_utama DESC NULLS LAST')
        .orderBy('created_at', 'asc')
        .first();
    if (!row) {
        return null;
    }
    const uid = String((row as { user_id?: unknown }).user_id ?? '').trim();
    return uid === '' ? null : uid;
}

/** Query dasar daftar ronde. */
function baseRondeQuery(knex: Knex, tenantId: string) {
    return knex('bidding_ronde as br')
        .leftJoin(`${MD_TABLE.biddingTipeRonde} as bt`, 'bt.bidding_tipe_ronde_id', 'br.bidding_tipe_ronde_id')
        .leftJoin('paket_tahap as pt', 'pt.paket_tahap_id', 'br.paket_tahap_id')
        .leftJoin('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'br.tenant_id': tenantId });
}

/** Select kolom list ronde. */
const RONDE_LIST_COLS = [
    'br.bidding_ronde_id',
    'br.paket_tahap_id',
    'br.bidding_ronde_urutan',
    'br.bidding_ronde_label',
    'br.bidding_tipe_ronde_id',
    'br.bidding_ronde_wajib_dokumen',
    'br.bidding_ronde_wajib_harga',
    'br.bidding_ronde_ceiling_otomatis',
    'br.bidding_ronde_wajib_perbaikan_harga',
    'br.bidding_ronde_mulai',
    'br.bidding_ronde_selesai',
    'br.bidding_ronde_status',
    'br.created_at',
    'br.updated_at',
    'bt.bidding_tipe_ronde_kode',
    'bt.bidding_tipe_ronde_nama',
    'pt.paket_id',
    'p.paket_judul',
    'p.paket_kode',
    'p.tahun_anggaran',
] as const;

/** Ringkasan + list ronde (filter paket_tahap / paket). */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_ronde');
    const tenantId = tenantOf(ctx);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const paketTahapId = parseOptionalUuid(params.paket_tahap_id ?? params.paketTahapId);
    const paketId = parseOptionalUuid(params.paket_id ?? params.paketId);

    let q = baseRondeQuery(knex, tenantId);
    if (paketTahapId) {
        q = q.andWhere({ 'br.paket_tahap_id': paketTahapId });
    }
    if (paketId) {
        q = q.andWhere({ 'pt.paket_id': paketId });
    }
    if (ownData && ownVendorId && (await knex.schema.hasTable('bidding_ronde_peserta'))) {
        q = q
            .join('bidding_ronde_peserta as bp', function () {
                this.on('bp.bidding_ronde_id', '=', 'br.bidding_ronde_id').andOnVal(
                    'bp.vendor_id',
                    '=',
                    ownVendorId,
                );
            })
            .andWhere({ 'bp.bidding_ronde_peserta_status': 'included' });
    } else if (ownData && !ownVendorId) {
        return {
            summary: {
                role: 'vendor',
                own_vendor_id: null,
                counts: { draft: 0, ongoing: 0, closed: 0, total: 0 },
            },
            ...listResponse([], 0, page, limit),
        };
    }

    q = applyKeywordIlike(q, keyword, [
        'br.bidding_ronde_label',
        'p.paket_judul',
        'p.paket_kode',
        'bt.bidding_tipe_ronde_nama',
    ]);

    const countRow = await q
        .clone()
        .clearSelect()
        .clearOrder()
        .countDistinct('br.bidding_ronde_id as c')
        .first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const statusRows = await q
        .clone()
        .clearSelect()
        .clearOrder()
        .select('br.bidding_ronde_status')
        .countDistinct('br.bidding_ronde_id as c')
        .groupBy('br.bidding_ronde_status');

    const counts = { draft: 0, ongoing: 0, closed: 0, total };
    for (const sr of statusRows as { bidding_ronde_status?: string; c?: unknown }[]) {
        const st = String(sr.bidding_ronde_status ?? '');
        const n = Number(sr.c ?? 0);
        if (st === 'draft' || st === 'ongoing' || st === 'closed') {
            counts[st] = n;
        }
    }

    const rows = await q
        .clone()
        .orderBy('br.bidding_ronde_urutan', 'asc')
        .orderBy('br.created_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(...RONDE_LIST_COLS);

    return {
        summary: {
            role: ownData ? 'vendor' : 'panitia',
            own_vendor_id: ownVendorId,
            counts,
        },
        ...listResponse(rows, total, page, limit),
    };
}

/** List ronde per paket_tahap_id urut. */
async function biddingRondeList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_ronde');
    const tenantId = tenantOf(ctx);
    const paketTahapId = requireUuid(params.paket_tahap_id ?? params.paketTahapId);
    await assertPaketTahapBidding(knex, tenantId, paketTahapId);

    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    let q = baseRondeQuery(knex, tenantId).andWhere({ 'br.paket_tahap_id': paketTahapId });

    if (ownData) {
        const ownVendorId = await requireOwnVendorId(knex, ctx);
        q = q
            .leftJoin('bidding_ronde_peserta as bp', function () {
                this.on('bp.bidding_ronde_id', '=', 'br.bidding_ronde_id').andOnVal(
                    'bp.vendor_id',
                    '=',
                    ownVendorId,
                );
            })
            .select(...RONDE_LIST_COLS, 'bp.bidding_ronde_peserta_status');
    } else {
        q = q.select(...RONDE_LIST_COLS);
    }

    return q.orderBy('br.bidding_ronde_urutan', 'asc');
}

/** Insert/update ronde draft. */
async function biddingRondeKonfigurasi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_ronde');
    await assertTable(knex, MD_TABLE.biddingTipeRonde);
    const tenantId = tenantOf(ctx);
    const biddingRondeId = parseOptionalUuid(params.bidding_ronde_id);
    const paketTahapId = requireUuid(params.paket_tahap_id ?? params.paketTahapId);
    await assertPaketTahapBidding(knex, tenantId, paketTahapId);

    const label = requireText(params.bidding_ronde_label ?? params.label);
    const tipeId = requireUuid(params.bidding_tipe_ronde_id);
    const tipe = await knex(MD_TABLE.biddingTipeRonde).where({ bidding_tipe_ronde_id: tipeId }).first();
    if (!tipe) {
        throw errValidate(BIDDING_MSG.REQUIRED_FIELD);
    }

    const urutanRaw = params.bidding_ronde_urutan ?? params.urutan;
    const urutan = Number(urutanRaw);
    if (!Number.isInteger(urutan) || urutan < 1) {
        throw errValidate(BIDDING_MSG.REQUIRED_FIELD);
    }

    const wajibDokumen = parseBool(params.bidding_ronde_wajib_dokumen ?? params.wajib_dokumen);
    const wajibHarga = parseBool(params.bidding_ronde_wajib_harga ?? params.wajib_harga);
    const ceiling = parseBool(params.bidding_ronde_ceiling_otomatis ?? params.ceiling_otomatis);
    const wajibPerbaikan = parseBool(
        params.bidding_ronde_wajib_perbaikan_harga ?? params.wajib_perbaikan_harga,
    );

    const mulaiRaw = params.bidding_ronde_mulai ?? params.mulai;
    const selesaiRaw = params.bidding_ronde_selesai ?? params.selesai;
    const mulai =
        mulaiRaw === null || mulaiRaw === undefined || String(mulaiRaw).trim() === ''
            ? null
            : new Date(String(mulaiRaw));
    const selesai =
        selesaiRaw === null || selesaiRaw === undefined || String(selesaiRaw).trim() === ''
            ? null
            : new Date(String(selesaiRaw));

    // Tolak jika ada ronde dengan urutan lebih besar yang sudah ongoing
    const nextOngoing = await knex('bidding_ronde')
        .where({ paket_tahap_id: paketTahapId, tenant_id: tenantId })
        .andWhere('bidding_ronde_urutan', '>', urutan)
        .andWhere({ bidding_ronde_status: 'ongoing' })
        .first();
    if (nextOngoing) {
        throw errValidate(BIDDING_MSG.RONDE_ALREADY_ONGOING);
    }

    const now = new Date();
    try {
        if (biddingRondeId) {
            const existing = await fetchRonde(knex, tenantId, biddingRondeId);
            if (String(existing.bidding_ronde_status) !== 'draft') {
                throw errValidate(BIDDING_MSG.RONDE_NOT_DRAFT);
            }
            if (String(existing.paket_tahap_id) !== paketTahapId) {
                throw errValidate(BIDDING_MSG.RONDE_NOT_FOUND);
            }
            await knex('bidding_ronde').where({ bidding_ronde_id: biddingRondeId }).update({
                bidding_ronde_urutan: urutan,
                bidding_ronde_label: label,
                bidding_tipe_ronde_id: tipeId,
                bidding_ronde_wajib_dokumen: wajibDokumen,
                bidding_ronde_wajib_harga: wajibHarga,
                bidding_ronde_ceiling_otomatis: ceiling,
                bidding_ronde_wajib_perbaikan_harga: wajibPerbaikan,
                bidding_ronde_mulai: mulai,
                bidding_ronde_selesai: selesai,
                updated_by: ctx.userId,
                updated_at: now,
            });
            const after = await fetchRonde(knex, tenantId, biddingRondeId);
            await audit(knex, ctx, tenantId, 'bidding_ronde', biddingRondeId, 'konfigurasi', existing, after);
            return { result: after, message: 'Konfigurasi ronde disimpan.' };
        }

        const id = randomUUID();
        await knex('bidding_ronde').insert({
            bidding_ronde_id: id,
            tenant_id: tenantId,
            paket_tahap_id: paketTahapId,
            bidding_ronde_urutan: urutan,
            bidding_ronde_label: label,
            bidding_tipe_ronde_id: tipeId,
            bidding_ronde_wajib_dokumen: wajibDokumen,
            bidding_ronde_wajib_harga: wajibHarga,
            bidding_ronde_ceiling_otomatis: ceiling,
            bidding_ronde_wajib_perbaikan_harga: wajibPerbaikan,
            bidding_ronde_mulai: mulai,
            bidding_ronde_selesai: selesai,
            bidding_ronde_status: 'draft',
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        const after = await fetchRonde(knex, tenantId, id);
        await audit(knex, ctx, tenantId, 'bidding_ronde', id, 'konfigurasi', null, after);
        return { result: after, message: 'Ronde ditambahkan.' };
    } catch (err) {
        reraiseDb(err);
    }
}

/** Upsert peserta included/excluded/withdrawn. */
async function biddingRondePesertaFilter(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_ronde_peserta');
    const tenantId = tenantOf(ctx);
    const biddingRondeId = requireUuid(params.bidding_ronde_id);
    const ronde = await fetchRonde(knex, tenantId, biddingRondeId);

    const statusRonde = String(ronde.bidding_ronde_status ?? '');
    if (statusRonde !== 'draft' && statusRonde !== 'ongoing') {
        throw errValidate(BIDDING_MSG.RONDE_STATUS_INVALID);
    }

    const itemsRaw = params.peserta ?? params.items ?? params.vendors;
    const items: { vendor_id: string; status: string }[] = [];

    if (Array.isArray(itemsRaw)) {
        for (const it of itemsRaw) {
            const row = it as Record<string, unknown>;
            items.push({
                vendor_id: requireUuid(row.vendor_id),
                status: requirePesertaStatus(row.bidding_ronde_peserta_status ?? row.status),
            });
        }
    } else {
        items.push({
            vendor_id: requireUuid(params.vendor_id),
            status: requirePesertaStatus(params.bidding_ronde_peserta_status ?? params.status),
        });
    }

    if (items.length === 0) {
        throw errValidate(BIDDING_MSG.REQUIRED_FIELD);
    }

    // Massal setelah ongoing ditolak kecuali satu vendor
    if (statusRonde === 'ongoing' && items.length > 1) {
        throw errValidate(BIDDING_MSG.FILTER_AFTER_ONGOING);
    }

    const now = new Date();
    const results: Record<string, unknown>[] = [];

    await knex.transaction(async (trx) => {
        for (const item of items) {
            const existing = await trx('bidding_ronde_peserta')
                .where({ bidding_ronde_id: biddingRondeId, vendor_id: item.vendor_id })
                .first();
            if (existing) {
                await trx('bidding_ronde_peserta')
                    .where({
                        bidding_ronde_peserta_id: (existing as { bidding_ronde_peserta_id: string })
                            .bidding_ronde_peserta_id,
                    })
                    .update({
                        bidding_ronde_peserta_status: item.status,
                        updated_by: ctx.userId,
                        updated_at: now,
                    });
                const after = await trx('bidding_ronde_peserta')
                    .where({
                        bidding_ronde_peserta_id: (existing as { bidding_ronde_peserta_id: string })
                            .bidding_ronde_peserta_id,
                    })
                    .first();
                results.push(after as Record<string, unknown>);
            } else {
                const id = randomUUID();
                await trx('bidding_ronde_peserta').insert({
                    bidding_ronde_peserta_id: id,
                    tenant_id: tenantId,
                    bidding_ronde_id: biddingRondeId,
                    vendor_id: item.vendor_id,
                    bidding_ronde_peserta_status: item.status,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: now,
                    updated_at: now,
                });
                const after = await trx('bidding_ronde_peserta')
                    .where({ bidding_ronde_peserta_id: id })
                    .first();
                results.push(after as Record<string, unknown>);
            }
        }
    });

    await audit(knex, ctx, tenantId, 'bidding_ronde_peserta', biddingRondeId, 'filter', null, results);
    return { result: { ok: true, peserta: results }, message: 'Filter peserta disimpan.' };
}

/** draft → ongoing; wajib ronde sebelumnya closed (atau urutan 1). */
async function biddingRondeBuka(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_ronde');
    const tenantId = tenantOf(ctx);
    const biddingRondeId = requireUuid(params.bidding_ronde_id);
    const ronde = await fetchRonde(knex, tenantId, biddingRondeId);

    if (String(ronde.bidding_ronde_status) !== 'draft') {
        throw errValidate(BIDDING_MSG.RONDE_NOT_DRAFT);
    }

    const prev = await getPreviousRound(knex, ronde);
    if (prev && String(prev.bidding_ronde_status) !== 'closed') {
        throw errValidate(BIDDING_MSG.RONDE_PREV_NOT_CLOSED);
    }

    const now = new Date();
    await knex('bidding_ronde').where({ bidding_ronde_id: biddingRondeId }).update({
        bidding_ronde_status: 'ongoing',
        updated_by: ctx.userId,
        updated_at: now,
    });
    const after = await fetchRonde(knex, tenantId, biddingRondeId);
    await audit(knex, ctx, tenantId, 'bidding_ronde', biddingRondeId, 'buka', ronde, after);

    // Notifikasi vendor included
    if (await knex.schema.hasTable('bidding_ronde_peserta')) {
        const peserta = await knex('bidding_ronde_peserta').where({
            bidding_ronde_id: biddingRondeId,
            bidding_ronde_peserta_status: 'included',
        });
        for (const p of peserta as { vendor_id?: string }[]) {
            const uid = await primaryVendorUserId(knex, String(p.vendor_id ?? ''));
            if (uid) {
                await notifySafe(knex, {
                    user_id: uid,
                    judul: 'Ronde e-Bidding dibuka',
                    pesan: `Ronde "${String(ronde.bidding_ronde_label ?? '')}" telah dibuka.`,
                    entity_id: biddingRondeId,
                });
            }
        }
    }

    return { result: after, message: 'Ronde dibuka.' };
}

/** ongoing → closed; siap unseal via bidding_submission_buka. */
async function biddingRondeTutup(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_ronde');
    const tenantId = tenantOf(ctx);
    const biddingRondeId = requireUuid(params.bidding_ronde_id);
    const ronde = await fetchRonde(knex, tenantId, biddingRondeId);

    if (String(ronde.bidding_ronde_status) !== 'ongoing') {
        throw errValidate(BIDDING_MSG.RONDE_NOT_ONGOING);
    }

    const now = new Date();
    await knex('bidding_ronde').where({ bidding_ronde_id: biddingRondeId }).update({
        bidding_ronde_status: 'closed',
        updated_by: ctx.userId,
        updated_at: now,
    });
    const after = await fetchRonde(knex, tenantId, biddingRondeId);
    await audit(knex, ctx, tenantId, 'bidding_ronde', biddingRondeId, 'tutup', ronde, after);
    return { result: after, message: 'Ronde ditutup. Submission siap dibuka (unseal).' };
}

/** Vendor submit sealed — validasi 5 aturan. */
async function biddingSubmissionSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_submission');
    await assertTable(knex, 'bidding_ronde_peserta');
    const tenantId = tenantOf(ctx);
    const biddingRondeId = requireUuid(params.bidding_ronde_id);
    const ownVendorId = await requireOwnVendorId(knex, ctx);

    return knex.transaction(async (trx) => {
        const ronde = await trx('bidding_ronde')
            .where({ bidding_ronde_id: biddingRondeId, tenant_id: tenantId })
            .forUpdate()
            .first();
        if (!ronde) {
            throw errValidate(BIDDING_MSG.RONDE_NOT_FOUND);
        }
        const rondeRow = ronde as Record<string, unknown>;

        // 1. Peserta included
        const peserta = await trx('bidding_ronde_peserta')
            .where({ bidding_ronde_id: biddingRondeId, vendor_id: ownVendorId })
            .first();
        if (
            !peserta ||
            String((peserta as { bidding_ronde_peserta_status?: unknown }).bidding_ronde_peserta_status) !==
                'included'
        ) {
            throw errValidate(BIDDING_MSG.PESERTA_NOT_INCLUDED);
        }

        // 2. Ongoing + jendela waktu
        if (String(rondeRow.bidding_ronde_status) !== 'ongoing') {
            throw errValidate(BIDDING_MSG.RONDE_NOT_ONGOING);
        }
        if (
            !isWithinRoundWindow(rondeRow.bidding_ronde_mulai, rondeRow.bidding_ronde_selesai, new Date())
        ) {
            throw errValidate(BIDDING_MSG.WINDOW_CLOSED);
        }

        const harga = parseOptionalHarga(params.harga ?? params.bidding_submission_harga);
        const tkdn = parseOptionalTkdn(params.tkdn ?? params.bidding_submission_tkdn);
        const dokumenRaw = params.dokumen ?? params.dokumen_list ?? [];
        const dokumen = Array.isArray(dokumenRaw)
            ? (dokumenRaw as { jenis?: unknown; url?: unknown; bidding_submission_dokumen_jenis?: unknown; bidding_submission_dokumen_url?: unknown }[])
                  .map((d) => ({
                      jenis: String(d.jenis ?? d.bidding_submission_dokumen_jenis ?? '').trim(),
                      url: String(d.url ?? d.bidding_submission_dokumen_url ?? '').trim(),
                  }))
                  .filter((d) => d.jenis !== '' && d.url !== '')
            : [];

        // 5. Wajib dokumen / harga
        if (parseBool(rondeRow.bidding_ronde_wajib_dokumen) && dokumen.length === 0) {
            throw errValidate(BIDDING_MSG.WAJIB_DOKUMEN);
        }
        if (parseBool(rondeRow.bidding_ronde_wajib_harga) && harga == null) {
            throw errValidate(BIDDING_MSG.WAJIB_HARGA);
        }

        // 3. Ceiling otomatis
        if (parseBool(rondeRow.bidding_ronde_ceiling_otomatis) && harga != null) {
            const prev = await getPreviousRound(trx, rondeRow);
            if (prev && String(prev.bidding_ronde_status) === 'closed') {
                const minHarga = await getLowestPriceInRound(trx, String(prev.bidding_ronde_id));
                const err = validateCeilingHarga(harga, minHarga);
                if (err) {
                    throw errValidate(err);
                }
            }
        }

        // 4. Wajib perbaikan harga
        if (parseBool(rondeRow.bidding_ronde_wajib_perbaikan_harga) && harga != null) {
            const ownPrev = await getOwnPreviousPrice(trx, rondeRow, ownVendorId);
            const err = validatePerbaikanHarga(harga, ownPrev);
            if (err) {
                throw errValidate(err);
            }
        }

        const now = new Date();
        const existing = await trx('bidding_submission')
            .where({ bidding_ronde_id: biddingRondeId, vendor_id: ownVendorId })
            .first();

        let submissionId: string;
        if (existing) {
            submissionId = String(
                (existing as { bidding_submission_id: string }).bidding_submission_id,
            );
            await trx('bidding_submission').where({ bidding_submission_id: submissionId }).update({
                bidding_submission_harga: harga,
                bidding_submission_tkdn: tkdn,
                bidding_submission_disegel: true,
                bidding_submission_dikirim_pada: now,
                updated_by: ctx.userId,
                updated_at: now,
            });
            if (await trx.schema.hasTable('bidding_submission_dokumen')) {
                await trx('bidding_submission_dokumen')
                    .where({ bidding_submission_id: submissionId })
                    .del();
            }
        } else {
            submissionId = randomUUID();
            await trx('bidding_submission').insert({
                bidding_submission_id: submissionId,
                tenant_id: tenantId,
                bidding_ronde_id: biddingRondeId,
                vendor_id: ownVendorId,
                bidding_submission_harga: harga,
                bidding_submission_tkdn: tkdn,
                bidding_submission_disegel: true,
                bidding_submission_dikirim_pada: now,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        }

        if (dokumen.length > 0 && (await trx.schema.hasTable('bidding_submission_dokumen'))) {
            await trx('bidding_submission_dokumen').insert(
                dokumen.map((d) => ({
                    bidding_submission_dokumen_id: randomUUID(),
                    tenant_id: tenantId,
                    bidding_submission_id: submissionId,
                    bidding_submission_dokumen_jenis: d.jenis,
                    bidding_submission_dokumen_url: d.url,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: now,
                    updated_at: now,
                })),
            );
        }

        const after = await trx('bidding_submission')
            .where({ bidding_submission_id: submissionId })
            .first();
        await audit(
            trx,
            ctx,
            tenantId,
            'bidding_submission',
            submissionId,
            'submit',
            existing ?? null,
            after,
        );

        // Own-data: vendor melihat harga sendiri meski sealed
        return {
            result: {
                ...(after as object),
                bidding_submission_harga: harga,
                dokumen,
            },
            message: 'Penawaran terkirim (disegel).',
        };
    });
}

/** List submission — panitia: semua (harga null jika sealed); vendor: own. */
async function biddingSubmissionList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_submission');
    const tenantId = tenantOf(ctx);
    const biddingRondeId = requireUuid(params.bidding_ronde_id);
    await fetchRonde(knex, tenantId, biddingRondeId);

    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    let q = knex('bidding_submission as bs')
        .leftJoin('vendor as v', 'v.vendor_id', 'bs.vendor_id')
        .where({ 'bs.bidding_ronde_id': biddingRondeId, 'bs.tenant_id': tenantId });

    if (ownData) {
        const ownVendorId = await requireOwnVendorId(knex, ctx);
        q = q.andWhere({ 'bs.vendor_id': ownVendorId });
    }

    const rows = await q
        .orderBy('bs.bidding_submission_dikirim_pada', 'desc')
        .select(
            'bs.bidding_submission_id',
            'bs.bidding_ronde_id',
            'bs.vendor_id',
            'bs.bidding_submission_harga',
            'bs.bidding_submission_tkdn',
            'bs.bidding_submission_disegel',
            'bs.bidding_submission_dikirim_pada',
            'v.vendor_nama',
        );

    return (rows as Record<string, unknown>[]).map((row) => {
        if (ownData) {
            return row;
        }
        return {
            ...row,
            bidding_submission_harga: maskSealedHarga(row),
            bidding_submission_tkdn: parseBool(row.bidding_submission_disegel, true)
                ? null
                : row.bidding_submission_tkdn,
        };
    });
}

/** Unseal setelah ronde closed. */
async function biddingSubmissionBuka(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bidding_submission');
    const tenantId = tenantOf(ctx);
    const biddingRondeId = requireUuid(params.bidding_ronde_id);
    const ronde = await fetchRonde(knex, tenantId, biddingRondeId);

    if (String(ronde.bidding_ronde_status) !== 'closed') {
        throw errValidate(BIDDING_MSG.RONDE_NOT_CLOSED);
    }

    const submissionId = parseOptionalUuid(params.bidding_submission_id);
    const now = new Date();
    let q = knex('bidding_submission').where({
        bidding_ronde_id: biddingRondeId,
        tenant_id: tenantId,
        bidding_submission_disegel: true,
    });
    if (submissionId) {
        q = q.andWhere({ bidding_submission_id: submissionId });
    }

    const updated = await q.update({
        bidding_submission_disegel: false,
        updated_by: ctx.userId,
        updated_at: now,
        approved_by: ctx.userId,
    });

    await audit(knex, ctx, tenantId, 'bidding_submission', biddingRondeId, 'buka', null, {
        unsealed: updated,
    });
    return {
        result: { ok: true, unsealed: updated },
        message: updated > 0 ? 'Submission dibuka (unseal).' : 'Tidak ada submission yang disegel.',
    };
}

/** Picklist tipe ronde master. */
async function biddingTipeRondePicklist(knex: Knex, _ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.biddingTipeRonde);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(MD_TABLE.biddingTipeRonde);
    if (await knex.schema.hasColumn(MD_TABLE.biddingTipeRonde, 'bidding_tipe_ronde_aktif')) {
        q = q.where({ bidding_tipe_ronde_aktif: true });
    }
    q = applyKeywordIlike(q, keyword, ['bidding_tipe_ronde_kode', 'bidding_tipe_ronde_nama']);
    return q
        .orderBy('bidding_tipe_ronde_nama', 'asc')
        .limit(100)
        .select(
            'bidding_tipe_ronde_id',
            'bidding_tipe_ronde_kode',
            'bidding_tipe_ronde_nama',
        );
}

/** Picklist paket_tahap tahap e_bidding. */
async function biddingPaketTahapPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'paket_tahap');
    await assertTable(knex, MD_TABLE.tahap);
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    const paketId = parseOptionalUuid(params.paket_id);

    let q = knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .leftJoin('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({
            'pt.tenant_id': tenantId,
            't.tahap_kode': String(params.tahap_kode ?? 'e_bidding').trim() || 'e_bidding',
        });

    if (paketId) {
        q = q.andWhere({ 'pt.paket_id': paketId });
    }
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 't.tahap_nama']);

    return q
        .orderBy('p.paket_judul', 'asc')
        .orderBy('pt.paket_tahap_urutan', 'asc')
        .limit(100)
        .select(
            'pt.paket_tahap_id',
            'pt.paket_id',
            'pt.paket_tahap_status',
            'pt.paket_tahap_urutan',
            't.tahap_kode',
            't.tahap_nama',
            'p.paket_judul',
            'p.paket_kode',
            'p.tahun_anggaran',
        );
}

/** Ambil lelang per tahap. */
async function fetchLelangByTahap(
    knex: Knex,
    tenantId: string,
    paketTahapId: string,
): Promise<Record<string, unknown> | null> {
    const row = await knex('lelang').where({ tenant_id: tenantId, paket_tahap_id: paketTahapId }).first();
    return (row as Record<string, unknown> | undefined) ?? null;
}

/** Upsert konfigurasi lelang (hanya scheduled / baris baru). */
async function lelangKonfigurasi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'lelang');
    const tenantId = tenantOf(ctx);
    const paketTahapId = requireUuid(params.paket_tahap_id, BIDDING_MSG.TAHAP_NOT_FOUND);
    await assertPaketTahapLelang(knex, tenantId, paketTahapId);

    const hargaPembuka = parseOptionalHarga(params.lelang_harga_pembuka);
    if (hargaPembuka == null) {
        throw errValidate(BIDDING_MSG.HARGA_INVALID);
    }
    const reserve = parseOptionalHarga(params.lelang_harga_reserve);
    const penurunanTipe = requirePenurunanTipe(params.lelang_penurunan_tipe);
    const penurunanMinimal = parseOptionalHarga(params.lelang_penurunan_minimal);
    if (penurunanMinimal == null || penurunanMinimal <= 0) {
        throw errValidate(BIDDING_MSG.LELANG_BID_INVALID);
    }
    const existing = await fetchLelangByTahap(knex, tenantId, paketTahapId);
    if (existing && String(existing.lelang_status) !== 'scheduled') {
        throw errValidate(BIDDING_MSG.LELANG_NOT_SCHEDULED);
    }

    const mulai = params.lelang_mulai ? new Date(String(params.lelang_mulai)) : null;
    const selesai = params.lelang_selesai_terjadwal ? new Date(String(params.lelang_selesai_terjadwal)) : null;
    const patch = {
        lelang_format: requireLelangFormat(params.lelang_format),
        lelang_harga_pembuka: hargaPembuka,
        lelang_harga_reserve: reserve,
        lelang_penurunan_tipe: penurunanTipe,
        lelang_penurunan_minimal: penurunanMinimal,
        lelang_mulai: mulai,
        lelang_selesai_terjadwal: selesai,
        lelang_selesai_aktual: selesai,
        lelang_perpanjangan_menit: Math.max(0, Number(params.lelang_perpanjangan_menit ?? 0) || 0),
        lelang_mode_visibilitas: requireVisibilitas(params.lelang_mode_visibilitas),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    let lelangId: string;
    if (existing) {
        lelangId = String(existing.lelang_id);
        await knex('lelang').where({ lelang_id: lelangId }).update(patch);
    } else {
        lelangId = randomUUID();
        await knex('lelang').insert({
            lelang_id: lelangId,
            tenant_id: tenantId,
            paket_tahap_id: paketTahapId,
            lelang_status: 'scheduled',
            created_by: ctx.userId,
            ...patch,
        });
    }
    const after = await knex('lelang').where({ lelang_id: lelangId }).first();
    await audit(knex, ctx, tenantId, 'lelang', lelangId, existing ? 'update' : 'insert', existing, after);
    return { result: { ok: true, lelang_id: lelangId }, message: 'Konfigurasi lelang disimpan.' };
}

/** Buka lelang scheduled → ongoing. */
async function lelangBuka(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'lelang');
    const tenantId = tenantOf(ctx);
    const paketTahapId = requireUuid(params.paket_tahap_id, BIDDING_MSG.TAHAP_NOT_FOUND);
    const before = await fetchLelangByTahap(knex, tenantId, paketTahapId);
    if (!before) {
        throw errValidate(BIDDING_MSG.LELANG_NOT_FOUND);
    }
    if (String(before.lelang_status) !== 'scheduled') {
        throw errValidate(BIDDING_MSG.LELANG_NOT_SCHEDULED);
    }
    await knex('lelang').where({ lelang_id: before.lelang_id }).update({
        lelang_status: 'ongoing',
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    const after = await knex('lelang').where({ lelang_id: before.lelang_id }).first();
    await audit(knex, ctx, tenantId, 'lelang', String(before.lelang_id), 'buka', before, after);
    return { result: { ok: true, lelang_id: before.lelang_id }, message: 'Lelang dibuka.' };
}

/** Tutup lelang → closed (panitia atau waktu habis). */
async function lelangTutup(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'lelang');
    const tenantId = tenantOf(ctx);
    const paketTahapId = requireUuid(params.paket_tahap_id, BIDDING_MSG.TAHAP_NOT_FOUND);
    const before = await fetchLelangByTahap(knex, tenantId, paketTahapId);
    if (!before) {
        throw errValidate(BIDDING_MSG.LELANG_NOT_FOUND);
    }
    if (String(before.lelang_status) === 'closed') {
        return { result: { ok: true, lelang_id: before.lelang_id }, message: 'Lelang sudah ditutup.' };
    }
    await knex('lelang').where({ lelang_id: before.lelang_id }).update({
        lelang_status: 'closed',
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'lelang', String(before.lelang_id), 'tutup', before, { lelang_status: 'closed' });
    return { result: { ok: true, lelang_id: before.lelang_id }, message: 'Lelang ditutup.' };
}

/** Hitung ulang rank bid (harga naik). */
async function recomputeLelangRanks(trx: Knex, lelangId: string): Promise<void> {
    const bids = await trx('lelang_bid').where({ lelang_id: lelangId }).orderBy('lelang_bid_harga', 'asc');
    let rank = 1;
    for (const bid of bids as { lelang_bid_id: string }[]) {
        await trx('lelang_bid').where({ lelang_bid_id: bid.lelang_bid_id }).update({ lelang_bid_rank: rank });
        rank += 1;
    }
}

/** Vendor submit bid (row-lock + anti-sniping). */
async function lelangBidSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'lelang');
    await assertTable(knex, 'lelang_bid');
    const tenantId = tenantOf(ctx);
    const vendorId = await requireOwnVendorId(knex, ctx);
    const paketTahapId = requireUuid(params.paket_tahap_id, BIDDING_MSG.TAHAP_NOT_FOUND);
    const tahap = await assertPaketTahapLelang(knex, tenantId, paketTahapId);
    await assertLelangEligible(knex, tenantId, String(tahap.paket_id), vendorId);
    const harga = parseOptionalHarga(params.lelang_bid_harga);
    if (harga == null) {
        throw errValidate(BIDDING_MSG.LELANG_BID_INVALID);
    }

    const bidId = randomUUID();
    try {
        await knex.transaction(async (trx) => {
            const state = await trx('lelang')
                .where({ tenant_id: tenantId, paket_tahap_id: paketTahapId })
                .forUpdate()
                .first();
            if (!state) {
                throw errValidate(BIDDING_MSG.LELANG_NOT_FOUND);
            }
            if (String(state.lelang_status) !== 'ongoing') {
                throw errValidate(BIDDING_MSG.LELANG_NOT_ONGOING);
            }
            const now = new Date();
            const selesai = state.lelang_selesai_aktual ? new Date(String(state.lelang_selesai_aktual)) : null;
            if (selesai && now.getTime() > selesai.getTime()) {
                await trx('lelang').where({ lelang_id: state.lelang_id }).update({
                    lelang_status: 'closed',
                    updated_at: trx.fn.now(),
                });
                throw errValidate(BIDDING_MSG.LELANG_ENDED);
            }

            const lowest = await trx('lelang_bid')
                .where({ lelang_id: state.lelang_id })
                .orderBy('lelang_bid_harga', 'asc')
                .first();
            const batasAtas = lowest
                ? Number((lowest as { lelang_bid_harga: number }).lelang_bid_harga)
                : Number(state.lelang_harga_pembuka);
            const minNext = computeMinNextBid(
                batasAtas,
                String(state.lelang_penurunan_tipe) as 'nominal' | 'persentase',
                Number(state.lelang_penurunan_minimal),
            );
            if (!isBidBelowMinimum(harga, minNext)) {
                throw errValidate(BIDDING_MSG.LELANG_BID_TOO_HIGH);
            }

            let memicu = false;
            if (selesai) {
                memicu = shouldExtendAuction(selesai, now, Number(state.lelang_perpanjangan_menit ?? 0));
                if (memicu) {
                    const baru = extendSelesaiAktual(selesai, Number(state.lelang_perpanjangan_menit));
                    await trx('lelang').where({ lelang_id: state.lelang_id }).update({
                        lelang_selesai_aktual: baru,
                        updated_at: trx.fn.now(),
                    });
                }
            }

            await trx('lelang_bid').insert({
                lelang_bid_id: bidId,
                tenant_id: tenantId,
                lelang_id: state.lelang_id,
                vendor_id: vendorId,
                lelang_bid_harga: harga,
                lelang_bid_waktu: now,
                lelang_bid_memicu_perpanjangan: memicu,
                created_by: ctx.userId,
            });
            await recomputeLelangRanks(trx, String(state.lelang_id));
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'lelang_bid', bidId, 'submit', null, {
        vendor_id: vendorId,
        lelang_bid_harga: harga,
    });
    return { result: { ok: true, lelang_bid_id: bidId }, message: 'Bid tercatat.' };
}

/** Leaderboard + konfigurasi (reserve disembunyikan dari vendor). */
async function lelangLeaderboard(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'lelang');
    const tenantId = tenantOf(ctx);
    const paketTahapId = requireUuid(params.paket_tahap_id, BIDDING_MSG.TAHAP_NOT_FOUND);
    const lelang = await fetchLelangByTahap(knex, tenantId, paketTahapId);
    if (!lelang) {
        return { lelang: null, view: null };
    }

    const selesai = lelang.lelang_selesai_aktual ? new Date(String(lelang.lelang_selesai_aktual)) : null;
    if (String(lelang.lelang_status) === 'ongoing' && selesai && Date.now() > selesai.getTime()) {
        await knex('lelang').where({ lelang_id: lelang.lelang_id }).update({
            lelang_status: 'closed',
            updated_at: knex.fn.now(),
        });
        lelang.lelang_status = 'closed';
    }

    const isVendor = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = isVendor ? await resolveVendorId(knex, ctx.userId) : null;
    const bids = await knex('lelang_bid')
        .where({ lelang_id: lelang.lelang_id })
        .orderBy('lelang_bid_harga', 'asc')
        .select('vendor_id', 'lelang_bid_harga', 'lelang_bid_rank', 'lelang_bid_waktu');

    const view = shapeLeaderboard({
        bids: bids as { vendor_id: string; lelang_bid_harga: number; lelang_bid_rank: number | null }[],
        mode: String(lelang.lelang_mode_visibilitas) as 'harga_penuh' | 'rank_saja' | 'anonim',
        isVendor,
        ownVendorId,
        hargaPembuka: Number(lelang.lelang_harga_pembuka),
        hargaReserve: lelang.lelang_harga_reserve == null ? null : Number(lelang.lelang_harga_reserve),
    });

    const publicLelang = { ...lelang };
    if (isVendor) {
        delete publicLelang.lelang_harga_reserve;
    }
    return { lelang: publicLelang, view };
}

/** Handler modul bidding. */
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
            return dataList(knex, ctx, params);
        case 'bidding_ronde_list':
            return biddingRondeList(knex, ctx, params);
        case 'bidding_ronde_konfigurasi':
            return biddingRondeKonfigurasi(knex, ctx, params);
        case 'bidding_ronde_peserta_filter':
            return biddingRondePesertaFilter(knex, ctx, params);
        case 'bidding_ronde_buka':
            return biddingRondeBuka(knex, ctx, params);
        case 'bidding_ronde_tutup':
            return biddingRondeTutup(knex, ctx, params);
        case 'bidding_submission_submit':
            return biddingSubmissionSubmit(knex, ctx, params);
        case 'bidding_submission_list':
            return biddingSubmissionList(knex, ctx, params);
        case 'bidding_submission_buka':
            return biddingSubmissionBuka(knex, ctx, params);
        case 'bidding_tipe_ronde_picklist':
            return biddingTipeRondePicklist(knex, ctx, params);
        case 'bidding_paket_tahap_picklist':
            return biddingPaketTahapPicklist(knex, ctx, params);
        case 'lelang_konfigurasi':
            return lelangKonfigurasi(knex, ctx, params);
        case 'lelang_buka':
            return lelangBuka(knex, ctx, params);
        case 'lelang_tutup':
            return lelangTutup(knex, ctx, params);
        case 'lelang_bid_submit':
            return lelangBidSubmit(knex, ctx, params);
        case 'lelang_leaderboard':
            return lelangLeaderboard(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
