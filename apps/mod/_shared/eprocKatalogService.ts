import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { loadFlags } from './eprocFlags.js';
import {
    KATALOG_MSG,
    canArchiveItemStatus,
    canBuyerDecidePenawaran,
    canCancelKontrak,
    canCancelPenawaran,
    canCompleteKontrak,
    canEditItemStatus,
    canManageKontrakDokumen,
    canSubmitItemStatus,
    canVendorRespondPenawaran,
    formatKatalogItemKode,
    formatKatalogKontrakKode,
    formatKatalogPenawaranKode,
    requireKatalogText,
    requireNonNegNumber,
    requirePositiveNumber,
    resolveKatalogItemSort,
    resolveKatalogKontrakSort,
    resolveKatalogPenawaranSort,
} from './eprocKatalogHelpers.js';
import {
    saveKatalogItemFile,
    saveKatalogKontrakFile,
    validateKatalogItemUpload,
    validateKatalogKontrakUpload,
} from './katalogFileStorage.js';
import { resolveActorInstansiId, resolveMasterDataInstansiId } from './eprocRequestWorkContext.js';
import { isVendorActor } from './eprocTahapContext.js';
import { type EprocCtx } from './eprocTenant.js';
import { requireVendorActor, resolveVendorId, resolveVendorInstansiId } from './eprocVendorHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';

/** Konteks dispatcher e-katalog. */
export type KatalogCtx = EprocCtx & { userId: string };

/** Preferensi sumber instansi: jabatan, `user_instansi`, vendor, atau auto. */
type KatalogTenantPrefer = 'vendor' | 'actor' | 'actor_instansi' | 'auto';

/** `instansi_id` actor login (jabatan, `user_instansi`, atau portal penyedia). */
async function instansiOf(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown> = {},
    prefer: KatalogTenantPrefer = 'auto',
): Promise<string> {
    switch (prefer) {
        case 'vendor':
            return resolveVendorInstansiId(knex, ctx.userId, KATALOG_MSG.DISABLED);
        case 'actor':
            return await resolveActorInstansiId(knex, ctx.userId, params);
        case 'actor_instansi':
            return await resolveMasterDataInstansiId(knex, ctx.userId, params);
        case 'auto':
            if (await isVendorActor(knex, ctx.userId)) {
                return resolveVendorInstansiId(knex, ctx.userId, KATALOG_MSG.DISABLED);
            }
            return await resolveActorInstansiId(knex, ctx.userId, params);
        default: {
            const _exhaustive: never = prefer;
            return _exhaustive;
        }
    }
}

/** Tolak akses bila flag katalog_enabled=false; kembalikan tenantId. */
async function assertKatalogEnabled(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown> = {},
    prefer: KatalogTenantPrefer = 'auto',
): Promise<string> {
    const tenantId = await instansiOf(knex, ctx, params, prefer);
    const flags = await loadFlags(knex, tenantId);
    if (!flags.katalog_enabled) {
        throw errValidate(KATALOG_MSG.DISABLED);
    }
    return tenantId;
}

/** Ambil vendor aktif milik user; lempar bila tidak ada / tidak aktif. */
async function requireActiveVendor(knex: Knex, ctx: KatalogCtx): Promise<{ vendorId: string; tenantId: string }> {
    const link = await requireVendorActor(knex, ctx.userId);
    const tenantId = link.instansi_id;
    const vendorId = link.vendor_id;
    const vendor = await knex('vendor').where({ vendor_id: vendorId, instansi_id: tenantId }).first();
    if (!vendor || String((vendor as { vendor_status?: unknown }).vendor_status ?? '') !== 'active') {
        throw errValidate(KATALOG_MSG.VENDOR_NOT_ACTIVE);
    }
    return { vendorId, tenantId };
}

/** Catat riwayat status item. */
async function insertItemRiwayat(
    knex: Knex,
    args: {
        tenantId: string;
        itemId: string;
        dari: string | null;
        ke: string;
        catatan: string | null;
        userId: string;
    },
): Promise<void> {
    await knex('katalog_item_riwayat').insert({
        instansi_id: args.tenantId,
        katalog_item_id: args.itemId,
        katalog_item_riwayat_dari: args.dari,
        katalog_item_riwayat_ke: args.ke,
        katalog_item_riwayat_catatan: args.catatan,
        created_by: args.userId,
    });
}

/** Generate kode item berikutnya dalam transaksi (lock per tenant+vendor+tahun). */
async function nextItemKode(trx: Knex.Transaction, tenantId: string, vendorId: string): Promise<string> {
    const year = new Date().getFullYear();
    /** Kunci advisory per tenant+vendor+tahun agar nomor urut tidak bentrok. */
    const hash = Math.abs(
        Array.from(`${tenantId}:${vendorId}:${year}`).reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0),
    );
    await trx.raw('SELECT pg_advisory_xact_lock(?)', [hash || year]);
    const row = await trx('katalog_item')
        .where({ instansi_id: tenantId, vendor_id: vendorId })
        .whereRaw(`katalog_item_kode LIKE ?`, [`KLG-${year}-%`])
        .orderBy('katalog_item_kode', 'desc')
        .first();
    let seq = 1;
    if (row) {
        const kode = String((row as { katalog_item_kode?: unknown }).katalog_item_kode ?? '');
        const m = kode.match(/KLG-\d{4}-(\d+)$/);
        if (m) seq = Number(m[1]) + 1;
    }
    return formatKatalogItemKode(year, seq);
}

/** Generate kode kontrak katalog. */
async function nextKontrakKode(trx: Knex.Transaction, tenantId: string): Promise<string> {
    const year = new Date().getFullYear();
    const hash = Math.abs(
        Array.from(`${tenantId}:kk:${year}`).reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0),
    );
    await trx.raw('SELECT pg_advisory_xact_lock(?)', [hash || year]);
    const row = await trx('katalog_kontrak')
        .where({ instansi_id: tenantId })
        .whereRaw(`katalog_kontrak_kode LIKE ?`, [`KK-${year}-%`])
        .orderBy('katalog_kontrak_kode', 'desc')
        .first();
    let seq = 1;
    if (row) {
        const kode = String((row as { katalog_kontrak_kode?: unknown }).katalog_kontrak_kode ?? '');
        const m = kode.match(/KK-\d{4}-(\d+)$/);
        if (m) seq = Number(m[1]) + 1;
    }
    return formatKatalogKontrakKode(year, seq);
}

/** Filter dasar list item vendor (own-data). */
function applyVendorItemFilters(
    q: Knex.QueryBuilder,
    params: Record<string, unknown>,
    tenantId: string,
    vendorId: string,
): Knex.QueryBuilder {
    void q.where('ki.instansi_id', tenantId).where('ki.vendor_id', vendorId);
    const status = String(params.status ?? params.katalog_item_status ?? '').trim();
    if (status) void q.andWhere('ki.katalog_item_status', status);
    const kategori = String(params.kategori ?? params.katalog_item_kategori ?? '').trim();
    if (kategori) void q.andWhere('ki.katalog_item_kategori', kategori);
    applyKeywordIlike(q, String(params.keyword ?? params.q ?? ''), [
        'ki.katalog_item_kode',
        'ki.katalog_item_nama',
        'ki.katalog_item_uraian',
        'ki.katalog_item_kategori',
    ]);
    return q;
}

