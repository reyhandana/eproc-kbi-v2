import { MD_TABLE } from '../../_shared/eprocMdHelpers.js';
import {
    PNL_MSG,
    angkaNilai,
    rankPenyedia,
    totalSkor,
    type PnlHead,
    type PnlNilai,
} from '../../_shared/eprocPenilaianMath.js';
import { item } from './checklist.js';
import { kpiCard, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap Evaluasi Teknis. */
export type EvTeknisInput = {
    /** Status penilaian paket: belum (tanpa header) | draf | final. */
    status: string;
    /** Matriks parameter + sub-penilaian. */
    heads: PnlHead[];
    /** Penyedia yang dinilai (mengirim penawaran, bukan "tidak lengkap"). */
    peserta: { vendor_id: string; nama: string }[];
    /** Nilai per `${subId}_${vendorId}`. */
    nilai: PnlNilai;
};

/** Jumlah sel nilai (sub × penyedia) total dan terisi. */
export function progresNilai(i: EvTeknisInput): { terisi: number; total: number } {
    const subs = i.heads.flatMap((h) => h.subs);
    let terisi = 0;
    for (const s of subs) for (const p of i.peserta) if (angkaNilai(i.nilai[`${s.id}_${p.vendor_id}`]) !== null) terisi++;
    return { terisi, total: subs.length * i.peserta.length };
}

/** Checklist tutup tahap Evaluasi Teknis. */
export function evTeknisChecklist(i: EvTeknisInput): ChecklistItem[] {
    const bobot = i.heads.reduce((a, h) => a + Number(h.bobot_pct || 0), 0);
    const strukturOk = i.heads.length > 0 && i.heads.every((h) => h.subs.length > 0) && Math.abs(bobot - 100) <= 0.01;
    const pr = progresNilai(i);
    return [
        item('parameter', 'Parameter penilaian disusun (bobot total 100%)', strukturOk, {
            hint: i.heads.length === 0 ? PNL_MSG.KOSONG : 'Lengkapi sub-penilaian dan pastikan total bobot 100%.',
        }),
        item('peserta', 'Ada penyedia yang dinilai', i.peserta.length > 0, { hint: PNL_MSG.PESERTA_KOSONG }),
        item('nilai', 'Semua nilai penyedia terisi', pr.total > 0 && pr.terisi === pr.total, {
            hint: pr.total === 0 ? 'Belum ada sel nilai untuk diisi.' : `${pr.total - pr.terisi} dari ${pr.total} nilai belum diisi.`,
        }),
        item('final', 'Penilaian sudah difinalkan', i.status === 'final', {
            hint: 'Finalkan penilaian agar peringkat teknis tercatat.',
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluateEvTeknis(i: EvTeknisInput): StageEvaluation {
    const pr = progresNilai(i);
    const subsPerVendor = i.heads.flatMap((h) => h.subs);
    const totals = i.peserta.map((p) => ({ vendor_id: p.vendor_id, total: totalSkor(i.heads, p.vendor_id, i.nilai) }));
    const ranks = rankPenyedia(totals);
    const persen = pr.total ? Math.round((pr.terisi / pr.total) * 100) : 0;
    return {
        data: {
            kpi: [
                kpiCard('Status', i.status === 'final' ? 'Final' : i.status === 'draf' ? 'Draf' : 'Belum dimulai', '', i.status === 'final' ? 'success' : ''),
                kpiCard('Parameter', i.heads.length, `${subsPerVendor.length} sub-penilaian`),
                kpiCard('Penyedia dinilai', i.peserta.length),
                kpiCard('Nilai terisi', `${persen}%`, `${pr.terisi}/${pr.total}`, persen === 100 ? 'success' : persen > 0 ? 'warn' : ''),
            ],
            tabel: {
                judul: 'Skor teknis penyedia',
                kolom: [
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'progres', label: 'Nilai terisi', align: 'center' },
                    { key: 'total', label: 'Total skor', align: 'right' },
                    { key: 'rank', label: 'Peringkat', align: 'center' },
                ],
                baris: i.peserta.map((p, idx) => {
                    const terisi = subsPerVendor.filter((s) => angkaNilai(i.nilai[`${s.id}_${p.vendor_id}`]) !== null).length;
                    const total = totals[idx]!.total;
                    return {
                        id: p.vendor_id,
                        nama: p.nama,
                        progres: subsPerVendor.length
                            ? pill(`${terisi}/${subsPerVendor.length}`, terisi === subsPerVendor.length ? 'success' : terisi ? 'warn' : 'muted')
                            : '—',
                        total: total == null ? '—' : String(total),
                        rank: ranks[p.vendor_id] == null ? '—' : String(ranks[p.vendor_id]),
                    };
                }),
                kosong: 'Belum ada penyedia yang dinilai.',
            },
        },
        checklist: evTeknisChecklist(i),
    };
}

/** Muat masukan Evaluasi Teknis dari database (penilaian per paket). */
export async function loadEvTeknisInput(c: StageContext): Promise<EvTeknisInput> {
    const { knex, tenantId, paketId } = c;
    const header = await safe(
        () => knex('evaluasi_penilaian').where({ paket_id: paketId }).first('penilaian_status') as Promise<{ penilaian_status?: string } | undefined>,
        undefined,
    );
    const headRows = await safe(
        () =>
            knex('evaluasi_penilaian_head')
                .where({ paket_id: paketId, tenant_id: tenantId })
                .orderBy('urutan', 'asc')
                .select('evaluasi_penilaian_head_id as id', 'penilaian_text', 'bobot_pct') as unknown as Promise<
                { id: string; penilaian_text: string; bobot_pct: string }[]
            >,
        [] as { id: string; penilaian_text: string; bobot_pct: string }[],
    );
    const ids = headRows.map((h) => h.id);
    const subRows = ids.length
        ? await safe(
              () =>
                  knex('evaluasi_penilaian_sub')
                      .whereIn('evaluasi_penilaian_head_id', ids)
                      .orderBy('urutan', 'asc')
                      .select('evaluasi_penilaian_sub_id as id', 'evaluasi_penilaian_head_id as head_id', 'penilaian_text', 'nilai_ref') as unknown as Promise<
                      { id: string; head_id: string; penilaian_text: string; nilai_ref: string | null }[]
                  >,
              [] as { id: string; head_id: string; penilaian_text: string; nilai_ref: string | null }[],
          )
        : [];
    const subIds = subRows.map((s) => s.id);
    const nilaiRows = subIds.length
        ? await safe(
              () =>
                  knex('evaluasi_penilaian_nilai')
                      .whereIn('evaluasi_penilaian_sub_id', subIds)
                      .select('evaluasi_penilaian_sub_id as sub_id', 'vendor_id', 'nilai') as unknown as Promise<
                      { sub_id: string; vendor_id: string; nilai: string | null }[]
                  >,
              [] as { sub_id: string; vendor_id: string; nilai: string | null }[],
          )
        : [];
    const nilai: PnlNilai = {};
    for (const n of nilaiRows) nilai[`${n.sub_id}_${n.vendor_id}`] = n.nilai === null ? null : Number(n.nilai);
    // Peserta penilaian: mengirim penawaran dan tidak dinyatakan "tidak lengkap" pada pemeriksaan SPH.
    const pesertaRes = await safe(
        async () =>
            (
                await knex.raw(
                    `SELECT DISTINCT v.vendor_id, v.vendor_nama
                       FROM bidding_submission s
                       JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
                       JOIN paket_tahap pt ON pt.paket_tahap_id = r.paket_tahap_id
                       JOIN vendor v ON v.vendor_id = s.vendor_id
                      WHERE pt.paket_id = ? AND s.tenant_id = ?
                        AND NOT EXISTS (
                            SELECT 1 FROM penawaran_pemeriksaan pp
                              JOIN paket_tahap pt2 ON pt2.paket_tahap_id = pp.paket_tahap_id
                              JOIN ${MD_TABLE.tahap} t2 ON t2.tahap_id = pt2.tahap_id AND t2.tahap_kode = 'penawaran_harga'
                             WHERE pt2.paket_id = pt.paket_id AND pp.vendor_id = s.vendor_id AND pp.pemeriksaan_status = 'tidak_lengkap')
                      ORDER BY v.vendor_nama ASC`,
                    [paketId, tenantId],
                )
            ).rows as Record<string, unknown>[],
        [] as Record<string, unknown>[],
    );
    return {
        status: header?.penilaian_status ? String(header.penilaian_status) : 'belum',
        heads: headRows.map((h) => ({
            id: h.id,
            penilaian_text: h.penilaian_text,
            bobot_pct: Number(h.bobot_pct),
            subs: subRows
                .filter((s) => s.head_id === h.id)
                .map((s) => ({ id: s.id, penilaian_text: s.penilaian_text, nilai_ref: s.nilai_ref === null ? null : Number(s.nilai_ref) })),
        })),
        peserta: pesertaRes.map((r) => ({ vendor_id: String(r.vendor_id), nama: String(r.vendor_nama ?? '') })),
        nilai,
    };
}

/** Handler tahap Evaluasi Teknis pada registry kertas kerja. */
export const evaluasiTeknisStage: StageHandler = {
    kode: 'evaluasi_teknis',
    evaluate: async (c) => evaluateEvTeknis(await loadEvTeknisInput(c)),
};
