import { item } from './checklist.js';
import { kpiCard, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap Penetapan Pemenang. */
export type PenetapanInput = {
    /** Hasil evaluasi (peringkat) per penyedia. */
    ranking: { vendor_id: string; nama: string; rank: number | null; nilai: number | null }[];
    /** Penetapan paket (null = belum ada rekomendasi). */
    penetapan: { status: string; vendor_id_pemenang: string } | null;
};

/** Label status penetapan. */
const STATUS_LABEL: Record<string, string> = {
    draft: 'Draf',
    direkomendasikan: 'Direkomendasikan',
    pending_approval: 'Menunggu persetujuan',
    ditetapkan: 'Ditetapkan',
    dibatalkan: 'Dibatalkan',
};

/** Checklist tutup tahap Penetapan Pemenang. */
export function penetapanChecklist(i: PenetapanInput): ChecklistItem[] {
    const st = i.penetapan?.status ?? '';
    return [
        item('ranking', 'Hasil evaluasi tersedia sebagai dasar penetapan', i.ranking.length > 0, {
            hint: 'Belum ada hasil evaluasi — selesaikan evaluasi terlebih dahulu.',
        }),
        item('rekomendasi', 'Pemenang sudah direkomendasikan', !!i.penetapan && !['draft', 'dibatalkan'].includes(st), {
            hint: st === 'dibatalkan' ? 'Penetapan dibatalkan — ajukan rekomendasi baru.' : 'Ajukan rekomendasi pemenang di modul penetapan.',
        }),
        item('ditetapkan', 'Penetapan pemenang sudah disetujui', st === 'ditetapkan', {
            hint: st === 'pending_approval' ? 'Penetapan masih menunggu persetujuan.' : 'Tetapkan pemenang dan selesaikan persetujuannya.',
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluatePenetapan(i: PenetapanInput): StageEvaluation {
    const pemenang = i.penetapan ? i.ranking.find((r) => r.vendor_id === i.penetapan!.vendor_id_pemenang) : undefined;
    const st = i.penetapan?.status ?? '';
    return {
        data: {
            kpi: [
                kpiCard('Status penetapan', i.penetapan ? (STATUS_LABEL[st] ?? st) : 'Belum direkomendasikan', '', st === 'ditetapkan' ? 'success' : st === 'pending_approval' ? 'warn' : ''),
                kpiCard('Kandidat', i.ranking.length, 'Dari hasil evaluasi'),
                kpiCard('Pemenang', pemenang?.nama ?? '—', pemenang?.rank != null ? `Peringkat ${pemenang.rank}` : ''),
                kpiCard('Nilai akhir', pemenang?.nilai == null ? '—' : String(pemenang.nilai), 'Pemenang'),
            ],
            tabel: {
                judul: 'Peringkat hasil evaluasi',
                kolom: [
                    { key: 'rank', label: 'Peringkat', align: 'center' },
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'nilai', label: 'Nilai akhir', align: 'right' },
                    { key: 'status', label: 'Status' },
                ],
                baris: i.ranking.map((r) => {
                    const menang = i.penetapan?.vendor_id_pemenang === r.vendor_id;
                    return {
                        id: r.vendor_id,
                        rank: r.rank == null ? '—' : String(r.rank),
                        nama: r.nama,
                        nilai: r.nilai == null ? '—' : String(r.nilai),
                        status: menang ? pill(st === 'ditetapkan' ? 'Pemenang' : 'Direkomendasikan', st === 'ditetapkan' ? 'success' : 'info') : '—',
                    };
                }),
                kosong: 'Belum ada hasil evaluasi.',
            },
        },
        checklist: penetapanChecklist(i),
    };
}

/** Muat masukan Penetapan dari database. */
export async function loadPenetapanInput(c: StageContext): Promise<PenetapanInput> {
    const { knex, tenantId, paketId } = c;
    const hasil = await safe(
        async () =>
            (
                await knex.raw(
                    `SELECT h.vendor_id, v.vendor_nama, h.evaluasi_hasil_rank AS rank, h.evaluasi_hasil_nilai_akhir AS nilai
                       FROM evaluasi_hasil h JOIN vendor v ON v.vendor_id = h.vendor_id
                      WHERE h.paket_id = ? AND h.instansi_id = ?
                      ORDER BY h.evaluasi_hasil_rank ASC NULLS LAST, v.vendor_nama ASC`,
                    [paketId, tenantId],
                )
            ).rows as Record<string, unknown>[],
        [] as Record<string, unknown>[],
    );
    const pn = await safe(
        () => knex('penetapan').where({ paket_id: paketId, instansi_id: tenantId }).first('penetapan_status', 'vendor_id_pemenang') as Promise<Record<string, unknown> | undefined>,
        undefined,
    );
    return {
        ranking: hasil.map((r) => ({
            vendor_id: String(r.vendor_id),
            nama: String(r.vendor_nama ?? ''),
            rank: r.rank == null ? null : Number(r.rank),
            nilai: r.nilai == null ? null : Number(r.nilai),
        })),
        penetapan: pn ? { status: String(pn.penetapan_status ?? 'draft'), vendor_id_pemenang: String(pn.vendor_id_pemenang ?? '') } : null,
    };
}

/** Handler tahap Penetapan Pemenang pada registry kertas kerja. */
export const penetapanStage: StageHandler = {
    kode: 'penetapan_pemenang',
    evaluate: async (c) => evaluatePenetapan(await loadPenetapanInput(c)),
};