/** Daftar item milik vendor + summary status. */
export async function katalogItemListVendor(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const { page, limit, offset } = parsePageLimit(params, 25);
    const { column, direction } = resolveKatalogItemSort(params.sort_field, params.sort_order);

    const base = () => applyVendorItemFilters(knex('katalog_item as ki'), params, tenantId, vendorId);
    const countRow = await base().clone().count<{ c: string }>({ c: '*' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base()
        .clone()
        .select(
            'ki.katalog_item_id',
            'ki.katalog_item_kode',
            'ki.katalog_item_nama',
            'ki.katalog_item_uraian',
            'ki.katalog_item_satuan',
            'ki.katalog_item_harga',
            'ki.katalog_item_kategori',
            'ki.katalog_item_status',
            'ki.katalog_item_published_at',
            'ki.updated_at',
            'ki.created_at',
        )
        .orderBy(column, direction)
        .limit(limit)
        .offset(offset);

    const statusRows = (await knex('katalog_item as ki')
        .where({ 'ki.instansi_id': tenantId, 'ki.vendor_id': vendorId })
        .select('ki.katalog_item_status')
        .count({ c: '*' })
        .groupBy('ki.katalog_item_status')) as Array<{ katalog_item_status: string; c: string }>;
    const status_counts: Record<string, number> = {};
    for (const r of statusRows) {
        status_counts[String(r.katalog_item_status)] = Number(r.c ?? 0);
    }

    return {
        ...listResponse(rows, total, page, limit),
        summary: { status_counts },
    };
}

/** Muat satu item; ownVendor=true wajib milik vendor login. */
export async function katalogItemGet(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
    opts: { ownVendor?: boolean; publishedOnly?: boolean; actorInstansi?: boolean } = {},
): Promise<unknown> {
    /** Vendor sendiri, instansi `user_instansi`, atau jabatan aktif. */
    const prefer: KatalogTenantPrefer = opts.ownVendor
        ? 'vendor'
        : opts.actorInstansi
          ? 'actor_instansi'
          : 'actor';
    const tenantId = await assertKatalogEnabled(knex, ctx, params, prefer);
    const itemId = requireKatalogText(params.katalog_item_id, KATALOG_MSG.NOT_FOUND);
    const q = knex('katalog_item as ki')
        .leftJoin('vendor as v', 'v.vendor_id', 'ki.vendor_id')
        .where('ki.katalog_item_id', itemId)
        .where('ki.instansi_id', tenantId)
        .select(
            'ki.*',
            'v.vendor_nama',
            'v.vendor_status',
        )
        .first();
    const row = await q;
    if (!row) throw errValidate(KATALOG_MSG.NOT_FOUND);

    if (opts.ownVendor) {
        const vendorId = await resolveVendorId(knex, ctx.userId);
        if (!vendorId || String((row as { vendor_id?: unknown }).vendor_id) !== vendorId) {
            throw errValidate(KATALOG_MSG.NOT_FOUND);
        }
    }
    if (opts.publishedOnly && String((row as { katalog_item_status?: unknown }).katalog_item_status) !== 'published') {
        throw errValidate(KATALOG_MSG.NOT_PUBLISHED);
    }

    const dokumen = await knex('katalog_item_dokumen')
        .where({ katalog_item_id: itemId, instansi_id: tenantId })
        .orderBy('katalog_item_dokumen_urut', 'asc');
    const riwayat = await knex('katalog_item_riwayat')
        .where({ katalog_item_id: itemId, instansi_id: tenantId })
        .orderBy('created_at', 'desc')
        .limit(50);

    return { ...(row as object), dokumen, riwayat };
}

/** Unggah lampiran item katalog (own-data; hanya draft/rejected). */
export async function katalogItemDokumenUpload(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const itemId = requireKatalogText(params.katalog_item_id, KATALOG_MSG.NOT_FOUND);

    const item = await knex('katalog_item')
        .where({ katalog_item_id: itemId, instansi_id: tenantId, vendor_id: vendorId })
        .first();
    if (!item) throw errValidate(KATALOG_MSG.NOT_FOUND);
    const status = String((item as { katalog_item_status?: unknown }).katalog_item_status ?? '');
    if (!canEditItemStatus(status)) throw errValidate(KATALOG_MSG.DOKUMEN_STATUS);

    const { ext, mime, jenis } = validateKatalogItemUpload(
        params.file_name,
        params.file,
        params.katalog_item_dokumen_jenis ?? params.jenis,
    );
    const path = await saveKatalogItemFile(itemId, jenis, ext, params.file as Buffer);
    const nama = String(params.file_name ?? `dokumen.${ext}`).trim().slice(0, 255) || `dokumen.${ext}`;

    const maxUrut = await knex('katalog_item_dokumen')
        .where({ katalog_item_id: itemId, instansi_id: tenantId })
        .max({ m: 'katalog_item_dokumen_urut' })
        .first();
    const urut = Number((maxUrut as { m?: number | null } | undefined)?.m ?? 0) + 1;

    const [row] = await knex('katalog_item_dokumen')
        .insert({
            instansi_id: tenantId,
            katalog_item_id: itemId,
            katalog_item_dokumen_nama: nama,
            katalog_item_dokumen_mime: mime,
            katalog_item_dokumen_path: path,
            katalog_item_dokumen_jenis: jenis,
            katalog_item_dokumen_urut: urut,
            created_by: ctx.userId,
            updated_by: ctx.userId,
        })
        .returning('*');

    await writeAudit(knex, {
        tenantId,
        entity: 'katalog_item_dokumen',
        id: String((row as { katalog_item_dokumen_id: string }).katalog_item_dokumen_id),
        action: 'upload',
        after: row,
        userId: ctx.userId,
    });

    return { result: row, message: 'Dokumen berhasil diunggah.' };
}

/** Hapus lampiran item katalog (own-data; hanya draft/rejected). */
export async function katalogItemDokumenDelete(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const dokumenId = requireKatalogText(params.katalog_item_dokumen_id, KATALOG_MSG.DOKUMEN_NOT_FOUND);

    const doc = await knex('katalog_item_dokumen as d')
        .innerJoin('katalog_item as ki', 'ki.katalog_item_id', 'd.katalog_item_id')
        .where('d.katalog_item_dokumen_id', dokumenId)
        .where('d.instansi_id', tenantId)
        .where('ki.vendor_id', vendorId)
        .select('d.*', 'ki.katalog_item_status')
        .first();
    if (!doc) throw errValidate(KATALOG_MSG.DOKUMEN_NOT_FOUND);
    if (!canEditItemStatus(String((doc as { katalog_item_status?: unknown }).katalog_item_status ?? ''))) {
        throw errValidate(KATALOG_MSG.DOKUMEN_STATUS);
    }

    await knex('katalog_item_dokumen').where({ katalog_item_dokumen_id: dokumenId }).del();
    await writeAudit(knex, {
        tenantId,
        entity: 'katalog_item_dokumen',
        id: dokumenId,
        action: 'delete',
        before: doc,
        userId: ctx.userId,
    });

    return { result: { ok: true }, message: 'Dokumen dihapus.' };
}

/** Payload insert/update item. */
function parseItemPayload(params: Record<string, unknown>, partial = false) {
    const nama = partial && params.katalog_item_nama === undefined
        ? undefined
        : requireKatalogText(params.katalog_item_nama, KATALOG_MSG.NAMA_REQUIRED);
    const kodeRaw = params.katalog_item_kode !== undefined ? String(params.katalog_item_kode ?? '').trim() : undefined;
    const uraian = params.katalog_item_uraian !== undefined ? String(params.katalog_item_uraian ?? '').trim() || null : undefined;
    const satuan = params.katalog_item_satuan !== undefined
        ? requireKatalogText(params.katalog_item_satuan || 'unit', KATALOG_MSG.REQUIRED)
        : undefined;
    const harga = params.katalog_item_harga !== undefined
        ? requireNonNegNumber(params.katalog_item_harga, KATALOG_MSG.HARGA_INVALID)
        : undefined;
    const minOrder = params.katalog_item_min_order !== undefined
        ? requirePositiveNumber(params.katalog_item_min_order, KATALOG_MSG.MIN_ORDER_INVALID)
        : undefined;
    const lead = params.katalog_item_lead_time_hari;
    const leadTime =
        lead === undefined || lead === null || String(lead).trim() === ''
            ? undefined
            : Math.max(0, Math.floor(Number(lead) || 0));
    const kategori =
        params.katalog_item_kategori !== undefined
            ? String(params.katalog_item_kategori ?? '').trim() || null
            : undefined;
    const itemId =
        params.item_id !== undefined ? String(params.item_id ?? '').trim() || null : undefined;

    return { nama, kodeRaw, uraian, satuan, harga, minOrder, leadTime, kategori, itemId };
}

/** Tambah item draf. */
export async function katalogItemInsert(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const p = parseItemPayload(params, false);

    const row = await knex.transaction(async (trx) => {
        const kode =
            p.kodeRaw && p.kodeRaw !== ''
                ? p.kodeRaw
                : await nextItemKode(trx, tenantId, vendorId);
        if (p.kodeRaw) {
            const dup = await trx('katalog_item')
                .where({ instansi_id: tenantId, vendor_id: vendorId, katalog_item_kode: kode })
                .first();
            if (dup) throw errValidate(KATALOG_MSG.DUPLICATE_KODE);
        }
        const [inserted] = await trx('katalog_item')
            .insert({
                instansi_id: tenantId,
                vendor_id: vendorId,
                item_id: p.itemId ?? null,
                katalog_item_kode: kode,
                katalog_item_nama: p.nama,
                katalog_item_uraian: p.uraian ?? null,
                katalog_item_satuan: p.satuan ?? 'unit',
                katalog_item_harga: p.harga ?? 0,
                katalog_item_min_order: p.minOrder ?? 1,
                katalog_item_lead_time_hari: p.leadTime ?? null,
                katalog_item_kategori: p.kategori ?? null,
                katalog_item_status: 'draft',
                created_by: ctx.userId,
                updated_by: ctx.userId,
            })
            .returning('*');
        const itemId = String((inserted as { katalog_item_id: string }).katalog_item_id);
        await insertItemRiwayat(trx, {
            tenantId,
            itemId,
            dari: null,
            ke: 'draft',
            catatan: 'Item dibuat',
            userId: ctx.userId,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_item',
            id: itemId,
            action: 'insert',
            after: inserted,
            userId: ctx.userId,
        });
        return inserted;
    });

    return { result: row, message: 'Item katalog disimpan sebagai draf.' };
}

/** Ubah item (hanya draft/rejected). */
export async function katalogItemUpdate(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const itemId = requireKatalogText(params.katalog_item_id, KATALOG_MSG.NOT_FOUND);
    const p = parseItemPayload(params, false);

    const row = await knex.transaction(async (trx) => {
        const existing = await trx('katalog_item')
            .where({ katalog_item_id: itemId, instansi_id: tenantId, vendor_id: vendorId })
            .first();
        if (!existing) throw errValidate(KATALOG_MSG.NOT_FOUND);
        const status = String((existing as { katalog_item_status?: unknown }).katalog_item_status ?? '');
        if (!canEditItemStatus(status)) throw errValidate(KATALOG_MSG.STATUS_EDIT);

        const kode =
            p.kodeRaw && p.kodeRaw !== ''
                ? p.kodeRaw
                : String((existing as { katalog_item_kode?: unknown }).katalog_item_kode ?? '');
        if (kode !== String((existing as { katalog_item_kode?: unknown }).katalog_item_kode ?? '')) {
            const dup = await trx('katalog_item')
                .where({ instansi_id: tenantId, vendor_id: vendorId, katalog_item_kode: kode })
                .whereNot({ katalog_item_id: itemId })
                .first();
            if (dup) throw errValidate(KATALOG_MSG.DUPLICATE_KODE);
        }

        const patch: Record<string, unknown> = {
            katalog_item_kode: kode,
            katalog_item_nama: p.nama,
            katalog_item_uraian: p.uraian ?? null,
            katalog_item_satuan: p.satuan ?? 'unit',
            katalog_item_harga: p.harga ?? 0,
            katalog_item_min_order: p.minOrder ?? 1,
            katalog_item_lead_time_hari: p.leadTime ?? null,
            katalog_item_kategori: p.kategori ?? null,
            item_id: p.itemId ?? null,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        };
        // rejected → draft saat diubah lagi
        if (status === 'rejected') {
            patch.katalog_item_status = 'draft';
            patch.katalog_item_review_catatan = null;
        }

        await trx('katalog_item').where({ katalog_item_id: itemId }).update(patch);
        if (status === 'rejected') {
            await insertItemRiwayat(trx, {
                tenantId,
                itemId,
                dari: 'rejected',
                ke: 'draft',
                catatan: 'Diperbaiki setelah ditolak',
                userId: ctx.userId,
            });
        }
        const updated = await trx('katalog_item').where({ katalog_item_id: itemId }).first();
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_item',
            id: itemId,
            action: 'update',
            before: existing,
            after: updated,
            userId: ctx.userId,
        });
        return updated;
    });

    return { result: row, message: 'Item katalog diperbarui.' };
}

