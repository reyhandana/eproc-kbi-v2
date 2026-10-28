import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { getActorInstansiId } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { requireUuid } from '../_shared/eprocVendorHelpers.js';
import { saveVendorFile, validateVendorUpload } from '../_shared/vendorFileStorage.js';
import {
    assertBuktiPath,
    BL_MSG,
    labelJenis,
    labelStatus,
    requireAlasan,
    requireAlasanCabut,
    requireJenis,
    resolveBlacklistSort,
    resolvePeriode,
} from './helpers.js';

/** Context dispatcher modul daftar hitam. */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Baris daftar yang dikirim ke UI. */
type BlacklistRow = Record<string, unknown>;

/** Instansi actor untuk baris `vendor*` / `vendor_blacklist`. */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
    return instansiId;
}

/** Pastikan skema daftar hitam (jenis + bukti) sudah diterapkan. */
async function assertReady(knex: Knex): Promise<void> {
    const ready =
        (await knex.schema.hasTable('vendor')) &&
        (await knex.schema.hasTable('vendor_blacklist')) &&
        (await knex.schema.hasColumn('vendor_blacklist', 'vendor_blacklist_jenis'));
    if (!ready) {
        throw errValidate(BL_MSG.NOT_READY);
    }
}

/** Angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Galat skema/cek menjadi pesan pengguna. */
function reraise(err: unknown): never {
    const code = (err as { code?: string })?.code;
    if (code === '42703' || code === '42P01') {
        throw errValidate(BL_MSG.NOT_READY);
    }
    if (code === '23514') {
        throw errValidate(BL_MSG.PERIODE_INVALID);
    }
    throw err;
}

/** Selaraskan status kedaluwarsa dan status penyedia — tanpa cron. */
async function syncState(knex: Knex, instansiId: string, userId: string): Promise<void> {
    await knex('vendor_blacklist')
        .where({ instansi_id: instansiId, vendor_blacklist_status: 'active', vendor_blacklist_jenis: 'sementara' })
        .whereRaw('vendor_blacklist_selesai < CURRENT_DATE')
        .update({
            vendor_blacklist_status: 'expired',
            updated_by: userId,
            updated_at: knex.fn.now(),
        });

    const berlaku = function berlaku(this: Knex.QueryBuilder) {
        this.select(knex.raw('1'))
            .from('vendor_blacklist as b')
            .whereRaw('b.vendor_id = vendor.vendor_id')
            .andWhere('b.instansi_id', instansiId)
            .andWhere('b.vendor_blacklist_status', 'active')
            .andWhereRaw('b.vendor_blacklist_mulai <= CURRENT_DATE')
            .andWhere(function window() {
                this.whereNull('b.vendor_blacklist_selesai').orWhereRaw('b.vendor_blacklist_selesai >= CURRENT_DATE');
            });
    };

    await knex('vendor')
        .where({ instansi_id: instansiId, vendor_status: 'blacklisted' })
        .whereNotExists(berlaku)
        .update({
            vendor_status: 'active',
            updated_by: userId,
            updated_at: knex.fn.now(),
        });

    await knex('vendor')
        .where({ instansi_id: instansiId, vendor_status: 'active' })
        .whereExists(berlaku)
        .update({
            vendor_status: 'blacklisted',
            updated_by: userId,
            updated_at: knex.fn.now(),
        });
}

/** Query dasar daftar (tenant + join penyedia dan pencatat). */
function baseQuery(knex: Knex, instansiId: string) {
    return knex('vendor_blacklist as b')
        .innerJoin('vendor as v', 'v.vendor_id', 'b.vendor_id')
        .leftJoin('fw_users as u', 'u.user_id', 'b.created_by')
        .where('b.instansi_id', instansiId)
        .where('v.instansi_id', instansiId);
}

/** Filter kata kunci, jenis, dan (opsional) status. */
function applyFilters(
    q: Knex.QueryBuilder,
    params: Record<string, unknown>,
    opts: { status: boolean },
): Knex.QueryBuilder {
    const jenis = String(params.jenis ?? params.vendor_blacklist_jenis ?? '').trim();
    if (jenis === 'sementara' || jenis === 'permanen') {
        void q.where('b.vendor_blacklist_jenis', jenis);
    }
    if (opts.status) {
        const status = String(params.status ?? params.vendor_blacklist_status ?? '').trim();
        if (status === 'active' || status === 'expired' || status === 'revoked' || status === 'pending_approval') {
            void q.where('b.vendor_blacklist_status', status);
        }
    }
    return applyKeywordIlike(q, String(params.keyword ?? params.q ?? ''), [
        'v.vendor_nama',
        'v.vendor_kode',
        'b.vendor_blacklist_alasan',
    ]);
}

