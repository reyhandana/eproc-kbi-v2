import { resolveActorInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { resolveVendorInstansiId } from '../_shared/eprocVendorHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { bootstrapFormulas, formulaRegistry } from './formulas/registry.js';
import {
    assignRanks,
    EVALUASI_MSG,
    isPgCheckViolation,
    isPgUniqueViolation,
    isVendorOwnDataActor,
    parseFase2PenilaianStatus,
    parseOptionalText,
    parseOptionalUuid,
    parseOptionalHarga,
    parseOptionalJsonObject,
    requireSanggahStatus,
    requireSkorNilai,
    requireText,
    requireUuid,
    resolveSanggahVendorScope,
    resolveVendorId,
} from './helpers.js';

bootstrapFormulas();

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        return resolveVendorInstansiId(knex, ctx.userId, EVALUASI_MSG.TENANT);
    }
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch {
        throw errValidate(EVALUASI_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(EVALUASI_MSG.NOT_AVAILABLE);
    }
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(EVALUASI_MSG.UNIQUE_CONFLICT);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(EVALUASI_MSG.CHECK_FAILED);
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
            module_id: 'evaluasi',
            entity_type: params.entity_type ?? 'evaluasi_hasil',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Ambil paket milik tenant. */
async function fetchPaket(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, 'paket');
    const row = await knex('paket').where({ paket_id: paketId }).first();
    if (!row) {
        throw errValidate(EVALUASI_MSG.PAKET_NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Resolusi evaluasi_metode_id dari paket. */
function requireMetodeId(paket: Record<string, unknown>): string {
    const id = String(paket.evaluasi_metode_id ?? '').trim();
    if (id === '') {
        throw errValidate(EVALUASI_MSG.PAKET_NO_METODE);
    }
    return id;
}

/**
 * Hitung formula + snapshot overwrite ke evaluasi_hasil (UNIQUE paket+vendor).
 */
export async function computeAndSnapshotResults(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    paketId: string,
    evaluasiMetodeId: string,
): Promise<{ count: number; formula: string }> {
    await assertTable(knex, MD_TABLE.evaluasiMetode);
    await assertTable(knex, MD_TABLE.evaluasiFormula);
    await assertTable(knex, 'evaluasi_hasil');

    const metode = await knex(MD_TABLE.evaluasiMetode)
        .where({ evaluasi_metode_id: evaluasiMetodeId })
        .first();
    if (!metode) {
        throw errValidate(EVALUASI_MSG.PAKET_NO_METODE);
    }

    const formula = await knex(MD_TABLE.evaluasiFormula)
        .where({
            evaluasi_formula_id: (metode as { evaluasi_formula_id?: string }).evaluasi_formula_id,
        })
        .first();
    if (!formula) {
        throw errValidate(EVALUASI_MSG.FORMULA_UNSUPPORTED);
    }

    const kode = String(
        (formula as { evaluasi_formula_kode?: string }).evaluasi_formula_kode ?? '',
    ).trim();
    let mod;
    try {
        mod = formulaRegistry.get(kode);
    } catch {
        throw errValidate(EVALUASI_MSG.FORMULA_UNSUPPORTED);
    }

    let hasil;
    try {
        hasil = await mod.compute({
            tenantId,
            paketId,
            evaluasiMetodeId,
            knex,
        });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('bobot')) {
            throw errValidate(EVALUASI_MSG.BOBOT_NOT_100);
        }
        throw err;
    }

    const ranked = assignRanks(hasil, mod.higherIsBetter);
    const now = new Date();

    await knex.transaction(async (trx) => {
        await trx('evaluasi_hasil').where({ paket_id: paketId, instansi_id: tenantId }).del();

        for (const r of ranked) {
            const id = randomUUID();
            await trx('evaluasi_hasil').insert({
                evaluasi_hasil_id: id,
                instansi_id: tenantId,
                paket_id: paketId,
                vendor_id: r.vendorId,
                evaluasi_hasil_nilai_akhir: r.nilaiAkhir,
                evaluasi_hasil_rank: r.rank,
                evaluasi_hasil_detail: JSON.stringify({
                    ...r.detail,
                    formula: kode,
                    higherIsBetter: mod.higherIsBetter,
                }),
                evaluasi_hasil_dihitung_pada: now,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        }
    });

    await audit(knex, ctx, tenantId, 'evaluasi_hasil', paketId, 'hitung', null, {
        count: ranked.length,
        formula: kode,
    });

    return { count: ranked.length, formula: kode };
}

/** Ringkasan modul + list paket picklist ringkas. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();

    let hasilCount = 0;
    let skorCount = 0;
    if (await knex.schema.hasTable('evaluasi_hasil')) {
        const row = await knex('evaluasi_hasil')
            .where({ instansi_id: tenantId })
            .count('* as c')
            .first();
        hasilCount = Number((row as { c?: unknown })?.c ?? 0);
    }
    if (await knex.schema.hasTable('evaluasi_skor')) {
        const row = await knex('evaluasi_skor')
            .where({ instansi_id: tenantId })
            .count('* as c')
            .first();
        skorCount = Number((row as { c?: unknown })?.c ?? 0);
    }

    if (!(await knex.schema.hasTable('paket'))) {
        return {
            summary: { hasil: hasilCount, skor: skorCount },
            ...listResponse([], 0, page, limit),
        };
    }

    let q = knex('paket as p')
        .leftJoin(`${MD_TABLE.evaluasiMetode} as em`, 'em.evaluasi_metode_id', 'p.evaluasi_metode_id')
        .where('p.instansi_id', tenantId)
        .whereNotNull('p.evaluasi_metode_id');
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'em.evaluasi_metode_nama']);

    const countRow = await q.clone().countDistinct('p.paket_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);

    const rows = await q
        .clone()
        .orderBy('p.updated_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(
            'p.paket_id',
            'p.paket_judul',
            'p.evaluasi_metode_id',
            'em.evaluasi_metode_nama',
            'p.paket_status',
            'p.updated_at',
        );

    return {
        summary: { hasil: hasilCount, skor: skorCount },
        result: rows,
        total,
        page,
        limit,
        pages: limit > 0 ? Math.ceil(total / limit) : 0,
    };
}

/** Daftar skor per paket + meta komponen/formula/vendor untuk matriks UI. */
async function evaluasiSkorList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'evaluasi_skor');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const paket = await fetchPaket(knex, tenantId, paketId);
    const metodeId = String(paket.evaluasi_metode_id ?? '').trim();

    const vendorId = parseOptionalUuid(params.vendor_id);
    let q = knex('evaluasi_skor as es')
        .leftJoin(
            `${MD_TABLE.evaluasiMetodeKomponen} as k`,
            'k.evaluasi_metode_komponen_id',
            'es.evaluasi_metode_komponen_id',
        )
        .leftJoin('vendor as v', 'v.vendor_id', 'es.vendor_id')
        .where({ 'es.instansi_id': tenantId, 'es.paket_id': paketId });

    if (vendorId) {
        q = q.andWhere({ 'es.vendor_id': vendorId });
    }

    const skor = await q
        .orderBy('v.vendor_nama', 'asc')
        .orderBy('k.evaluasi_metode_komponen_urutan', 'asc')
        .select(
            'es.evaluasi_skor_id',
            'es.paket_id',
            'es.vendor_id',
            'es.evaluasi_metode_komponen_id',
            'es.evaluasi_skor_nilai',
            'es.evaluasi_skor_evaluator_user_id',
            'es.updated_at',
            'k.evaluasi_metode_komponen_nama',
            'k.evaluasi_metode_komponen_tipe',
            'k.evaluasi_metode_komponen_sumber',
            'k.evaluasi_metode_komponen_bobot',
            'v.vendor_nama',
        );

    let komponen: unknown[] = [];
    let formulaKode: string | null = null;
    let formulaNama: string | null = null;
    let metodeNama: string | null = null;
    if (metodeId && (await knex.schema.hasTable(MD_TABLE.evaluasiMetodeKomponen))) {
        komponen = await knex(MD_TABLE.evaluasiMetodeKomponen)
            .where({ evaluasi_metode_id: metodeId })
            .orderBy('evaluasi_metode_komponen_urutan', 'asc')
            .select(
                'evaluasi_metode_komponen_id',
                'evaluasi_metode_komponen_nama',
                'evaluasi_metode_komponen_tipe',
                'evaluasi_metode_komponen_sumber',
                'evaluasi_metode_komponen_bobot',
                'evaluasi_metode_komponen_urutan',
            );
    }
    if (metodeId && (await knex.schema.hasTable(MD_TABLE.evaluasiMetode))) {
        const metode = await knex(`${MD_TABLE.evaluasiMetode} as em`)
            .leftJoin(`${MD_TABLE.evaluasiFormula} as ef`, 'ef.evaluasi_formula_id', 'em.evaluasi_formula_id')
            .where({ 'em.evaluasi_metode_id': metodeId })
            .select(
                'em.evaluasi_metode_nama',
                'ef.evaluasi_formula_kode',
                'ef.evaluasi_formula_nama',
            )
            .first();
        metodeNama =
            String((metode as { evaluasi_metode_nama?: string })?.evaluasi_metode_nama ?? '') ||
            null;
        formulaKode =
            String((metode as { evaluasi_formula_kode?: string })?.evaluasi_formula_kode ?? '') ||
            null;
        formulaNama =
            String((metode as { evaluasi_formula_nama?: string })?.evaluasi_formula_nama ?? '') ||
            null;
    }

    /** Vendor kandidat: dari skor + submission unsealed ronde harga closed. */
    const vendorMap = new Map<string, string>();
    for (const row of skor as { vendor_id?: string; vendor_nama?: string }[]) {
        const id = String(row.vendor_id ?? '').trim();
        if (id) {
            vendorMap.set(id, String(row.vendor_nama ?? id));
        }
    }
    if (
        (await knex.schema.hasTable('bidding_submission')) &&
        (await knex.schema.hasTable('bidding_ronde')) &&
        (await knex.schema.hasTable('paket_tahap'))
    ) {
        const bidVendors = await knex('bidding_submission as bs')
            .join('bidding_ronde as br', 'bs.bidding_ronde_id', 'br.bidding_ronde_id')
            .join('paket_tahap as pt', 'br.paket_tahap_id', 'pt.paket_tahap_id')
            .leftJoin('vendor as v', 'v.vendor_id', 'bs.vendor_id')
            .where('pt.paket_id', paketId)
            .andWhere('br.bidding_ronde_wajib_harga', true)
            .andWhere('br.bidding_ronde_status', 'closed')
            .andWhere('bs.bidding_submission_disegel', false)
            .whereNotNull('bs.bidding_submission_harga')
            .select('bs.vendor_id', 'v.vendor_nama')
            .groupBy('bs.vendor_id', 'v.vendor_nama');
        for (const row of bidVendors as { vendor_id?: string; vendor_nama?: string }[]) {
            const id = String(row.vendor_id ?? '').trim();
            if (id && !vendorMap.has(id)) {
                vendorMap.set(id, String(row.vendor_nama ?? id));
            }
        }
    }

    const vendors = [...vendorMap.entries()].map(([id, nama]) => ({
        vendor_id: id,
        vendor_nama: nama,
    }));

    return {
        paket_id: paketId,
        evaluasi_metode_id: metodeId || null,
        evaluasi_metode_nama: metodeNama,
        formula_kode: formulaKode,
        formula_nama: formulaNama,
        komponen,
        vendors,
        skor,
    };
}

/** Submit/upsert skor manual — tolak harga_otomatis. */
async function evaluasiSkorSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'evaluasi_skor');
    await assertTable(knex, MD_TABLE.evaluasiMetodeKomponen);
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const vendorId = requireUuid(params.vendor_id);
    const komponenId = requireUuid(params.evaluasi_metode_komponen_id);
    const nilai = requireSkorNilai(params.evaluasi_skor_nilai);

    const paket = await fetchPaket(knex, tenantId, paketId);
    const metodeId = requireMetodeId(paket);

    const komponen = await knex(MD_TABLE.evaluasiMetodeKomponen)
        .where({
            evaluasi_metode_komponen_id: komponenId,
            evaluasi_metode_id: metodeId,
        })
        .first();
    if (!komponen) {
        throw errValidate(EVALUASI_MSG.KOMPONEN_NOT_FOUND);
    }

    const sumber = String(
        (komponen as { evaluasi_metode_komponen_sumber?: string }).evaluasi_metode_komponen_sumber ??
            '',
    );
    if (sumber === 'harga_otomatis') {
        throw errValidate(EVALUASI_MSG.HARGA_OTOMATIS_MANUAL);
    }

    const now = new Date();
    const existing = await knex('evaluasi_skor')
        .where({
            paket_id: paketId,
            vendor_id: vendorId,
            evaluasi_metode_komponen_id: komponenId,
        })
        .first();

    try {
        if (existing) {
            await knex('evaluasi_skor')
                .where({
                    evaluasi_skor_id: (existing as { evaluasi_skor_id: string }).evaluasi_skor_id,
                })
                .update({
                    evaluasi_skor_nilai: nilai,
                    evaluasi_skor_evaluator_user_id: ctx.userId,
                    updated_by: ctx.userId,
                    updated_at: now,
                });
            await audit(
                knex,
                ctx,
                tenantId,
                'evaluasi_skor',
                (existing as { evaluasi_skor_id: string }).evaluasi_skor_id,
                'update',
                existing,
                { evaluasi_skor_nilai: nilai },
            );
            return {
                result: {
                    ok: true,
                    evaluasi_skor_id: (existing as { evaluasi_skor_id: string }).evaluasi_skor_id,
                },
                message: 'Skor diperbarui.',
            };
        }

        const id = randomUUID();
        await knex('evaluasi_skor').insert({
            evaluasi_skor_id: id,
            instansi_id: tenantId,
            paket_id: paketId,
            vendor_id: vendorId,
            evaluasi_metode_komponen_id: komponenId,
            evaluasi_skor_nilai: nilai,
            evaluasi_skor_evaluator_user_id: ctx.userId,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        await audit(knex, ctx, tenantId, 'evaluasi_skor', id, 'insert', null, {
            evaluasi_skor_nilai: nilai,
        });
        return { result: { ok: true, evaluasi_skor_id: id }, message: 'Skor disimpan.' };
    } catch (err) {
        reraiseDb(err);
    }
}

/** Trigger hitung + snapshot. */
async function evaluasiHasilHitung(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const paket = await fetchPaket(knex, tenantId, paketId);
    const metodeId = requireMetodeId(paket);

    const out = await computeAndSnapshotResults(knex, ctx, tenantId, paketId, metodeId);
    return {
        result: { ok: true, ...out },
        message: `Hasil dihitung (${out.formula}, ${out.count} vendor).`,
    };
}

/** Ambil ranking/snapshot hasil. */
async function evaluasiHasilGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'evaluasi_hasil');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);

    return knex('evaluasi_hasil as eh')
        .leftJoin('vendor as v', 'v.vendor_id', 'eh.vendor_id')
        .where({ 'eh.instansi_id': tenantId, 'eh.paket_id': paketId })
        .orderBy('eh.evaluasi_hasil_rank', 'asc')
        .select(
            'eh.evaluasi_hasil_id',
            'eh.paket_id',
            'eh.vendor_id',
            'eh.evaluasi_hasil_nilai_akhir',
            'eh.evaluasi_hasil_rank',
            'eh.evaluasi_hasil_detail',
            'eh.evaluasi_hasil_dihitung_pada',
            'v.vendor_nama',
        );
}

