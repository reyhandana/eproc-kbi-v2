import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import {
    resolveActorInstansiId,
    userJabatanListForModule,
} from '../_shared/eprocRequestWorkContext.js';
import { resolveVendorInstansiId } from '../_shared/eprocVendorHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    TENDER_MSG,
    isMetodeTerbuka,
    isPaketStatusPublik,
    isPgCheckViolation,
    isPgUniqueViolation,
    isVendorOwnDataActor,
    kbliIntersects,
    mergeUndanganVendorIds,
    parseHadir,
    parseOptionalUuid,
    requireSkorNonNegatif,
    requireText,
    requireUuid,
    resolveVendorId,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        return resolveVendorInstansiId(knex, ctx.userId, TENDER_MSG.TENANT);
    }
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(TENDER_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(TENDER_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(TENDER_MSG.ALREADY_JOINED);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(TENDER_MSG.CHECK_FAILED);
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
            module_id: 'tender',
            entity_type: params.entity_type ?? 'tender',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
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

/** Own vendor_id wajib untuk aktor vendor. */
async function requireOwnVendorId(knex: Knex, ctx: Ctx): Promise<string> {
    const own = await resolveVendorId(knex, ctx.userId);
    if (!own) {
        throw errValidate(TENDER_MSG.OWN_VENDOR_MISSING);
    }
    return own;
}

/** Header paket publik milik tenant. */
async function fetchPaketPublik(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where({ 'p.paket_id': paketId })
        .select(
            'p.paket_id',
            'p.instansi_id',
            'p.plan_item_id',
            'p.metode_id',
            'p.paket_judul',
            'p.paket_status',
            'p.paket_hps',
            'm.metode_kode',
            'm.metode_nama',
        )
        .first();
    if (!row) {
        throw errValidate(TENDER_MSG.PAKET_NOT_FOUND);
    }
    if (!isPaketStatusPublik((row as { paket_status?: unknown }).paket_status)) {
        throw errValidate(TENDER_MSG.PAKET_STATUS);
    }
    return row as Record<string, unknown>;
}

/** Detail paket_kbli bila kolom ada. */
async function fetchPaketKbli(knex: Knex, paketId: string): Promise<unknown> {
    if (!(await knex.schema.hasTable('paket_detail'))) {
        return null;
    }
    if (!(await knex.schema.hasColumn('paket_detail', 'paket_kbli'))) {
        return null;
    }
    const detail = await knex('paket_detail').where({ paket_id: paketId }).first();
    return (detail as { paket_kbli?: unknown } | undefined)?.paket_kbli ?? null;
}

/** vendor_kbli dari vendor_detail. */
async function fetchVendorKbli(knex: Knex, vendorId: string): Promise<unknown> {
    if (!(await knex.schema.hasTable('vendor_detail'))) {
        return null;
    }
    const detail = await knex('vendor_detail').where({ vendor_id: vendorId }).first();
    return (detail as { vendor_kbli?: unknown } | undefined)?.vendor_kbli ?? null;
}

/** Pastikan vendor active milik tenant. */
async function assertVendorActive(
    knex: Knex,
    tenantId: string,
    vendorId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('vendor').where({ vendor_id: vendorId, instansi_id: tenantId }).first();
    if (!row) {
        throw errValidate(TENDER_MSG.VENDOR_NOT_FOUND);
    }
    if (String((row as { vendor_status?: unknown }).vendor_status ?? '') !== 'active') {
        throw errValidate(TENDER_MSG.VENDOR_INACTIVE);
    }
    return row as Record<string, unknown>;
}

/** Ringkasan akses modul + list partisipasi. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'tender_undangan');
    await assertTable(knex, 'paket');
    const tenantId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('tender_undangan as tu')
        .join('paket as p', 'p.paket_id', 'tu.paket_id')
        .leftJoin('vendor as v', 'v.vendor_id', 'tu.vendor_id')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where({ 'tu.instansi_id': tenantId });

    if (ownData) {
        if (!ownVendorId) {
            throw errValidate(TENDER_MSG.OWN_VENDOR_MISSING);
        }
        q = q.andWhere({ 'tu.vendor_id': ownVendorId });
    }

    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'v.vendor_nama', 'm.metode_nama']);

    const countRow = await q.clone().clearSelect().clearOrder().countDistinct('tu.tender_undangan_id as c').first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .orderBy('tu.created_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(
            'tu.tender_undangan_id',
            'tu.paket_id',
            'tu.vendor_id',
            'tu.tender_undangan_sumber',
            'tu.tender_undangan_diundang_pada',
            'tu.created_at',
            'p.paket_judul',
            'p.paket_status',
            'v.vendor_nama',
            'm.metode_kode',
            'm.metode_nama',
        );

    return {
        summary: {
            role: ownData ? 'vendor' : 'panitia',
            own_vendor_id: ownVendorId,
            total_partisipasi: total,
        },
        ...listResponse(rows, total, page, limit),
    };
}

/** Portal daftar paket published/berjalan (tanpa HPS untuk vendor). */
async function paketPublikList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'paket');
    const tenantId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    if (ownData && !ownVendorId) {
        throw errValidate(TENDER_MSG.OWN_VENDOR_MISSING);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .leftJoin('paket_detail as pd', 'pd.paket_id', 'p.paket_id')
        .where('p.instansi_id', tenantId)
        .whereIn('p.paket_status', ['published', 'berjalan']);

    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'm.metode_nama', 'm.metode_kode']);

    const selectCols = [
        'p.paket_id',
        'p.paket_judul',
        'p.paket_status',
        'p.plan_item_id',
        'p.metode_id',
        'm.metode_kode',
        'm.metode_nama',
        'pd.paket_tanggal_publish',
        'pd.paket_tanggal_mulai',
    ] as string[];
    if (!ownData) {
        selectCols.push('p.paket_hps');
    }
    if (await knex.schema.hasColumn('paket_detail', 'paket_kbli')) {
        selectCols.push('pd.paket_kbli');
    }

    /** Baris mentah sebelum filter KBLI / paginasi vendor. */
    let rawRows = (await q
        .clone()
        .orderBy('p.updated_at', 'desc')
        .select(...selectCols)) as Record<string, unknown>[];

    // Filter KBLI untuk vendor pada metode terbuka (sembunyikan yang tidak cocok).
    if (ownVendorId) {
        const vendorKbli = await fetchVendorKbli(knex, ownVendorId);
        rawRows = rawRows.filter((row) => {
            const open = isMetodeTerbuka(row.metode_kode, row.metode_nama);
            if (open && !kbliIntersects(row.paket_kbli, vendorKbli)) {
                return false;
            }
            return true;
        });
    }

    const total = rawRows.length;
    const pageRows = rawRows.slice(offset, offset + limit);

    const mapped = pageRows.map((row) => {
        const open = isMetodeTerbuka(row.metode_kode, row.metode_nama);
        const out: Record<string, unknown> = { ...row, metode_terbuka: open };
        if (ownData) {
            delete out.paket_hps;
        }
        return out;
    });

    return listResponse(mapped, total, page, limit);
}