/** Kolom yang dikirim ke klien. */
const SELECT_COLS = [
    'b.vendor_blacklist_id',
    'b.vendor_id',
    'b.vendor_blacklist_jenis',
    'b.vendor_blacklist_alasan',
    'b.vendor_blacklist_mulai',
    'b.vendor_blacklist_selesai',
    'b.vendor_blacklist_status',
    'b.vendor_blacklist_bukti_nama',
    'b.vendor_blacklist_bukti_path',
    'b.vendor_blacklist_bukti_mime',
    'b.vendor_blacklist_bukti_ukuran',
    'b.vendor_blacklist_cabut_alasan',
    'b.vendor_blacklist_cabut_at',
    'b.created_at',
    'v.vendor_nama',
    'v.vendor_kode',
    'v.vendor_status',
    'u.nama as pencatat_nama',
] as const;

/** Tambah label tampilan pada baris. */
function decorate(row: BlacklistRow): BlacklistRow {
    return {
        ...row,
        jenis_label: labelJenis(row.vendor_blacklist_jenis),
        status_label: labelStatus(row.vendor_blacklist_status),
    };
}

/** Ringkasan kartu: ikut filter kecuali status. */
async function loadSummary(knex: Knex, instansiId: string, params: Record<string, unknown>) {
    const base = () => applyFilters(baseQuery(knex, instansiId), params, { status: false });
    const [berlaku, sementara, permanen, dicabut] = await Promise.all([
        base().where('b.vendor_blacklist_status', 'active').count({ c: '*' }).first(),
        base().where({ 'b.vendor_blacklist_status': 'active', 'b.vendor_blacklist_jenis': 'sementara' }).count({ c: '*' }).first(),
        base().where({ 'b.vendor_blacklist_status': 'active', 'b.vendor_blacklist_jenis': 'permanen' }).count({ c: '*' }).first(),
        base().where('b.vendor_blacklist_status', 'revoked').count({ c: '*' }).first(),
    ]);
    return {
        berlaku: countNum(berlaku as Record<string, unknown> | undefined),
        sementara: countNum(sementara as Record<string, unknown> | undefined),
        permanen: countNum(permanen as Record<string, unknown> | undefined),
        dicabut: countNum(dicabut as Record<string, unknown> | undefined),
    };
}

/** Daftar berhalaman. */
export async function blacklistList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertReady(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    await syncState(knex, instansiId, ctx.userId);
    const { page, limit, offset } = parsePageLimit(params, 10);
    const sort = resolveBlacklistSort(params.sort_field, params.sort_order);
    const filtered = applyFilters(baseQuery(knex, instansiId), params, { status: true });
    const totalRow = await filtered.clone().count({ c: '*' }).first();
    const total = countNum(totalRow as Record<string, unknown> | undefined);
    const rows = (await filtered
        .clone()
        .select(...SELECT_COLS)
        .orderBy(sort.column, sort.direction)
        .offset(offset)
        .limit(limit)) as BlacklistRow[];
    const summary = await loadSummary(knex, instansiId, params);
    return { ...listResponse(rows.map(decorate), total, page, limit), summary };
}