/** List negosiasi per paket. */
async function negosiasiList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'negosiasi');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);
    const vendorId = parseOptionalUuid(params.vendor_id);

    let q = knex('negosiasi as n')
        .leftJoin('vendor as v', 'v.vendor_id', 'n.vendor_id')
        .where({ 'n.instansi_id': tenantId, 'n.paket_id': paketId });
    if (vendorId) {
        q = q.andWhere({ 'n.vendor_id': vendorId });
    }

    return q
        .orderBy('n.negosiasi_ronde', 'asc')
        .orderBy('v.vendor_nama', 'asc')
        .select(
            'n.negosiasi_id',
            'n.paket_id',
            'n.vendor_id',
            'n.negosiasi_ronde',
            'n.negosiasi_penawaran',
            'n.negosiasi_tawar_balik',
            'n.negosiasi_harga_akhir',
            'n.negosiasi_ba_url',
            'n.negosiasi_status_approval',
            'n.updated_at',
            'v.vendor_nama',
        );
}

/** Buat/ubah ronde negosiasi. */
async function negosiasiUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'negosiasi');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const vendorId = requireUuid(params.vendor_id);
    await fetchPaket(knex, tenantId, paketId);

    const ronde = Math.max(1, Math.floor(Number(params.negosiasi_ronde ?? 1)));
    if (!Number.isFinite(ronde) || ronde < 1) {
        throw errValidate(EVALUASI_MSG.CHECK_FAILED);
    }

    const penawaran = parseOptionalHarga(params.negosiasi_penawaran);
    const tawarBalik = parseOptionalHarga(params.negosiasi_tawar_balik);
    const hargaAkhir = parseOptionalHarga(params.negosiasi_harga_akhir);
    const now = new Date();
    const negosiasiId = parseOptionalUuid(params.negosiasi_id);

    try {
        if (negosiasiId) {
            const existing = await knex('negosiasi')
                .where({ negosiasi_id: negosiasiId, instansi_id: tenantId })
                .first();
            if (!existing) {
                throw errValidate(EVALUASI_MSG.NEGOSIASI_NOT_FOUND);
            }
            await knex('negosiasi').where({ negosiasi_id: negosiasiId }).update({
                negosiasi_ronde: ronde,
                negosiasi_penawaran: penawaran,
                negosiasi_tawar_balik: tawarBalik,
                negosiasi_harga_akhir: hargaAkhir,
                updated_by: ctx.userId,
                updated_at: now,
            });
            await audit(knex, ctx, tenantId, 'negosiasi', negosiasiId, 'update', existing, {
                negosiasi_ronde: ronde,
                negosiasi_penawaran: penawaran,
                negosiasi_tawar_balik: tawarBalik,
                negosiasi_harga_akhir: hargaAkhir,
            });
            return { result: { ok: true, negosiasi_id: negosiasiId }, message: 'Negosiasi diperbarui.' };
        }

        const id = randomUUID();
        await knex('negosiasi').insert({
            negosiasi_id: id,
            instansi_id: tenantId,
            paket_id: paketId,
            vendor_id: vendorId,
            negosiasi_ronde: ronde,
            negosiasi_penawaran: penawaran,
            negosiasi_tawar_balik: tawarBalik,
            negosiasi_harga_akhir: hargaAkhir,
            negosiasi_status_approval: 'draft',
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        await audit(knex, ctx, tenantId, 'negosiasi', id, 'insert', null, { ronde });
        return { result: { ok: true, negosiasi_id: id }, message: 'Negosiasi dibuat.' };
    } catch (err) {
        reraiseDb(err);
    }
}

/** Simpan URL BA; bila require_ba_approval → startApproval. */
async function negosiasiSubmitBa(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'negosiasi');
    const tenantId = await instansiOf(knex, ctx, params);
    const negosiasiId = requireUuid(params.negosiasi_id);
    const baUrl = requireText(params.negosiasi_ba_url, EVALUASI_MSG.BA_URL_REQUIRED);

    const row = await knex('negosiasi')
        .where({ negosiasi_id: negosiasiId, instansi_id: tenantId })
        .first();
    if (!row) {
        throw errValidate(EVALUASI_MSG.NEGOSIASI_NOT_FOUND);
    }

    const flags = await loadFlags(knex, tenantId);
    const now = new Date();
    const nextStatus = flags.require_ba_approval ? 'pending_ba' : 'approved';

    await knex('negosiasi').where({ negosiasi_id: negosiasiId }).update({
        negosiasi_ba_url: baUrl,
        negosiasi_status_approval: nextStatus,
        updated_by: ctx.userId,
        updated_at: now,
        ...(flags.require_ba_approval ? {} : { approved_by: ctx.userId }),
    });

    let approvalInstanceId: string | null = null;
    if (flags.require_ba_approval) {
        try {
            const started = await startApproval(knex, ctx as unknown as EprocCtx, {
                tipeDokumen: 'negosiasi_ba',
                dokumenId: negosiasiId,
                snapshot: {
                    negosiasi: row,
                    negosiasi_ba_url: baUrl,
                },
            });
            approvalInstanceId = started.approval_instance_id;
        } catch {
            /* matrix belum ada — status tetap pending_ba; panitia bisa diingatkan admin */
        }
    }

    await audit(knex, ctx, tenantId, 'negosiasi', negosiasiId, 'submit_ba', row, {
        negosiasi_ba_url: baUrl,
        negosiasi_status_approval: nextStatus,
        approval_instance_id: approvalInstanceId,
    });

    await notifySafe(knex, {
        user_id: ctx.userId,
        judul: 'BA negosiasi disimpan',
        pesan: flags.require_ba_approval
            ? 'Berita acara menunggu persetujuan Tim Pemeriksa.'
            : 'Berita acara negosiasi telah disimpan.',
        entity_type: 'negosiasi',
        entity_id: negosiasiId,
    });

    return {
        result: {
            ok: true,
            negosiasi_id: negosiasiId,
            negosiasi_status_approval: nextStatus,
            approval_instance_id: approvalInstanceId,
        },
        message: flags.require_ba_approval
            ? 'BA disimpan; menunggu approval.'
            : 'BA disimpan.',
    };
}

