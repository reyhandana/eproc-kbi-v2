import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { startApproval } from '../_shared/eprocApproval.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    canDecideBast,
    canEditTop,
    canHandoffLegal,
    canReturnLegal,
    canSubmitBast,
    canTutupSimpleSpk,
    KONTRAK_MSG,
    isPgCheckViolation,
    isPgUniqueViolation,
    parseOptionalDate,
    parseOptionalDateTime,
    parseOptionalNumber,
    parseOptionalUuid,
    parseTerminJson,
    requireText,
    requireUuid,
    requireVersiTipe,
    resolveKontrakPola,
    TOP_EDIT_GROUPS,
} from './helpers.js';
import { kontrakSayaGet, kontrakSayaList } from './saya.js';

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
        throw errValidate(KONTRAK_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(KONTRAK_MSG.NOT_AVAILABLE);
    }
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(KONTRAK_MSG.UNIQUE_CONFLICT);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(KONTRAK_MSG.CHECK_FAILED);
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
            module_id: 'kontrak',
            entity_type: params.entity_type ?? 'kontrak',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Ambil group_id user dari fw_group_has_users (untuk gate ToP). */
async function fetchUserGroupIds(knex: Knex, userId: string): Promise<string[]> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) {
        return [...TOP_EDIT_GROUPS];
    }
    const rows = await knex('fw_group_has_users').where({ user_id: userId }).select('group_id');
    return (rows as { group_id: string }[]).map((r) => String(r.group_id));
}

/** Ambil kontrak milik tenant. */
async function fetchKontrak(
    knex: Knex,
    tenantId: string,
    kontrakId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('contract')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .first();
    if (!row) {
        throw errValidate(KONTRAK_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Ambil paket milik tenant. */
async function fetchPaket(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, 'paket');
    const row = await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(KONTRAK_MSG.PAKET_NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Notifikasi semua anggota grup RBAC (non-kritis). */
async function notifyGroupMembers(
    knex: Knex,
    groupId: string,
    exceptUserId: string,
    judul: string,
    pesan: string,
    entityType: string,
    entityId: string,
): Promise<void> {
    if (!(await knex.schema.hasTable('fw_group_has_users'))) {
        return;
    }
    const members = await knex('fw_group_has_users')
        .where({ group_id: groupId })
        .select('user_id');
    for (const m of members as { user_id: string }[]) {
        const uid = String(m.user_id ?? '').trim();
        if (uid !== '' && uid !== exceptUserId) {
            await notifySafe(knex, {
                user_id: uid,
                judul,
                pesan,
                entity_type: entityType,
                entity_id: entityId,
            });
        }
    }
}

/** Notifikasi PIC aktif paket (bila ada). */
async function notifyPics(
    knex: Knex,
    tenantId: string,
    paketId: string,
    exceptUserId: string,
    judul: string,
    pesan: string,
    entityId: string,
): Promise<void> {
    if (!(await knex.schema.hasTable('pic'))) {
        return;
    }
    const pics = await knex('pic')
        .where({ paket_id: paketId, tenant_id: tenantId, pic_status: 'aktif' })
        .select('user_id');
    for (const pic of pics as { user_id: string }[]) {
        if (pic.user_id && pic.user_id !== exceptUserId) {
            await notifySafe(knex, {
                user_id: pic.user_id,
                judul,
                pesan,
                entity_type: 'bast',
                entity_id: entityId,
            });
        }
    }
}

/** Ringkasan modul + list kontrak paginasi. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();

    let kontrakCount = 0;
    let bastSubmitted = 0;
    if (await knex.schema.hasTable('contract')) {
        const row = await knex('contract').where({ tenant_id: tenantId }).count('* as c').first();
        kontrakCount = Number((row as { c?: unknown })?.c ?? 0);
    }
    if (await knex.schema.hasTable('bast')) {
        const row = await knex('bast')
            .where({ tenant_id: tenantId, bast_status: 'submitted' })
            .count('* as c')
            .first();
        bastSubmitted = Number((row as { c?: unknown })?.c ?? 0);
    }

    if (!(await knex.schema.hasTable('contract'))) {
        return {
            summary: { kontrak: kontrakCount, bast_submitted: bastSubmitted },
            ...listResponse([], 0, page, limit),
        };
    }

    let q = knex('contract as k')
        .leftJoin('paket as p', 'p.paket_id', 'k.paket_id')
        .leftJoin('vendor as v', 'v.vendor_id', 'k.vendor_id')
        .where({ 'k.tenant_id': tenantId });
    q = applyKeywordIlike(q, keyword, [
        'p.paket_judul',
        'v.vendor_nama',
        'k.contract_nomor',
        'k.contract_status',
    ]);

    const countRow = await q.clone().countDistinct('k.contract_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);

    const rows = await q
        .clone()
        .orderBy('k.updated_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(
            'k.contract_id',
            'k.paket_id',
            'k.vendor_id',
            'k.contract_nomor',
            'k.contract_nilai',
            'k.contract_status',
            'k.contract_pola_penutupan',
            'k.contract_selesai',
            'k.updated_at',
            'p.paket_judul',
            'v.vendor_nama',
        );

    return {
        summary: { kontrak: kontrakCount, bast_submitted: bastSubmitted },
        result: rows,
        total,
        page,
        limit,
        pages: limit > 0 ? Math.ceil(total / limit) : 0,
    };
}

/** Daftar kontrak (filter status / jatuh tempo). */
async function kontrakList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'contract');
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const paketId = parseOptionalUuid(params.paket_id);
    const status = String(params.contract_status ?? '').trim();
    /** Filter jatuh tempo: true | 1 | '1' — selesai ≤ hari ini + days_ahead. */
    const jatuhTempoRaw = params.jatuh_tempo;
    const jatuhTempo =
        jatuhTempoRaw === true ||
        jatuhTempoRaw === 1 ||
        String(jatuhTempoRaw ?? '').trim() === '1' ||
        String(jatuhTempoRaw ?? '').trim().toLowerCase() === 'true';
    const daysAhead = Math.max(0, Number(params.days_ahead ?? 0) || 0);

    let q = knex('contract as k')
        .leftJoin('paket as p', 'p.paket_id', 'k.paket_id')
        .leftJoin('vendor as v', 'v.vendor_id', 'k.vendor_id')
        .where({ 'k.tenant_id': tenantId });

    if (paketId) {
        q = q.andWhere({ 'k.paket_id': paketId });
    }
    if (status !== '') {
        q = q.andWhere({ 'k.contract_status': status });
    }
    if (jatuhTempo) {
        /** Batas tanggal kalender: hari ini + days_ahead (UTC). */
        const now = new Date();
        const limitDate = new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysAhead),
        );
        const ymd = limitDate.toISOString().slice(0, 10);
        q = q.whereNotNull('k.contract_selesai').andWhere('k.contract_selesai', '<=', ymd);
    }
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'v.vendor_nama', 'k.contract_nomor']);

    const countRow = await q.clone().countDistinct('k.contract_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);

    const rows = await q
        .clone()
        .orderBy('k.contract_selesai', 'asc')
        .orderBy('k.updated_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(
            'k.contract_id',
            'k.paket_id',
            'k.vendor_id',
            'k.contract_nomor',
            'k.contract_nilai',
            'k.contract_mulai',
            'k.contract_selesai',
            'k.contract_status',
            'k.contract_pola_penutupan',
            'k.updated_at',
            'k.created_at',
            'p.paket_judul',
            'v.vendor_nama',
        );

    return listResponse(rows, total, page, limit);
}

