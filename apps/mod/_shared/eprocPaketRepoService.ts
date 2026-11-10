import type { Knex } from 'knex';
import { MD_TABLE } from './eprocMdHelpers.js';
import { PROC_REQ_MSG } from './eprocProcReqHelpers.js';
import { barisKeMasukan, type BarisRepo } from './eprocPaketRepoMap.js';
import { susunRepoTree, type RepoNode } from './eprocPaketRepoTree.js';
import { requireUuid } from './eprocRequestHelpers.js';
import { resolveActorInstansiId } from './eprocRequestWorkContext.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Pemanggil action repo_list. */
type Ctx = { userId: string };

/** Waktu unggah menjadi ISO, atau null. */
function waktu(value: unknown): string | null {
    if (value == null || value === '') return null;
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
}

/** Nama tampilan; jenis dipakai bila nama kosong. */
function namaBerkas(nama: unknown, jenis: unknown): string {
    const judul = String(nama ?? '').trim();
    if (judul) return judul;
    const label = String(jenis ?? '').trim();
    return label || 'Berkas';
}

/** True bila semua tabel ada. */
async function tabelAda(knex: Knex, names: string[]): Promise<boolean> {
    for (const name of names) {
        if (!(await knex.schema.hasTable(name))) return false;
    }
    return true;
}

/** Query satu sumber; gagal atau tabel belum ada → kosong. */
async function aman(knex: Knex, tables: string[], query: () => Promise<BarisRepo[]>): Promise<BarisRepo[]> {
    if (!(await tabelAda(knex, tables))) return [];
    try {
        return await query();
    } catch {
        return [];
    }
}