/** List MPV per paket. */
async function mpvList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'mpv');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);
    const vendorId = parseOptionalUuid(params.vendor_id);

    let q = knex('mpv as m')
        .leftJoin('vendor as v', 'v.vendor_id', 'm.vendor_id')
        .where({ 'm.instansi_id': tenantId, 'm.paket_id': paketId });
    if (vendorId) {
        q = q.andWhere({ 'm.vendor_id': vendorId });
    }

    return q
        .orderBy('v.vendor_nama', 'asc')
        .select(
            'm.mpv_id',
            'm.paket_id',
            'm.vendor_id',
            'm.mpv_matriks',
            'm.mpv_skor_total',
            'm.mpv_status',
            'm.updated_at',
            'v.vendor_nama',
        );
}

/** Buat/ubah entri MPV per vendor. */
async function mpvUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'mpv');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const vendorId = requireUuid(params.vendor_id);
    await fetchPaket(knex, tenantId, paketId);

    const skorTotal = parseOptionalHarga(params.mpv_skor_total);
    const matriks = parseOptionalJsonObject(params.mpv_matriks);
    const status = parseFase2PenilaianStatus(params.mpv_status);
    const now = new Date();
    const mpvId = parseOptionalUuid(params.mpv_id);

    try {
        if (mpvId) {
            const existing = await knex('mpv')
                .where({ mpv_id: mpvId, instansi_id: tenantId })
                .first();
            if (!existing) {
                throw errValidate(EVALUASI_MSG.MPV_NOT_FOUND);
            }
            await knex('mpv').where({ mpv_id: mpvId }).update({
                mpv_matriks: matriks,
                mpv_skor_total: skorTotal,
                mpv_status: status,
                updated_by: ctx.userId,
                updated_at: now,
            });
            await audit(knex, ctx, tenantId, 'mpv', mpvId, 'update', existing, {
                mpv_skor_total: skorTotal,
                mpv_status: status,
            });
            return { result: { ok: true, mpv_id: mpvId }, message: 'MPV diperbarui.' };
        }

        const id = randomUUID();
        await knex('mpv').insert({
            mpv_id: id,
            instansi_id: tenantId,
            paket_id: paketId,
            vendor_id: vendorId,
            mpv_matriks: matriks,
            mpv_skor_total: skorTotal,
            mpv_status: status,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        await audit(knex, ctx, tenantId, 'mpv', id, 'insert', null, {
            mpv_skor_total: skorTotal,
            mpv_status: status,
        });
        return { result: { ok: true, mpv_id: id }, message: 'MPV disimpan.' };
    } catch (err) {
        reraiseDb(err);
    }
}

/** List FPPMKL per paket. */
async function fppmklList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'fppmkl');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);
    const vendorId = parseOptionalUuid(params.vendor_id);

    let q = knex('fppmkl as f')
        .leftJoin('vendor as v', 'v.vendor_id', 'f.vendor_id')
        .where({ 'f.instansi_id': tenantId, 'f.paket_id': paketId });
    if (vendorId) {
        q = q.andWhere({ 'f.vendor_id': vendorId });
    }

    return q
        .orderBy('v.vendor_nama', 'asc')
        .select(
            'f.fppmkl_id',
            'f.paket_id',
            'f.vendor_id',
            'f.fppmkl_kuesioner',
            'f.fppmkl_skor_total',
            'f.fppmkl_status',
            'f.updated_at',
            'v.vendor_nama',
        );
}

