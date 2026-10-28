import { sudahBerakhir } from '../../_shared/eprocLelangHelpers.js';
import { item } from './checklist.js';
import { kpiCard, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap Reverse Auction. */
export type LelangInput = {
    /** Konfigurasi lelang tahap (null = belum dikonfigurasi). */
    lelang: { status: string; selesaiAktual: unknown; hargaPembuka: number | null; mulai: unknown } | null;
    /** Penawar: harga terendah tiap penyedia, urut harga naik. */
    penawar: { vendor_id: string; nama: string; harga: number; jumlah_bid: number }[];
    /** Waktu acuan (uji). */
    now?: Date;
};

/** Label status lelang. */
const STATUS_LABEL: Record<string, string> = { scheduled: 'Terjadwal', ongoing: 'Berlangsung', closed: 'Selesai' };

/** Lelang dianggap selesai bila berstatus closed atau waktu habis. */
export function lelangSelesai(i: LelangInput): boolean {
    if (!i.lelang) return false;
    return i.lelang.status === 'closed' || sudahBerakhir(i.lelang.status, i.lelang.selesaiAktual, i.now);
}

/** Checklist tutup tahap Reverse Auction. */
export function lelangChecklist(i: LelangInput): ChecklistItem[] {
    return [
        item('konfigurasi', 'Lelang sudah dikonfigurasi', !!i.lelang, { hint: 'Atur konfigurasi lelang (harga pembuka, durasi, aturan penurunan).' }),
        item('selesai', 'Lelang sudah selesai', lelangSelesai(i), {
            hint: i.lelang ? 'Tutup lelang atau tunggu waktu lelang berakhir.' : 'Konfigurasikan dan jalankan lelang terlebih dahulu.',
        }),
        item('bid', 'Ada penawaran dalam lelang', i.penawar.length > 0, {
            required: false,
            hint: 'Belum ada penyedia yang mengajukan harga dalam lelang.',
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluateLelang(i: LelangInput): StageEvaluation {
    const terendah = i.penawar[0]?.harga ?? null;
    const hemat =
        terendah != null && i.lelang?.hargaPembuka ? Math.round(((i.lelang.hargaPembuka - terendah) / i.lelang.hargaPembuka) * 1000) / 10 : null;
    const rupiah = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
    const selesai = lelangSelesai(i);
    return {
        data: {
            lelang: i.lelang,
            kpi: [
                kpiCard('Status lelang', !i.lelang ? 'Belum diatur' : selesai ? 'Selesai' : (STATUS_LABEL[i.lelang.status] ?? i.lelang.status), '', selesai ? 'success' : ''),
                kpiCard('Penawar', i.penawar.length, 'Penyedia mengajukan harga'),
                kpiCard('Harga terendah', terendah == null ? '—' : rupiah(terendah), i.lelang?.hargaPembuka ? `Pembuka ${rupiah(i.lelang.hargaPembuka)}` : ''),
                kpiCard('Penghematan', hemat == null ? '—' : `${hemat}%`, 'Terhadap harga pembuka', hemat && hemat > 0 ? 'success' : ''),
            ],
            tabel: {
                judul: 'Peringkat penawaran lelang',
                kolom: [
                    { key: 'rank', label: '#', align: 'center' },
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'harga', label: 'Harga terendah', align: 'right' },
                    { key: 'bid', label: 'Jumlah bid', align: 'center' },
                ],
                baris: i.penawar.map((p, idx) => ({
                    id: p.vendor_id,
                    rank: idx === 0 ? pill('1', 'success') : String(idx + 1),
                    nama: p.nama,
                    harga: rupiah(p.harga),
                    bid: p.jumlah_bid,
                })),
                kosong: 'Belum ada penawaran dalam lelang.',
            },
        },
        checklist: lelangChecklist(i),
    };
}

/** Muat masukan Reverse Auction dari database. */
export async function loadLelangInput(c: StageContext): Promise<LelangInput> {
    const { knex, tenantId, tahapId } = c;
    const lelang = await safe(
        () => knex('lelang').where({ instansi_id: tenantId, paket_tahap_id: tahapId }).first() as Promise<Record<string, unknown> | undefined>,
        undefined,
    );
    const rows = lelang
        ? await safe(
              async () =>
                  (
                      await knex.raw(
                          `SELECT b.vendor_id, v.vendor_nama, MIN(b.lelang_bid_harga) AS harga, COUNT(*)::int AS jumlah_bid
                             FROM lelang_bid b JOIN vendor v ON v.vendor_id = b.vendor_id
                            WHERE b.lelang_id = ? GROUP BY b.vendor_id, v.vendor_nama ORDER BY MIN(b.lelang_bid_harga) ASC`,
                          [String(lelang.lelang_id)],
                      )
                  ).rows as Record<string, unknown>[],
              [] as Record<string, unknown>[],
          )
        : [];
    return {
        lelang: lelang
            ? {
                  status: String(lelang.lelang_status ?? 'scheduled'),
                  selesaiAktual: lelang.lelang_selesai_aktual ?? null,
                  hargaPembuka: lelang.lelang_harga_pembuka == null ? null : Number(lelang.lelang_harga_pembuka),
                  mulai: lelang.lelang_mulai ?? null,
              }
            : null,
        penawar: rows.map((r) => ({
            vendor_id: String(r.vendor_id),
            nama: String(r.vendor_nama ?? ''),
            harga: Number(r.harga),
            jumlah_bid: Number(r.jumlah_bid ?? 0),
        })),
    };
}

/** Handler tahap Reverse Auction pada registry kertas kerja. */
export const reverseAuctionStage: StageHandler = {
    kode: 'reverse_auction',
    evaluate: async (c) => evaluateLelang(await loadLelangInput(c)),
};
