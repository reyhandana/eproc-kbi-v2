import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { PAKET_MSG, requireUuid, toBool } from './helpers.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { resolveActorTenantId } from '../_shared/eprocRequestWorkContext.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (subset yang dipakai). */
export type ProsesCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Modul proses yang menangani tahap (tombol "Buka modul proses"). */
export type ModuleLink = { module_id: string; label: string };

/** Peta kode tahap → modul proses yang sudah ada (katalog remap 268). */
const MODULE_LINKS: Record<string, ModuleLink> = {
    pengumuman: { module_id: 'stage-pengumuman', label: 'Pengumuman' },
    undangan: { module_id: 'stage-pengumuman', label: 'Pengumuman' }, // legacy alias
    aanwijzing: { module_id: 'stage-aanwijzing', label: 'Aanwijzing' },
    beauty_contest: { module_id: 'stage-beauty-contest', label: 'Beauty Contest' },
    kualifikasi: { module_id: 'stage-kualifikasi', label: 'Kualifikasi' },
    prakualifikasi: { module_id: 'stage-kualifikasi', label: 'Kualifikasi' }, // legacy
    pascakualifikasi: { module_id: 'stage-kualifikasi', label: 'Kualifikasi' }, // legacy
    bidding: { module_id: 'stage-bidding', label: 'Bidding' },
    penawaran_harga: { module_id: 'stage-bidding', label: 'Bidding' }, // legacy
    e_bidding: { module_id: 'stage-bidding', label: 'Bidding' }, // legacy
    reverse_auction: { module_id: 'stage-reverse-auction', label: 'Reverse Auction' },
    evaluasi: { module_id: 'stage-evaluasi', label: 'Evaluasi' },
    klarifikasi_negosiasi: { module_id: 'stage-negosiasi', label: 'Negosiasi' },
    masa_sanggah: { module_id: 'stage-masa-sanggah', label: 'Masa Sanggah' },
    penetapan_pemenang: { module_id: 'penetapan', label: 'Penetapan Pemenang' },
    kontrak: { module_id: 'contract-closure', label: 'Penutupan Kontrak' },
    po_spk: { module_id: 'contract-closure', label: 'Penutupan Kontrak' }, // legacy
    agreement: { module_id: 'contract-closure', label: 'Penutupan Kontrak' },
    bast: { module_id: 'contract-bast', label: 'BAST' },
    kick_off: { module_id: 'contract-closure', label: 'Penutupan Kontrak' },
};

/** Baris tautan tahap ↔ modul dari `md_tahap_module` (+ nama modul aktif dari `fw_modules`). */
export type TahapModuleRow = { tahap_kode: string; module_id: string; name: string | null; sort_order: number | string | null };

/** Peta kode tahap → modul dari baris DB: modul pertama menurut urutan menu lalu `module_id`; label = nama modul. */
export function buildModuleLinks(rows: TahapModuleRow[]): Record<string, ModuleLink> {
    const sorted = [...rows].sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0) || String(a.module_id).localeCompare(String(b.module_id)));
    const out: Record<string, ModuleLink> = {};
    for (const r of sorted) {
        const kode = String(r.tahap_kode ?? '').trim();
        if (kode !== '' && !(kode in out)) {
            out[kode] = { module_id: String(r.module_id), label: String(r.name ?? '').trim() || String(r.module_id) };
        }
    }
    return out;
}

/** Tautan tahap → modul: DB (`md_tahap_module`) menimpa peta bawaan; tabel kosong/tidak ada → peta bawaan. */
export async function loadModuleLinks(knex: Knex): Promise<Record<string, ModuleLink>> {
    if (!(await knex.schema.hasTable(MD_TABLE.tahapModule)) || !(await knex.schema.hasTable('fw_modules'))) {
        return { ...MODULE_LINKS };
    }
    const rows = (await knex(`${MD_TABLE.tahapModule} as tm`)
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'tm.tahap_id')
        .join('fw_modules as m', 'm.module_id', 'tm.module_id')
        .where('m.active', 1)
        .select('t.tahap_kode', 'tm.module_id', 'm.name', 'm.sort_order')) as TahapModuleRow[];
    return { ...MODULE_LINKS, ...buildModuleLinks(rows) };
}