/** Buat/ubah entri FPPMKL per vendor. */
async function fppmklUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'fppmkl');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const vendorId = requireUuid(params.vendor_id);
    await fetchPaket(knex, tenantId, paketId);

    const skorTotal = parseOptionalHarga(params.fppmkl_skor_total);
    const kuesioner = parseOptionalJsonObject(params.fppmkl_kuesioner);
    const status = parseFase2PenilaianStatus(params.fppmkl_status);
    const now = new Date();
    const fppmklId = parseOptionalUuid(params.fppmkl_id);

    try {
        if (fppmklId) {
            const existing = await knex('fppmkl')
                .where({ fppmkl_id: fppmklId, instansi_id: tenantId })
                .first();
            if (!existing) {
                throw errValidate(EVALUASI_MSG.FPPMKL_NOT_FOUND);
            }
            await knex('fppmkl').where({ fppmkl_id: fppmklId }).update({
                fppmkl_kuesioner: kuesioner,
                fppmkl_skor_total: skorTotal,
                fppmkl_status: status,
                updated_by: ctx.userId,
                updated_at: now,
            });
            await audit(knex, ctx, tenantId, 'fppmkl', fppmklId, 'update', existing, {
                fppmkl_skor_total: skorTotal,
                fppmkl_status: status,
            });
            return { result: { ok: true, fppmkl_id: fppmklId }, message: 'FPPMKL diperbarui.' };
        }

        const id = randomUUID();
        await knex('fppmkl').insert({
            fppmkl_id: id,
            instansi_id: tenantId,
            paket_id: paketId,
            vendor_id: vendorId,
            fppmkl_kuesioner: kuesioner,
            fppmkl_skor_total: skorTotal,
            fppmkl_status: status,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        await audit(knex, ctx, tenantId, 'fppmkl', id, 'insert', null, {
            fppmkl_skor_total: skorTotal,
            fppmkl_status: status,
        });
        return { result: { ok: true, fppmkl_id: id }, message: 'FPPMKL disimpan.' };
    } catch (err) {
        reraiseDb(err);
    }
}

/** List sanggah per paket (filter tenant + opsional vendor). */
async function sanggahList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'sanggah');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);

    const requestedVendorId = parseOptionalUuid(params.vendor_id);
    const scope = await resolveSanggahVendorScope(knex, ctx.userId, requestedVendorId);

    let q = knex('sanggah as s')
        .leftJoin('vendor as v', 'v.vendor_id', 's.vendor_id')
        .where({ 's.instansi_id': tenantId, 's.paket_id': paketId });
    if (scope.vendorId) {
        q = q.andWhere({ 's.vendor_id': scope.vendorId });
    }

    return q
        .orderBy('s.created_at', 'desc')
        .select(
            's.sanggah_id',
            's.paket_id',
            's.vendor_id',
            's.sanggah_alasan',
            's.sanggah_status',
            's.sanggah_tindak_lanjut',
            's.created_at',
            's.updated_at',
            'v.vendor_nama',
        );
}