/** Ekspor mengikuti filter aktif, dibatasi 5000 baris. */
export async function blacklistExport(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertReady(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    await syncState(knex, instansiId, ctx.userId);
    const sort = resolveBlacklistSort(params.sort_field, params.sort_order);
    const rows = (await applyFilters(baseQuery(knex, instansiId), params, { status: true })
        .select(...SELECT_COLS)
        .orderBy(sort.column, sort.direction)
        .limit(5000)) as BlacklistRow[];
    return rows.map(decorate);
}

/** Satu catatan. */
export async function blacklistGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertReady(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    await syncState(knex, instansiId, ctx.userId);
    const id = requireUuid(params.vendor_blacklist_id, BL_MSG.NOT_FOUND);
    const row = (await baseQuery(knex, instansiId).where('b.vendor_blacklist_id', id).first(...SELECT_COLS)) as
        | BlacklistRow
        | undefined;
    if (!row) {
        throw errValidate(BL_MSG.NOT_FOUND);
    }
    return decorate(row);
}

/** Penyedia yang boleh dikenai sanksi. */
async function loadVendor(knex: Knex, instansiId: string, vendorId: string) {
    const row = (await knex('vendor')
        .where({ vendor_id: vendorId, instansi_id: instansiId })
        .first('vendor_id', 'vendor_nama', 'vendor_status')) as
        | { vendor_id: string; vendor_nama: string; vendor_status: string }
        | undefined;
    if (!row) {
        throw errValidate(BL_MSG.VENDOR_NOT_FOUND);
    }
    return row;
}

/** Tandai penyedia hitam bila periode sudah mencakup hari ini. */
async function applyVendorStatus(
    trx: Knex.Transaction,
    instansiId: string,
    vendorId: string,
    mulai: string,
    selesai: string | null,
    userId: string,
): Promise<void> {
    let q = trx('vendor')
        .where({ vendor_id: vendorId, instansi_id: instansiId })
        .whereRaw('?::date <= CURRENT_DATE', [mulai]);
    if (selesai) {
        q = q.whereRaw('?::date >= CURRENT_DATE', [selesai]);
    }
    await q.update({
        vendor_status: 'blacklisted',
        updated_by: userId,
        updated_at: trx.fn.now(),
    });
}

/** PIC utama untuk pemberitahuan. */
async function primaryUserId(knex: Knex, vendorId: string): Promise<string | null> {
    if (!(await knex.schema.hasTable('vendor_user'))) return null;
    const row = await knex('vendor_user')
        .where({ vendor_id: vendorId })
        .orderByRaw('vendor_user_utama DESC NULLS LAST')
        .orderBy('created_at', 'asc')
        .first('user_id');
    const uid = String((row as { user_id?: unknown } | undefined)?.user_id ?? '').trim();
    return uid || null;
}

/** Beritahu PIC; gagal tidak membatalkan sanksi. */
async function notifySafe(knex: Knex, userId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    try {
        if (!(await knex.schema.hasTable('fw_notifikasi'))) return;
        await eprocNotify(knex, {
            user_id: userId,
            jenis: 'info',
            judul,
            pesan,
            module_id: 'vendor-blacklist',
            entity_type: 'vendor',
            entity_id: entityId,
        });
    } catch {
        /* pemberitahuan bukan jalur kritis */
    }
}

/** Jejak audit bila tabel ada. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    id: string,
    action: string,
    before: unknown,
    after: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, {
        tenantId,
        entity: 'vendor_blacklist',
        id,
        action,
        before,
        after,
        userId: ctx.userId,
    });
}

/** Catat daftar hitam baru. */
export async function blacklistInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertReady(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    await syncState(knex, instansiId, ctx.userId);
    const vendorId = requireUuid(params.vendor_id, BL_MSG.VENDOR_REQUIRED);
    const jenis = requireJenis(params.vendor_blacklist_jenis ?? params.jenis);
    const { mulai, selesai } = resolvePeriode(jenis, params.vendor_blacklist_mulai ?? params.mulai, params.vendor_blacklist_selesai ?? params.selesai);
    const alasan = requireAlasan(params.vendor_blacklist_alasan ?? params.alasan);
    const buktiPath = assertBuktiPath(vendorId, params.vendor_blacklist_bukti_path ?? params.bukti_path);
    const buktiNama = String(params.vendor_blacklist_bukti_nama ?? params.bukti_nama ?? '').trim().slice(0, 255) || 'Bukti';
    const mime = String(params.vendor_blacklist_bukti_mime ?? params.bukti_mime ?? '').trim() || null;
    const ukuranRaw = Number(params.vendor_blacklist_bukti_ukuran ?? params.bukti_ukuran ?? 0);
    const ukuran = Number.isFinite(ukuranRaw) && ukuranRaw > 0 ? Math.round(ukuranRaw) : null;

    const vendor = await loadVendor(knex, instansiId, vendorId);
    if (vendor.vendor_status !== 'active' && vendor.vendor_status !== 'blacklisted') {
        throw errValidate(BL_MSG.VENDOR_STATUS);
    }

    const id = randomUUID();
    try {
        await knex.transaction(async (trx) => {
            const dup = await trx('vendor_blacklist')
                .where({ vendor_id: vendorId, instansi_id: instansiId, vendor_blacklist_status: 'active' })
                .first('vendor_blacklist_id');
            if (dup) {
                throw errValidate(BL_MSG.ALREADY_ACTIVE);
            }
            await trx('vendor_blacklist').insert({
                vendor_blacklist_id: id,
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_blacklist_jenis: jenis,
                vendor_blacklist_alasan: alasan,
                vendor_blacklist_mulai: mulai,
                vendor_blacklist_selesai: selesai,
                vendor_blacklist_status: 'active',
                vendor_blacklist_bukti_nama: buktiNama,
                vendor_blacklist_bukti_path: buktiPath,
                vendor_blacklist_bukti_mime: mime,
                vendor_blacklist_bukti_ukuran: ukuran,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: trx.fn.now(),
                updated_at: trx.fn.now(),
            });
            await applyVendorStatus(trx, instansiId, vendorId, mulai, selesai, ctx.userId);
            if (await trx.schema.hasTable('vendor_riwayat')) {
                await trx('vendor_riwayat').insert({
                    vendor_riwayat_id: randomUUID(),
                    instansi_id: instansiId,
                    vendor_id: vendorId,
                    vendor_riwayat_kejadian: 'blacklist',
                    vendor_riwayat_catatan: `${labelJenis(jenis)}: ${alasan}`,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: trx.fn.now(),
                    updated_at: trx.fn.now(),
                });
            }
        });
    } catch (err) {
        if (err instanceof Error && err.message.startsWith('ERR_')) throw err;
        reraise(err);
    }

    await audit(knex, ctx, configTenantId, id, 'blacklist', null, { vendor_id: vendorId, jenis, alasan });
    const pic = await primaryUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, pic, 'Penyedia masuk daftar hitam', alasan, vendorId);
    }
    return {
        result: { ok: true, vendor_blacklist_id: id, vendor_id: vendorId },
        message: 'Penyedia masuk daftar hitam.',
    };
}