/** Kirim undangan terbatas → tender_undangan sumber=undangan. */
async function undanganKirim(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'tender_undangan');
    await assertTable(knex, 'paket');
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const paket = await fetchPaketPublik(knex, tenantId, paketId);

    const fromRequest: string[] = [];
    // Prefer request_vendor dari semua request terhubung paket (N:M).
    if (await knex.schema.hasTable('paket_request') && (await knex.schema.hasTable('request_vendor'))) {
        const uvRows = await knex('paket_request as pr')
            .join('request_vendor as rv', 'rv.request_id', 'pr.request_id')
            .where({ 'pr.paket_id': paketId })
            .select('rv.vendor_id');
        for (const r of uvRows) {
            const vid = String((r as { vendor_id?: unknown }).vendor_id ?? '').trim();
            if (vid && !fromRequest.includes(vid)) {
                fromRequest.push(vid);
            }
        }
    }

    // Paket berbasis Procurement Request: kandidat undangan dari penyedia yang dipilih di paket.
    if (await knex.schema.hasTable('paket_vendor')) {
        const pvRows = await knex('paket_vendor').where({ paket_id: paketId }).select('vendor_id');
        for (const r of pvRows) {
            const vid = String((r as { vendor_id?: unknown }).vendor_id ?? '').trim();
            if (vid && !fromRequest.includes(vid)) {
                fromRequest.push(vid);
            }
        }
    }

    const payloadIds: string[] = [];
    const rawList = params.vendor_ids ?? params.vendor_id;
    if (Array.isArray(rawList)) {
        for (const x of rawList) {
            const id = parseOptionalUuid(x);
            if (id) {
                payloadIds.push(id);
            }
        }
    } else {
        const one = parseOptionalUuid(rawList);
        if (one) {
            payloadIds.push(one);
        }
    }

    // Payload menang: undangan hanya ke yang dipilih UI.
    // Bila payload kosong → bulk dari request_vendor (kandidat sumber paket).
    const vendorIds =
        payloadIds.length > 0
            ? mergeUndanganVendorIds({ fromRequestVendor: [], fromPayload: payloadIds })
            : mergeUndanganVendorIds({ fromRequestVendor: fromRequest, fromPayload: [] });
    if (vendorIds.length === 0) {
        throw errValidate(TENDER_MSG.REQUIRED_FIELD);
    }

    const now = knex.fn.now();
    const created: string[] = [];
    const skipped: string[] = [];

    for (const vendorId of vendorIds) {
        await assertVendorActive(knex, tenantId, vendorId);
        const existing = await knex('tender_undangan')
            .where({ paket_id: paketId, vendor_id: vendorId })
            .first();
        if (existing) {
            skipped.push(vendorId);
            continue;
        }
        const id = randomUUID();
        try {
            await knex('tender_undangan').insert({
                tender_undangan_id: id,
                instansi_id: tenantId,
                paket_id: paketId,
                vendor_id: vendorId,
                tender_undangan_sumber: 'undangan',
                tender_undangan_diundang_pada: now,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        } catch (err) {
            reraiseDb(err);
        }
        created.push(id);
        await audit(knex, ctx, tenantId, 'tender_undangan', id, 'undangan_kirim', null, {
            paket_id: paketId,
            vendor_id: vendorId,
        });
        const pic = await primaryVendorUserId(knex, vendorId);
        if (pic) {
            await notifySafe(knex, {
                user_id: pic,
                judul: 'Undangan tender',
                pesan: `Anda diundang ke paket: ${String(paket.paket_judul ?? '')}`,
                entity_type: 'tender_undangan',
                entity_id: id,
            });
        }
    }

    return {
        result: {
            ok: true,
            paket_id: paketId,
            created_count: created.length,
            skipped_count: skipped.length,
            tender_undangan_ids: created,
        },
        message: created.length
            ? `Undangan terkirim ke ${created.length} penyedia.`
            : 'Tidak ada undangan baru (penyedia sudah terdaftar).',
    };
}

/** Vendor apply terbuka (+ cek active + KBLI). */
async function applyPaket(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'tender_undangan');
    await assertTable(knex, 'paket');
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const paketId = requireUuid(params.paket_id);

    let vendorId: string;
    if (ownData) {
        vendorId = await requireOwnVendorId(knex, ctx);
        const requested = parseOptionalUuid(params.vendor_id);
        if (requested && requested !== vendorId) {
            throw errValidate(TENDER_MSG.OWN_DATA_DENIED);
        }
    } else {
        // developer boleh apply atas nama vendor (uji); tetap wajib vendor_id
        vendorId = requireUuid(params.vendor_id);
    }

    const paket = await fetchPaketPublik(knex, tenantId, paketId);
    if (!isMetodeTerbuka(paket.metode_kode, paket.metode_nama)) {
        throw errValidate(TENDER_MSG.METODE_NOT_OPEN);
    }

    await assertVendorActive(knex, tenantId, vendorId);
    const paketKbli = await fetchPaketKbli(knex, paketId);
    const vendorKbli = await fetchVendorKbli(knex, vendorId);
    if (!kbliIntersects(paketKbli, vendorKbli)) {
        throw errValidate(TENDER_MSG.KBLI_MISMATCH);
    }

    const existing = await knex('tender_undangan')
        .where({ paket_id: paketId, vendor_id: vendorId })
        .first();
    if (existing) {
        throw errValidate(TENDER_MSG.ALREADY_JOINED);
    }

    const id = randomUUID();
    const now = knex.fn.now();
    try {
        await knex('tender_undangan').insert({
            tender_undangan_id: id,
            instansi_id: tenantId,
            paket_id: paketId,
            vendor_id: vendorId,
            tender_undangan_sumber: 'apply',
            tender_undangan_diundang_pada: now,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'tender_undangan', id, 'apply_paket', null, {
        paket_id: paketId,
        vendor_id: vendorId,
    });

    return {
        result: { ok: true, tender_undangan_id: id, paket_id: paketId, vendor_id: vendorId },
        message: 'Pendaftaran apply berhasil.',
    };
}

/** Detail aanwijzing + ringkas presensi/Q&A. */
async function aanwijzingGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'aanwijzing');
    const tenantId = await instansiOf(knex, ctx, params);
    const aanwijzingId = parseOptionalUuid(params.aanwijzing_id);
    const paketTahapId = parseOptionalUuid(params.paket_tahap_id);

    let meeting: Record<string, unknown> | undefined;
    if (aanwijzingId) {
        meeting = (await knex('aanwijzing')
            .where({ aanwijzing_id: aanwijzingId, instansi_id: tenantId })
            .first()) as Record<string, unknown> | undefined;
    } else if (paketTahapId) {
        meeting = (await knex('aanwijzing')
            .where({ paket_tahap_id: paketTahapId, instansi_id: tenantId })
            .first()) as Record<string, unknown> | undefined;
    } else {
        throw errValidate(TENDER_MSG.REQUIRED_FIELD);
    }

    if (!meeting) {
        // Belum ada meeting: kembalikan stub dari paket_tahap bila ada
        if (paketTahapId && (await knex.schema.hasTable('paket_tahap'))) {
            const tahap = await knex('paket_tahap as pt')
                .leftJoin(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
                .where({ 'pt.paket_tahap_id': paketTahapId })
                .select('pt.*', 't.tahap_kode', 't.tahap_nama')
                .first();
            if (!tahap) {
                throw errValidate(TENDER_MSG.TAHAP_NOT_FOUND);
            }
            return {
                aanwijzing: null,
                paket_tahap: tahap,
                presensi: [],
                tanya_jawab: [],
            };
        }
        throw errValidate(TENDER_MSG.AANWIJZING_NOT_FOUND);
    }

    const mid = String(meeting.aanwijzing_id);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    if (ownData && !ownVendorId) {
        throw errValidate(TENDER_MSG.OWN_VENDOR_MISSING);
    }

    let presensiQ = knex('aanwijzing_presensi as ap')
        .leftJoin('vendor as v', 'v.vendor_id', 'ap.vendor_id')
        .where({ 'ap.aanwijzing_id': mid, 'ap.instansi_id': tenantId });
    if (ownVendorId) {
        presensiQ = presensiQ.andWhere({ 'ap.vendor_id': ownVendorId });
    }
    const presensi = await presensiQ
        .orderBy('ap.created_at', 'asc')
        .select(
            'ap.aanwijzing_presensi_id',
            'ap.vendor_id',
            'ap.aanwijzing_presensi_hadir',
            'v.vendor_nama',
        );

    let tjQ = knex('aanwijzing_tanya_jawab as tj')
        .leftJoin('vendor as v', 'v.vendor_id', 'tj.vendor_id')
        .where({ 'tj.aanwijzing_id': mid, 'tj.instansi_id': tenantId });
    if (ownVendorId) {
        tjQ = tjQ.andWhere({ 'tj.vendor_id': ownVendorId });
    }
    const tanyaJawab = await tjQ
        .orderBy('tj.created_at', 'asc')
        .select(
            'tj.aanwijzing_tanya_jawab_id',
            'tj.vendor_id',
            'tj.aanwijzing_pertanyaan',
            'tj.aanwijzing_jawaban',
            'tj.created_at',
            'v.vendor_nama',
        );

    let paketTahap: Record<string, unknown> | null = null;
    if (await knex.schema.hasTable('paket_tahap')) {
        const pt = await knex('paket_tahap as pt')
            .leftJoin(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .where({ 'pt.paket_tahap_id': meeting.paket_tahap_id })
            .select('pt.*', 't.tahap_kode', 't.tahap_nama')
            .first();
        paketTahap = (pt as Record<string, unknown>) ?? null;
    }

    return {
        aanwijzing: meeting,
        paket_tahap: paketTahap,
        presensi,
        tanya_jawab: tanyaJawab,
    };
}

/** Upsert 1:1 aanwijzing per paket_tahap_id. */
async function aanwijzingUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'aanwijzing');
    await assertTable(knex, 'paket_tahap');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketTahapId = requireUuid(params.paket_tahap_id);

    const tahap = await knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'p.instansi_id': tenantId })
        .first('pt.*');
    if (!tahap) {
        throw errValidate(TENDER_MSG.TAHAP_NOT_FOUND);
    }

    const jadwalRaw = params.aanwijzing_jadwal;
    const jadwal =
        jadwalRaw === null || jadwalRaw === undefined || String(jadwalRaw).trim() === ''
            ? null
            : new Date(String(jadwalRaw));
    if (jadwal && Number.isNaN(jadwal.getTime())) {
        throw errValidate(TENDER_MSG.CHECK_FAILED);
    }
    const lokasi = String(params.aanwijzing_lokasi ?? '').trim() || null;
    const notulen = String(params.aanwijzing_notulen_url ?? '').trim() || null;
    const now = knex.fn.now();

    const existing = await knex('aanwijzing')
        .where({ paket_tahap_id: paketTahapId, instansi_id: tenantId })
        .first();

    if (existing) {
        const id = String((existing as { aanwijzing_id: string }).aanwijzing_id);
        await knex('aanwijzing').where({ aanwijzing_id: id }).update({
            aanwijzing_jadwal: jadwal,
            aanwijzing_lokasi: lokasi,
            aanwijzing_notulen_url: notulen,
            updated_by: ctx.userId,
            updated_at: now,
        });
        await audit(knex, ctx, tenantId, 'aanwijzing', id, 'upsert', existing, {
            aanwijzing_jadwal: jadwal,
            aanwijzing_lokasi: lokasi,
            aanwijzing_notulen_url: notulen,
        });
        return {
            result: { ok: true, aanwijzing_id: id, paket_tahap_id: paketTahapId },
            message: 'Aanwijzing diperbarui.',
        };
    }

    const id = randomUUID();
    try {
        await knex('aanwijzing').insert({
            aanwijzing_id: id,
            instansi_id: tenantId,
            paket_tahap_id: paketTahapId,
            aanwijzing_jadwal: jadwal,
            aanwijzing_lokasi: lokasi,
            aanwijzing_notulen_url: notulen,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }
    await audit(knex, ctx, tenantId, 'aanwijzing', id, 'insert', null, { paket_tahap_id: paketTahapId });
    return {
        result: { ok: true, aanwijzing_id: id, paket_tahap_id: paketTahapId },
        message: 'Aanwijzing dibuat.',
    };
}

/** Set kehadiran; vendor hanya own vendor_id. */
async function aanwijzingPresensiSet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'aanwijzing_presensi');
    await assertTable(knex, 'aanwijzing');
    const tenantId = await instansiOf(knex, ctx, params);
    const aanwijzingId = requireUuid(params.aanwijzing_id);
    const meeting = await knex('aanwijzing')
        .where({ aanwijzing_id: aanwijzingId, instansi_id: tenantId })
        .first();
    if (!meeting) {
        throw errValidate(TENDER_MSG.AANWIJZING_NOT_FOUND);
    }

    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    let vendorId: string;
    if (ownData) {
        vendorId = await requireOwnVendorId(knex, ctx);
        const requested = parseOptionalUuid(params.vendor_id);
        if (requested && requested !== vendorId) {
            throw errValidate(TENDER_MSG.OWN_DATA_DENIED);
        }
    } else {
        vendorId = requireUuid(params.vendor_id);
    }

    await assertVendorActive(knex, tenantId, vendorId);
    const hadir = parseHadir(params.aanwijzing_presensi_hadir ?? params.hadir);
    const now = knex.fn.now();

    const existing = await knex('aanwijzing_presensi')
        .where({ aanwijzing_id: aanwijzingId, vendor_id: vendorId })
        .first();

    if (existing) {
        const id = String((existing as { aanwijzing_presensi_id: string }).aanwijzing_presensi_id);
        await knex('aanwijzing_presensi').where({ aanwijzing_presensi_id: id }).update({
            aanwijzing_presensi_hadir: hadir,
            updated_by: ctx.userId,
            updated_at: now,
        });
        return {
            result: { ok: true, aanwijzing_presensi_id: id, hadir },
            message: 'Presensi diperbarui.',
        };
    }

    const id = randomUUID();
    try {
        await knex('aanwijzing_presensi').insert({
            aanwijzing_presensi_id: id,
            instansi_id: tenantId,
            aanwijzing_id: aanwijzingId,
            vendor_id: vendorId,
            aanwijzing_presensi_hadir: hadir,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }
    return {
        result: { ok: true, aanwijzing_presensi_id: id, hadir },
        message: 'Presensi disimpan.',
    };
}

/** Vendor ajukan pertanyaan. */
async function aanwijzingTanyaInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'aanwijzing_tanya_jawab');
    await assertTable(knex, 'aanwijzing');
    const tenantId = await instansiOf(knex, ctx, params);
    const aanwijzingId = requireUuid(params.aanwijzing_id);
    const meeting = await knex('aanwijzing')
        .where({ aanwijzing_id: aanwijzingId, instansi_id: tenantId })
        .first();
    if (!meeting) {
        throw errValidate(TENDER_MSG.AANWIJZING_NOT_FOUND);
    }

    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    let vendorId: string;
    if (ownData) {
        vendorId = await requireOwnVendorId(knex, ctx);
    } else {
        vendorId = requireUuid(params.vendor_id);
    }

    await assertVendorActive(knex, tenantId, vendorId);
    const pertanyaan = requireText(params.aanwijzing_pertanyaan ?? params.pertanyaan, TENDER_MSG.PERTANYAAN_REQUIRED);
    const id = randomUUID();
    const now = knex.fn.now();
    await knex('aanwijzing_tanya_jawab').insert({
        aanwijzing_tanya_jawab_id: id,
        instansi_id: tenantId,
        aanwijzing_id: aanwijzingId,
        vendor_id: vendorId,
        aanwijzing_pertanyaan: pertanyaan,
        aanwijzing_jawaban: null,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    });

    return {
        result: { ok: true, aanwijzing_tanya_jawab_id: id },
        message: 'Pertanyaan terkirim.',
    };
}