/** Modul proses untuk satu kode tahap (null bila tahap hanya ditangani di halaman ini); `links` = hasil `loadModuleLinks`. */
export function moduleLinkFor(kode: string, links: Record<string, ModuleLink> = MODULE_LINKS): ModuleLink | null {
    return links[String(kode ?? '').trim()] ?? null;
}

/** Penawaran tersegel: harga/TKDN disembunyikan sampai dibuka (jumlah tetap tampil). */
export function maskPenawaran<T extends { bidding_submission_disegel?: unknown; bidding_submission_harga?: unknown; bidding_submission_tkdn?: unknown }>(
    row: T,
): T & { harga_terlihat: boolean } {
    const sealed = toBool(row.bidding_submission_disegel, true);
    return sealed
        ? { ...row, bidding_submission_harga: null, bidding_submission_tkdn: null, harga_terlihat: false }
        : { ...row, harga_terlihat: true };
}

/** Ringkasan KPI dari tahapan: selesai/total (tahap dilewati dihitung selesai) + tahap aktif. */
export function summarizeTahapan(tahapan: { paket_tahap_status: string; tahap_nama?: string }[]): {
    selesai: number;
    total: number;
    persen: number;
    aktif: string | null;
} {
    const total = tahapan.length;
    const selesai = tahapan.filter((t) => t.paket_tahap_status === 'closed' || t.paket_tahap_status === 'skipped').length;
    const aktif = tahapan.find((t) => t.paket_tahap_status === 'ongoing')?.tahap_nama ?? null;
    return { selesai, total, persen: total === 0 ? 0 : Math.round((selesai / total) * 100), aktif };
}

/** tenant konfigurasi dari penempatan jabatan actor. */
async function tenantOf(knex: Knex, ctx: ProsesCtx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorTenantId(knex, ctx.userId, params);
    } catch {
        throw errValidate(PAKET_MSG.TENANT);
    }
}

/** Ada tabel? (modul proses mungkin belum terpasang di sebuah lingkungan). */
async function has(knex: Knex, table: string): Promise<boolean> {
    return knex.schema.hasTable(table);
}