/** Cabut daftar hitam yang masih berlaku. */
export async function blacklistRevoke(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertReady(knex);
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    await syncState(knex, instansiId, ctx.userId);
    const id = requireUuid(params.vendor_blacklist_id, BL_MSG.NOT_FOUND);
    const alasan = requireAlasanCabut(params.vendor_blacklist_cabut_alasan ?? params.alasan);
    const existing = (await knex('vendor_blacklist')
        .where({ vendor_blacklist_id: id, instansi_id: instansiId })
        .first()) as BlacklistRow | undefined;
    if (!existing) {
        throw errValidate(BL_MSG.NOT_FOUND);
    }
    const status = String(existing.vendor_blacklist_status ?? '');
    if (status === 'expired') throw errValidate(BL_MSG.ALREADY_ENDED);
    if (status === 'revoked') throw errValidate(BL_MSG.ALREADY_REVOKED);
    if (status !== 'active') throw errValidate(BL_MSG.NOT_ACTIVE);

    const vendorId = String(existing.vendor_id);
    try {
        await knex.transaction(async (trx) => {
            await trx('vendor_blacklist')
                .where({ vendor_blacklist_id: id, instansi_id: instansiId })
                .update({
                    vendor_blacklist_status: 'revoked',
                    vendor_blacklist_cabut_alasan: alasan,
                    vendor_blacklist_cabut_at: trx.fn.now(),
                    vendor_blacklist_cabut_by: ctx.userId,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            if (await trx.schema.hasTable('vendor_riwayat')) {
                await trx('vendor_riwayat').insert({
                    vendor_riwayat_id: randomUUID(),
                    instansi_id: instansiId,
                    vendor_id: vendorId,
                    vendor_riwayat_kejadian: 'blacklist_cabut',
                    vendor_riwayat_catatan: alasan,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: trx.fn.now(),
                    updated_at: trx.fn.now(),
                });
            }
        });
    } catch (err) {
        if (err instanceof Error && err.message.startsWith('ERR_')) throw err;
        reraise(err);
    }
    await syncState(knex, instansiId, ctx.userId);
    await audit(knex, ctx, configTenantId, id, 'blacklist_cabut', existing, { alasan });
    const pic = await primaryUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, pic, 'Daftar hitam dicabut', alasan, vendorId);
    }
    return {
        result: { ok: true, vendor_blacklist_id: id, vendor_id: vendorId },
        message: 'Daftar hitam dicabut. Penyedia dapat mengikuti pengadaan lagi bila tidak ada sanksi lain yang berlaku.',
    };
}

/** Unggah bukti sebelum simpan. */
export async function blacklistFileUpload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertReady(knex);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id, BL_MSG.VENDOR_REQUIRED);
    await loadVendor(knex, instansiId, vendorId);
    const info = validateVendorUpload('dokumen', params.file_name, params.file);
    const url = await saveVendorFile(vendorId, info.purpose, info.ext, params.file as Buffer);
    return {
        result: {
            ok: true,
            url,
            nama: String(params.file_name ?? ''),
            mime: info.mime,
            ukuran: (params.file as Buffer).length,
        },
        message: 'Bukti diunggah.',
    };
}

/** Pilihan penyedia untuk form. */
export async function vendorPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertReady(knex);
    const instansiId = await instansiOf(knex, ctx, params);
    let q = knex('vendor')
        .where({ instansi_id: instansiId })
        .whereIn('vendor_status', ['active', 'blacklisted'])
        .select('vendor_id', 'vendor_nama', 'vendor_kode', 'vendor_status')
        .orderBy('vendor_nama', 'asc')
        .limit(40);
    q = applyKeywordIlike(q, String(params.keyword ?? ''), ['vendor_nama', 'vendor_kode']);
    const rows = (await q) as BlacklistRow[];
    const ensure = String(params.vendor_id ?? '').trim();
    if (ensure && !rows.some((r) => String(r.vendor_id) === ensure)) {
        const extra = await knex('vendor')
            .where({ instansi_id: instansiId, vendor_id: ensure })
            .first('vendor_id', 'vendor_nama', 'vendor_kode', 'vendor_status');
        if (extra) rows.unshift(extra as BlacklistRow);
    }
    return rows;
}