/** Panitia jawab Q&A. */
async function aanwijzingJawab(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'aanwijzing_tanya_jawab');
    const tenantId = await instansiOf(knex, ctx, params);
    const tjId = requireUuid(params.aanwijzing_tanya_jawab_id);
    const jawaban = requireText(params.aanwijzing_jawaban ?? params.jawaban, TENDER_MSG.JAWABAN_REQUIRED);

    const row = await knex('aanwijzing_tanya_jawab')
        .where({ aanwijzing_tanya_jawab_id: tjId, instansi_id: tenantId })
        .first();
    if (!row) {
        throw errValidate(TENDER_MSG.NOT_FOUND);
    }

    const now = knex.fn.now();
    await knex('aanwijzing_tanya_jawab').where({ aanwijzing_tanya_jawab_id: tjId }).update({
        aanwijzing_jawaban: jawaban,
        updated_by: ctx.userId,
        updated_at: now,
        approved_by: ctx.userId,
    });

    const vendorId = String((row as { vendor_id?: unknown }).vendor_id ?? '');
    const pic = vendorId ? await primaryVendorUserId(knex, vendorId) : null;
    if (pic) {
        await notifySafe(knex, {
            user_id: pic,
            judul: 'Jawaban aanwijzing',
            pesan: jawaban.slice(0, 200),
            entity_type: 'aanwijzing_tanya_jawab',
            entity_id: tjId,
        });
    }

    return {
        result: { ok: true, aanwijzing_tanya_jawab_id: tjId },
        message: 'Jawaban disimpan.',
    };
}