/** Buat/ubah sanggah vendor atau tindak lanjut panitia. */
async function sanggahUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'sanggah');
    const tenantId = await instansiOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);

    const ownData = await isVendorOwnDataActor(knex, ctx.userId);
    const sanggahId = parseOptionalUuid(params.sanggah_id);
    const now = new Date();

    try {
        if (sanggahId) {
            const existing = await knex('sanggah')
                .where({ sanggah_id: sanggahId, instansi_id: tenantId, paket_id: paketId })
                .first();
            if (!existing) {
                throw errValidate(EVALUASI_MSG.SANGGAH_NOT_FOUND);
            }

            if (ownData) {
                const ownVendorId = await resolveVendorId(knex, ctx.userId);
                if (!ownVendorId || String(existing.vendor_id) !== ownVendorId) {
                    throw errValidate(EVALUASI_MSG.VENDOR_OWN_DATA_DENIED);
                }
            }

            const patch: Record<string, unknown> = {
                updated_by: ctx.userId,
                updated_at: now,
            };

            if (ownData) {
                patch.sanggah_alasan = requireText(
                    params.sanggah_alasan ?? existing.sanggah_alasan,
                    EVALUASI_MSG.REQUIRED_FIELD,
                );
                patch.sanggah_status = 'diajukan';
            } else {
                if (params.sanggah_alasan !== undefined) {
                    patch.sanggah_alasan = requireText(params.sanggah_alasan, EVALUASI_MSG.REQUIRED_FIELD);
                }
                if (params.sanggah_status !== undefined) {
                    patch.sanggah_status = requireSanggahStatus(params.sanggah_status);
                }
                if (params.sanggah_tindak_lanjut !== undefined) {
                    patch.sanggah_tindak_lanjut = parseOptionalText(params.sanggah_tindak_lanjut);
                }
            }

            await knex('sanggah').where({ sanggah_id: sanggahId }).update(patch);
            await audit(knex, ctx, tenantId, 'sanggah', sanggahId, 'update', existing, patch);
            return { result: { ok: true, sanggah_id: sanggahId }, message: 'Sanggah diperbarui.' };
        }

        const requestedVendorId = parseOptionalUuid(params.vendor_id);
        const scope = await resolveSanggahVendorScope(knex, ctx.userId, requestedVendorId);
        const vendorId = scope.vendorId ?? requireUuid(params.vendor_id, EVALUASI_MSG.SANGGAH_VENDOR_REQUIRED);
        const alasan = requireText(params.sanggah_alasan, EVALUASI_MSG.REQUIRED_FIELD);
        const status = ownData ? 'diajukan' : requireSanggahStatus(params.sanggah_status);
        const tindakLanjut = ownData ? null : parseOptionalText(params.sanggah_tindak_lanjut);

        const id = randomUUID();
        await knex('sanggah').insert({
            sanggah_id: id,
            instansi_id: tenantId,
            paket_id: paketId,
            vendor_id: vendorId,
            sanggah_alasan: alasan,
            sanggah_status: status,
            sanggah_tindak_lanjut: tindakLanjut,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        await audit(knex, ctx, tenantId, 'sanggah', id, 'insert', null, {
            vendor_id: vendorId,
            sanggah_status: status,
        });
        return { result: { ok: true, sanggah_id: id }, message: 'Sanggah diajukan.' };
    } catch (err) {
        if (err instanceof Error && err.message === EVALUASI_MSG.SANGGAH_NOT_FOUND) {
            throw err;
        }
        if (err instanceof Error && err.message === EVALUASI_MSG.VENDOR_OWN_DATA_DENIED) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Picklist paket yang punya metode evaluasi. */
async function evaluasiPaketPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'paket');
    const tenantId = await instansiOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('paket as p')
        .leftJoin(`${MD_TABLE.evaluasiMetode} as em`, 'em.evaluasi_metode_id', 'p.evaluasi_metode_id')
        .where('p.instansi_id', tenantId)
        .whereNotNull('p.evaluasi_metode_id');
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'em.evaluasi_metode_nama']);

    return q
        .orderBy('p.paket_judul', 'asc')
        .limit(100)
        .select(
            'p.paket_id',
            'p.paket_judul',
            'p.evaluasi_metode_id',
            'em.evaluasi_metode_nama',
            'p.paket_status',
        );
}