/** Berkas permintaan asal paket. */
async function muatPr(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    return aman(
        knex,
        ['paket_item', 'paket_item_source', 'request_lingkup_item', 'request_lingkup', 'request', 'request_dokumen'],
        async () => {
            const rows = (await knex('paket_item as i')
                .join('paket_item_source as s', 's.paket_item_id', 'i.paket_item_id')
                .join('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
                .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
                .join('request as r', 'r.request_id', 'l.request_id')
                .join('request_dokumen as d', 'd.request_id', 'r.request_id')
                .where('i.paket_id', paketId)
                .select(
                    'r.request_nomor',
                    'd.request_dokumen_id',
                    'd.request_dokumen_nama',
                    'd.request_dokumen_jenis',
                    'd.request_dokumen_url',
                    'd.created_at',
                )) as Record<string, unknown>[];
            return rows.map((row) => ({
                kelompok: 'pr' as const,
                nomor_pr: row.request_nomor != null ? String(row.request_nomor) : '',
                berkas: {
                    id: `berkas:request_dokumen:${row.request_dokumen_id}`,
                    nama: namaBerkas(row.request_dokumen_nama, row.request_dokumen_jenis),
                    url: String(row.request_dokumen_url ?? ''),
                    sumber: 'Purchase Request',
                    diunggah_pada: waktu(row.created_at),
                },
            }));
        },
    );
}

/** Dokumen resmi paket, termasuk lampiran pengumuman. */
async function muatPaket(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    return aman(knex, ['paket_dokumen'], async () => {
        const rows = (await knex('paket_dokumen')
            .where({ paket_id: paketId })
            .select(
                'paket_dokumen_id',
                'paket_dokumen_nama',
                'paket_dokumen_jenis',
                'paket_dokumen_versi',
                'paket_dokumen_url',
                'created_at',
            )) as Record<string, unknown>[];
        return rows.map((row) => {
            const dasar = namaBerkas(row.paket_dokumen_nama, row.paket_dokumen_jenis);
            const versi = Number(row.paket_dokumen_versi ?? 1);
            return {
            kelompok: 'paket' as const,
            berkas: {
                id: `berkas:paket_dokumen:${row.paket_dokumen_id}`,
                nama: versi > 1 ? `${dasar} (versi ${versi})` : dasar,
                url: String(row.paket_dokumen_url ?? ''),
                sumber: 'Dokumen paket',
                diunggah_pada: waktu(row.created_at),
            },
            };
        });
    });
}

/** Nama tahap dari master, atau cadangan. */
function namaTahap(row: Record<string, unknown>, cadangan: string): string {
    const nama = String(row.tahap_nama ?? '').trim();
    return nama || cadangan;
}

/** Berkas panitia aanwijzing plus notulen bila URL-nya terisi. */
async function muatAanwijzingUnit(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    const berkas = await aman(knex, ['aanwijzing_berkas', 'aanwijzing', 'paket_tahap'], async () => {
        let q = knex('aanwijzing_berkas as b')
            .join('aanwijzing as a', 'a.aanwijzing_id', 'b.aanwijzing_id')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 'a.paket_tahap_id')
            .where('pt.paket_id', paketId);
        if (await knex.schema.hasTable(MD_TABLE.tahap)) {
            q = q.leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 'pt.tahap_id');
        }
        const rows = (await q.select(
            'b.aanwijzing_berkas_id',
            'b.aanwijzing_berkas_nama',
            'b.aanwijzing_berkas_jenis',
            'b.aanwijzing_berkas_url',
            'b.created_at',
            ...(await knex.schema.hasTable(MD_TABLE.tahap) ? ['mt.tahap_nama'] : []),
        )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'tahap' as const,
            tahap_nama: namaTahap(row, 'Aanwijzing'),
            berkas: {
                id: `berkas:aanwijzing_berkas:${row.aanwijzing_berkas_id}`,
                nama: namaBerkas(row.aanwijzing_berkas_nama, row.aanwijzing_berkas_jenis),
                url: String(row.aanwijzing_berkas_url ?? ''),
                sumber: 'Aanwijzing',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
    const notulen = await aman(knex, ['aanwijzing', 'paket_tahap'], async () => {
        if (!(await knex.schema.hasColumn('aanwijzing', 'aanwijzing_notulen_url'))) return [];
        let q = knex('aanwijzing as a')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 'a.paket_tahap_id')
            .where('pt.paket_id', paketId)
            .whereNotNull('a.aanwijzing_notulen_url');
        if (await knex.schema.hasTable(MD_TABLE.tahap)) {
            q = q.leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 'pt.tahap_id');
        }
        const rows = (await q.select(
            'a.aanwijzing_id',
            'a.aanwijzing_notulen_url',
            'a.created_at',
            ...(await knex.schema.hasTable(MD_TABLE.tahap) ? ['mt.tahap_nama'] : []),
        )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'tahap' as const,
            tahap_nama: namaTahap(row, 'Aanwijzing'),
            berkas: {
                id: `berkas:aanwijzing_notulen:${row.aanwijzing_id}`,
                nama: 'Notulen',
                url: String(row.aanwijzing_notulen_url ?? ''),
                sumber: 'Aanwijzing',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
    return [...berkas, ...notulen];
}

/** Berkas sesi beauty contest milik panitia. */
async function muatBeauty(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    return aman(knex, ['beauty_contest_berkas', 'beauty_contest_sesi', 'paket_tahap'], async () => {
        let q = knex('beauty_contest_berkas as b')
            .join('beauty_contest_sesi as s', 's.beauty_contest_sesi_id', 'b.beauty_contest_sesi_id')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 's.paket_tahap_id')
            .where('pt.paket_id', paketId);
        if (await knex.schema.hasTable(MD_TABLE.tahap)) {
            q = q.leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 'pt.tahap_id');
        }
        const rows = (await q.select(
            'b.beauty_contest_berkas_id',
            'b.berkas_nama',
            'b.berkas_jenis',
            'b.berkas_url',
            'b.created_at',
            ...(await knex.schema.hasTable(MD_TABLE.tahap) ? ['mt.tahap_nama'] : []),
        )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'tahap' as const,
            tahap_nama: namaTahap(row, 'Beauty Contest'),
            berkas: {
                id: `berkas:beauty_contest_berkas:${row.beauty_contest_berkas_id}`,
                nama: namaBerkas(row.berkas_nama, row.berkas_jenis),
                url: String(row.berkas_url ?? ''),
                sumber: 'Beauty Contest',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
}

/** Berkas pendaftaran penyedia, termasuk pakta draf dan pakta basah. */
async function muatPendaftaran(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    const dokumen = await aman(knex, ['paket_apply_dokumen', 'paket_apply'], async () => {
        const rows = (await knex('paket_apply_dokumen as d')
            .join('paket_apply as a', 'a.paket_apply_id', 'd.paket_apply_id')
            .leftJoin('vendor as v', 'v.vendor_id', 'a.vendor_id')
            .where('a.paket_id', paketId)
            .select(
                'd.paket_apply_dokumen_id',
                'd.dokumen_nama',
                'd.persyaratan_nama',
                'd.dokumen_url',
                'd.created_at',
                'a.vendor_id',
                'v.vendor_nama',
            )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'pendaftaran' as const,
            vendor_id: row.vendor_id != null ? String(row.vendor_id) : '',
            vendor_nama: row.vendor_nama != null ? String(row.vendor_nama) : '',
            berkas: {
                id: `berkas:paket_apply_dokumen:${row.paket_apply_dokumen_id}`,
                nama: namaBerkas(row.dokumen_nama, row.persyaratan_nama),
                url: String(row.dokumen_url ?? ''),
                sumber: 'Pendaftaran',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
    const pakta = await aman(knex, ['paket_apply'], async () => {
        if (!(await knex.schema.hasColumn('paket_apply', 'paket_apply_pakta_url'))) return [];
        const rows = (await knex('paket_apply as a')
            .leftJoin('vendor as v', 'v.vendor_id', 'a.vendor_id')
            .where('a.paket_id', paketId)
            .select(
                'a.paket_apply_id',
                'a.vendor_id',
                'v.vendor_nama',
                'a.paket_apply_pakta_draft_url',
                'a.paket_apply_pakta_url',
                'a.created_at',
            )) as Record<string, unknown>[];
        const out: BarisRepo[] = [];
        for (const row of rows) {
            const dasar = {
                kelompok: 'pendaftaran' as const,
                vendor_id: row.vendor_id != null ? String(row.vendor_id) : '',
                vendor_nama: row.vendor_nama != null ? String(row.vendor_nama) : '',
            };
            const saat = waktu(row.created_at);
            const draf = String(row.paket_apply_pakta_draft_url ?? '').trim();
            const basah = String(row.paket_apply_pakta_url ?? '').trim();
            if (draf) {
                out.push({
                    ...dasar,
                    berkas: {
                        id: `berkas:paket_apply_pakta_draft:${row.paket_apply_id}`,
                        nama: 'Pakta draf',
                        url: draf,
                        sumber: 'Pendaftaran',
                        diunggah_pada: saat,
                    },
                });
            }
            if (basah) {
                out.push({
                    ...dasar,
                    berkas: {
                        id: `berkas:paket_apply_pakta:${row.paket_apply_id}`,
                        nama: 'Pakta basah',
                        url: basah,
                        sumber: 'Pendaftaran',
                        diunggah_pada: saat,
                    },
                });
            }
        }
        return out;
    });
    return [...dokumen, ...pakta];
}

/** Berkas penawaran pada ronde bidding. */
async function muatPenawaran(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    return aman(knex, ['bidding_submission_dokumen', 'bidding_submission', 'bidding_ronde', 'paket_tahap'], async () => {
        const rows = (await knex('bidding_submission_dokumen as d')
            .join('bidding_submission as s', 's.bidding_submission_id', 'd.bidding_submission_id')
            .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
            .leftJoin('vendor as v', 'v.vendor_id', 's.vendor_id')
            .where('pt.paket_id', paketId)
            .select(
                'd.bidding_submission_dokumen_id',
                'd.bidding_submission_dokumen_jenis',
                'd.bidding_submission_dokumen_url',
                'd.created_at',
                's.vendor_id',
                'v.vendor_nama',
            )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'penawaran' as const,
            vendor_id: row.vendor_id != null ? String(row.vendor_id) : '',
            vendor_nama: row.vendor_nama != null ? String(row.vendor_nama) : '',
            berkas: {
                id: `berkas:bidding_submission_dokumen:${row.bidding_submission_dokumen_id}`,
                nama: namaBerkas(null, row.bidding_submission_dokumen_jenis),
                url: String(row.bidding_submission_dokumen_url ?? ''),
                sumber: 'Penawaran',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
}

/** Berkas kualifikasi yang diunggah penyedia. */
async function muatKualifikasi(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    return aman(knex, ['kualifikasi_dokumen', 'kualifikasi', 'paket_tahap'], async () => {
        const rows = (await knex('kualifikasi_dokumen as d')
            .join('kualifikasi as k', 'k.kualifikasi_id', 'd.kualifikasi_id')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 'k.paket_tahap_id')
            .leftJoin('vendor as v', 'v.vendor_id', 'd.vendor_id')
            .where('pt.paket_id', paketId)
            .select(
                'd.kualifikasi_dokumen_id',
                'd.kualifikasi_dokumen_nama',
                'd.kualifikasi_dokumen_jenis',
                'd.kualifikasi_dokumen_url',
                'd.created_at',
                'd.vendor_id',
                'v.vendor_nama',
            )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'kualifikasi' as const,
            vendor_id: row.vendor_id != null ? String(row.vendor_id) : '',
            vendor_nama: row.vendor_nama != null ? String(row.vendor_nama) : '',
            berkas: {
                id: `berkas:kualifikasi_dokumen:${row.kualifikasi_dokumen_id}`,
                nama: namaBerkas(row.kualifikasi_dokumen_nama, row.kualifikasi_dokumen_jenis),
                url: String(row.kualifikasi_dokumen_url ?? ''),
                sumber: 'Kualifikasi',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
}

/** Bukti kehadiran aanwijzing milik penyedia. */
async function muatBuktiAanwijzing(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    return aman(knex, ['aanwijzing_presensi', 'aanwijzing', 'paket_tahap'], async () => {
        if (!(await knex.schema.hasColumn('aanwijzing_presensi', 'aanwijzing_presensi_bukti_url'))) return [];
        const rows = (await knex('aanwijzing_presensi as p')
            .join('aanwijzing as a', 'a.aanwijzing_id', 'p.aanwijzing_id')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 'a.paket_tahap_id')
            .leftJoin('vendor as v', 'v.vendor_id', 'p.vendor_id')
            .where('pt.paket_id', paketId)
            .whereNotNull('p.aanwijzing_presensi_bukti_url')
            .select(
                'p.aanwijzing_presensi_id',
                'p.aanwijzing_presensi_bukti_url',
                'p.created_at',
                'p.vendor_id',
                'v.vendor_nama',
            )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'aanwijzing' as const,
            vendor_id: row.vendor_id != null ? String(row.vendor_id) : '',
            vendor_nama: row.vendor_nama != null ? String(row.vendor_nama) : '',
            berkas: {
                id: `berkas:aanwijzing_presensi:${row.aanwijzing_presensi_id}`,
                nama: 'Bukti kehadiran',
                url: String(row.aanwijzing_presensi_bukti_url ?? ''),
                sumber: 'Aanwijzing',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
}

/** Berkas sanggah milik penyedia. */
async function muatSanggah(knex: Knex, paketId: string): Promise<BarisRepo[]> {
    return aman(knex, ['sanggah_dokumen', 'sanggah'], async () => {
        const rows = (await knex('sanggah_dokumen as d')
            .join('sanggah as s', 's.sanggah_id', 'd.sanggah_id')
            .leftJoin('vendor as v', 'v.vendor_id', 's.vendor_id')
            .where('s.paket_id', paketId)
            .select(
                'd.sanggah_dokumen_id',
                'd.dokumen_nama',
                'd.dokumen_jenis',
                'd.dokumen_url',
                'd.created_at',
                's.vendor_id',
                'v.vendor_nama',
            )) as Record<string, unknown>[];
        return rows.map((row) => ({
            kelompok: 'sanggah' as const,
            vendor_id: row.vendor_id != null ? String(row.vendor_id) : '',
            vendor_nama: row.vendor_nama != null ? String(row.vendor_nama) : '',
            berkas: {
                id: `berkas:sanggah_dokumen:${row.sanggah_dokumen_id}`,
                nama: namaBerkas(row.dokumen_nama, row.dokumen_jenis),
                url: String(row.dokumen_url ?? ''),
                sumber: 'Sanggah',
                diunggah_pada: waktu(row.created_at),
            },
        }));
    });
}

/** Pohon repositori satu paket. Paket di luar instansi pemanggil ditolak. */
export async function repoList(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<RepoNode[]> {
    const paketId = requireUuid(params.proc_req_id, PROC_REQ_MSG.REQUIRED_FIELD);
    const instansiId = await resolveActorInstansiId(knex, ctx.userId, params);
    const paket = await knex('paket').where({ paket_id: paketId, instansi_id: instansiId }).first('paket_id');
    if (!paket) throw errValidate(PROC_REQ_MSG.NOT_FOUND);
    const bagian = await Promise.all([
        muatPr(knex, paketId),
        muatPaket(knex, paketId),
        muatAanwijzingUnit(knex, paketId),
        muatBeauty(knex, paketId),
        muatPendaftaran(knex, paketId),
        muatPenawaran(knex, paketId),
        muatKualifikasi(knex, paketId),
        muatBuktiAanwijzing(knex, paketId),
        muatSanggah(knex, paketId),
    ]);
    return susunRepoTree(barisKeMasukan(bagian.flat()));
}
