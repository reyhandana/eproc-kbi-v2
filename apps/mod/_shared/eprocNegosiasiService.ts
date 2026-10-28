import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { auditSafe as audit, isVendorActor, requireUuid, tenantOf, type TahapCtx as AanwijzingCtx } from './eprocTahapContext.js';
import { startApproval } from './eprocApproval.js';
import { loadFlags } from './eprocFlags.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { NEGO_MSG, bisaDiubah, hematan, parseNegoDetail, rondeBolehDisimpan, selisihRincian, urlBaSah } from './eprocNegosiasiHelpers.js';
import { parseRincian, totalRincian } from './eprocPenawaranHelpers.js';
import { type EprocCtx } from './eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

/** Context dispatcher modul (sama dengan aanwijzing). */
export type NegoCtx = AanwijzingCtx;

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['negosiasi', 'negosiasi_rincian', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(NEGO_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: NegoCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(NEGO_MSG.STAFF_ONLY);
    }
}

/** Tahap klarifikasi_negosiasi milik tenant beserta data paket. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'klarifikasi_negosiasi' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'p.paket_judul', 'p.paket_kode', 'p.paket_hps', 'p.paket_status')) as
        | { paket_tahap_id: string; paket_id: string; paket_judul: string; paket_kode: string | null; paket_hps: string | null; paket_status: string }
        | undefined;
    if (!row) {
        throw errValidate(NEGO_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Penyedia aktif milik tenant (galat bila tidak ada). */
async function assertVendor(knex: Knex, tenantId: string, vendorId: string): Promise<{ vendor_id: string; vendor_nama: string }> {
    const v = (await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first('vendor_id', 'vendor_nama')) as { vendor_id: string; vendor_nama: string } | undefined;
    if (!v) {
        throw errValidate(NEGO_MSG.PESERTA_NOT_FOUND);
    }
    return v;
}