/** Ajukan ke review. */
export async function katalogItemSubmit(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const itemId = requireKatalogText(params.katalog_item_id, KATALOG_MSG.NOT_FOUND);

    await knex.transaction(async (trx) => {
        const existing = await trx('katalog_item')
            .where({ katalog_item_id: itemId, instansi_id: tenantId, vendor_id: vendorId })
            .first();
        if (!existing) throw errValidate(KATALOG_MSG.NOT_FOUND);
        const status = String((existing as { katalog_item_status?: unknown }).katalog_item_status ?? '');
        if (!canSubmitItemStatus(status)) throw errValidate(KATALOG_MSG.STATUS_SUBMIT);
        await trx('katalog_item').where({ katalog_item_id: itemId }).update({
            katalog_item_status: 'pending_review',
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
        await insertItemRiwayat(trx, {
            tenantId,
            itemId,
            dari: status,
            ke: 'pending_review',
            catatan: String(params.catatan ?? '').trim() || 'Diajukan ke review',
            userId: ctx.userId,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_item',
            id: itemId,
            action: 'submit',
            before: existing,
            userId: ctx.userId,
        });
    });

    return { result: { ok: true, katalog_item_id: itemId }, message: 'Item diajukan ke review.' };
}

/** Arsipkan item. */
export async function katalogItemArchive(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const itemId = requireKatalogText(params.katalog_item_id, KATALOG_MSG.NOT_FOUND);

    await knex.transaction(async (trx) => {
        const existing = await trx('katalog_item')
            .where({ katalog_item_id: itemId, instansi_id: tenantId, vendor_id: vendorId })
            .first();
        if (!existing) throw errValidate(KATALOG_MSG.NOT_FOUND);
        const status = String((existing as { katalog_item_status?: unknown }).katalog_item_status ?? '');
        if (!canArchiveItemStatus(status)) throw errValidate(KATALOG_MSG.STATUS_ARCHIVE);
        await trx('katalog_item').where({ katalog_item_id: itemId }).update({
            katalog_item_status: 'archived',
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
        await insertItemRiwayat(trx, {
            tenantId,
            itemId,
            dari: status,
            ke: 'archived',
            catatan: String(params.catatan ?? '').trim() || 'Diarsipkan',
            userId: ctx.userId,
        });
    });

    return { result: { ok: true }, message: 'Item diarsipkan.' };
}

/** Antrian review (pending_review) untuk tim pengadaan. */
export async function katalogItemListReview(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const { page, limit, offset } = parsePageLimit(params, 25);
    const { column, direction } = resolveKatalogItemSort(params.sort_field, params.sort_order);
    const statusFilter = String(params.status ?? '').trim() || 'pending_review';

    const base = () => {
        const q = knex('katalog_item as ki')
            .leftJoin('vendor as v', 'v.vendor_id', 'ki.vendor_id')
            .where('ki.instansi_id', tenantId)
            .where('ki.katalog_item_status', statusFilter);
        applyKeywordIlike(q, String(params.keyword ?? ''), [
            'ki.katalog_item_kode',
            'ki.katalog_item_nama',
            'v.vendor_nama',
        ]);
        return q;
    };

    const countRow = await base().clone().count<{ c: string }>({ c: 'ki.katalog_item_id' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base()
        .clone()
        .select(
            'ki.katalog_item_id',
            'ki.katalog_item_kode',
            'ki.katalog_item_nama',
            'ki.katalog_item_harga',
            'ki.katalog_item_satuan',
            'ki.katalog_item_status',
            'ki.katalog_item_kategori',
            'ki.updated_at',
            'ki.vendor_id',
            'v.vendor_nama',
        )
        .orderBy(column, direction)
        .limit(limit)
        .offset(offset);

    return listResponse(rows, total, page, limit);
}

/** Keputusan review: approve | reject | return. */
export async function katalogItemReviewDecide(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
    decision: 'approve' | 'reject' | 'return',
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const itemId = requireKatalogText(params.katalog_item_id, KATALOG_MSG.NOT_FOUND);
    const catatan = String(params.catatan ?? '').trim();
    if ((decision === 'reject' || decision === 'return') && catatan === '') {
        throw errValidate(KATALOG_MSG.REJECT_REASON);
    }
    const nextStatus = decision === 'approve' ? 'published' : decision === 'reject' ? 'rejected' : 'draft';

    await knex.transaction(async (trx) => {
        const existing = await trx('katalog_item')
            .where({ katalog_item_id: itemId, instansi_id: tenantId })
            .first();
        if (!existing) throw errValidate(KATALOG_MSG.NOT_FOUND);
        const status = String((existing as { katalog_item_status?: unknown }).katalog_item_status ?? '');
        if (status !== 'pending_review') throw errValidate(KATALOG_MSG.STATUS_REVIEW);

        const patch: Record<string, unknown> = {
            katalog_item_status: nextStatus,
            katalog_item_review_catatan: catatan || null,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        };
        if (decision === 'approve') {
            patch.katalog_item_published_at = knex.fn.now();
        }
        await trx('katalog_item').where({ katalog_item_id: itemId }).update(patch);
        await insertItemRiwayat(trx, {
            tenantId,
            itemId,
            dari: status,
            ke: nextStatus,
            catatan: catatan || (decision === 'approve' ? 'Disetujui' : 'Dikembalikan'),
            userId: ctx.userId,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_item',
            id: itemId,
            action: decision,
            before: existing,
            userId: ctx.userId,
        });
    });

    const messages = {
        approve: 'Item dipublikasikan ke marketplace.',
        reject: 'Item ditolak.',
        return: 'Item dikembalikan ke draf.',
    };
    return { result: { ok: true }, message: messages[decision] };
}

/** Browse marketplace: hanya published. */
export async function katalogItemBrowse(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor_instansi');
    const { page, limit, offset } = parsePageLimit(params, 24);
    const { column, direction } = resolveKatalogItemSort(params.sort_field, params.sort_order);

    const base = () => {
        const q = knex('katalog_item as ki')
            .leftJoin('vendor as v', 'v.vendor_id', 'ki.vendor_id')
            .where('ki.instansi_id', tenantId)
            .where('ki.katalog_item_status', 'published')
            .where('v.vendor_status', 'active');
        const kategori = String(params.kategori ?? '').trim();
        if (kategori) void q.andWhere('ki.katalog_item_kategori', kategori);
        const vendorId = String(params.vendor_id ?? '').trim();
        if (vendorId) void q.andWhere('ki.vendor_id', vendorId);
        applyKeywordIlike(q, String(params.keyword ?? ''), [
            'ki.katalog_item_kode',
            'ki.katalog_item_nama',
            'ki.katalog_item_uraian',
            'v.vendor_nama',
        ]);
        return q;
    };

    const countRow = await base().clone().count<{ c: string }>({ c: 'ki.katalog_item_id' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base()
        .clone()
        .select(
            'ki.katalog_item_id',
            'ki.katalog_item_kode',
            'ki.katalog_item_nama',
            'ki.katalog_item_uraian',
            'ki.katalog_item_satuan',
            'ki.katalog_item_harga',
            'ki.katalog_item_kategori',
            'ki.katalog_item_min_order',
            'ki.katalog_item_lead_time_hari',
            'ki.vendor_id',
            'v.vendor_nama',
        )
        .orderBy(column, direction)
        .limit(limit)
        .offset(offset);

    return listResponse(rows, total, page, limit);
}

/** Beli langsung: buat kontrak aktif dari item published. */
export async function katalogKontrakBeliLangsung(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor_instansi');
    const itemId = requireKatalogText(params.katalog_item_id, KATALOG_MSG.NOT_FOUND);
    const qty = requirePositiveNumber(params.qty ?? 1, KATALOG_MSG.QTY_INVALID);

    const kontrak = await knex.transaction(async (trx) => {
        const item = await trx('katalog_item as ki')
            .leftJoin('vendor as v', 'v.vendor_id', 'ki.vendor_id')
            .where('ki.katalog_item_id', itemId)
            .where('ki.instansi_id', tenantId)
            .where('ki.katalog_item_status', 'published')
            .select('ki.*', 'v.vendor_status', 'v.vendor_nama')
            .first();
        if (!item) throw errValidate(KATALOG_MSG.NOT_PUBLISHED);
        if (String((item as { vendor_status?: unknown }).vendor_status) !== 'active') {
            throw errValidate(KATALOG_MSG.VENDOR_NOT_ACTIVE);
        }
        const harga = Number((item as { katalog_item_harga?: unknown }).katalog_item_harga ?? 0);
        const minOrder = Number((item as { katalog_item_min_order?: unknown }).katalog_item_min_order ?? 1);
        if (qty < minOrder) {
            throw errValidate(`Jumlah minimal pesanan adalah ${minOrder}.`);
        }
        const nilai = harga * qty;
        const kode = await nextKontrakKode(trx, tenantId);
        const nama = String((item as { katalog_item_nama?: unknown }).katalog_item_nama ?? 'Item katalog');
        const vendorId = String((item as { vendor_id?: unknown }).vendor_id ?? '');
        const [hdr] = await trx('katalog_kontrak')
            .insert({
                instansi_id: tenantId,
                katalog_kontrak_kode: kode,
                katalog_kontrak_judul: `Beli langsung — ${nama}`,
                katalog_kontrak_status: 'aktif',
                katalog_kontrak_sumber: 'langsung',
                vendor_id: vendorId,
                katalog_kontrak_nilai: nilai,
                katalog_kontrak_mulai: trx.raw('CURRENT_DATE'),
                created_by: ctx.userId,
                updated_by: ctx.userId,
            })
            .returning('*');
        const kontrakId = String((hdr as { katalog_kontrak_id: string }).katalog_kontrak_id);
        await trx('katalog_kontrak_item').insert({
            instansi_id: tenantId,
            katalog_kontrak_id: kontrakId,
            katalog_item_id: itemId,
            katalog_kontrak_item_nama: nama,
            katalog_kontrak_item_qty: qty,
            katalog_kontrak_item_satuan: (item as { katalog_item_satuan?: unknown }).katalog_item_satuan ?? null,
            katalog_kontrak_item_harga: harga,
            katalog_kontrak_item_urut: 1,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_kontrak',
            id: kontrakId,
            action: 'beli_langsung',
            after: hdr,
            userId: ctx.userId,
        });
        return hdr;
    });

    return {
        result: kontrak,
        message: 'Pembelian langsung berhasil. Kontrak katalog dibuat.',
    };
}

/** Generate kode RFQ penawaran katalog. */
async function nextPenawaranKode(trx: Knex.Transaction, tenantId: string): Promise<string> {
    const year = new Date().getFullYear();
    const hash = Math.abs(
        Array.from(`${tenantId}:rfq:${year}`).reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0),
    );
    await trx.raw('SELECT pg_advisory_xact_lock(?)', [hash || year]);
    const row = await trx('katalog_penawaran')
        .where({ instansi_id: tenantId })
        .whereRaw(`katalog_penawaran_kode LIKE ?`, [`RFQ-${year}-%`])
        .orderBy('katalog_penawaran_kode', 'desc')
        .first();
    let seq = 1;
    if (row) {
        const kode = String((row as { katalog_penawaran_kode?: unknown }).katalog_penawaran_kode ?? '');
        const m = kode.match(/RFQ-\d{4}-(\d+)$/);
        if (m) seq = Number(m[1]) + 1;
    }
    return formatKatalogPenawaranKode(year, seq);
}

/** Catat riwayat status penawaran. */
async function insertPenawaranRiwayat(
    knex: Knex,
    args: {
        tenantId: string;
        penawaranId: string;
        dari: string | null;
        ke: string;
        catatan: string | null;
        userId: string;
    },
): Promise<void> {
    await knex('katalog_penawaran_riwayat').insert({
        instansi_id: args.tenantId,
        katalog_penawaran_id: args.penawaranId,
        katalog_penawaran_riwayat_dari: args.dari,
        katalog_penawaran_riwayat_ke: args.ke,
        katalog_penawaran_riwayat_catatan: args.catatan,
        created_by: args.userId,
    });
}

/** Daftar penawaran sisi pembeli (tenant). */
export async function katalogPenawaranListBuyer(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const { page, limit, offset } = parsePageLimit(params, 25);
    const { column, direction } = resolveKatalogPenawaranSort(params.sort_field, params.sort_order);

    const base = () => {
        const q = knex('katalog_penawaran as kp').where('kp.instansi_id', tenantId);
        const status = String(params.status ?? params.katalog_penawaran_status ?? '').trim();
        if (status) void q.andWhere('kp.katalog_penawaran_status', status);
        applyKeywordIlike(q, String(params.keyword ?? ''), [
            'kp.katalog_penawaran_kode',
            'kp.katalog_penawaran_judul',
            'kp.katalog_penawaran_catatan',
        ]);
        return q;
    };

    const countRow = await base().clone().count<{ c: string }>({ c: '*' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base()
        .clone()
        .select(
            'kp.katalog_penawaran_id',
            'kp.katalog_penawaran_kode',
            'kp.katalog_penawaran_judul',
            'kp.katalog_penawaran_status',
            'kp.katalog_penawaran_tanggal_butuh',
            'kp.created_by',
            'kp.created_at',
            'kp.updated_at',
        )
        .select(
            knex.raw(
                `(SELECT COUNT(*)::int FROM katalog_penawaran_vendor pv
                  WHERE pv.katalog_penawaran_id = kp.katalog_penawaran_id) AS vendor_count`,
            ),
        )
        .orderBy(column, direction)
        .limit(limit)
        .offset(offset);

    const statusRows = (await knex('katalog_penawaran as kp')
        .where({ 'kp.instansi_id': tenantId })
        .select('kp.katalog_penawaran_status')
        .count({ c: '*' })
        .groupBy('kp.katalog_penawaran_status')) as Array<{ katalog_penawaran_status: string; c: string }>;
    const status_counts: Record<string, number> = {};
    for (const r of statusRows) {
        status_counts[String(r.katalog_penawaran_status)] = Number(r.c ?? 0);
    }

    return {
        ...listResponse(rows, total, page, limit),
        summary: { status_counts },
    };
}

/** Inbox penawaran milik vendor login. */
export async function katalogPenawaranListVendor(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const { page, limit, offset } = parsePageLimit(params, 25);
    const { column, direction } = resolveKatalogPenawaranSort(params.sort_field, params.sort_order);

    const base = () => {
        const q = knex('katalog_penawaran_vendor as pv')
            .innerJoin('katalog_penawaran as kp', 'kp.katalog_penawaran_id', 'pv.katalog_penawaran_id')
            .where('pv.instansi_id', tenantId)
            .where('pv.vendor_id', vendorId);
        const status = String(params.status ?? params.katalog_penawaran_vendor_status ?? '').trim();
        if (status) void q.andWhere('pv.katalog_penawaran_vendor_status', status);
        const hdrStatus = String(params.header_status ?? params.katalog_penawaran_status ?? '').trim();
        if (hdrStatus) void q.andWhere('kp.katalog_penawaran_status', hdrStatus);
        applyKeywordIlike(q, String(params.keyword ?? ''), [
            'kp.katalog_penawaran_kode',
            'kp.katalog_penawaran_judul',
        ]);
        return q;
    };

    const countRow = await base().clone().count<{ c: string }>({ c: '*' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base()
        .clone()
        .select(
            'kp.katalog_penawaran_id',
            'kp.katalog_penawaran_kode',
            'kp.katalog_penawaran_judul',
            'kp.katalog_penawaran_status',
            'kp.katalog_penawaran_tanggal_butuh',
            'pv.katalog_penawaran_vendor_id',
            'pv.katalog_penawaran_vendor_status',
            'pv.katalog_penawaran_vendor_total',
            'pv.updated_at',
            'kp.created_at',
        )
        .orderBy(column, direction)
        .limit(limit)
        .offset(offset);

    return listResponse(rows, total, page, limit);
}

/** Detail penawaran; vendorOnly membatasi ke undangan sendiri. */
export async function katalogPenawaranGet(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
    opts: { vendorOnly?: boolean } = {},
): Promise<unknown> {
    const prefer = opts.vendorOnly ? 'vendor' : 'actor';
    const tenantId = await assertKatalogEnabled(knex, ctx, params, prefer);
    const penawaranId = requireKatalogText(params.katalog_penawaran_id, KATALOG_MSG.PENAWARAN_NOT_FOUND);

    let ownVendorId: string | null = null;
    if (opts.vendorOnly) {
        const { vendorId } = await requireActiveVendor(knex, ctx);
        ownVendorId = vendorId;
    }

    const hdr = await knex('katalog_penawaran as kp')
        .where('kp.katalog_penawaran_id', penawaranId)
        .where('kp.instansi_id', tenantId)
        .first();
    if (!hdr) throw errValidate(KATALOG_MSG.PENAWARAN_NOT_FOUND);

    const items = await knex('katalog_penawaran_item')
        .where({ katalog_penawaran_id: penawaranId, instansi_id: tenantId })
        .orderBy('katalog_penawaran_item_urut', 'asc');

    let vendorsQ = knex('katalog_penawaran_vendor as pv')
        .leftJoin('vendor as v', 'v.vendor_id', 'pv.vendor_id')
        .where('pv.katalog_penawaran_id', penawaranId)
        .where('pv.instansi_id', tenantId)
        .select(
            'pv.katalog_penawaran_vendor_id',
            'pv.vendor_id',
            'pv.katalog_penawaran_vendor_status',
            'pv.katalog_penawaran_vendor_total',
            'pv.katalog_penawaran_vendor_catatan',
            'pv.updated_at',
            'v.vendor_nama',
        );
    if (ownVendorId) {
        vendorsQ = vendorsQ.andWhere('pv.vendor_id', ownVendorId);
    }
    const vendors = await vendorsQ.orderBy('v.vendor_nama', 'asc');

    const vendorIds = vendors.map((v) => String((v as { katalog_penawaran_vendor_id: string }).katalog_penawaran_vendor_id));
    let vendorItems: unknown[] = [];
    if (vendorIds.length) {
        vendorItems = await knex('katalog_penawaran_vendor_item')
            .whereIn('katalog_penawaran_vendor_id', vendorIds)
            .where({ instansi_id: tenantId });
    }

    const riwayat = await knex('katalog_penawaran_riwayat')
        .where({ katalog_penawaran_id: penawaranId, instansi_id: tenantId })
        .orderBy('created_at', 'desc')
        .limit(50);

    return {
        ...hdr,
        items,
        vendors,
        vendor_items: vendorItems,
        riwayat,
        can_respond:
            opts.vendorOnly && vendors[0]
                ? canVendorRespondPenawaran(
                    String((hdr as { katalog_penawaran_status?: unknown }).katalog_penawaran_status),
                    String((vendors[0] as { katalog_penawaran_vendor_status?: unknown }).katalog_penawaran_vendor_status),
                )
                : false,
        can_decide: !opts.vendorOnly && canBuyerDecidePenawaran(String((hdr as { katalog_penawaran_status?: unknown }).katalog_penawaran_status)),
        can_cancel: !opts.vendorOnly && canCancelPenawaran(String((hdr as { katalog_penawaran_status?: unknown }).katalog_penawaran_status)),
    };
}

/** Buat RFQ dari item marketplace (atau spek bebas) + undang vendor. */
export async function katalogPenawaranCreate(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor_instansi');
    const judul = requireKatalogText(params.katalog_penawaran_judul ?? params.judul, KATALOG_MSG.PENAWARAN_JUDUL_REQUIRED);
    const catatan = params.katalog_penawaran_catatan !== undefined
        ? String(params.katalog_penawaran_catatan ?? '').trim() || null
        : String(params.catatan ?? '').trim() || null;
    const tanggalButuh = params.katalog_penawaran_tanggal_butuh
        ? String(params.katalog_penawaran_tanggal_butuh).slice(0, 10)
        : null;

    /** Baris kebutuhan: dari katalog_item_id atau spek manual. */
    type ItemIn = { katalog_item_id?: string; nama: string; qty: number; satuan: string | null; catatan: string | null };
    const itemsIn: ItemIn[] = [];

    const katalogItemId = String(params.katalog_item_id ?? '').trim();
    if (katalogItemId) {
        const item = await knex('katalog_item as ki')
            .leftJoin('vendor as v', 'v.vendor_id', 'ki.vendor_id')
            .where('ki.katalog_item_id', katalogItemId)
            .where('ki.instansi_id', tenantId)
            .where('ki.katalog_item_status', 'published')
            .select('ki.*', 'v.vendor_status')
            .first();
        if (!item) throw errValidate(KATALOG_MSG.NOT_PUBLISHED);
        if (String((item as { vendor_status?: unknown }).vendor_status) !== 'active') {
            throw errValidate(KATALOG_MSG.VENDOR_NOT_ACTIVE);
        }
        const qty = requirePositiveNumber(params.qty ?? 1, KATALOG_MSG.QTY_INVALID);
        const minOrder = Number((item as { katalog_item_min_order?: unknown }).katalog_item_min_order ?? 1);
        if (qty < minOrder) throw errValidate(`Jumlah minimal pesanan adalah ${minOrder}.`);
        itemsIn.push({
            katalog_item_id: katalogItemId,
            nama: String((item as { katalog_item_nama?: unknown }).katalog_item_nama ?? 'Item'),
            qty,
            satuan: String((item as { katalog_item_satuan?: unknown }).katalog_item_satuan ?? '') || null,
            catatan: null,
        });
        if (!Array.isArray(params.vendor_ids) || !(params.vendor_ids as unknown[]).length) {
            params.vendor_ids = [String((item as { vendor_id?: unknown }).vendor_id)];
        }
    }

    if (Array.isArray(params.items)) {
        for (const raw of params.items as Record<string, unknown>[]) {
            const nama = String(raw.nama ?? raw.katalog_penawaran_item_nama ?? '').trim();
            if (!nama) continue;
            itemsIn.push({
                katalog_item_id: String(raw.katalog_item_id ?? '').trim() || undefined,
                nama,
                qty: requirePositiveNumber(raw.qty ?? raw.katalog_penawaran_item_qty ?? 1, KATALOG_MSG.QTY_INVALID),
                satuan: String(raw.satuan ?? raw.katalog_penawaran_item_satuan ?? '').trim() || null,
                catatan: String(raw.catatan ?? '').trim() || null,
            });
        }
    }

    if (!itemsIn.length) throw errValidate(KATALOG_MSG.PENAWARAN_ITEM_REQUIRED);

    const vendorIds = [
        ...new Set(
            (Array.isArray(params.vendor_ids) ? (params.vendor_ids as unknown[]) : [])
                .map((v) => String(v ?? '').trim())
                .filter(Boolean),
        ),
    ];
    if (!vendorIds.length) throw errValidate(KATALOG_MSG.PENAWARAN_VENDOR_REQUIRED);

    const activeVendors = await knex('vendor')
        .where({ instansi_id: tenantId, vendor_status: 'active' })
        .whereIn('vendor_id', vendorIds)
        .select('vendor_id');
    if (activeVendors.length !== vendorIds.length) {
        throw errValidate(KATALOG_MSG.VENDOR_NOT_ACTIVE);
    }

    const created = await knex.transaction(async (trx) => {
        const kode = await nextPenawaranKode(trx, tenantId);
        const [hdr] = await trx('katalog_penawaran')
            .insert({
                instansi_id: tenantId,
                katalog_penawaran_kode: kode,
                katalog_penawaran_judul: judul,
                katalog_penawaran_status: 'dibuka',
                katalog_penawaran_tanggal_butuh: tanggalButuh,
                katalog_penawaran_catatan: catatan,
                created_by: ctx.userId,
                updated_by: ctx.userId,
            })
            .returning('*');
        const penawaranId = String((hdr as { katalog_penawaran_id: string }).katalog_penawaran_id);

        let urut = 1;
        for (const it of itemsIn) {
            await trx('katalog_penawaran_item').insert({
                instansi_id: tenantId,
                katalog_penawaran_id: penawaranId,
                katalog_item_id: it.katalog_item_id ?? null,
                katalog_penawaran_item_nama: it.nama,
                katalog_penawaran_item_qty: it.qty,
                katalog_penawaran_item_satuan: it.satuan,
                katalog_penawaran_item_catatan: it.catatan,
                katalog_penawaran_item_urut: urut++,
            });
        }

        for (const vid of vendorIds) {
            await trx('katalog_penawaran_vendor').insert({
                instansi_id: tenantId,
                katalog_penawaran_id: penawaranId,
                vendor_id: vid,
                katalog_penawaran_vendor_status: 'diundang',
            });
        }

        await insertPenawaranRiwayat(trx, {
            tenantId,
            penawaranId,
            dari: null,
            ke: 'dibuka',
            catatan: 'Permintaan penawaran dibuka',
            userId: ctx.userId,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_penawaran',
            id: penawaranId,
            action: 'create',
            after: hdr,
            userId: ctx.userId,
        });
        return hdr;
    });

    return {
        result: created,
        message: 'Permintaan penawaran dibuat dan dikirim ke penyedia.',
    };
}

/** Vendor menjawab harga (atau menolak). */
export async function katalogPenawaranVendorRespond(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
    mode: 'tawar' | 'tolak' = 'tawar',
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const penawaranId = requireKatalogText(params.katalog_penawaran_id, KATALOG_MSG.PENAWARAN_NOT_FOUND);
    const catatan = String(params.catatan ?? params.katalog_penawaran_vendor_catatan ?? '').trim() || null;

    await knex.transaction(async (trx) => {
        const hdr = await trx('katalog_penawaran')
            .where({ katalog_penawaran_id: penawaranId, instansi_id: tenantId })
            .forUpdate()
            .first();
        if (!hdr) throw errValidate(KATALOG_MSG.PENAWARAN_NOT_FOUND);

        const pv = await trx('katalog_penawaran_vendor')
            .where({
                katalog_penawaran_id: penawaranId,
                vendor_id: vendorId,
                instansi_id: tenantId,
            })
            .forUpdate()
            .first();
        if (!pv) throw errValidate(KATALOG_MSG.PENAWARAN_VENDOR_ROW);

        const headerStatus = String((hdr as { katalog_penawaran_status?: unknown }).katalog_penawaran_status);
        const vendorStatus = String((pv as { katalog_penawaran_vendor_status?: unknown }).katalog_penawaran_vendor_status);
        if (!canVendorRespondPenawaran(headerStatus, vendorStatus)) {
            throw errValidate(KATALOG_MSG.PENAWARAN_STATUS_RESPOND);
        }

        const pvId = String((pv as { katalog_penawaran_vendor_id: string }).katalog_penawaran_vendor_id);

        if (mode === 'tolak') {
            await trx('katalog_penawaran_vendor')
                .where({ katalog_penawaran_vendor_id: pvId })
                .update({
                    katalog_penawaran_vendor_status: 'ditolak_vendor',
                    katalog_penawaran_vendor_catatan: catatan,
                    katalog_penawaran_vendor_total: null,
                    updated_at: trx.fn.now(),
                });
            await trx('katalog_penawaran_vendor_item').where({ katalog_penawaran_vendor_id: pvId }).del();
        } else {
            const lines = Array.isArray(params.items) ? (params.items as Record<string, unknown>[]) : [];
            const needItems = await trx('katalog_penawaran_item')
                .where({ katalog_penawaran_id: penawaranId, instansi_id: tenantId })
                .select('katalog_penawaran_item_id', 'katalog_penawaran_item_qty');
            if (!needItems.length) throw errValidate(KATALOG_MSG.PENAWARAN_ITEM_REQUIRED);

            const byId = new Map(
                lines.map((l) => [String(l.katalog_penawaran_item_id ?? '').trim(), l]),
            );
            let total = 0;
            await trx('katalog_penawaran_vendor_item').where({ katalog_penawaran_vendor_id: pvId }).del();
            for (const need of needItems) {
                const itemId = String((need as { katalog_penawaran_item_id: string }).katalog_penawaran_item_id);
                const line = byId.get(itemId);
                if (!line) throw errValidate(KATALOG_MSG.PENAWARAN_HARGA_REQUIRED);
                const harga = requireNonNegNumber(
                    line.harga ?? line.katalog_penawaran_vendor_item_harga,
                    KATALOG_MSG.PENAWARAN_HARGA_REQUIRED,
                );
                const qty = requirePositiveNumber(
                    line.qty ?? line.katalog_penawaran_vendor_item_qty ?? (need as { katalog_penawaran_item_qty?: unknown }).katalog_penawaran_item_qty ?? 1,
                    KATALOG_MSG.QTY_INVALID,
                );
                total += harga * qty;
                await trx('katalog_penawaran_vendor_item').insert({
                    instansi_id: tenantId,
                    katalog_penawaran_vendor_id: pvId,
                    katalog_penawaran_item_id: itemId,
                    katalog_penawaran_vendor_item_harga: harga,
                    katalog_penawaran_vendor_item_qty: qty,
                    katalog_penawaran_vendor_item_catatan: String(line.catatan ?? '').trim() || null,
                });
            }
            await trx('katalog_penawaran_vendor')
                .where({ katalog_penawaran_vendor_id: pvId })
                .update({
                    katalog_penawaran_vendor_status: 'ditawarkan',
                    katalog_penawaran_vendor_total: total,
                    katalog_penawaran_vendor_catatan: catatan,
                    updated_at: trx.fn.now(),
                });
        }

        if (headerStatus === 'dibuka') {
            await trx('katalog_penawaran')
                .where({ katalog_penawaran_id: penawaranId })
                .update({
                    katalog_penawaran_status: 'evaluasi',
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            await insertPenawaranRiwayat(trx, {
                tenantId,
                penawaranId,
                dari: 'dibuka',
                ke: 'evaluasi',
                catatan: mode === 'tolak' ? 'Penyedia menolak undangan' : 'Ada jawaban penyedia',
                userId: ctx.userId,
            });
        }

        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_penawaran',
            id: penawaranId,
            action: mode === 'tolak' ? 'vendor_tolak' : 'vendor_tawar',
            userId: ctx.userId,
        });
    });

    return {
        result: { ok: true },
        message: mode === 'tolak' ? 'Undangan penawaran ditolak.' : 'Penawaran harga terkirim.',
    };
}

/** Pembeli menerima / menolak / minta revisi satu vendor. */
export async function katalogPenawaranBuyerDecide(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const penawaranId = requireKatalogText(params.katalog_penawaran_id, KATALOG_MSG.PENAWARAN_NOT_FOUND);
    const pvId = requireKatalogText(params.katalog_penawaran_vendor_id, KATALOG_MSG.PENAWARAN_VENDOR_ROW);
    const decision = String(params.decision ?? '').trim() as 'terima' | 'tolak' | 'revisi';
    if (decision !== 'terima' && decision !== 'tolak' && decision !== 'revisi') {
        throw errValidate(KATALOG_MSG.REQUIRED);
    }
    const catatan = String(params.catatan ?? '').trim() || null;
    if (decision === 'revisi' && !catatan) {
        throw errValidate(KATALOG_MSG.REJECT_REASON);
    }

    const result = await knex.transaction(async (trx) => {
        const hdr = await trx('katalog_penawaran')
            .where({ katalog_penawaran_id: penawaranId, instansi_id: tenantId })
            .forUpdate()
            .first();
        if (!hdr) throw errValidate(KATALOG_MSG.PENAWARAN_NOT_FOUND);
        const headerStatus = String((hdr as { katalog_penawaran_status?: unknown }).katalog_penawaran_status);
        if (!canBuyerDecidePenawaran(headerStatus)) {
            throw errValidate(KATALOG_MSG.PENAWARAN_STATUS_DECIDE);
        }

        const pv = await trx('katalog_penawaran_vendor')
            .where({
                katalog_penawaran_vendor_id: pvId,
                katalog_penawaran_id: penawaranId,
                instansi_id: tenantId,
            })
            .forUpdate()
            .first();
        if (!pv) throw errValidate(KATALOG_MSG.PENAWARAN_VENDOR_ROW);

        if (decision === 'revisi') {
            await trx('katalog_penawaran_vendor')
                .where({ katalog_penawaran_vendor_id: pvId })
                .update({
                    katalog_penawaran_vendor_status: 'revisi',
                    katalog_penawaran_vendor_catatan: catatan,
                    updated_at: trx.fn.now(),
                });
            await writeAudit(trx, {
                tenantId,
                entity: 'katalog_penawaran',
                id: penawaranId,
                action: 'minta_revisi',
                userId: ctx.userId,
            });
            return { kontrak: null };
        }

        if (decision === 'tolak') {
            await trx('katalog_penawaran_vendor')
                .where({ katalog_penawaran_vendor_id: pvId })
                .update({
                    katalog_penawaran_vendor_status: 'tidak_terpilih',
                    katalog_penawaran_vendor_catatan: catatan,
                    updated_at: trx.fn.now(),
                });
            await writeAudit(trx, {
                tenantId,
                entity: 'katalog_penawaran',
                id: penawaranId,
                action: 'tolak_vendor',
                userId: ctx.userId,
            });
            return { kontrak: null };
        }

        // terima → kontrak + selesai
        const vs = String((pv as { katalog_penawaran_vendor_status?: unknown }).katalog_penawaran_vendor_status);
        if (vs !== 'ditawarkan') {
            throw errValidate('Penyedia belum mengirim penawaran harga.');
        }

        await trx('katalog_penawaran_vendor')
            .where({ katalog_penawaran_vendor_id: pvId })
            .update({
                katalog_penawaran_vendor_status: 'terpilih',
                updated_at: trx.fn.now(),
            });
        await trx('katalog_penawaran_vendor')
            .where({ katalog_penawaran_id: penawaranId, instansi_id: tenantId })
            .whereNot({ katalog_penawaran_vendor_id: pvId })
            .whereIn('katalog_penawaran_vendor_status', ['diundang', 'ditawarkan', 'revisi'])
            .update({
                katalog_penawaran_vendor_status: 'tidak_terpilih',
                updated_at: trx.fn.now(),
            });

        const vendorItems = await trx('katalog_penawaran_vendor_item as vi')
            .innerJoin('katalog_penawaran_item as pi', 'pi.katalog_penawaran_item_id', 'vi.katalog_penawaran_item_id')
            .where('vi.katalog_penawaran_vendor_id', pvId)
            .select(
                'vi.*',
                'pi.katalog_item_id',
                'pi.katalog_penawaran_item_nama',
                'pi.katalog_penawaran_item_satuan',
            );

        const nilai = Number((pv as { katalog_penawaran_vendor_total?: unknown }).katalog_penawaran_vendor_total ?? 0);
        const kode = await nextKontrakKode(trx, tenantId);
        const judul = String((hdr as { katalog_penawaran_judul?: unknown }).katalog_penawaran_judul ?? 'Kontrak katalog');
        const [kontrak] = await trx('katalog_kontrak')
            .insert({
                instansi_id: tenantId,
                katalog_kontrak_kode: kode,
                katalog_kontrak_judul: judul,
                katalog_kontrak_status: 'aktif',
                katalog_kontrak_sumber: 'penawaran',
                katalog_penawaran_id: penawaranId,
                vendor_id: String((pv as { vendor_id: string }).vendor_id),
                katalog_kontrak_nilai: nilai,
                katalog_kontrak_mulai: trx.raw('CURRENT_DATE'),
                created_by: ctx.userId,
                updated_by: ctx.userId,
            })
            .returning('*');
        const kontrakId = String((kontrak as { katalog_kontrak_id: string }).katalog_kontrak_id);
        let urut = 1;
        for (const vi of vendorItems) {
            await trx('katalog_kontrak_item').insert({
                instansi_id: tenantId,
                katalog_kontrak_id: kontrakId,
                katalog_item_id: (vi as { katalog_item_id?: unknown }).katalog_item_id ?? null,
                katalog_kontrak_item_nama: (vi as { katalog_penawaran_item_nama?: unknown }).katalog_penawaran_item_nama,
                katalog_kontrak_item_qty: (vi as { katalog_penawaran_vendor_item_qty?: unknown }).katalog_penawaran_vendor_item_qty,
                katalog_kontrak_item_satuan: (vi as { katalog_penawaran_item_satuan?: unknown }).katalog_penawaran_item_satuan ?? null,
                katalog_kontrak_item_harga: (vi as { katalog_penawaran_vendor_item_harga?: unknown }).katalog_penawaran_vendor_item_harga,
                katalog_kontrak_item_urut: urut++,
            });
        }

        await trx('katalog_penawaran')
            .where({ katalog_penawaran_id: penawaranId })
            .update({
                katalog_penawaran_status: 'selesai',
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        await insertPenawaranRiwayat(trx, {
            tenantId,
            penawaranId,
            dari: headerStatus,
            ke: 'selesai',
            catatan: catatan || 'Penyedia terpilih; kontrak katalog dibuat',
            userId: ctx.userId,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_penawaran',
            id: penawaranId,
            action: 'terima',
            after: { kontrak_id: kontrakId },
            userId: ctx.userId,
        });
        return { kontrak };
    });

    return {
        result: { ok: true, kontrak: result.kontrak },
        message:
            decision === 'terima'
                ? 'Penyedia diterima. Kontrak katalog dibuat.'
                : decision === 'revisi'
                  ? 'Permintaan revisi dikirim ke penyedia.'
                  : 'Penawaran penyedia ditolak.',
    };
}

/** Batalkan penawaran (pembeli). */
export async function katalogPenawaranCancel(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const penawaranId = requireKatalogText(params.katalog_penawaran_id, KATALOG_MSG.PENAWARAN_NOT_FOUND);
    const catatan = String(params.catatan ?? '').trim() || null;

    await knex.transaction(async (trx) => {
        const hdr = await trx('katalog_penawaran')
            .where({ katalog_penawaran_id: penawaranId, instansi_id: tenantId })
            .forUpdate()
            .first();
        if (!hdr) throw errValidate(KATALOG_MSG.PENAWARAN_NOT_FOUND);
        const dari = String((hdr as { katalog_penawaran_status?: unknown }).katalog_penawaran_status);
        if (!canCancelPenawaran(dari)) throw errValidate(KATALOG_MSG.PENAWARAN_STATUS_CANCEL);

        await trx('katalog_penawaran')
            .where({ katalog_penawaran_id: penawaranId })
            .update({
                katalog_penawaran_status: 'batal',
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        await insertPenawaranRiwayat(trx, {
            tenantId,
            penawaranId,
            dari,
            ke: 'batal',
            catatan: catatan || 'Dibatalkan pembeli',
            userId: ctx.userId,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_penawaran',
            id: penawaranId,
            action: 'cancel',
            userId: ctx.userId,
        });
    });

    return { result: { ok: true }, message: 'Permintaan penawaran dibatalkan.' };
}

/** Daftar kontrak katalog sisi pembeli (tenant). */
export async function katalogKontrakListBuyer(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const { page, limit, offset } = parsePageLimit(params, 25);
    const { column, direction } = resolveKatalogKontrakSort(params.sort_field, params.sort_order);

    const base = () => {
        const q = knex('katalog_kontrak as kk')
            .leftJoin('vendor as v', 'v.vendor_id', 'kk.vendor_id')
            .where('kk.instansi_id', tenantId);
        const status = String(params.status ?? params.katalog_kontrak_status ?? '').trim();
        if (status) void q.andWhere('kk.katalog_kontrak_status', status);
        const sumber = String(params.sumber ?? params.katalog_kontrak_sumber ?? '').trim();
        if (sumber) void q.andWhere('kk.katalog_kontrak_sumber', sumber);
        applyKeywordIlike(q, String(params.keyword ?? ''), [
            'kk.katalog_kontrak_kode',
            'kk.katalog_kontrak_judul',
            'v.vendor_nama',
        ]);
        return q;
    };

    const countRow = await base().clone().count<{ c: string }>({ c: '*' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base()
        .clone()
        .select(
            'kk.katalog_kontrak_id',
            'kk.katalog_kontrak_kode',
            'kk.katalog_kontrak_judul',
            'kk.katalog_kontrak_status',
            'kk.katalog_kontrak_sumber',
            'kk.katalog_kontrak_nilai',
            'kk.katalog_kontrak_mulai',
            'kk.katalog_kontrak_akhir',
            'kk.vendor_id',
            'kk.created_at',
            'kk.updated_at',
            'v.vendor_nama',
        )
        .orderBy(column, direction)
        .limit(limit)
        .offset(offset);

    const statusRows = (await knex('katalog_kontrak as kk')
        .where({ 'kk.instansi_id': tenantId })
        .select('kk.katalog_kontrak_status')
        .count({ c: '*' })
        .groupBy('kk.katalog_kontrak_status')) as Array<{ katalog_kontrak_status: string; c: string }>;
    const status_counts: Record<string, number> = {};
    for (const r of statusRows) {
        status_counts[String(r.katalog_kontrak_status)] = Number(r.c ?? 0);
    }

    return {
        ...listResponse(rows, total, page, limit),
        summary: { status_counts },
    };
}

/** Daftar kontrak milik vendor login. */
export async function katalogKontrakListVendor(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    await assertKatalogEnabled(knex, ctx, params, 'vendor');
    const { vendorId, tenantId } = await requireActiveVendor(knex, ctx);
    const { page, limit, offset } = parsePageLimit(params, 25);
    const { column, direction } = resolveKatalogKontrakSort(params.sort_field, params.sort_order);

    const base = () => {
        const q = knex('katalog_kontrak as kk')
            .where('kk.instansi_id', tenantId)
            .where('kk.vendor_id', vendorId);
        const status = String(params.status ?? params.katalog_kontrak_status ?? '').trim();
        if (status) void q.andWhere('kk.katalog_kontrak_status', status);
        applyKeywordIlike(q, String(params.keyword ?? ''), [
            'kk.katalog_kontrak_kode',
            'kk.katalog_kontrak_judul',
        ]);
        return q;
    };

    const countRow = await base().clone().count<{ c: string }>({ c: '*' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base()
        .clone()
        .select(
            'kk.katalog_kontrak_id',
            'kk.katalog_kontrak_kode',
            'kk.katalog_kontrak_judul',
            'kk.katalog_kontrak_status',
            'kk.katalog_kontrak_sumber',
            'kk.katalog_kontrak_nilai',
            'kk.katalog_kontrak_mulai',
            'kk.katalog_kontrak_akhir',
            'kk.created_at',
            'kk.updated_at',
        )
        .orderBy(column, direction)
        .limit(limit)
        .offset(offset);

    return listResponse(rows, total, page, limit);
}

/** Detail kontrak; vendorOnly membatasi ke vendor login. */
export async function katalogKontrakGet(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
    opts: { vendorOnly?: boolean } = {},
): Promise<unknown> {
    const prefer = opts.vendorOnly ? 'vendor' : 'actor';
    const tenantId = await assertKatalogEnabled(knex, ctx, params, prefer);
    const kontrakId = requireKatalogText(params.katalog_kontrak_id, KATALOG_MSG.KONTRAK_NOT_FOUND);

    let q = knex('katalog_kontrak as kk')
        .leftJoin('vendor as v', 'v.vendor_id', 'kk.vendor_id')
        .leftJoin('katalog_penawaran as kp', 'kp.katalog_penawaran_id', 'kk.katalog_penawaran_id')
        .where('kk.katalog_kontrak_id', kontrakId)
        .where('kk.instansi_id', tenantId)
        .select(
            'kk.*',
            'v.vendor_nama',
            'kp.katalog_penawaran_kode',
            'kp.katalog_penawaran_judul',
        );

    if (opts.vendorOnly) {
        const { vendorId } = await requireActiveVendor(knex, ctx);
        q = q.andWhere('kk.vendor_id', vendorId);
    }

    const hdr = await q.first();
    if (!hdr) throw errValidate(KATALOG_MSG.KONTRAK_NOT_FOUND);

    const items = await knex('katalog_kontrak_item')
        .where({ katalog_kontrak_id: kontrakId, instansi_id: tenantId })
        .orderBy('katalog_kontrak_item_urut', 'asc');
    const dokumen = await knex('katalog_kontrak_dokumen')
        .where({ katalog_kontrak_id: kontrakId, instansi_id: tenantId })
        .orderBy('created_at', 'desc');

    const status = String((hdr as { katalog_kontrak_status?: unknown }).katalog_kontrak_status);

    return {
        ...hdr,
        items,
        dokumen,
        can_complete: !opts.vendorOnly && canCompleteKontrak(status),
        can_cancel: !opts.vendorOnly && canCancelKontrak(status),
        can_manage_dokumen: canManageKontrakDokumen(status),
    };
}

/** Unggah lampiran kontrak katalog (pembeli atau vendor pemilik; draft/aktif). */
export async function katalogKontrakDokumenUpload(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
    opts: { vendorOnly?: boolean } = {},
): Promise<unknown> {
    const prefer = opts.vendorOnly ? 'vendor' : 'actor';
    const tenantId = await assertKatalogEnabled(knex, ctx, params, prefer);
    const kontrakId = requireKatalogText(params.katalog_kontrak_id, KATALOG_MSG.KONTRAK_NOT_FOUND);

    let q = knex('katalog_kontrak')
        .where({ katalog_kontrak_id: kontrakId, instansi_id: tenantId });
    if (opts.vendorOnly) {
        const { vendorId } = await requireActiveVendor(knex, ctx);
        q = q.andWhere({ vendor_id: vendorId });
    }
    const hdr = await q.first();
    if (!hdr) throw errValidate(KATALOG_MSG.KONTRAK_NOT_FOUND);
    const status = String((hdr as { katalog_kontrak_status?: unknown }).katalog_kontrak_status ?? '');
    if (!canManageKontrakDokumen(status)) throw errValidate(KATALOG_MSG.KONTRAK_DOKUMEN_STATUS);

    const { ext, mime } = validateKatalogKontrakUpload(params.file_name, params.file);
    const path = await saveKatalogKontrakFile(kontrakId, ext, params.file as Buffer);
    const nama = String(params.file_name ?? `dokumen.${ext}`).trim().slice(0, 255) || `dokumen.${ext}`;

    const [row] = await knex('katalog_kontrak_dokumen')
        .insert({
            instansi_id: tenantId,
            katalog_kontrak_id: kontrakId,
            katalog_kontrak_dokumen_nama: nama,
            katalog_kontrak_dokumen_mime: mime,
            katalog_kontrak_dokumen_path: path,
            created_by: ctx.userId,
        })
        .returning('*');

    await writeAudit(knex, {
        tenantId,
        entity: 'katalog_kontrak_dokumen',
        id: String((row as { katalog_kontrak_dokumen_id: string }).katalog_kontrak_dokumen_id),
        action: 'upload',
        after: row,
        userId: ctx.userId,
    });

    return { result: row, message: 'Dokumen kontrak berhasil diunggah.' };
}

/** Hapus lampiran kontrak katalog (pembeli atau vendor pemilik; draft/aktif). */
export async function katalogKontrakDokumenDelete(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
    opts: { vendorOnly?: boolean } = {},
): Promise<unknown> {
    const prefer = opts.vendorOnly ? 'vendor' : 'actor';
    const tenantId = await assertKatalogEnabled(knex, ctx, params, prefer);
    const dokumenId = requireKatalogText(params.katalog_kontrak_dokumen_id, KATALOG_MSG.KONTRAK_DOKUMEN_NOT_FOUND);

    let q = knex('katalog_kontrak_dokumen as d')
        .innerJoin('katalog_kontrak as kk', 'kk.katalog_kontrak_id', 'd.katalog_kontrak_id')
        .where('d.katalog_kontrak_dokumen_id', dokumenId)
        .where('d.instansi_id', tenantId)
        .select('d.*', 'kk.katalog_kontrak_status', 'kk.vendor_id');
    if (opts.vendorOnly) {
        const { vendorId } = await requireActiveVendor(knex, ctx);
        q = q.andWhere('kk.vendor_id', vendorId);
    }
    const doc = await q.first();
    if (!doc) throw errValidate(KATALOG_MSG.KONTRAK_DOKUMEN_NOT_FOUND);
    if (!canManageKontrakDokumen(String((doc as { katalog_kontrak_status?: unknown }).katalog_kontrak_status ?? ''))) {
        throw errValidate(KATALOG_MSG.KONTRAK_DOKUMEN_STATUS);
    }

    await knex('katalog_kontrak_dokumen').where({ katalog_kontrak_dokumen_id: dokumenId }).del();
    await writeAudit(knex, {
        tenantId,
        entity: 'katalog_kontrak_dokumen',
        id: dokumenId,
        action: 'delete',
        before: doc,
        userId: ctx.userId,
    });

    return { result: { ok: true }, message: 'Dokumen kontrak dihapus.' };
}

/** Selesaikan kontrak aktif (pembeli). */
export async function katalogKontrakComplete(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const kontrakId = requireKatalogText(params.katalog_kontrak_id, KATALOG_MSG.KONTRAK_NOT_FOUND);
    const catatan = String(params.catatan ?? '').trim() || null;

    await knex.transaction(async (trx) => {
        const hdr = await trx('katalog_kontrak')
            .where({ katalog_kontrak_id: kontrakId, instansi_id: tenantId })
            .forUpdate()
            .first();
        if (!hdr) throw errValidate(KATALOG_MSG.KONTRAK_NOT_FOUND);
        const status = String((hdr as { katalog_kontrak_status?: unknown }).katalog_kontrak_status);
        if (!canCompleteKontrak(status)) throw errValidate(KATALOG_MSG.KONTRAK_STATUS_COMPLETE);

        await trx('katalog_kontrak')
            .where({ katalog_kontrak_id: kontrakId })
            .update({
                katalog_kontrak_status: 'selesai',
                katalog_kontrak_akhir: trx.raw('CURRENT_DATE'),
                katalog_kontrak_catatan: catatan ?? (hdr as { katalog_kontrak_catatan?: unknown }).katalog_kontrak_catatan,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_kontrak',
            id: kontrakId,
            action: 'complete',
            before: hdr,
            userId: ctx.userId,
        });
    });

    return { result: { ok: true }, message: 'Kontrak katalog diselesaikan.' };
}

/** Batalkan kontrak draft/aktif (pembeli). */
export async function katalogKontrakCancel(
    knex: Knex,
    ctx: KatalogCtx,
    params: Record<string, unknown>,
): Promise<unknown> {
    const tenantId = await assertKatalogEnabled(knex, ctx, params, 'actor');
    const kontrakId = requireKatalogText(params.katalog_kontrak_id, KATALOG_MSG.KONTRAK_NOT_FOUND);
    const catatan = String(params.catatan ?? '').trim() || null;

    await knex.transaction(async (trx) => {
        const hdr = await trx('katalog_kontrak')
            .where({ katalog_kontrak_id: kontrakId, instansi_id: tenantId })
            .forUpdate()
            .first();
        if (!hdr) throw errValidate(KATALOG_MSG.KONTRAK_NOT_FOUND);
        const status = String((hdr as { katalog_kontrak_status?: unknown }).katalog_kontrak_status);
        if (!canCancelKontrak(status)) throw errValidate(KATALOG_MSG.KONTRAK_STATUS_CANCEL);

        await trx('katalog_kontrak')
            .where({ katalog_kontrak_id: kontrakId })
            .update({
                katalog_kontrak_status: 'batal',
                katalog_kontrak_catatan: catatan ?? (hdr as { katalog_kontrak_catatan?: unknown }).katalog_kontrak_catatan,
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        await writeAudit(trx, {
            tenantId,
            entity: 'katalog_kontrak',
            id: kontrakId,
            action: 'cancel',
            before: hdr,
            userId: ctx.userId,
        });
    });

    return { result: { ok: true }, message: 'Kontrak katalog dibatalkan.' };
}