/** Detail kontrak + versi + closure (PO/Agreement/BAST). */
async function kontrakGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'contract');
    const tenantId = tenantOf(ctx);
    const kontrakId = parseOptionalUuid(params.contract_id);
    const paketId = parseOptionalUuid(params.paket_id);

    if (!kontrakId && !paketId) {
        throw errValidate(KONTRAK_MSG.REQUIRED_FIELD);
    }

    let q = knex('contract as k')
        .leftJoin('paket as p', 'p.paket_id', 'k.paket_id')
        .leftJoin('vendor as v', 'v.vendor_id', 'k.vendor_id')
        .where({ 'k.tenant_id': tenantId });

    if (kontrakId) {
        q = q.andWhere({ 'k.contract_id': kontrakId });
    } else {
        q = q.andWhere({ 'k.paket_id': paketId });
    }

    const row = await q
        .select(
            'k.contract_id',
            'k.tenant_id',
            'k.paket_id',
            'k.vendor_id',
            'k.contract_pola_penutupan',
            'k.contract_nomor',
            'k.contract_nilai',
            'k.contract_mulai',
            'k.contract_selesai',
            'k.contract_status',
            'k.created_by',
            'k.updated_by',
            'k.approved_by',
            'k.created_at',
            'k.updated_at',
            'p.paket_judul',
            'p.paket_hps',
            'v.vendor_nama',
        )
        .first();

    if (!row) {
        throw errValidate(KONTRAK_MSG.NOT_FOUND);
    }

    const id = String((row as { contract_id: string }).contract_id);

    let versi: unknown[] = [];
    if (await knex.schema.hasTable('contract_version')) {
        versi = await knex('contract_version')
            .where({ contract_id: id, tenant_id: tenantId })
            .orderBy('contract_version_nomor', 'asc')
            .select('*');
    }

    let poSpk: Record<string, unknown> | null = null;
    if (await knex.schema.hasTable('po_spk')) {
        const po = await knex('po_spk').where({ contract_id: id, tenant_id: tenantId }).first();
        if (po) {
            poSpk = {
                ...po,
                po_spk_termin: parseTerminJson(
                    (po as { po_spk_termin?: unknown }).po_spk_termin,
                ),
            };
        }
    }

    let agreement: Record<string, unknown> | null = null;
    if (await knex.schema.hasTable('agreement')) {
        agreement =
            ((await knex('agreement')
                .where({ contract_id: id, tenant_id: tenantId })
                .first()) as Record<string, unknown> | undefined) ?? null;
    }

    let bastRows: unknown[] = [];
    if (await knex.schema.hasTable('bast')) {
        bastRows = await knex('bast')
            .where({ contract_id: id, tenant_id: tenantId })
            .orderBy('created_at', 'desc')
            .select('*');
    }

    let kontrakLegal: Record<string, unknown> | null = null;
    if (await knex.schema.hasTable('contract_legal')) {
        kontrakLegal =
            ((await knex('contract_legal')
                .where({ contract_id: id, tenant_id: tenantId })
                .orderBy('updated_at', 'desc')
                .first()) as Record<string, unknown> | undefined) ?? null;
    }

    let kickOffRows: unknown[] = [];
    if (await knex.schema.hasTable('kick_off')) {
        kickOffRows = await knex('kick_off')
            .where({ contract_id: id, tenant_id: tenantId })
            .orderBy('kick_off_jadwal', 'asc')
            .select('*');
    }

    return {
        ...row,
        versi,
        po_spk: poSpk,
        agreement,
        bast: bastRows,
        contract_legal: kontrakLegal,
        kick_off: kickOffRows,
    };
}