/** List beauty contest per tahap/paket; kosong OK. */
async function beautyContestList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('beauty_contest'))) {
        return [];
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const paketTahapId = parseOptionalUuid(params.paket_tahap_id);
    const paketId = parseOptionalUuid(params.paket_id);
    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const ownVendorId = ownData ? await resolveVendorId(knex, ctx.userId) : null;
    if (ownData && !ownVendorId) {
        throw errValidate(TENDER_MSG.OWN_VENDOR_MISSING);
    }

    let q = knex('beauty_contest as bc')
        .leftJoin('vendor as v', 'v.vendor_id', 'bc.vendor_id')
        .leftJoin('paket_tahap as pt', 'pt.paket_tahap_id', 'bc.paket_tahap_id')
        .where({ 'bc.instansi_id': tenantId });

    if (paketTahapId) {
        q = q.andWhere({ 'bc.paket_tahap_id': paketTahapId });
    } else if (paketId) {
        q = q.andWhere({ 'pt.paket_id': paketId });
    }

    if (ownVendorId) {
        q = q.andWhere({ 'bc.vendor_id': ownVendorId });
    }

    const rows = await q
        .orderBy('bc.created_at', 'asc')
        .select(
            'bc.beauty_contest_id',
            'bc.paket_tahap_id',
            'bc.vendor_id',
            'bc.beauty_contest_jadwal',
            'bc.beauty_contest_skor',
            'bc.beauty_contest_catatan',
            'v.vendor_nama',
            'pt.paket_id',
        );
    return rows;
}