/** Detail proses satu paket: header, tahapan berurutan + tautan modul, KPI. */
export async function prosesGet(knex: Knex, ctx: ProsesCtx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id, PAKET_MSG.REQUIRED_FIELD);
    const paket = (await knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'p.organisasi_id')
        .leftJoin('paket_detail as d', 'd.paket_id', 'p.paket_id')
        .leftJoin('fw_users as u', 'u.user_id', 'p.paket_pic_user_id')
        .where({ 'p.paket_id': paketId, 'p.tenant_id': tenantId })
        .first(
            'p.paket_id',
            'p.paket_kode',
            'p.paket_judul',
            'p.paket_status',
            'p.paket_hps',
            'p.paket_pagu',
            'p.tahun_anggaran',
            'p.paket_tender_ke',
            'p.paket_parent_id',
            'p.created_at',
            'm.metode_nama',
            'org.organisasi_nama as unit_nama',
            'u.nama as pic_nama',
            'd.paket_tanggal_mulai',
            'd.paket_tanggal_selesai',
            'd.paket_tanggal_publish',
        )) as Record<string, unknown> | undefined;
    if (!paket) {
        throw errValidate(PAKET_MSG.NOT_FOUND);
    }

    const rows = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .leftJoin(`${MD_TABLE.metodeTahap} as mt`, function joinMt() {
            this.on('mt.metode_id', '=', 'p.metode_id').andOn('mt.tahap_id', '=', 'pt.tahap_id');
        })
        .where({ 'pt.paket_id': paketId, 'pt.tenant_id': tenantId })
        .orderBy('pt.paket_tahap_urutan', 'asc')
        .select(
            'pt.paket_tahap_id',
            'pt.paket_tahap_urutan',
            'pt.paket_tahap_status',
            'pt.paket_tahap_mulai',
            'pt.paket_tahap_selesai',
            'pt.paket_tahap_keterangan',
            'pt.paket_tahap_dibuka_pada',
            'pt.paket_tahap_ditutup_pada',
            't.tahap_kode',
            't.tahap_nama',
            'mt.metode_tahap_wajib',
        )) as Record<string, unknown>[];
    const links = await loadModuleLinks(knex);
    const tahapan = rows.map((r) => ({
        ...r,
        metode_tahap_wajib: toBool(r.metode_tahap_wajib, true),
        module_link: moduleLinkFor(String(r.tahap_kode ?? ''), links),
    }));

    const countOf = async (q: Promise<Record<string, unknown> | undefined>): Promise<number> => Number((await q)?.c ?? 0);
    const undangan = (await has(knex, 'tender_undangan'))
        ? await countOf(knex('tender_undangan').where({ paket_id: paketId, tenant_id: tenantId }).count({ c: '*' }).first() as never)
        : 0;
    const kandidat = (await has(knex, 'paket_vendor'))
        ? await countOf(knex('paket_vendor').where({ paket_id: paketId, tenant_id: tenantId }).count({ c: '*' }).first() as never)
        : 0;
    const penawaran =
        (await has(knex, 'bidding_submission')) && (await has(knex, 'bidding_ronde'))
            ? await countOf(
                  knex('bidding_submission as s')
                      .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
                      .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                      .where({ 'pt.paket_id': paketId, 's.tenant_id': tenantId })
                      .countDistinct({ c: 's.vendor_id' })
                      .first() as never,
              )
            : 0;
    const pemenang = (await has(knex, 'penetapan'))
        ? ((await knex('penetapan as pn')
              .join('vendor as v', 'v.vendor_id', 'pn.vendor_id_pemenang')
              .where({ 'pn.paket_id': paketId, 'pn.tenant_id': tenantId, 'pn.penetapan_status': 'ditetapkan' })
              .first('v.vendor_nama')) as { vendor_nama?: string } | undefined)
        : undefined;

    return {
        paket,
        tahapan,
        kpi: {
            ...summarizeTahapan(tahapan as unknown as { paket_tahap_status: string; tahap_nama?: string }[]),
            vendor_diundang: undangan > 0 ? undangan : kandidat,
            penawaran_masuk: penawaran,
            pemenang: pemenang?.vendor_nama ?? null,
        },
    };
}