/**
 * Buat kontrak dari penetapan ditetapkan.
 * Salin vendor pemenang + nilai (paket_hps / override); pola dari flag tenant.
 */
async function kontrakInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'contract');
    await assertTable(knex, 'penetapan');
    const tenantId = tenantOf(ctx);
    const paketId = requireUuid(params.paket_id, KONTRAK_MSG.PAKET_REQUIRED);
    const paket = await fetchPaket(knex, tenantId, paketId);

    const penetapan = await knex('penetapan')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first();
    if (!penetapan) {
        throw errValidate(KONTRAK_MSG.PENETAPAN_REQUIRED);
    }
    const pn = penetapan as {
        penetapan_status?: string;
        vendor_id_pemenang?: string;
    };
    if (String(pn.penetapan_status ?? '').trim() !== 'ditetapkan') {
        throw errValidate(KONTRAK_MSG.PENETAPAN_NOT_DITETAPKAN);
    }
    const vendorId = String(pn.vendor_id_pemenang ?? '').trim();
    if (vendorId === '') {
        throw errValidate(KONTRAK_MSG.VENDOR_REQUIRED);
    }

    const existing = await knex('contract')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first();
    if (existing) {
        throw errValidate(KONTRAK_MSG.ALREADY_EXISTS);
    }

    const flags = await loadFlags(knex, tenantId);
    const pola = resolveKontrakPola(flags.contract_closure_pattern);

    const nilaiOverride = parseOptionalNumber(params.contract_nilai);
    const nilaiPaket = parseOptionalNumber((paket as { paket_hps?: unknown }).paket_hps);
    const kontrakNilai = nilaiOverride ?? nilaiPaket;

    const kontrakNomor =
        params.contract_nomor != null && String(params.contract_nomor).trim() !== ''
            ? String(params.contract_nomor).trim()
            : null;
    const kontrakMulai = parseOptionalDate(params.contract_mulai);
    const kontrakSelesai = parseOptionalDate(params.contract_selesai);

    const id = randomUUID();
    const now = new Date();

    try {
        await knex('contract').insert({
            contract_id: id,
            tenant_id: tenantId,
            paket_id: paketId,
            vendor_id: vendorId,
            contract_pola_penutupan: pola,
            contract_nomor: kontrakNomor,
            contract_nilai: kontrakNilai,
            contract_mulai: kontrakMulai,
            contract_selesai: kontrakSelesai,
            contract_status: 'draft',
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });

        await audit(knex, ctx, tenantId, 'kontrak', id, 'insert', null, {
            paket_id: paketId,
            vendor_id: vendorId,
            contract_pola_penutupan: pola,
            contract_status: 'draft',
        });

        await notifySafe(knex, {
            user_id: ctx.userId,
            judul: 'Kontrak dibuat',
            pesan: 'Kontrak baru dibuat dari penetapan pemenang.',
            entity_type: 'kontrak',
            entity_id: id,
        });

        return {
            result: {
                ok: true,
                contract_id: id,
                paket_id: paketId,
                vendor_id: vendorId,
                contract_pola_penutupan: pola,
                contract_status: 'draft',
            },
            message: 'Kontrak dibuat.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Tambah versi dokumen kontrak. */
async function kontrakVersiAdd(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'contract_version');
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    await fetchKontrak(knex, tenantId, kontrakId);

    const tipe = requireVersiTipe(params.contract_version_tipe);
    const url =
        params.contract_version_url != null && String(params.contract_version_url).trim() !== ''
            ? String(params.contract_version_url).trim()
            : null;

    let nomor = parseOptionalNumber(params.contract_version_nomor);
    if (nomor == null) {
        const maxRow = await knex('contract_version')
            .where({ contract_id: kontrakId, tenant_id: tenantId })
            .max('contract_version_nomor as m')
            .first();
        nomor = Number((maxRow as { m?: unknown })?.m ?? 0) + 1;
    }
    if (!Number.isInteger(nomor) || nomor < 1) {
        throw errValidate(KONTRAK_MSG.VERSI_REQUIRED);
    }

    const id = randomUUID();
    const now = new Date();

    try {
        await knex('contract_version').insert({
            contract_version_id: id,
            tenant_id: tenantId,
            contract_id: kontrakId,
            contract_version_nomor: nomor,
            contract_version_tipe: tipe,
            contract_version_url: url,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });

        await audit(knex, ctx, tenantId, 'kontrak_versi', id, 'versi_add', null, {
            contract_id: kontrakId,
            contract_version_nomor: nomor,
            contract_version_tipe: tipe,
        });

        return {
            result: {
                ok: true,
                contract_version_id: id,
                contract_id: kontrakId,
                contract_version_nomor: nomor,
                contract_version_tipe: tipe,
            },
            message: 'Versi dokumen ditambahkan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Buat/ubah PO/SPK + ToP JSONB. */
async function poSpkUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'po_spk');
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    await fetchKontrak(knex, tenantId, kontrakId);

    const nominal = parseOptionalNumber(params.po_spk_nominal);
    const ruangLingkup =
        params.po_spk_ruang_lingkup != null
            ? String(params.po_spk_ruang_lingkup).trim() || null
            : undefined;
    const statusRaw = String(params.po_spk_status ?? '').trim();
    const status =
        statusRaw !== '' && ['draft', 'issued', 'aktif', 'selesai'].includes(statusRaw)
            ? statusRaw
            : undefined;

    const hasTerminKey = Object.prototype.hasOwnProperty.call(params, 'po_spk_termin');
    let terminValue: unknown = undefined;
    if (hasTerminKey) {
        const groups = await fetchUserGroupIds(knex, ctx.userId);
        if (!canEditTop(groups)) {
            throw errValidate(KONTRAK_MSG.TOP_FORBIDDEN);
        }
        terminValue = parseTerminJson(params.po_spk_termin);
    }

    const now = new Date();
    const existing = await knex('po_spk')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .first();

    try {
        if (existing) {
            const id = (existing as { po_spk_id: string }).po_spk_id;
            const patch: Record<string, unknown> = {
                updated_by: ctx.userId,
                updated_at: now,
            };
            if (nominal !== null && params.po_spk_nominal !== undefined) {
                patch.po_spk_nominal = nominal;
            }
            if (ruangLingkup !== undefined) {
                patch.po_spk_ruang_lingkup = ruangLingkup;
            }
            if (status !== undefined) {
                patch.po_spk_status = status;
            }
            if (hasTerminKey) {
                patch.po_spk_termin =
                    terminValue == null ? null : JSON.stringify(terminValue);
            }

            await knex('po_spk').where({ po_spk_id: id }).update(patch);

            /** Naikkan status kontrak draft → berjalan saat PO diisi. */
            await knex('contract')
                .where({ contract_id: kontrakId, contract_status: 'draft' })
                .update({
                    contract_status: 'active',
                    updated_by: ctx.userId,
                    updated_at: now,
                });

            return {
                result: { ok: true, po_spk_id: id, contract_id: kontrakId },
                message: 'PO/SPK diperbarui.',
            };
        }

        const id = randomUUID();
        await knex('po_spk').insert({
            po_spk_id: id,
            tenant_id: tenantId,
            contract_id: kontrakId,
            po_spk_nominal: nominal,
            po_spk_ruang_lingkup: ruangLingkup ?? null,
            po_spk_termin:
                hasTerminKey && terminValue != null
                    ? JSON.stringify(terminValue)
                    : null,
            po_spk_status: status ?? 'draft',
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });

        await knex('contract')
            .where({ contract_id: kontrakId, contract_status: 'draft' })
            .update({
                contract_status: 'active',
                updated_by: ctx.userId,
                updated_at: now,
            });

        return {
            result: { ok: true, po_spk_id: id, contract_id: kontrakId },
            message: 'PO/SPK disimpan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Buat/ubah Agreement. */
async function agreementUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'agreement');
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    await fetchKontrak(knex, tenantId, kontrakId);

    const url =
        params.agreement_url != null ? String(params.agreement_url).trim() || null : undefined;
    const ttd = parseOptionalDate(params.agreement_tanggal_tanda_tangan);
    const now = new Date();

    const existing = await knex('agreement')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .first();

    try {
        if (existing) {
            const id = (existing as { agreement_id: string }).agreement_id;
            const patch: Record<string, unknown> = {
                updated_by: ctx.userId,
                updated_at: now,
            };
            if (url !== undefined) {
                patch.agreement_url = url;
            }
            if (params.agreement_tanggal_tanda_tangan !== undefined) {
                patch.agreement_tanggal_tanda_tangan = ttd;
            }
            await knex('agreement').where({ agreement_id: id }).update(patch);
            return {
                result: { ok: true, agreement_id: id, contract_id: kontrakId },
                message: 'Agreement diperbarui.',
            };
        }

        const id = randomUUID();
        await knex('agreement').insert({
            agreement_id: id,
            tenant_id: tenantId,
            contract_id: kontrakId,
            agreement_url: url ?? null,
            agreement_tanggal_tanda_tangan: ttd,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });

        return {
            result: { ok: true, agreement_id: id, contract_id: kontrakId },
            message: 'Agreement disimpan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Ajukan BAST (draft/rejected → submitted); opsional startApproval. */
async function bastSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bast');
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    const kontrak = await fetchKontrak(knex, tenantId, kontrakId);
    const dokumenUrl = requireText(
        params.bast_dokumen_url,
        KONTRAK_MSG.BAST_DOKUMEN_REQUIRED,
    );
    const pemeriksa =
        params.bast_pemeriksa_user_id != null &&
        String(params.bast_pemeriksa_user_id).trim() !== ''
            ? String(params.bast_pemeriksa_user_id).trim()
            : null;

    const now = new Date();
    let existing = await knex('bast')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .orderBy('created_at', 'desc')
        .first();

    try {
        let bastId: string;
        if (existing) {
            const st = String((existing as { bast_status?: string }).bast_status ?? '');
            if (!canSubmitBast(st)) {
                throw errValidate(KONTRAK_MSG.BAST_STATUS_ILLEGAL);
            }
            bastId = (existing as { bast_id: string }).bast_id;
            await knex('bast').where({ bast_id: bastId }).update({
                bast_dokumen_url: dokumenUrl,
                bast_dikirim_pada: now,
                bast_status: 'submitted',
                bast_pemeriksa_user_id: pemeriksa,
                updated_by: ctx.userId,
                updated_at: now,
            });
        } else {
            bastId = randomUUID();
            await knex('bast').insert({
                bast_id: bastId,
                tenant_id: tenantId,
                contract_id: kontrakId,
                bast_dokumen_url: dokumenUrl,
                bast_dikirim_pada: now,
                bast_status: 'submitted',
                bast_pemeriksa_user_id: pemeriksa,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
            existing = null;
        }

        let approvalInstanceId: string | null = null;
        try {
            const started = await startApproval(knex, ctx as unknown as EprocCtx, {
                tipeDokumen: 'bast',
                dokumenId: bastId,
                snapshot: {
                    contract_id: kontrakId,
                    bast_dokumen_url: dokumenUrl,
                },
            });
            approvalInstanceId = started.approval_instance_id;
        } catch {
            /* matrix belum ada — BAST tetap submitted; pemeriksa bisa decide langsung */
        }

        await audit(knex, ctx, tenantId, 'bast', bastId, 'submit', existing, {
            bast_status: 'submitted',
            bast_dokumen_url: dokumenUrl,
            approval_instance_id: approvalInstanceId,
        });

        if (pemeriksa && pemeriksa !== ctx.userId) {
            await notifySafe(knex, {
                user_id: pemeriksa,
                judul: 'BAST menunggu pemeriksaan',
                pesan: 'Ada BAST yang diajukan dan menunggu keputusan Anda.',
                entity_type: 'bast',
                entity_id: bastId,
            });
        }

        await notifyPics(
            knex,
            tenantId,
            String(kontrak.paket_id),
            ctx.userId,
            'BAST diajukan',
            'BAST paket Anda telah diajukan untuk pemeriksaan.',
            bastId,
        );

        return {
            result: {
                ok: true,
                bast_id: bastId,
                contract_id: kontrakId,
                bast_status: 'submitted',
                approval_instance_id: approvalInstanceId,
            },
            message: 'BAST diajukan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Setujui BAST (submitted → approved). */
async function bastApprove(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bast');
    const tenantId = tenantOf(ctx);
    const bastId = requireUuid(params.bast_id);

    const existing = await knex('bast')
        .where({ bast_id: bastId, tenant_id: tenantId })
        .first();
    if (!existing) {
        throw errValidate(KONTRAK_MSG.BAST_NOT_FOUND);
    }

    const row = existing as {
        bast_id: string;
        contract_id: string;
        bast_status: string;
        created_by?: string | null;
    };
    if (!canDecideBast(row.bast_status)) {
        throw errValidate(KONTRAK_MSG.BAST_STATUS_ILLEGAL);
    }

    const kontrak = await fetchKontrak(knex, tenantId, row.contract_id);
    const now = new Date();

    await knex('bast').where({ bast_id: bastId }).update({
        bast_status: 'approved',
        approved_by: ctx.userId,
        updated_by: ctx.userId,
        updated_at: now,
    });

    await knex('contract').where({ contract_id: row.contract_id }).update({
        contract_status: 'completed',
        updated_by: ctx.userId,
        updated_at: now,
    });

    await audit(knex, ctx, tenantId, 'bast', bastId, 'approve', existing, {
        bast_status: 'approved',
    });

    if (row.created_by && row.created_by !== ctx.userId) {
        await notifySafe(knex, {
            user_id: row.created_by,
            judul: 'BAST disetujui',
            pesan: 'BAST Anda telah disetujui. Kinerja vendor dapat dilanjutkan di modul terkait.',
            entity_type: 'bast',
            entity_id: bastId,
        });
    }

    await notifyPics(
        knex,
        tenantId,
        String(kontrak.paket_id),
        ctx.userId,
        'BAST disetujui',
        'BAST paket telah disetujui.',
        bastId,
    );

    return {
        result: {
            ok: true,
            bast_id: bastId,
            contract_id: row.contract_id,
            bast_status: 'approved',
        },
        message: 'BAST disetujui.',
    };
}

/** Tolak BAST (submitted → rejected). */
async function bastReject(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'bast');
    const tenantId = tenantOf(ctx);
    const bastId = requireUuid(params.bast_id);

    const existing = await knex('bast')
        .where({ bast_id: bastId, tenant_id: tenantId })
        .first();
    if (!existing) {
        throw errValidate(KONTRAK_MSG.BAST_NOT_FOUND);
    }

    const row = existing as {
        bast_id: string;
        contract_id: string;
        bast_status: string;
        created_by?: string | null;
    };
    if (!canDecideBast(row.bast_status)) {
        throw errValidate(KONTRAK_MSG.BAST_STATUS_ILLEGAL);
    }

    const kontrak = await fetchKontrak(knex, tenantId, row.contract_id);
    const now = new Date();

    await knex('bast').where({ bast_id: bastId }).update({
        bast_status: 'rejected',
        updated_by: ctx.userId,
        updated_at: now,
    });

    await audit(knex, ctx, tenantId, 'bast', bastId, 'reject', existing, {
        bast_status: 'rejected',
    });

    if (row.created_by && row.created_by !== ctx.userId) {
        await notifySafe(knex, {
            user_id: row.created_by,
            judul: 'BAST ditolak',
            pesan: 'BAST Anda ditolak. Perbaiki dokumen lalu ajukan kembali.',
            entity_type: 'bast',
            entity_id: bastId,
        });
    }

    await notifyPics(
        knex,
        tenantId,
        String(kontrak.paket_id),
        ctx.userId,
        'BAST ditolak',
        'BAST paket ditolak dan perlu diajukan ulang.',
        bastId,
    );

    return {
        result: {
            ok: true,
            bast_id: bastId,
            contract_id: row.contract_id,
            bast_status: 'rejected',
        },
        message: 'BAST ditolak.',
    };
}

/** Handoff kontrak ke Legal (pola A). */
async function kontrakHandoffLegal(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'contract_legal');
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    const kontrak = await fetchKontrak(knex, tenantId, kontrakId);

    const pola = String(kontrak.contract_pola_penutupan ?? '').trim();
    if (pola !== 'legal_handoff') {
        throw errValidate(KONTRAK_MSG.POLA_ILLEGAL);
    }

    const existing = await knex('contract_legal')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .first();
    const legalStatus = existing
        ? String((existing as { contract_legal_status?: string }).contract_legal_status ?? '')
        : 'draft';
    if (!canHandoffLegal(pola, String(kontrak.contract_status ?? ''), legalStatus)) {
        throw errValidate(KONTRAK_MSG.LEGAL_STATUS_ILLEGAL);
    }

    const tanggal = parseOptionalDate(params.contract_legal_tanggal) ?? new Date().toISOString().slice(0, 10);
    const now = new Date();

    try {
        let legalId: string;
        if (existing) {
            legalId = (existing as { contract_legal_id: string }).contract_legal_id;
            await knex('contract_legal').where({ contract_legal_id: legalId }).update({
                contract_legal_tanggal: tanggal,
                contract_legal_status: 'handoff',
                contract_legal_alasan_kembali: null,
                updated_by: ctx.userId,
                updated_at: now,
            });
        } else {
            legalId = randomUUID();
            await knex('contract_legal').insert({
                contract_legal_id: legalId,
                tenant_id: tenantId,
                contract_id: kontrakId,
                contract_legal_tanggal: tanggal,
                contract_legal_status: 'handoff',
                contract_legal_alasan_kembali: null,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        }

        await knex('contract')
            .where({ contract_id: kontrakId })
            .update({
                contract_status: 'active',
                updated_by: ctx.userId,
                updated_at: now,
            });

        await audit(knex, ctx, tenantId, 'kontrak_legal', legalId, 'handoff', existing, {
            contract_id: kontrakId,
            contract_legal_status: 'handoff',
        });

        await notifyGroupMembers(
            knex,
            'legal',
            ctx.userId,
            'Kontrak menunggu review Legal',
            'Dokumen kontrak diajukan untuk review Tim Legal.',
            'kontrak_legal',
            legalId,
        );

        return {
            result: {
                ok: true,
                contract_legal_id: legalId,
                contract_id: kontrakId,
                contract_legal_status: 'handoff',
            },
            message: 'Kontrak diserahkan ke Legal.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Kembalikan kontrak dari Legal ke Tim Pengadaan (pola A). */
async function kontrakReturnLegal(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'contract_legal');
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    const kontrak = await fetchKontrak(knex, tenantId, kontrakId);

    if (String(kontrak.contract_pola_penutupan ?? '').trim() !== 'legal_handoff') {
        throw errValidate(KONTRAK_MSG.POLA_ILLEGAL);
    }

    const existing = await knex('contract_legal')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .first();
    if (!existing) {
        throw errValidate(KONTRAK_MSG.LEGAL_NOT_FOUND);
    }

    const legalStatus = String(
        (existing as { contract_legal_status?: string }).contract_legal_status ?? '',
    );
    if (!canReturnLegal(legalStatus)) {
        throw errValidate(KONTRAK_MSG.LEGAL_STATUS_ILLEGAL);
    }

    const alasan = requireText(params.contract_legal_alasan_kembali, KONTRAK_MSG.RETURN_ALASAN_REQUIRED);
    const now = new Date();
    const legalId = (existing as { contract_legal_id: string }).contract_legal_id;

    await knex('contract_legal').where({ contract_legal_id: legalId }).update({
        contract_legal_status: 'dikembalikan',
        contract_legal_alasan_kembali: alasan,
        updated_by: ctx.userId,
        updated_at: now,
    });

    await audit(knex, ctx, tenantId, 'kontrak_legal', legalId, 'return', existing, {
        contract_legal_status: 'dikembalikan',
        contract_legal_alasan_kembali: alasan,
    });

    await notifyGroupMembers(
        knex,
        'tim-pengadaan',
        ctx.userId,
        'Kontrak dikembalikan dari Legal',
        alasan,
        'kontrak_legal',
        legalId,
    );

    return {
        result: {
            ok: true,
            contract_legal_id: legalId,
            contract_id: kontrakId,
            contract_legal_status: 'dikembalikan',
        },
        message: 'Kontrak dikembalikan ke Tim Pengadaan.',
    };
}

/** Daftar Kick Off per kontrak. */
async function kickOffList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'kick_off');
    const tenantId = tenantOf(ctx);
    const kontrakId = parseOptionalUuid(params.contract_id);

    let q = knex('kick_off').where({ tenant_id: tenantId });
    if (kontrakId) {
        q = q.andWhere({ contract_id: kontrakId });
    }

    const rows = await q.orderBy('kick_off_jadwal', 'asc').select('*');
    return rows;
}

/** Buat/ubah Kick Off (jadwal + notulen). */
async function kickOffUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'kick_off');
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    await fetchKontrak(knex, tenantId, kontrakId);

    const jadwal = parseOptionalDateTime(params.kick_off_jadwal);
    const notulenUrl =
        params.kick_off_notulen_url != null
            ? String(params.kick_off_notulen_url).trim() || null
            : undefined;
    const now = new Date();

    const existing = await knex('kick_off')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .first();

    try {
        if (existing) {
            const id = (existing as { kick_off_id: string }).kick_off_id;
            const patch: Record<string, unknown> = {
                updated_by: ctx.userId,
                updated_at: now,
            };
            if (params.kick_off_jadwal !== undefined) {
                patch.kick_off_jadwal = jadwal;
            }
            if (notulenUrl !== undefined) {
                patch.kick_off_notulen_url = notulenUrl;
            }
            await knex('kick_off').where({ kick_off_id: id }).update(patch);
            return {
                result: { ok: true, kick_off_id: id, contract_id: kontrakId },
                message: 'Kick Off diperbarui.',
            };
        }

        const id = randomUUID();
        await knex('kick_off').insert({
            kick_off_id: id,
            tenant_id: tenantId,
            contract_id: kontrakId,
            kick_off_jadwal: jadwal,
            kick_off_notulen_url: notulenUrl ?? null,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });

        return {
            result: { ok: true, kick_off_id: id, contract_id: kontrakId },
            message: 'Kick Off disimpan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Tutup kontrak pola C (simple_spk) setelah ada versi dokumen. */
async function kontrakTutupSimple(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const kontrakId = requireUuid(params.contract_id);
    const kontrak = await fetchKontrak(knex, tenantId, kontrakId);

    let versiCount = 0;
    if (await knex.schema.hasTable('contract_version')) {
        const row = await knex('contract_version')
            .where({ contract_id: kontrakId, tenant_id: tenantId })
            .count('* as c')
            .first();
        versiCount = Number((row as { c?: unknown })?.c ?? 0);
    }

    if (
        !canTutupSimpleSpk(
            String(kontrak.contract_pola_penutupan ?? ''),
            String(kontrak.contract_status ?? ''),
            versiCount,
        )
    ) {
        if (String(kontrak.contract_pola_penutupan ?? '').trim() !== 'simple_spk') {
            throw errValidate(KONTRAK_MSG.POLA_ILLEGAL);
        }
        if (versiCount < 1) {
            throw errValidate(KONTRAK_MSG.SIMPLE_VERSI_REQUIRED);
        }
        throw errValidate(KONTRAK_MSG.KONTRAK_ALREADY_SELESAI);
    }

    const now = new Date();
    await knex('contract').where({ contract_id: kontrakId }).update({
        contract_status: 'completed',
        updated_by: ctx.userId,
        updated_at: now,
    });

    await audit(knex, ctx, tenantId, 'kontrak', kontrakId, 'tutup_simple', kontrak, {
        contract_status: 'completed',
    });

    return {
        result: {
            ok: true,
            contract_id: kontrakId,
            contract_status: 'completed',
        },
        message: 'Kontrak ditutup (pola SPK sederhana).',
    };
}

/** Picklist paket dengan penetapan ditetapkan dan belum punya kontrak. */
async function kontrakPaketPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'paket');
    await assertTable(knex, 'penetapan');
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('paket as p')
        .innerJoin('penetapan as pn', function () {
            this.on('pn.paket_id', '=', 'p.paket_id').andOn(
                'pn.tenant_id',
                '=',
                'p.tenant_id',
            );
        })
        .leftJoin('vendor as v', 'v.vendor_id', 'pn.vendor_id_pemenang')
        .where({
            'p.tenant_id': tenantId,
            'pn.penetapan_status': 'ditetapkan',
        });

    if (await knex.schema.hasTable('contract')) {
        q = q.whereNotExists(function () {
            this.select(knex.raw(1))
                .from('contract as k')
                .whereRaw('k.paket_id = p.paket_id')
                .andWhereRaw('k.tenant_id = p.tenant_id');
        });
    }

    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'v.vendor_nama']);

    return q
        .orderBy('p.paket_judul', 'asc')
        .limit(100)
        .select(
            'p.paket_id',
            'p.paket_judul',
            'p.paket_hps',
            'p.paket_status',
            'pn.vendor_id_pemenang',
            'v.vendor_nama',
            'pn.penetapan_status',
        );
}

/** Catat TTE internal pada dokumen kontrak / agreement / BAST. */
async function kontrakTteSign(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    if (!flags.tte_enabled) {
        throw errValidate(KONTRAK_MSG.TTE_DISABLED);
    }
    if (!(await knex.schema.hasTable('tte_dokumen'))) {
        throw errValidate(KONTRAK_MSG.NOT_AVAILABLE);
    }
    const entitas = String(params.tte_entitas ?? 'kontrak').trim();
    if (!['kontrak', 'agreement', 'bast'].includes(entitas)) {
        throw errValidate(KONTRAK_MSG.TTE_ENTITAS_INVALID);
    }
    const entitasId = requireUuid(params.tte_entitas_id, KONTRAK_MSG.REQUIRED_FIELD);
    const id = randomUUID();
    await knex('tte_dokumen').insert({
        tte_dokumen_id: id,
        tenant_id: tenantId,
        tte_entitas: entitas,
        tte_entitas_id: entitasId,
        tte_status: 'signed',
        tte_provider: 'internal',
        tte_catatan: String(params.tte_catatan ?? '').trim() || null,
        created_by: ctx.userId,
    });
    await audit(knex, ctx, tenantId, 'tte_dokumen', id, 'sign', null, {
        tte_entitas: entitas,
        tte_entitas_id: entitasId,
    });
    return {
        result: { ok: true, tte_dokumen_id: id, tte_status: 'signed' },
        message: 'Tanda tangan elektronik tercatat.',
    };
}

/** Handler modul kontrak. */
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
        case 'kontrak_list':
            return kontrakList(knex, ctx, params);
        case 'kontrak_get':
            return kontrakGet(knex, ctx, params);
        case 'kontrak_insert':
            return kontrakInsert(knex, ctx, params);
        case 'kontrak_versi_add':
            return kontrakVersiAdd(knex, ctx, params);
        case 'po_spk_upsert':
            return poSpkUpsert(knex, ctx, params);
        case 'agreement_upsert':
            return agreementUpsert(knex, ctx, params);
        case 'bast_submit':
            return bastSubmit(knex, ctx, params);
        case 'bast_approve':
            return bastApprove(knex, ctx, params);
        case 'bast_reject':
            return bastReject(knex, ctx, params);
        case 'kontrak_paket_picklist':
            return kontrakPaketPicklist(knex, ctx, params);
        case 'kontrak_handoff_legal':
            return kontrakHandoffLegal(knex, ctx, params);
        case 'kontrak_return_legal':
            return kontrakReturnLegal(knex, ctx, params);
        case 'kick_off_upsert':
            return kickOffUpsert(knex, ctx, params);
        case 'kick_off_list':
            return kickOffList(knex, ctx, params);
        case 'kontrak_tutup_simple':
            return kontrakTutupSimple(knex, ctx, params);
        case 'kontrak_tte_sign':
            return kontrakTteSign(knex, ctx, params);
        case 'kontrak_saya_list':
            return kontrakSayaList(knex, ctx, params);
        case 'kontrak_saya_get':
            return kontrakSayaGet(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