/** Handler modul evaluasi. */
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
        case 'evaluasi_skor_list':
            return evaluasiSkorList(knex, ctx, params);
        case 'evaluasi_skor_submit':
            return evaluasiSkorSubmit(knex, ctx, params);
        case 'evaluasi_hasil_hitung':
            return evaluasiHasilHitung(knex, ctx, params);
        case 'evaluasi_hasil_get':
            return evaluasiHasilGet(knex, ctx, params);
        case 'negosiasi_list':
            return negosiasiList(knex, ctx, params);
        case 'negosiasi_upsert':
            return negosiasiUpsert(knex, ctx, params);
        case 'negosiasi_submit_ba':
            return negosiasiSubmitBa(knex, ctx, params);
        case 'evaluasi_paket_picklist':
            return evaluasiPaketPicklist(knex, ctx, params);
        case 'mpv_list':
            return mpvList(knex, ctx, params);
        case 'mpv_upsert':
            return mpvUpsert(knex, ctx, params);
        case 'fppmkl_list':
            return fppmklList(knex, ctx, params);
        case 'fppmkl_upsert':
            return fppmklUpsert(knex, ctx, params);
        case 'sanggah_list':
            return sanggahList(knex, ctx, params);
        case 'sanggah_upsert':
            return sanggahUpsert(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