/** Upsert jadwal/catatan BC per vendor×tahap. */
async function beautyContestUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'beauty_contest');
    await assertTable(knex, 'paket_tahap');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketTahapId = requireUuid(params.paket_tahap_id);
    const vendorId = requireUuid(params.vendor_id);

    const tahap = await knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'p.instansi_id': tenantId })
        .first('pt.*');
    if (!tahap) {
        throw errValidate(TENDER_MSG.TAHAP_NOT_FOUND);
    }
    await assertVendorActive(knex, tenantId, vendorId);

    const jadwalRaw = params.beauty_contest_jadwal;
    const jadwal =
        jadwalRaw === null || jadwalRaw === undefined || String(jadwalRaw).trim() === ''
            ? null
            : new Date(String(jadwalRaw));
    if (jadwal && Number.isNaN(jadwal.getTime())) {
        throw errValidate(TENDER_MSG.CHECK_FAILED);
    }
    const catatan = String(params.beauty_contest_catatan ?? '').trim() || null;
    const now = knex.fn.now();

    const existing = await knex('beauty_contest')
        .where({ paket_tahap_id: paketTahapId, vendor_id: vendorId })
        .first();

    if (existing) {
        const id = String((existing as { beauty_contest_id: string }).beauty_contest_id);
        await knex('beauty_contest').where({ beauty_contest_id: id }).update({
            beauty_contest_jadwal: jadwal,
            beauty_contest_catatan: catatan,
            updated_by: ctx.userId,
            updated_at: now,
        });
        return {
            result: { ok: true, beauty_contest_id: id },
            message: 'Beauty contest diperbarui.',
        };
    }

    const id = randomUUID();
    try {
        await knex('beauty_contest').insert({
            beauty_contest_id: id,
            instansi_id: tenantId,
            paket_tahap_id: paketTahapId,
            vendor_id: vendorId,
            beauty_contest_jadwal: jadwal,
            beauty_contest_skor: null,
            beauty_contest_catatan: catatan,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }
    return {
        result: { ok: true, beauty_contest_id: id },
        message: 'Beauty contest dibuat.',
    };
}

/** Isi skor BC ≥ 0. */
async function beautyContestSkor(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'beauty_contest');
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.beauty_contest_id);
    const skor = requireSkorNonNegatif(params.beauty_contest_skor ?? params.skor);

    const row = await knex('beauty_contest')
        .where({ beauty_contest_id: id, instansi_id: tenantId })
        .first();
    if (!row) {
        throw errValidate(TENDER_MSG.NOT_FOUND);
    }

    await knex('beauty_contest').where({ beauty_contest_id: id }).update({
        beauty_contest_skor: skor,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });

    return {
        result: { ok: true, beauty_contest_id: id, beauty_contest_skor: skor },
        message: 'Skor beauty contest disimpan.',
    };
}

