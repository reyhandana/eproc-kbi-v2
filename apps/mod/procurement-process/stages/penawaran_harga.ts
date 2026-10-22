import { item } from './checklist.js';
import { kpiCard, pesertaPaket, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap Pemasukan Penawaran. */
export type PenawaranInput = {
    /** Status ronde penawaran paket (draft | ongoing | closed) + jumlah penawaran tersegel. */
    ronde: { status: string; tersegel: number }[];
    /** Peserta + penawaran terakhir + pemeriksaan. */
    peserta: {
        vendor_id: string;
        nama: string;
        sudah_kirim: boolean;
        tersegel: boolean;
        /** menunggu | lengkap | tidak_lengkap | revisi */
        pemeriksaan: string;
        dokumen_total: number;
        dokumen_ok: number;
    }[];
};

/** Label status pemeriksaan. */
const PEMERIKSAAN_LABEL: Record<string, string> = {
    menunggu: 'Menunggu',
    lengkap: 'Lengkap',
    tidak_lengkap: 'Tidak lengkap',
    revisi: 'Perlu revisi',
};

/** Checklist tutup tahap Pemasukan Penawaran. */
export function penawaranChecklist(i: PenawaranInput): ChecklistItem[] {
    const masuk = i.peserta.filter((p) => p.sudah_kirim);
    const tersegel = masuk.filter((p) => p.tersegel).length;
    const belumPeriksa = masuk.filter((p) => !['lengkap', 'tidak_lengkap'].includes(p.pemeriksaan));
    const lengkap = masuk.filter((p) => p.pemeriksaan === 'lengkap').length;
    const berjalan = i.ronde.filter((r) => r.status === 'ongoing').length;
    return [
        item('masuk', 'Ada penawaran yang masuk', masuk.length > 0, { hint: 'Belum ada penyedia yang mengirim penawaran.' }),
        item('ronde', 'Tidak ada ronde penawaran yang masih berjalan', berjalan === 0, {
            hint: 'Tutup ronde penawaran yang masih berjalan terlebih dahulu.',
        }),
        item('sampul', 'Sampul penawaran sudah dibuka', masuk.length > 0 && tersegel === 0, {
            hint: tersegel ? `${tersegel} penawaran masih tersegel — buka sampul penawaran.` : 'Belum ada penawaran untuk dibuka.',
        }),
        item('diperiksa', 'Semua penawaran sudah diperiksa', masuk.length > 0 && belumPeriksa.length === 0, {
            hint: `${belumPeriksa.length} penawaran belum diputuskan (lengkap / tidak lengkap).`,
        }),
        item('lengkap', 'Ada penawaran yang dinyatakan lengkap', lengkap > 0, {
            required: false,
            hint: 'Belum ada penawaran lengkap — tahap evaluasi berikutnya tidak punya peserta.',
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluatePenawaran(i: PenawaranInput): StageEvaluation {
    const masuk = i.peserta.filter((p) => p.sudah_kirim);
    const lengkap = masuk.filter((p) => p.pemeriksaan === 'lengkap').length;
    const tersegel = masuk.filter((p) => p.tersegel).length;
    const diperiksa = masuk.filter((p) => ['lengkap', 'tidak_lengkap'].includes(p.pemeriksaan)).length;
    return {
        data: {
            kpi: [
                kpiCard('Penawaran masuk', `${masuk.length}/${i.peserta.length}`, 'Dari penyedia terdaftar'),
                kpiCard('Sampul', tersegel ? `${tersegel} tersegel` : masuk.length ? 'Terbuka' : '—', tersegel ? 'Belum dibuka' : '', tersegel ? 'warn' : ''),
                kpiCard('Diperiksa', `${diperiksa}/${masuk.length}`, 'Sudah diputuskan'),
                kpiCard('Lengkap', lengkap, 'Lolos pemeriksaan', lengkap ? 'success' : ''),
            ],
            tabel: {
                judul: 'Penawaran penyedia',
                kolom: [
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'kirim', label: 'Penawaran' },
                    { key: 'dokumen', label: 'Dokumen', align: 'center' },
                    { key: 'pemeriksaan', label: 'Pemeriksaan' },
                ],
                baris: i.peserta.map((p) => ({
                    id: p.vendor_id,
                    nama: p.nama,
                    kirim: !p.sudah_kirim ? pill('Belum kirim', 'muted') : p.tersegel ? pill('Tersegel', 'warn') : pill('Terbuka', 'info'),
                    dokumen: p.sudah_kirim ? `${p.dokumen_ok}/${p.dokumen_total}` : '—',
                    pemeriksaan: !p.sudah_kirim
                        ? '—'
                        : pill(
                              PEMERIKSAAN_LABEL[p.pemeriksaan] ?? p.pemeriksaan,
                              p.pemeriksaan === 'lengkap' ? 'success' : p.pemeriksaan === 'menunggu' ? 'warn' : 'danger',
                          ),
                })),
                kosong: 'Belum ada penyedia terdaftar pada paket ini.',
            },
        },
        checklist: penawaranChecklist(i),
    };
}

/** Muat masukan Penawaran dari database. */
export async function loadPenawaranInput(c: StageContext): Promise<PenawaranInput> {
    const { knex, tenantId, paketId, tahapId } = c;
    const rondeRows = await safe(
        async () =>
            (
                await knex.raw(
                    `SELECT r.bidding_ronde_status AS status,
                            (SELECT COUNT(*)::int FROM bidding_submission s
                              WHERE s.bidding_ronde_id = r.bidding_ronde_id AND s.bidding_submission_disegel = true) AS tersegel
                       FROM bidding_ronde r JOIN paket_tahap pt ON pt.paket_tahap_id = r.paket_tahap_id
                      WHERE pt.paket_id = ? AND r.tenant_id = ?`,
                    [paketId, tenantId],
                )
            ).rows as Record<string, unknown>[],
        [] as Record<string, unknown>[],
    );
    const subRows = await safe(
        async () =>
            (
                await knex.raw(
                    `WITH last AS (
                        SELECT DISTINCT ON (s.vendor_id) s.*
                          FROM bidding_submission s
                          JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
                          JOIN paket_tahap pt ON pt.paket_tahap_id = r.paket_tahap_id
                         WHERE pt.paket_id = ? AND s.tenant_id = ?
                         ORDER BY s.vendor_id, s.bidding_submission_dikirim_pada DESC NULLS LAST)
                     SELECT l.vendor_id, l.bidding_submission_disegel AS disegel,
                            pp.pemeriksaan_status AS pemeriksaan,
                            (SELECT COUNT(*)::int FROM bidding_submission_dokumen d WHERE d.bidding_submission_id = l.bidding_submission_id) AS dokumen_total,
                            (SELECT COUNT(*)::int FROM bidding_submission_dokumen d WHERE d.bidding_submission_id = l.bidding_submission_id AND d.verifikasi_status = 'terverifikasi') AS dokumen_ok
                       FROM last l
                       LEFT JOIN penawaran_pemeriksaan pp ON pp.vendor_id = l.vendor_id AND pp.paket_tahap_id = ?`,
                    [paketId, tenantId, tahapId],
                )
            ).rows as Record<string, unknown>[],
        [] as Record<string, unknown>[],
    );
    const byVendor = new Map(subRows.map((r) => [String(r.vendor_id), r]));
    const daftar = await pesertaPaket(knex, tenantId, paketId);
    // Penyedia yang mengirim tetapi tidak ada di undangan tetap ditampilkan.
    const extraIds = subRows.map((r) => String(r.vendor_id)).filter((id) => !daftar.some((d) => d.vendor_id === id));
    if (extraIds.length) {
        const names = await knex('vendor').whereIn('vendor_id', extraIds).select('vendor_id', 'vendor_nama');
        for (const n of names) daftar.push({ vendor_id: String(n.vendor_id), vendor_nama: String(n.vendor_nama ?? '') });
    }
    return {
        ronde: rondeRows.map((r) => ({ status: String(r.status ?? ''), tersegel: Number(r.tersegel ?? 0) })),
        peserta: daftar.map((d) => {
            const r = byVendor.get(d.vendor_id);
            return {
                vendor_id: d.vendor_id,
                nama: d.vendor_nama,
                sudah_kirim: !!r,
                tersegel: r ? r.disegel !== false : false,
                pemeriksaan: String(r?.pemeriksaan ?? 'menunggu'),
                dokumen_total: Number(r?.dokumen_total ?? 0),
                dokumen_ok: Number(r?.dokumen_ok ?? 0),
            };
        }),
    };
}

/** Handler tahap Pemasukan Penawaran pada registry kertas kerja. */
export const penawaranStage: StageHandler = {
    kode: 'penawaran_harga',
    evaluate: async (c) => evaluatePenawaran(await loadPenawaranInput(c)),
};