/** ID peserta negosiasi: hasil evaluasi ∪ sudah ber-negosiasi; bila kosong, penyedia lengkap pada pemeriksaan SPH. */
async function loadPesertaIds(knex: Knex, tenantId: string, paketId: string): Promise<string[]> {
    const ids = new Set<string>();
    if (await knex.schema.hasTable('evaluasi_hasil')) {
        for (const r of (await knex('evaluasi_hasil').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    }
    for (const r of (await knex('negosiasi').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    if (ids.size === 0 && (await knex.schema.hasTable('penawaran_pemeriksaan'))) {
        const res = await knex.raw(
            `SELECT DISTINCT pp.vendor_id FROM penawaran_pemeriksaan pp JOIN paket_tahap pt ON pt.paket_tahap_id = pp.paket_tahap_id
              WHERE pt.paket_id = ? AND pp.tenant_id = ? AND pp.pemeriksaan_status = 'lengkap'`,
            [paketId, tenantId],
        );
        for (const r of (res.rows ?? []) as { vendor_id: string }[]) ids.add(r.vendor_id);
    }
    return [...ids];
}

/** Penawaran terbaru penyedia pada paket (null bila belum mengirim); harga hanya berarti bila sudah dibuka. */
async function loadLastSubmission(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<Record<string, unknown> | null> {
    const res = await knex.raw(
        `SELECT s.bidding_submission_id, s.bidding_submission_harga, s.bidding_submission_disegel
           FROM bidding_submission s
           JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
           JOIN paket_tahap pt ON pt.paket_tahap_id = r.paket_tahap_id
          WHERE pt.paket_id = ? AND s.tenant_id = ? AND s.vendor_id = ?
          ORDER BY s.bidding_submission_dikirim_pada DESC NULLS LAST LIMIT 1`,
        [paketId, tenantId, vendorId],
    );
    return ((res.rows ?? [])[0] as Record<string, unknown> | undefined) ?? null;
}

/** Daftar peserta negosiasi + ronde terakhir masing-masing (penawaran, harga setelah nego, status, status BA). */
export async function negoGet(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const ids = await loadPesertaIds(knex, tenantId, tahap.paket_id);
    if (ids.length === 0) {
        return { paket: { paket_id: tahap.paket_id, paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, paket_hps: tahap.paket_hps, paket_status: tahap.paket_status }, peserta: [] };
    }
    const vendors = (await knex('vendor').whereIn('vendor_id', ids).where({ tenant_id: tenantId }).select('vendor_id', 'vendor_nama')) as { vendor_id: string; vendor_nama: string }[];
    const ranks = (await knex.schema.hasTable('evaluasi_hasil'))
        ? ((await knex('evaluasi_hasil').where({ paket_id: tahap.paket_id }).whereIn('vendor_id', ids).select('vendor_id', 'evaluasi_hasil_rank', 'evaluasi_hasil_nilai_akhir')) as { vendor_id: string; evaluasi_hasil_rank: number | null; evaluasi_hasil_nilai_akhir: string | null }[])
        : [];
    const rows = (await knex('negosiasi').where({ paket_id: tahap.paket_id, tenant_id: tenantId }).whereIn('vendor_id', ids).orderBy('negosiasi_ronde', 'asc').select('negosiasi_id', 'vendor_id', 'negosiasi_ronde', 'negosiasi_penawaran', 'negosiasi_harga_akhir', 'negosiasi_status', 'negosiasi_status_approval', 'negosiasi_ba_url')) as Record<string, unknown>[];
    const peserta = vendors.map((v) => {
        const mine = rows.filter((r) => r.vendor_id === v.vendor_id);
        const last = mine[mine.length - 1];
        const rk = ranks.find((r) => r.vendor_id === v.vendor_id);
        return {
            vendor_id: v.vendor_id,
            vendor_nama: v.vendor_nama,
            peringkat: rk?.evaluasi_hasil_rank ?? null,
            nilai_evaluasi: rk?.evaluasi_hasil_nilai_akhir ?? null,
            jumlah_ronde: mine.length,
            ronde_terakhir: last ? Number(last.negosiasi_ronde) : null,
            negosiasi_id: last?.negosiasi_id ?? null,
            penawaran: last?.negosiasi_penawaran ?? null,
            harga_akhir: last?.negosiasi_harga_akhir ?? null,
            status: String(last?.negosiasi_status ?? 'menunggu'),
            status_ba: String(last?.negosiasi_status_approval ?? 'draft'),
            ada_ba: Boolean(last?.negosiasi_ba_url),
            hemat: last ? hematan(last.negosiasi_penawaran, last.negosiasi_harga_akhir) : null,
        };
    });
    peserta.sort((a, b) => (a.peringkat ?? 9999) - (b.peringkat ?? 9999) || a.vendor_nama.localeCompare(b.vendor_nama));
    return { paket: { paket_id: tahap.paket_id, paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, paket_hps: tahap.paket_hps, paket_status: tahap.paket_status }, peserta };
}

/** Detail satu penyedia pada satu ronde: nilai form, daftar ronde, rincian before (penawaran/HPS) dan after. */
export async function negoDetail(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const vendor = await assertVendor(knex, tenantId, requireUuid(params.vendor_id, NEGO_MSG.REQUIRED));
    if (!(await loadPesertaIds(knex, tenantId, tahap.paket_id)).includes(vendor.vendor_id)) {
        throw errValidate(NEGO_MSG.PESERTA_NOT_FOUND);
    }
    const rondeList = (await knex('negosiasi').where({ paket_id: tahap.paket_id, vendor_id: vendor.vendor_id }).orderBy('negosiasi_ronde', 'asc').select('negosiasi_ronde', 'negosiasi_harga_akhir', 'negosiasi_status', 'negosiasi_status_approval')) as Record<string, unknown>[];
    const maxRonde = rondeList.length ? Number(rondeList[rondeList.length - 1]!.negosiasi_ronde) : 0;
    const askRonde = Number(params.ronde);
    const ronde = Number.isFinite(askRonde) && askRonde >= 1 ? Math.floor(askRonde) : Math.max(1, maxRonde);
    const row = (await knex('negosiasi').where({ paket_id: tahap.paket_id, vendor_id: vendor.vendor_id, negosiasi_ronde: ronde }).first()) as Record<string, unknown> | undefined;

    const sub = await loadLastSubmission(knex, tenantId, tahap.paket_id, vendor.vendor_id);
    const terbuka = !!sub && sub.bidding_submission_disegel === false;
    let before: Record<string, unknown>[] = [];
    let beforeSumber: 'penawaran' | 'hps' = 'hps';
    if (terbuka && (await knex.schema.hasTable('penawaran_rincian'))) {
        before = (await knex('penawaran_rincian').where({ bidding_submission_id: sub!.bidding_submission_id }).orderBy('rincian_urutan', 'asc').select('rincian_nama as nama', 'rincian_spesifikasi as spesifikasi', 'rincian_wilayah as wilayah', 'rincian_qty as qty', 'rincian_satuan as satuan', 'rincian_harga_satuan as harga_satuan', 'rincian_subtotal as subtotal')) as Record<string, unknown>[];
        if (before.length) beforeSumber = 'penawaran';
    }
    if (!before.length) {
        before = (await knex('paket_item').where({ paket_id: tahap.paket_id, tenant_id: tenantId }).orderBy('urutan', 'asc').select('nama', 'spesifikasi', knex.raw('NULL::text AS wilayah'), 'qty', 'satuan', 'harga_satuan', 'subtotal')) as Record<string, unknown>[];
    }
    const after = row
        ? ((await knex('negosiasi_rincian').where({ negosiasi_id: row.negosiasi_id }).orderBy('rincian_urutan', 'asc').select('rincian_nama as nama', 'rincian_spesifikasi as spesifikasi', 'rincian_wilayah as wilayah', 'rincian_qty as qty', 'rincian_satuan as satuan', 'rincian_harga_satuan as harga_satuan', 'rincian_subtotal as subtotal')) as Record<string, unknown>[])
        : [];
    const penawaranAwal = row?.negosiasi_penawaran ?? (terbuka ? sub!.bidding_submission_harga : null);
    const totalAfter = totalRincian(after as { subtotal: number }[]);
    return {
        paket: { paket_id: tahap.paket_id, paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, paket_hps: tahap.paket_hps, paket_status: tahap.paket_status },
        vendor,
        ronde,
        ronde_list: rondeList,
        ronde_berikut: maxRonde + 1,
        negosiasi: row ?? null,
        penawaran_awal: penawaranAwal,
        terkunci: row ? !bisaDiubah(row.negosiasi_status_approval) : false,
        before,
        before_sumber: beforeSumber,
        after,
        total_before: totalRincian(before as { subtotal: number }[]),
        total_after: totalAfter,
        selisih_rincian: selisihRincian(totalAfter, row?.negosiasi_harga_akhir === null || row?.negosiasi_harga_akhir === undefined ? null : Number(row.negosiasi_harga_akhir)).selisih,
    };
}

/** Simpan detail negosiasi satu ronde + rincian after (transaksi); membuat ronde baru bila belum ada. */
export async function negoSimpan(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const vendor = await assertVendor(knex, tenantId, requireUuid(params.vendor_id, NEGO_MSG.REQUIRED));
    // Hanya penyedia peserta negosiasi paket ini, dan ronde harus berurutan.
    if (!(await loadPesertaIds(knex, tenantId, tahap.paket_id)).includes(vendor.vendor_id)) {
        throw errValidate(NEGO_MSG.PESERTA_NOT_FOUND);
    }
    const ronde = Math.max(1, Math.floor(Number(params.ronde ?? 1)) || 1);
    const terakhir = (await knex('negosiasi').where({ paket_id: tahap.paket_id, vendor_id: vendor.vendor_id }).max({ m: 'negosiasi_ronde' }).first()) as { m?: number | string | null } | undefined;
    if (!rondeBolehDisimpan(ronde, Number(terakhir?.m ?? 0))) {
        throw errValidate(NEGO_MSG.RONDE_INVALID);
    }
    const detail = parseNegoDetail(params);
    const rincian = parseRincian(params.rincian);
    const existing = (await knex('negosiasi').where({ paket_id: tahap.paket_id, vendor_id: vendor.vendor_id, negosiasi_ronde: ronde }).first()) as Record<string, unknown> | undefined;
    if (existing && !bisaDiubah(existing.negosiasi_status_approval)) {
        throw errValidate(NEGO_MSG.LOCKED);
    }
    const baUrl = String(params.negosiasi_ba_url ?? '').trim();
    if (baUrl !== '' && !urlBaSah(baUrl, tahap.paket_id)) {
        throw errValidate(NEGO_MSG.BA_URL_INVALID);
    }
    const id = existing ? String(existing.negosiasi_id) : randomUUID();
    await knex.transaction(async (trx) => {
        const values = { ...detail, updated_by: ctx.userId, updated_at: knex.fn.now(), ...(baUrl !== '' ? { negosiasi_ba_url: baUrl } : {}) };
        if (existing) {
            await trx('negosiasi').where({ negosiasi_id: id }).update(values);
        } else {
            await trx('negosiasi').insert({ negosiasi_id: id, tenant_id: tenantId, paket_id: tahap.paket_id, vendor_id: vendor.vendor_id, negosiasi_ronde: ronde, negosiasi_status_approval: 'draft', created_by: ctx.userId, ...values });
        }
        await trx('negosiasi_rincian').where({ negosiasi_id: id }).del();
        if (rincian.length > 0) {
            await trx('negosiasi_rincian').insert(
                rincian.map((r) => ({
                    negosiasi_rincian_id: randomUUID(),
                    tenant_id: tenantId,
                    negosiasi_id: id,
                    rincian_nama: r.nama,
                    rincian_spesifikasi: r.spesifikasi,
                    rincian_wilayah: r.wilayah,
                    rincian_qty: r.qty,
                    rincian_satuan: r.satuan,
                    rincian_harga_satuan: r.harga_satuan,
                    rincian_subtotal: r.subtotal,
                    rincian_urutan: r.urutan,
                    created_by: ctx.userId,
                })),
            );
        }
    });
    await audit(knex, ctx, tenantId, 'negosiasi', id, existing ? 'update' : 'insert', existing ?? null, { ronde, harga_akhir: detail.negosiasi_harga_akhir, status: detail.negosiasi_status, rincian: rincian.length });
    return { result: { ok: true, negosiasi_id: id, ronde, selisih_rincian: selisihRincian(totalRincian(rincian), detail.negosiasi_harga_akhir).selisih }, message: existing ? 'Negosiasi diperbarui.' : 'Negosiasi disimpan.' };
}

/** Unggah berkas berita acara (hanya mengembalikan URL; disimpan lewat nego_simpan atau diajukan lewat nego_ba_ajukan). */
export async function negoBaUpload(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(`nego_${tahap.paket_id}`, info.purpose, info.ext, params.file as Buffer);
    return { result: { ok: true, url, nama: String(params.file_name ?? '') }, message: 'Berkas diunggah.' };
}

/** Ajukan BA: status `pending_ba`/`approved` menurut flag tenant (+ startApproval), lalu data terkunci. */
export async function negoBaAjukan(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const vendorId = requireUuid(params.vendor_id, NEGO_MSG.REQUIRED);
    const ronde = Math.max(1, Math.floor(Number(params.ronde ?? 1)) || 1);
    const row = (await knex('negosiasi').where({ paket_id: tahap.paket_id, vendor_id: vendorId, negosiasi_ronde: ronde, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(NEGO_MSG.NEGO_NOT_FOUND);
    }
    if (!bisaDiubah(row.negosiasi_status_approval)) {
        throw errValidate(NEGO_MSG.BA_SUDAH);
    }
    const baUrl = String(row.negosiasi_ba_url ?? '').trim();
    if (baUrl === '') {
        throw errValidate(NEGO_MSG.BA_BELUM);
    }
    const flags = await loadFlags(knex, tenantId);
    const next = flags.require_ba_approval ? 'pending_ba' : 'approved';
    const id = String(row.negosiasi_id);
    let approvalId: string | null = null;
    // Status BA dan pembuatan approval satu transaksi: bila approval gagal dibuat, data tidak terkunci.
    try {
        await knex.transaction(async (trx) => {
            await trx('negosiasi').where({ negosiasi_id: id }).update({ negosiasi_status_approval: next, updated_by: ctx.userId, updated_at: knex.fn.now(), ...(flags.require_ba_approval ? {} : { approved_by: ctx.userId }) });
            if (flags.require_ba_approval) {
                const started = await startApproval(trx, ctx as unknown as EprocCtx, { tipeDokumen: 'negosiasi_ba', dokumenId: id, snapshot: { negosiasi: row, negosiasi_ba_url: baUrl } });
                approvalId = started.approval_instance_id;
            }
        });
    } catch {
        throw errValidate(NEGO_MSG.APPROVAL_BELUM);
    }
    await audit(knex, ctx, tenantId, 'negosiasi', id, 'ba_ajukan', row, { negosiasi_status_approval: next, approval_instance_id: approvalId });
    try {
        await eprocNotify(knex, { user_id: ctx.userId, jenis: 'info', judul: 'BA negosiasi diajukan', pesan: flags.require_ba_approval ? 'Berita acara menunggu persetujuan Tim Pemeriksa.' : 'Berita acara negosiasi telah disimpan.', module_id: 'paket', entity_type: 'negosiasi', entity_id: id });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
    return { result: { ok: true, negosiasi_id: id, negosiasi_status_approval: next }, message: flags.require_ba_approval ? 'Berita acara diajukan, menunggu persetujuan.' : 'Berita acara disimpan.' };
}

/** Pintu masuk modul: tidak ada data selain izin akses. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Status negosiasi per paket untuk daftar: belum ada baris / berlangsung / semua berita acara sudah diajukan. */
export const NEGO_FILTER_STATUS = ['belum', 'berlangsung', 'selesai'] as const;

/** Kolom urut daftar (whitelist → kolom SQL). */
const NEGO_SORT_COLUMNS = { paket: 'p.paket_judul', kode: 'p.paket_kode', tahun: 'p.tahun_anggaran' } as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveNegoSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(NEGO_SORT_COLUMNS, key)) {
        return null;
    }
    return { column: NEGO_SORT_COLUMNS[key as keyof typeof NEGO_SORT_COLUMNS], dir: String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc' };
}

/** Filter status daftar: kosong → semua; nilai asing → galat pengguna. */
export function parseNegoFilter(value: unknown): (typeof NEGO_FILTER_STATUS)[number] | '' {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return '';
    }
    if (!(NEGO_FILTER_STATUS as readonly string[]).includes(v)) {
        throw errValidate(NEGO_MSG.ENUM_INVALID);
    }
    return v as (typeof NEGO_FILTER_STATUS)[number];
}

/** Status negosiasi paket dari jumlah baris dan yang BA-nya sudah diajukan (terkunci). */
export function statusNegoPaket(total: number, terkunci: number): (typeof NEGO_FILTER_STATUS)[number] {
    if (total <= 0) {
        return 'belum';
    }
    return terkunci >= total ? 'selesai' : 'berlangsung';
}

/** Ekspresi SQL status negosiasi dari kolom `x.total` dan `x.terkunci` (selaras `statusNegoPaket`). */
const NEGO_STATUS_EXPR = "CASE WHEN x.total <= 0 THEN 'belum' WHEN x.terkunci >= x.total THEN 'selesai' ELSE 'berlangsung' END";

/** Daftar tahap klarifikasi/negosiasi lintas paket + ringkasan negosiasi (hanya panitia). */
export async function negoList(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params, 20);
    const keyword = String(params.keyword ?? '').trim();
    const status = parseNegoFilter(params.status);
    const tahun = Number(params.tahun) || 0;

    /** Subquery dasar: satu baris per tahap negosiasi dengan hitungan negosiasi paket. */
    const inner = knex.raw(
        `(SELECT pt.paket_tahap_id, pt.paket_id, pt.paket_tahap_status, p.paket_kode, p.paket_judul, p.paket_status, p.tahun_anggaran,
                 (SELECT COUNT(*)::int FROM negosiasi n WHERE n.paket_id = pt.paket_id AND n.tenant_id = pt.tenant_id) AS total,
                 (SELECT COUNT(*)::int FROM negosiasi n WHERE n.paket_id = pt.paket_id AND n.tenant_id = pt.tenant_id AND n.negosiasi_status_approval IN ('pending_ba', 'approved')) AS terkunci,
                 (SELECT COUNT(DISTINCT n.vendor_id)::int FROM negosiasi n WHERE n.paket_id = pt.paket_id AND n.tenant_id = pt.tenant_id) AS jumlah_penyedia,
                 (SELECT MAX(n.negosiasi_ronde)::int FROM negosiasi n WHERE n.paket_id = pt.paket_id AND n.tenant_id = pt.tenant_id) AS ronde_terakhir,
                 (SELECT COUNT(*)::int FROM negosiasi n WHERE n.paket_id = pt.paket_id AND n.tenant_id = pt.tenant_id AND n.negosiasi_status_approval = 'approved') AS ba_disetujui
            FROM paket_tahap pt
            JOIN ${MD_TABLE.tahap} t ON t.tahap_id = pt.tahap_id
            JOIN paket p ON p.paket_id = pt.paket_id
           WHERE pt.tenant_id = ? AND t.tahap_kode = 'klarifikasi_negosiasi' AND p.paket_status NOT IN ('draft', 'dibatalkan')) AS x`,
        [tenantId],
    );
    /** Filter dasar (tanpa status) dipakai juga untuk ringkasan. */
    const base = () => {
        let q = knex.from(inner);
        q = applyKeywordIlike(q, keyword, ['x.paket_judul', 'x.paket_kode']);
        if (tahun > 0) q = q.andWhere('x.tahun_anggaran', tahun);
        return q;
    };
    let filtered = base();
    if (status !== '') filtered = filtered.whereRaw(`${NEGO_STATUS_EXPR} = ?`, [status]);

    const total = Number(((await filtered.clone().count({ c: '*' }).first()) as { c?: string | number } | undefined)?.c ?? 0);
    const sort = resolveNegoSort(params.sort_field, params.sort_order);
    let rowsQ = filtered.clone().select('x.*', knex.raw(`${NEGO_STATUS_EXPR} AS status_nego`));
    rowsQ = sort ? rowsQ.orderBy(`x.${sort.column.replace(/^p\./, '')}`, sort.dir) : rowsQ.orderBy('x.paket_judul', 'asc');
    const rows = await rowsQ.limit(limit).offset(offset);

    const counts = (await base().select(knex.raw(`${NEGO_STATUS_EXPR} AS status`)).count({ c: '*' }).groupByRaw(NEGO_STATUS_EXPR)) as { status: string; c: string }[];
    const status_counts: Record<string, number> = { belum: 0, berlangsung: 0, selesai: 0 };
    for (const c of counts) status_counts[c.status] = Number(c.c);
    const tahunRows = (await knex.from(inner).whereNotNull('x.tahun_anggaran').distinct('x.tahun_anggaran').orderBy('x.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];
    return {
        ...listResponse(rows, total, page, limit),
        summary: { status_counts, tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)), peran: 'panitia' },
    };
}