/** Picklist paket published/berjalan. */
async function tenderPaketPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'paket');
    const tenantId = await instansiOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('paket').where('instansi_id', tenantId)
        .whereIn('paket_status', ['published', 'berjalan']);
    q = applyKeywordIlike(q, keyword, ['paket_judul']);
    return q
        .clone()
        .orderBy('paket_judul', 'asc')
        .limit(100)
        .select('paket_id', 'paket_judul', 'paket_status', 'plan_item_id', 'metode_id');
}

/** Picklist vendor active (+ opsional filter request). */
async function tenderVendorPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    const requestId = parseOptionalUuid(params.request_id);
    const paketId = parseOptionalUuid(params.paket_id);

    // Bila paket_id → resolve request lewat paket_request (ambil yang pertama untuk filter).
    let filterRequest = requestId;
    if (!filterRequest && paketId && (await knex.schema.hasTable('paket_request'))) {
        const link = await knex('paket_request')
            .where({ paket_id: paketId })
            .first();
        filterRequest = parseOptionalUuid((link as { request_id?: unknown } | undefined)?.request_id);
    }

    if (filterRequest && (await knex.schema.hasTable('request_vendor'))) {
        let q = knex('request_vendor as uv')
            .join('vendor as v', 'v.vendor_id', 'uv.vendor_id')
            .where({
                'uv.request_id': filterRequest,
                'uv.instansi_id': tenantId,
                'v.vendor_status': 'active',
            });
        q = applyKeywordIlike(q, keyword, ['v.vendor_nama', 'v.vendor_npwp']);
        return q
            .clone()
            .orderBy('v.vendor_nama', 'asc')
            .limit(100)
            .select('v.vendor_id', 'v.vendor_nama', 'v.vendor_npwp', 'v.vendor_status');
    }

    let q = knex('vendor').where({ instansi_id: tenantId, vendor_status: 'active' });
    q = applyKeywordIlike(q, keyword, ['vendor_nama', 'vendor_npwp']);
    return q
        .clone()
        .orderBy('vendor_nama', 'asc')
        .limit(100)
        .select('vendor_id', 'vendor_nama', 'vendor_npwp', 'vendor_status');
}

