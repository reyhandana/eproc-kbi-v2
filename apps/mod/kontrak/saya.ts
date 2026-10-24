import type { Knex } from 'knex';
import { isVendorActor, ownVendorId, tenantOf, type TahapCtx } from '../_shared/eprocTahapContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { KONTRAK_MSG, parseOptionalUuid, parseTerminJson } from './helpers.js';

/** Pesan khusus tampilan kontrak sisi penyedia. */
const SAYA_MSG = {
    VENDOR_ONLY: 'Halaman ini khusus penyedia.',
    NOT_LINKED: 'Akun Anda belum terhubung dengan data penyedia. Hubungi administrator.',
} as const;

/** Status kontrak yang dikenal (whitelist filter). */
const STATUS_KONTRAK = ['draft', 'active', 'completed', 'cancelled'] as const;

/** Penyedia aktor + vendor_id miliknya; selain penyedia ditolak agar jalur ini tidak membuka data semua penyedia. */
async function requireOwnVendor(knex: Knex, ctx: TahapCtx): Promise<{ tenantId: string; vendorId: string }> {
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(SAYA_MSG.VENDOR_ONLY);
    }
    const vendorId = await ownVendorId(knex, ctx.userId);
    if (!vendorId) {
        throw errValidate(SAYA_MSG.NOT_LINKED);
    }
    return { tenantId: tenantOf(ctx), vendorId };
}

/** Daftar kontrak/SPK milik penyedia yang login (filter status + cari nomor/paket) + ringkasan per status. */
export async function kontrakSayaList(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const { tenantId, vendorId } = await requireOwnVendor(knex, ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = String(params.contract_status ?? '').trim();

    // Ringkasan tidak ikut filter status/kata kunci supaya kartu angka tetap utuh.
    const ringkas = (await knex('contract').where({ tenant_id: tenantId, vendor_id: vendorId }).select('contract_status').count({ c: '*' }).groupBy('contract_status')) as { contract_status: string; c: string | number }[];
    const summary: Record<string, number> = { total: 0 };
    for (const r of ringkas) {
        summary[String(r.contract_status)] = Number(r.c);
        summary.total += Number(r.c);
    }

    let q = knex('contract as k').join('paket as p', 'p.paket_id', 'k.paket_id').where({ 'k.tenant_id': tenantId, 'k.vendor_id': vendorId });
    if ((STATUS_KONTRAK as readonly string[]).includes(status)) {
        q = q.andWhere('k.contract_status', status);
    }
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 'k.contract_nomor']);
    const countRow = (await q.clone().count({ c: '*' }).first()) as { c?: string | number } | undefined;
    const total = Number(countRow?.c ?? 0);
    const rows = await q
        .clone()
        .orderBy('k.updated_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select('k.contract_id', 'k.paket_id', 'k.contract_nomor', 'k.contract_nilai', 'k.contract_mulai', 'k.contract_selesai', 'k.contract_status', 'k.contract_pola_penutupan', 'k.updated_at', 'p.paket_judul', 'p.paket_kode');
    return { summary, ...listResponse(rows, total, page, limit) };
}

/** Detail kontrak milik penyedia: dokumen versi, PO/SPK + termin, agreement, BAST, kick off (tanpa HPS, data Legal, dan identitas internal). */
export async function kontrakSayaGet(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const { tenantId, vendorId } = await requireOwnVendor(knex, ctx);
    const kontrakId = parseOptionalUuid(params.contract_id);
    if (!kontrakId) {
        throw errValidate(KONTRAK_MSG.REQUIRED_FIELD);
    }
    // Kontrak penyedia lain diperlakukan sama dengan tidak ada (tidak membocorkan keberadaannya).
    const row = (await knex('contract as k')
        .join('paket as p', 'p.paket_id', 'k.paket_id')
        .where({ 'k.contract_id': kontrakId, 'k.tenant_id': tenantId, 'k.vendor_id': vendorId })
        .first('k.contract_id', 'k.paket_id', 'k.contract_nomor', 'k.contract_nilai', 'k.contract_mulai', 'k.contract_selesai', 'k.contract_status', 'k.contract_pola_penutupan', 'k.updated_at', 'p.paket_judul', 'p.paket_kode')) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(KONTRAK_MSG.NOT_FOUND);
    }

    const versi = await knex('contract_version')
        .where({ contract_id: kontrakId, tenant_id: tenantId })
        .orderBy('contract_version_nomor', 'asc')
        .select('contract_version_id', 'contract_version_nomor', 'contract_version_tipe', 'contract_version_url', 'contract_version_nama', 'contract_version_ket', 'created_at');

    const po = (await knex('po_spk').where({ contract_id: kontrakId, tenant_id: tenantId }).first('po_spk_nominal', 'po_spk_ruang_lingkup', 'po_spk_termin', 'po_spk_status')) as Record<string, unknown> | undefined;
    const poSpk = po ? { ...po, po_spk_termin: parseTerminJson(po.po_spk_termin) } : null;

    const agreement = ((await knex('agreement').where({ contract_id: kontrakId, tenant_id: tenantId }).first('agreement_url', 'agreement_tanggal_tanda_tangan')) as Record<string, unknown> | undefined) ?? null;
    const bast = await knex('bast').where({ contract_id: kontrakId, tenant_id: tenantId }).orderBy('created_at', 'desc').select('bast_status', 'bast_dokumen_url', 'bast_dikirim_pada');
    const kickOff = await knex('kick_off').where({ contract_id: kontrakId, tenant_id: tenantId }).orderBy('kick_off_jadwal', 'asc').select('kick_off_jadwal', 'kick_off_notulen_url');

    return { ...row, versi, po_spk: poSpk, agreement, bast, kick_off: kickOff };
}