/** Satu tahap beserta paketnya (validasi tenant). */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string): Promise<Record<string, unknown>> {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId })
        .first('pt.*', 't.tahap_kode', 't.tahap_nama')) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(PAKET_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Ringkasan nyata satu tahap menurut `tahap_kode` (lihat plan: data dibaca langsung dari tabel domain, tanpa impor modul lain). */
export async function tahapGet(knex: Knex, ctx: ProsesCtx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const paketTahapId = requireUuid(params.paket_tahap_id, PAKET_MSG.REQUIRED_FIELD);
    const tahap = await loadTahap(knex, tenantId, paketTahapId);
    const paketId = String(tahap.paket_id);
    const kode = String(tahap.tahap_kode ?? '');
    const base = {
        tahap_kode: kode,
        tahap_nama: tahap.tahap_nama,
        paket_tahap_id: paketTahapId,
        module_link: moduleLinkFor(kode, await loadModuleLinks(knex)),
    };
    const vendorName = (alias: string) => `${alias}.vendor_nama`;

    switch (kode) {
        case 'pengumuman': {
            const detail = (await knex('paket_detail').where({ paket_id: paketId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
            const paket = (await knex('paket').where({ paket_id: paketId }).first('paket_status', 'paket_deskripsi', 'paket_judul')) as Record<string, unknown>;
            const persyaratan = (await has(knex, 'paket_persyaratan'))
                ? await knex('paket_persyaratan').where({ paket_id: paketId }).orderBy('urutan', 'asc').select('nama', 'wajib', 'dipilih', 'keterangan')
                : [];
            const dokumen = (await has(knex, 'paket_dokumen'))
                ? await knex('paket_dokumen')
                      .where({ paket_id: paketId })
                      .where((b) => {
                          void b.where('paket_dokumen_publik', true).orWhere('paket_dokumen_rahasia', false);
                      })
                      .orderBy('created_at', 'asc')
                      .select('paket_dokumen_id', 'paket_dokumen_jenis', 'paket_dokumen_label', 'paket_dokumen_nama', 'paket_dokumen_url', 'paket_dokumen_publik')
                : [];
            const peng = (await has(knex, 'paket_pengumuman'))
                ? ((await knex('paket_pengumuman').where({ paket_tahap_id: paketTahapId, tenant_id: tenantId }).first('pengumuman_nomor', 'pengumuman_status')) as Record<string, unknown> | undefined)
                : undefined;
            return { ...base, paket_status: paket.paket_status, deskripsi: paket.paket_deskripsi, detail: detail ?? null, persyaratan, dokumen, status_pengumuman: peng?.pengumuman_status ?? null, nomor_pengumuman: peng?.pengumuman_nomor ?? null };
        }
        case 'undangan': {
            // Legacy: undangan digabung ke pengumuman; tetap sediakan daftar undangan bila dibuka.
            const diundang = (await has(knex, 'tender_undangan'))
                ? await knex('tender_undangan as tu')
                      .join('vendor as v', 'v.vendor_id', 'tu.vendor_id')
                      .where({ 'tu.paket_id': paketId, 'tu.tenant_id': tenantId })
                      .orderBy('tu.tender_undangan_diundang_pada', 'desc')
                      .select('v.vendor_id', knex.raw(`${vendorName('v')} as vendor_nama`), 'tu.tender_undangan_sumber as sumber', 'tu.tender_undangan_diundang_pada as diundang_pada')
                : [];
            const kandidat = (await has(knex, 'paket_vendor'))
                ? await knex('paket_vendor as pv')
                      .join('vendor as v', 'v.vendor_id', 'pv.vendor_id')
                      .where({ 'pv.paket_id': paketId, 'pv.tenant_id': tenantId })
                      .select('v.vendor_id', 'v.vendor_nama')
                : [];
            return { ...base, diundang, kandidat };
        }
        case 'aanwijzing': {
            const a = (await has(knex, 'aanwijzing'))
                ? ((await knex('aanwijzing').where({ paket_tahap_id: paketTahapId, tenant_id: tenantId }).orderBy('created_at', 'desc').first()) as Record<string, unknown> | undefined)
                : undefined;
            if (!a) {
                return { ...base, aanwijzing: null, presensi: [], hadir: 0, tanya_jawab: [] };
            }
            const presensi = await knex('aanwijzing_presensi as ap')
                .join('vendor as v', 'v.vendor_id', 'ap.vendor_id')
                .where({ 'ap.aanwijzing_id': a.aanwijzing_id })
                .select('v.vendor_id', 'v.vendor_nama', 'ap.aanwijzing_presensi_hadir as hadir');
            const tanyaJawab = await knex('aanwijzing_tanya_jawab as tj')
                .join('vendor as v', 'v.vendor_id', 'tj.vendor_id')
                .where({ 'tj.aanwijzing_id': a.aanwijzing_id })
                .orderBy('tj.created_at', 'desc')
                .limit(10)
                .select('v.vendor_nama', 'tj.aanwijzing_pertanyaan as pertanyaan', 'tj.aanwijzing_jawaban as jawaban', 'tj.created_at');
            return {
                ...base,
                aanwijzing: { jadwal: a.aanwijzing_jadwal, lokasi: a.aanwijzing_lokasi, notulen_url: a.aanwijzing_notulen_url },
                presensi,
                hadir: (presensi as Record<string, unknown>[]).filter((p) => toBool(p.hadir, false)).length,
                tanya_jawab: tanyaJawab,
            };
        }
        case 'bidding':
        case 'penawaran_harga':
        case 'e_bidding': {
            if (!(await has(knex, 'bidding_ronde'))) {
                return { ...base, ronde: [] };
            }
            const ronde = (await knex('bidding_ronde as r')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                .where({ 'pt.paket_id': paketId, 'r.tenant_id': tenantId })
                .orderBy('r.bidding_ronde_urutan', 'asc')
                .select('r.bidding_ronde_id', 'r.bidding_ronde_urutan as urutan', 'r.bidding_ronde_label as label', 'r.bidding_ronde_status as status', 'r.bidding_ronde_mulai as mulai', 'r.bidding_ronde_selesai as selesai')) as Record<string, unknown>[];
            const out = [];
            for (const r of ronde) {
                const subs = (await knex('bidding_submission as s')
                    .join('vendor as v', 'v.vendor_id', 's.vendor_id')
                    .where({ 's.bidding_ronde_id': r.bidding_ronde_id })
                    .orderBy('s.bidding_submission_dikirim_pada', 'asc')
                    .select('v.vendor_id', 'v.vendor_nama', 's.bidding_submission_harga', 's.bidding_submission_tkdn', 's.bidding_submission_disegel', 's.bidding_submission_dikirim_pada')) as Record<string, unknown>[];
                out.push({ ...r, penawaran: subs.map((x) => maskPenawaran(x)) });
            }
            return { ...base, ronde: out };
        }
        case 'evaluasi': {
            const hasil = (await has(knex, 'evaluasi_hasil'))
                ? await knex('evaluasi_hasil as h')
                      .join('vendor as v', 'v.vendor_id', 'h.vendor_id')
                      .where({ 'h.paket_id': paketId, 'h.tenant_id': tenantId })
                      .orderBy('h.evaluasi_hasil_rank', 'asc')
                      .select('v.vendor_id', 'v.vendor_nama', 'h.evaluasi_hasil_nilai_akhir as nilai', 'h.evaluasi_hasil_rank as rank', 'h.evaluasi_hasil_dihitung_pada as dihitung_pada')
                : [];
            const skor = (await has(knex, 'evaluasi_skor'))
                ? await knex('evaluasi_skor as s')
                      .join('vendor as v', 'v.vendor_id', 's.vendor_id')
                      .where({ 's.paket_id': paketId, 's.tenant_id': tenantId })
                      .groupBy('v.vendor_id', 'v.vendor_nama')
                      .select('v.vendor_id', 'v.vendor_nama', knex.raw('COUNT(*)::int as jumlah_skor'), knex.raw('AVG(s.evaluasi_skor_nilai)::numeric(10,2) as rata_rata'))
                : [];
            return { ...base, hasil, skor };
        }
        case 'klarifikasi_negosiasi': {
            const nego = (await has(knex, 'negosiasi'))
                ? await knex('negosiasi as n')
                      .join('vendor as v', 'v.vendor_id', 'n.vendor_id')
                      .where({ 'n.paket_id': paketId, 'n.tenant_id': tenantId })
                      .orderBy([{ column: 'v.vendor_nama' }, { column: 'n.negosiasi_ronde' }])
                      .select('v.vendor_id', 'v.vendor_nama', 'n.negosiasi_ronde as ronde', 'n.negosiasi_penawaran as penawaran', 'n.negosiasi_tawar_balik as tawar_balik', 'n.negosiasi_harga_akhir as harga_akhir', 'n.negosiasi_status_approval as status_approval', 'n.negosiasi_ba_url as ba_url')
                : [];
            return { ...base, negosiasi: nego };
        }
        case 'penetapan_pemenang': {
            const p = (await has(knex, 'penetapan'))
                ? ((await knex('penetapan as pn')
                      .leftJoin('vendor as v', 'v.vendor_id', 'pn.vendor_id_pemenang')
                      .where({ 'pn.paket_id': paketId, 'pn.tenant_id': tenantId })
                      .first('pn.penetapan_id', 'pn.penetapan_status as status', 'pn.penetapan_dasar_ranking as dasar_ranking', 'pn.vendor_id_pemenang', 'v.vendor_nama as pemenang_nama', 'pn.updated_at')) as Record<string, unknown> | undefined)
                : undefined;
            return { ...base, penetapan: p ?? null };
        }
        case 'masa_sanggah': {
            const sanggah = (await has(knex, 'sanggah'))
                ? await knex('sanggah as s')
                      .join('vendor as v', 'v.vendor_id', 's.vendor_id')
                      .where({ 's.paket_id': paketId, 's.tenant_id': tenantId })
                      .orderBy('s.created_at', 'desc')
                      .select('s.sanggah_id', 'v.vendor_nama', 's.sanggah_alasan as alasan', 's.sanggah_status as status', 's.sanggah_tindak_lanjut as tindak_lanjut', 's.created_at')
                : [];
            return { ...base, sanggah };
        }
        case 'po_spk': {
            const spk = (await has(knex, 'po_spk'))
                ? await knex('po_spk as ps')
                      .join('contract as k', 'k.contract_id', 'ps.contract_id')
                      .where({ 'k.paket_id': paketId, 'ps.tenant_id': tenantId })
                      .orderBy('ps.created_at', 'desc')
                      .select('ps.po_spk_id', 'ps.po_spk_nominal as nominal', 'ps.po_spk_ruang_lingkup as ruang_lingkup', 'ps.po_spk_termin as termin', 'ps.po_spk_status as status', 'k.contract_nomor')
                : [];
            return { ...base, po_spk: spk };
        }
        case 'kontrak': {
            const k = (await has(knex, 'contract'))
                ? ((await knex('contract as k')
                      .leftJoin('vendor as v', 'v.vendor_id', 'k.vendor_id')
                      .where({ 'k.paket_id': paketId, 'k.tenant_id': tenantId })
                      .orderBy('k.created_at', 'desc')
                      .first('k.contract_id', 'k.contract_nomor as nomor', 'k.contract_nilai as nilai', 'k.contract_mulai as mulai', 'k.contract_selesai as selesai', 'k.contract_status as status', 'k.contract_pola_penutupan as pola', 'v.vendor_nama')) as Record<string, unknown> | undefined)
                : undefined;
            return { ...base, kontrak: k ?? null };
        }
        default:
            return { ...base, generik: true };
    }
}

/** Umumkan paket: disetujui (atau legacy draft) → published. */
export async function publishPaket(knex: Knex, ctx: ProsesCtx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id, PAKET_MSG.REQUIRED_FIELD);
    const before = (await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!before) {
        throw errValidate(PAKET_MSG.NOT_FOUND);
    }
    const dari = String(before.paket_status ?? '');
    // Setelah merge ProcReq→paket: publish dari disetujui; draft legacy masih diterima.
    if (!['disetujui', 'draft'].includes(dari)) {
        throw errValidate(PAKET_MSG.PUBLISH_STATUS);
    }
    await knex.transaction(async (trx) => {
        const now = trx.fn.now();
        await trx('paket').where({ paket_id: paketId }).update({ paket_status: 'published', updated_by: ctx.userId, updated_at: now });
        await trx('paket_detail').where({ paket_id: paketId }).update({ paket_tanggal_publish: now, paket_tanggal_mulai: now, updated_by: ctx.userId, updated_at: now });
        if (await trx.schema.hasTable('paket_status_history')) {
            await trx('paket_status_history').insert({ tenant_id: tenantId, paket_id: paketId, status_dari: dari, status_ke: 'published', user_id: ctx.userId, catatan: null });
        }
    });
    if (await knex.schema.hasTable('audit_log')) {
        await writeAudit(knex, { tenantId, entity: 'paket', id: paketId, action: 'publish', before, after: { paket_status: 'published' }, userId: ctx.userId });
    }
    try {
        await eprocNotify(knex, {
            user_id: String(before.paket_pic_user_id ?? ctx.userId),
            jenis: 'info',
            judul: 'Paket diterbitkan',
            pesan: `Paket "${String(before.paket_judul)}" telah diterbitkan.`,
            module_id: 'paket',
            entity_type: 'paket',
            entity_id: paketId,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
    return { result: { ok: true, paket_id: paketId }, message: 'Paket diterbitkan' };
}
