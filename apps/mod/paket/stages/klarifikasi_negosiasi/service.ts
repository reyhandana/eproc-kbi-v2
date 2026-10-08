import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { audit, isVendorActor, tenantOf, type DispatchCtx as AanwijzingCtx } from '../common.js';
import { startApproval } from '../../../_shared/eprocApproval.js';
import { loadFlags } from '../../../_shared/eprocFlags.js';
import { MD_TABLE } from '../../../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../../../_shared/eprocNotify.js';
import { NEGO_MSG, bisaDiubah, hematan, parseNegoDetail, selisihRincian } from './helpers.js';
import { requireUuid } from '../../helpers.js';
import { parseRincian, totalRincian } from '../penawaran_harga/helpers.js';
import { type EprocCtx } from '../../../_shared/eprocTenant.js';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from '../../../_shared/vendorFileStorage.js';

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
        .first('pt.paket_tahap_id', 'pt.paket_id', 'p.paket_judul', 'p.paket_kode', 'p.paket_hps')) as
        | { paket_tahap_id: string; paket_id: string; paket_judul: string; paket_kode: string | null; paket_hps: string | null }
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
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const ids = await loadPesertaIds(knex, tenantId, tahap.paket_id);
    if (ids.length === 0) {
        return { paket: { paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, paket_hps: tahap.paket_hps }, peserta: [] };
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
    return { paket: { paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, paket_hps: tahap.paket_hps }, peserta };
}

/** Detail satu penyedia pada satu ronde: nilai form, daftar ronde, rincian before (penawaran/HPS) dan after. */
export async function negoDetail(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const vendor = await assertVendor(knex, tenantId, requireUuid(params.vendor_id, NEGO_MSG.REQUIRED));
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
        paket: { paket_judul: tahap.paket_judul, paket_hps: tahap.paket_hps },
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
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const vendor = await assertVendor(knex, tenantId, requireUuid(params.vendor_id, NEGO_MSG.REQUIRED));
    const ronde = Math.max(1, Math.floor(Number(params.ronde ?? 1)) || 1);
    const detail = parseNegoDetail(params);
    const rincian = parseRincian(params.rincian);
    const existing = (await knex('negosiasi').where({ paket_id: tahap.paket_id, vendor_id: vendor.vendor_id, negosiasi_ronde: ronde }).first()) as Record<string, unknown> | undefined;
    if (existing && !bisaDiubah(existing.negosiasi_status_approval)) {
        throw errValidate(NEGO_MSG.LOCKED);
    }
    const baUrl = String(params.negosiasi_ba_url ?? '').trim();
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
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, NEGO_MSG.REQUIRED));
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(`nego_${tahap.paket_id}`, info.purpose, info.ext, params.file as Buffer);
    return { result: { ok: true, url, nama: String(params.file_name ?? '') }, message: 'Berkas diunggah.' };
}

/** Ajukan BA: status `pending_ba`/`approved` menurut flag tenant (+ startApproval), lalu data terkunci. */
export async function negoBaAjukan(knex: Knex, ctx: NegoCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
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
    await knex('negosiasi').where({ negosiasi_id: id }).update({ negosiasi_status_approval: next, updated_by: ctx.userId, updated_at: knex.fn.now(), ...(flags.require_ba_approval ? {} : { approved_by: ctx.userId }) });
    let approvalId: string | null = null;
    if (flags.require_ba_approval) {
        try {
            const started = await startApproval(knex, ctx as unknown as EprocCtx, { tipeDokumen: 'negosiasi_ba', dokumenId: id, snapshot: { negosiasi: row, negosiasi_ba_url: baUrl } });
            approvalId = started.approval_instance_id;
        } catch {
            /* matriks approval belum ada — status tetap pending_ba; admin dapat menyiapkannya */
        }
    }
    await audit(knex, ctx, tenantId, 'negosiasi', id, 'ba_ajukan', row, { negosiasi_status_approval: next, approval_instance_id: approvalId });
    try {
        await eprocNotify(knex, { user_id: ctx.userId, jenis: 'info', judul: 'BA negosiasi diajukan', pesan: flags.require_ba_approval ? 'Berita acara menunggu persetujuan Tim Pemeriksa.' : 'Berita acara negosiasi telah disimpan.', module_id: 'paket', entity_type: 'negosiasi', entity_id: id });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
    return { result: { ok: true, negosiasi_id: id, negosiasi_status_approval: next }, message: flags.require_ba_approval ? 'Berita acara diajukan, menunggu persetujuan.' : 'Berita acara disimpan.' };
}