/** Handler modul tender. */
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
        case 'user_jabatan_list':
            return userJabatanListForModule(knex, { userId: ctx.userId }, params);
        case 'data_list':
            return dataList(knex, ctx, params);
        case 'paket_publik_list':
            return paketPublikList(knex, ctx, params);
        case 'undangan_kirim':
            return undanganKirim(knex, ctx, params);
        case 'apply_paket':
            return applyPaket(knex, ctx, params);
        case 'aanwijzing_get':
            return aanwijzingGet(knex, ctx, params);
        case 'aanwijzing_upsert':
            return aanwijzingUpsert(knex, ctx, params);
        case 'aanwijzing_presensi_set':
            return aanwijzingPresensiSet(knex, ctx, params);
        case 'aanwijzing_tanya_insert':
            return aanwijzingTanyaInsert(knex, ctx, params);
        case 'aanwijzing_jawab':
            return aanwijzingJawab(knex, ctx, params);
        case 'beauty_contest_list':
            return beautyContestList(knex, ctx, params);
        case 'beauty_contest_upsert':
            return beautyContestUpsert(knex, ctx, params);
        case 'beauty_contest_skor':
            return beautyContestSkor(knex, ctx, params);
        case 'tender_paket_picklist':
            return tenderPaketPicklist(knex, ctx, params);
        case 'tender_vendor_picklist':
            return tenderVendorPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
