import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { generateUniqueFwUserId } from '../_shared/fwUserId.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assertVerificationModelActive,
    assertVendorUpdateAllowed,
    averageSkorIndikator,
    VENDOR_MSG,
    isPgCheckViolation,
    isPgUniqueViolation,
    isVendorOwnDataActor,
    mapDrtSimpleDecision,
    parseOptionalUuid,
    requireText,
    requireUuid,
    resolveTargetVendorId,
    resolveVendorId,
    userHasGroup,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    hashPassword: (plain: string) => Promise<string>;
};

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(VENDOR_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(VENDOR_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        const msg = String((err as { constraint?: string; detail?: string })?.constraint ?? '');
        const detail = String((err as { detail?: string })?.detail ?? '');
        if (msg.includes('npwp') || detail.toLowerCase().includes('npwp')) {
            throw errValidate(VENDOR_MSG.DUPLICATE_NPWP);
        }
        if (msg.includes('username') || detail.toLowerCase().includes('username')) {
            throw errValidate(VENDOR_MSG.DUPLICATE_USER);
        }
        throw errValidate(VENDOR_MSG.CHECK_FAILED);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(VENDOR_MSG.CHECK_FAILED);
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

/** Notifikasi opsional ke user PIC — gagal diam (jangan gagalkan transaksi utama setelah commit). */
async function notifySafe(
    knex: Knex,
    params: {
        user_id: string;
        judul: string;
        pesan?: string;
        entity_id?: string;
    },
): Promise<void> {
    try {
        if (!(await knex.schema.hasTable('fw_notifikasi'))) {
            return;
        }
        await eprocNotify(knex, {
            user_id: params.user_id,
            jenis: 'info',
            judul: params.judul,
            pesan: params.pesan ?? null,
            module_id: 'vendor',
            entity_type: 'vendor',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** PIC utama vendor (user_id) bila ada. */
async function primaryVendorUserId(knex: Knex, vendorId: string): Promise<string | null> {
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

/** Tulis baris vendor_riwayat. */
async function writeRiwayat(
    knex: Knex,
    opts: {
        tenantId: string;
        vendorId: string;
        kejadian: string;
        catatan?: string | null;
        userId: string;
        paketId?: string | null;
    },
): Promise<void> {
    await knex('vendor_riwayat').insert({
        vendor_riwayat_id: randomUUID(),
        tenant_id: opts.tenantId,
        vendor_id: opts.vendorId,
        paket_id: opts.paketId ?? null,
        vendor_riwayat_kejadian: opts.kejadian,
        vendor_riwayat_catatan: opts.catatan ?? null,
        created_by: opts.userId,
        updated_by: opts.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
}

/** Meta JSON untuk fw_users baru — sertakan tenant_id sesi. */
function metaJsonForNewUser(tenantId: string, extra?: Record<string, unknown> | null): string {
    const base: Record<string, unknown> = { tenant_id: tenantId, ...(extra ?? {}) };
    return JSON.stringify(base);
}

/** Ringkasan buka modul. */
async function dataList(knex: Knex, ctx: Ctx) {
    await assertTable(knex, 'vendor');
    const tenantId = tenantOf(ctx);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;

    let countQ = knex('vendor').where({ tenant_id: tenantId });
    if (ownData && ownVendorId) {
        countQ = countQ.andWhere({ vendor_id: ownVendorId });
    } else if (ownData) {
        return {
            total_vendor: 0,
            own_vendor_id: null,
            is_own_data: true,
        };
    }
    const row = await countQ.count({ c: '*' }).first();
    return {
        total_vendor: countNum(row as Record<string, unknown> | undefined),
        own_vendor_id: ownVendorId,
        is_own_data: ownData,
    };
}

/** Daftar vendor (internal — bukan group vendor murni). */
async function vendorList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = tenantOf(ctx);
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
    }

    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = String(params.vendor_status ?? params.status ?? '').trim();

    let q = knex('vendor').where({ tenant_id: tenantId });
    if (status !== '') {
        q = q.andWhere({ vendor_status: status });
    }
    q = applyKeywordIlike(q, keyword, ['vendor_nama', 'vendor_npwp', 'vendor_alamat']);

    const countRow = await q.clone().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q.clone().orderBy('vendor_nama', 'asc').limit(limit).offset(offset).select('*');

    return listResponse(rows, total, page, limit);
}

/** Detail vendor + relasi tab. */
async function vendorGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = tenantOf(ctx);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const requested = parseOptionalUuid(params.vendor_id);
    const vendorId = resolveTargetVendorId({
        isOwnData: ownData,
        ownVendorId,
        requestedVendorId: requested,
        required: true,
    });

    const vendor = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!vendor) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const detail = (await knex.schema.hasTable('vendor_detail'))
        ? await knex('vendor_detail').where({ vendor_id: vendorId }).first()
        : null;
    const dokumen = (await knex.schema.hasTable('vendor_dokumen'))
        ? await knex('vendor_dokumen').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const verifikasi = (await knex.schema.hasTable('vendor_verifikasi'))
        ? await knex('vendor_verifikasi').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const blacklist = (await knex.schema.hasTable('vendor_blacklist'))
        ? await knex('vendor_blacklist').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const skor = (await knex.schema.hasTable('vendor_skor'))
        ? await knex('vendor_skor').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const tiket = (await knex.schema.hasTable('vendor_tiket'))
        ? await knex('vendor_tiket').where({ vendor_id: vendorId }).orderBy('created_at', 'desc')
        : [];
    const riwayat = (await knex.schema.hasTable('vendor_riwayat'))
        ? await knex('vendor_riwayat').where({ vendor_id: vendorId }).orderBy('created_at', 'desc').limit(50)
        : [];
    const users = (await knex.schema.hasTable('vendor_user'))
        ? await knex('vendor_user as vu')
              .leftJoin('fw_users as u', 'u.user_id', 'vu.user_id')
              .where('vu.vendor_id', vendorId)
              .select(
                  'vu.vendor_user_id',
                  'vu.user_id',
                  'vu.vendor_user_peran',
                  'vu.vendor_user_utama',
                  'u.username',
                  'u.nama',
                  'u.email',
              )
        : [];

    return {
        vendor,
        detail: detail ?? null,
        dokumen,
        verifikasi,
        blacklist,
        skor,
        tiket,
        riwayat,
        users,
    };
}

/** Registrasi: trx fw_users + group vendor + vendor (+ detail) + vendor_user. */
async function vendorInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_user');
    const tenantId = tenantOf(ctx);

    const username = requireText(params.username, 'Nama pengguna wajib diisi.');
    const password = String(params.password ?? '');
    if (password.length < 6) {
        throw errValidate(VENDOR_MSG.PASSWORD_SHORT);
    }
    const nama = requireText(params.nama ?? params.pic_nama, 'Nama PIC wajib diisi.');
    const vendorNama = requireText(params.vendor_nama, 'Nama penyedia wajib diisi.');
    const email = String(params.email ?? '').trim() || null;
    const noHp = String(params.no_hp ?? '').trim() || null;
    const npwp = String(params.vendor_npwp ?? '').trim() || null;
    const alamat = String(params.vendor_alamat ?? '').trim() || null;
    const kategoriRaw = params.vendor_kategori;
    const kategori = Array.isArray(kategoriRaw)
        ? kategoriRaw.map((x) => String(x).trim()).filter(Boolean)
        : typeof kategoriRaw === 'string' && kategoriRaw.trim() !== ''
          ? kategoriRaw.split(',').map((s) => s.trim()).filter(Boolean)
          : null;

    const taken = await knex('fw_users').where({ username }).first();
    if (taken !== undefined) {
        throw errValidate(VENDOR_MSG.DUPLICATE_USER);
    }

    const groupExists = await knex('fw_groups').where({ group_id: 'vendor' }).first();
    if (!groupExists) {
        throw errValidate('Grup vendor belum tersedia. Hubungi administrator.');
    }

    const hashed = await ctx.hashPassword(password);
    const newUserId = await generateUniqueFwUserId(knex, { length: 40 });
    const vendorId = randomUUID();
    const vendorUserId = randomUUID();
    const now = knex.fn.now();

    try {
        await knex.transaction(async (trx) => {
            await trx('fw_users').insert({
                user_id: newUserId,
                username,
                password: hashed,
                nama,
                email,
                no_hp: noHp,
                meta: metaJsonForNewUser(tenantId),
                active: 1,
                isadmin: 0,
                created_at: now,
                updated_at: now,
            });

            await trx('fw_group_has_users').insert({
                group_id: 'vendor',
                user_id: newUserId,
                created_at: now,
                updated_at: now,
            });

            await trx('vendor').insert({
                vendor_id: vendorId,
                tenant_id: tenantId,
                vendor_nama: vendorNama,
                vendor_npwp: npwp,
                vendor_alamat: alamat,
                vendor_kategori: kategori,
                vendor_status: 'pending',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });

            if (await trx.schema.hasTable('vendor_detail')) {
                const nib = String(params.vendor_nib ?? '').trim() || null;
                const bidang = String(params.vendor_bidang_usaha ?? '').trim() || null;
                const rekening = String(params.vendor_rekening_bank ?? '').trim() || null;
                if (nib || bidang || rekening) {
                    await trx('vendor_detail').insert({
                        vendor_id: vendorId,
                        tenant_id: tenantId,
                        vendor_nib: nib,
                        vendor_bidang_usaha: bidang,
                        vendor_rekening_bank: rekening,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                        created_at: now,
                        updated_at: now,
                    });
                }
            }

            await trx('vendor_user').insert({
                vendor_user_id: vendorUserId,
                tenant_id: tenantId,
                vendor_id: vendorId,
                user_id: newUserId,
                vendor_user_peran: 'pic',
                vendor_user_utama: true,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });

            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'registrasi',
                catatan: `Registrasi penyedia oleh ${ctx.userId}`,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'insert', null, {
        vendor_id: vendorId,
        user_id: newUserId,
    });

    return {
        result: { ok: true, vendor_id: vendorId, user_id: newUserId },
        message: 'Registrasi penyedia berhasil.',
    };
}

/** Ubah profil/dokumen — kunci bila paket berjalan. */
async function vendorUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = tenantOf(ctx);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const requested = parseOptionalUuid(params.vendor_id);
    const vendorId = resolveTargetVendorId({
        isOwnData: ownData,
        ownVendorId,
        requestedVendorId: requested,
        required: true,
    });

    const existing = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    await assertVendorUpdateAllowed(knex, vendorId);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (params.vendor_nama !== undefined) {
        patch.vendor_nama = requireText(params.vendor_nama, 'Nama penyedia wajib diisi.');
    }
    if (params.vendor_npwp !== undefined) {
        const npwp = String(params.vendor_npwp ?? '').trim();
        patch.vendor_npwp = npwp === '' ? null : npwp;
    }
    if (params.vendor_alamat !== undefined) {
        const alamat = String(params.vendor_alamat ?? '').trim();
        patch.vendor_alamat = alamat === '' ? null : alamat;
    }
    if (params.vendor_kategori !== undefined) {
        const kategoriRaw = params.vendor_kategori;
        patch.vendor_kategori = Array.isArray(kategoriRaw)
            ? kategoriRaw.map((x) => String(x).trim()).filter(Boolean)
            : typeof kategoriRaw === 'string' && kategoriRaw.trim() !== ''
              ? kategoriRaw.split(',').map((s) => s.trim()).filter(Boolean)
              : null;
    }

    try {
        await knex.transaction(async (trx) => {
            await trx('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).update(patch);

            if (await trx.schema.hasTable('vendor_detail')) {
                const detailPatch: Record<string, unknown> = {
                    updated_by: ctx.userId,
                    updated_at: knex.fn.now(),
                };
                let hasDetail = false;
                for (const key of [
                    'vendor_nib',
                    'vendor_akta_url',
                    'vendor_rekening_bank',
                    'vendor_bidang_usaha',
                    'vendor_wilayah_layanan',
                ] as const) {
                    if (params[key] !== undefined) {
                        hasDetail = true;
                        const v = String(params[key] ?? '').trim();
                        detailPatch[key] = v === '' ? null : v;
                    }
                }
                if (params.vendor_pengurus !== undefined) {
                    hasDetail = true;
                    detailPatch.vendor_pengurus = params.vendor_pengurus;
                }
                if (params.vendor_kbli !== undefined) {
                    hasDetail = true;
                    const kbli = params.vendor_kbli;
                    detailPatch.vendor_kbli = Array.isArray(kbli)
                        ? kbli.map((x) => String(x).trim()).filter(Boolean)
                        : null;
                }
                if (hasDetail) {
                    const exists = await trx('vendor_detail').where({ vendor_id: vendorId }).first();
                    if (exists) {
                        await trx('vendor_detail').where({ vendor_id: vendorId }).update(detailPatch);
                    } else {
                        await trx('vendor_detail').insert({
                            vendor_id: vendorId,
                            tenant_id: tenantId,
                            created_by: ctx.userId,
                            ...detailPatch,
                            created_at: knex.fn.now(),
                        });
                    }
                }
            }

            // Dokumen baru opsional (satu baris)
            if (
                params.vendor_dokumen_jenis &&
                params.vendor_dokumen_url &&
                (await trx.schema.hasTable('vendor_dokumen'))
            ) {
                await trx('vendor_dokumen').insert({
                    vendor_dokumen_id: randomUUID(),
                    tenant_id: tenantId,
                    vendor_id: vendorId,
                    vendor_dokumen_jenis: requireText(params.vendor_dokumen_jenis),
                    vendor_dokumen_url: requireText(params.vendor_dokumen_url),
                    vendor_dokumen_berlaku_sampai: params.vendor_dokumen_berlaku_sampai || null,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: knex.fn.now(),
                    updated_at: knex.fn.now(),
                });
            }

            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'update_profil',
                catatan: 'Pembaruan profil/dokumen',
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'update', existing, patch);

    return { result: { ok: true, vendor_id: vendorId }, message: 'Profil penyedia diperbarui.' };
}

/** Keputusan verifikasi — MVP hanya drt_simple. */
async function vendorVerify(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_verifikasi');
    const tenantId = tenantOf(ctx);
    const vendorId = requireUuid(params.vendor_id);
    const decision = requireText(params.decision ?? params.vendor_verifikasi_status, VENDOR_MSG.VERIFY_DECISION);
    const alasan = String(params.vendor_verifikasi_alasan ?? params.alasan ?? '').trim();

    const flags = await loadFlags(knex, tenantId);
    assertVerificationModelActive(flags.verification_model);

    const mapped = mapDrtSimpleDecision(decision);
    if (mapped.verifikasiStatus === 'rejected' && alasan === '') {
        throw errValidate(VENDOR_MSG.VERIFY_REJECT_REASON);
    }

    const existing = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const verifikasiId = randomUUID();
    try {
        await knex.transaction(async (trx) => {
            await trx('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).update({
                vendor_status: mapped.vendorStatus,
                approved_by: mapped.vendorStatus === 'active' ? ctx.userId : null,
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            });
            await trx('vendor_verifikasi').insert({
                vendor_verifikasi_id: verifikasiId,
                tenant_id: tenantId,
                vendor_id: vendorId,
                vendor_verifikasi_model: 'drt_simple',
                vendor_verifikasi_status: mapped.verifikasiStatus,
                vendor_verifikasi_alasan: alasan === '' ? null : alasan,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                approved_by: mapped.verifikasiStatus === 'approved' ? ctx.userId : null,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'verifikasi',
                catatan: `${mapped.verifikasiStatus}${alasan ? `: ${alasan}` : ''}`,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'verify', existing, {
        status: mapped.vendorStatus,
    });

    const pic = await primaryVendorUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul:
                mapped.vendorStatus === 'active'
                    ? 'Verifikasi penyedia disetujui'
                    : 'Verifikasi penyedia ditolak',
            pesan: alasan || undefined,
            entity_id: vendorId,
        });
    }

    return {
        result: { ok: true, vendor_id: vendorId, vendor_status: mapped.vendorStatus },
        message:
            mapped.vendorStatus === 'active'
                ? 'Penyedia berhasil diverifikasi.'
                : 'Verifikasi ditolak.',
    };
}

/** Blacklist MVP direct. */
async function vendorBlacklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_blacklist');
    const tenantId = tenantOf(ctx);
    const vendorId = requireUuid(params.vendor_id);
    const alasan = requireText(params.vendor_blacklist_alasan ?? params.alasan, VENDOR_MSG.BLACKLIST_REASON);
    const mulai = String(params.vendor_blacklist_mulai ?? '').trim() || new Date().toISOString().slice(0, 10);
    const selesai = String(params.vendor_blacklist_selesai ?? '').trim() || null;

    const existing = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const blacklistId = randomUUID();
    try {
        await knex.transaction(async (trx) => {
            await trx('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).update({
                vendor_status: 'blacklisted',
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            });
            await trx('vendor_blacklist').insert({
                vendor_blacklist_id: blacklistId,
                tenant_id: tenantId,
                vendor_id: vendorId,
                vendor_blacklist_alasan: alasan,
                vendor_blacklist_mulai: mulai,
                vendor_blacklist_selesai: selesai,
                vendor_blacklist_status: 'active',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'blacklist',
                catatan: alasan,
                userId: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor', vendorId, 'blacklist', existing, { alasan });

    const pic = await primaryVendorUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul: 'Penyedia masuk daftar hitam',
            pesan: alasan,
            entity_id: vendorId,
        });
    }

    return {
        result: { ok: true, vendor_id: vendorId, vendor_blacklist_id: blacklistId },
        message: 'Penyedia berhasil di-blacklist.',
    };
}

/** Submit skor kinerja. */
async function vendorSkorSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    await assertTable(knex, 'vendor_skor');
    const tenantId = tenantOf(ctx);
    const vendorId = requireUuid(params.vendor_id);
    const predikat = String(params.vendor_skor_predikat ?? '').trim() || null;
    const paketId = parseOptionalUuid(params.paket_id);

    let indikator: Record<string, unknown> = {};
    if (params.vendor_skor_indikator !== undefined && params.vendor_skor_indikator !== null) {
        if (typeof params.vendor_skor_indikator === 'string') {
            try {
                indikator = JSON.parse(params.vendor_skor_indikator) as Record<string, unknown>;
            } catch {
                throw errValidate(VENDOR_MSG.SKOR_REQUIRED);
            }
        } else if (typeof params.vendor_skor_indikator === 'object' && !Array.isArray(params.vendor_skor_indikator)) {
            indikator = params.vendor_skor_indikator as Record<string, unknown>;
        } else {
            throw errValidate(VENDOR_MSG.SKOR_REQUIRED);
        }
    }
    if (Object.keys(indikator).length === 0 && !predikat) {
        throw errValidate(VENDOR_MSG.SKOR_REQUIRED);
    }

    const existing = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!existing) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const skorId = randomUUID();
    const avg = averageSkorIndikator(indikator);

    try {
        await knex.transaction(async (trx) => {
            await trx('vendor_skor').insert({
                vendor_skor_id: skorId,
                tenant_id: tenantId,
                vendor_id: vendorId,
                paket_id: paketId,
                vendor_skor_indikator: indikator,
                vendor_skor_predikat: predikat,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
            if (avg !== null) {
                await trx('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).update({
                    vendor_rating_rata: avg,
                    updated_by: ctx.userId,
                    updated_at: knex.fn.now(),
                });
            }
            await writeRiwayat(trx, {
                tenantId,
                vendorId,
                kejadian: 'skor_submit',
                catatan: predikat ?? `Skor rata-rata ${avg ?? '-'}`,
                userId: ctx.userId,
                paketId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'vendor_skor', skorId, 'insert', null, { vendor_id: vendorId });

    return {
        result: { ok: true, vendor_skor_id: skorId, vendor_rating_rata: avg },
        message: 'Penilaian kinerja tersimpan.',
    };
}

/** Buat tiket helpdesk. */
async function vendorTiketCreate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_tiket');
    const tenantId = tenantOf(ctx);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const requested = parseOptionalUuid(params.vendor_id);
    const vendorId = resolveTargetVendorId({
        isOwnData: ownData,
        ownVendorId,
        requestedVendorId: requested,
        required: true,
    });

    const judul = requireText(params.vendor_tiket_judul ?? params.judul, VENDOR_MSG.TIKET_REQUIRED);
    const deskripsi = requireText(
        params.vendor_tiket_deskripsi ?? params.deskripsi,
        VENDOR_MSG.TIKET_REQUIRED,
    );

    const vendor = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!vendor) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const tiketId = randomUUID();
    await knex('vendor_tiket').insert({
        vendor_tiket_id: tiketId,
        tenant_id: tenantId,
        vendor_id: vendorId,
        vendor_tiket_judul: judul,
        vendor_tiket_deskripsi: deskripsi,
        vendor_tiket_status: 'open',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });

    await writeRiwayat(knex, {
        tenantId,
        vendorId,
        kejadian: 'tiket_create',
        catatan: judul,
        userId: ctx.userId,
    });

    return {
        result: { ok: true, vendor_tiket_id: tiketId },
        message: 'Tiket helpdesk dibuat.',
    };
}

/** Tindak lanjut / tutup tiket. */
async function vendorTiketResolve(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_tiket');
    const tenantId = tenantOf(ctx);
    const tiketId = requireUuid(params.vendor_tiket_id);
    const statusRaw = String(params.vendor_tiket_status ?? 'resolved').trim().toLowerCase();
    const allowed = ['in_progress', 'resolved', 'closed'];
    if (!allowed.includes(statusRaw)) {
        throw errValidate(VENDOR_MSG.TIKET_STATUS);
    }
    const catatan = String(params.catatan ?? '').trim() || null;

    const tiket = await knex('vendor_tiket')
        .where({ vendor_tiket_id: tiketId, tenant_id: tenantId })
        .first();
    if (!tiket) {
        throw errValidate(VENDOR_MSG.NOT_FOUND);
    }

    const vendorId = String((tiket as { vendor_id: string }).vendor_id);

    await knex('vendor_tiket').where({ vendor_tiket_id: tiketId }).update({
        vendor_tiket_status: statusRaw,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
        approved_by: statusRaw === 'resolved' || statusRaw === 'closed' ? ctx.userId : null,
    });

    await writeRiwayat(knex, {
        tenantId,
        vendorId,
        kejadian: 'tiket_resolve',
        catatan: catatan ?? `Status → ${statusRaw}`,
        userId: ctx.userId,
    });

    const pic = await primaryVendorUserId(knex, vendorId);
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul: `Tiket helpdesk: ${statusRaw}`,
            pesan: catatan ?? undefined,
            entity_id: vendorId,
        });
    }

    return {
        result: { ok: true, vendor_tiket_id: tiketId, vendor_tiket_status: statusRaw },
        message: 'Tiket diperbarui.',
    };
}

/** Kirim pemberitahuan massal ke PIC vendor aktif (atau daftar terpilih). */
async function vendorBlastSend(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    if (!flags.blast_vendor_enabled) {
        throw errValidate(VENDOR_MSG.BLAST_DISABLED);
    }
    const judul = requireText(params.vendor_blast_judul, VENDOR_MSG.BLAST_REQUIRED);
    const pesan = requireText(params.vendor_blast_pesan, VENDOR_MSG.BLAST_REQUIRED);

    let q = knex('vendor_user as vu')
        .join('vendor as v', 'v.vendor_id', 'vu.vendor_id')
        .where({ 'v.tenant_id': tenantId, 'vu.vendor_user_utama': true })
        .andWhere('v.vendor_status', 'active')
        .select('vu.user_id', 'v.vendor_id');

    const ids = Array.isArray(params.vendor_ids) ? params.vendor_ids.map((x) => String(x)) : [];
    if (ids.length) {
        q = q.whereIn('v.vendor_id', ids);
    }

    const targets = await q;
    let sent = 0;
    for (const row of targets as { user_id?: string; vendor_id?: string }[]) {
        const uid = String(row.user_id ?? '').trim();
        if (!uid) continue;
        await notifySafe(knex, {
            user_id: uid,
            judul,
            pesan,
            entity_id: row.vendor_id ?? undefined,
        });
        sent += 1;
    }

    const blastId = randomUUID();
    if (await knex.schema.hasTable('vendor_blast')) {
        await knex('vendor_blast').insert({
            vendor_blast_id: blastId,
            tenant_id: tenantId,
            vendor_blast_judul: judul,
            vendor_blast_pesan: pesan,
            vendor_blast_jumlah: sent,
            created_by: ctx.userId,
        });
    }

    return {
        result: { ok: true, vendor_blast_id: blastId, sent },
        message: sent > 0 ? `Pemberitahuan terkirim ke ${sent} penyedia.` : 'Tidak ada penerima aktif.',
    };
}

/** Handler modul vendor. */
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
        case 'vendor_list':
            return vendorList(knex, ctx, params);
        case 'vendor_get':
            return vendorGet(knex, ctx, params);
        case 'vendor_insert':
            return vendorInsert(knex, ctx, params);
        case 'vendor_update':
            return vendorUpdate(knex, ctx, params);
        case 'vendor_verify':
            return vendorVerify(knex, ctx, params);
        case 'vendor_blacklist':
            return vendorBlacklist(knex, ctx, params);
        case 'vendor_skor_submit':
            return vendorSkorSubmit(knex, ctx, params);
        case 'vendor_tiket_create':
            return vendorTiketCreate(knex, ctx, params);
        case 'vendor_tiket_resolve':
            return vendorTiketResolve(knex, ctx, params);
        case 'vendor_blast_send':
            return vendorBlastSend(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };

/** Re-export helper untuk tes / konsumen modul. */
export { resolveVendorId, userHasGroup };
