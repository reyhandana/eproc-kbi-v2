import { item } from './checklist.js';
import { kpiCard, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap Klarifikasi & Negosiasi. */
export type NegoInput = {
    peserta: {
        vendor_id: string;
        nama: string;
        peringkat: number | null;
        jumlah_ronde: number;
        /** menunggu | tidak_hadir | ditunda | lanjut (ronde terakhir). */
        status: string;
        /** draft | pending_ba | approved (status BA ronde terakhir). */
        status_ba: string;
        ada_ba: boolean;
        harga_akhir: number | null;
    }[];
};

/** Label status negosiasi. */
const STATUS_LABEL: Record<string, string> = {
    menunggu: 'Menunggu',
    tidak_hadir: 'Tidak hadir',
    ditunda: 'Ditunda',
    lanjut: 'Lanjut',
};
/** Label status BA. */
const BA_LABEL: Record<string, string> = { draft: 'Belum diajukan', pending_ba: 'Menunggu persetujuan', approved: 'Disetujui' };

/** Peserta yang dinyatakan lanjut ke tahap berikutnya. */
const lanjutOf = (i: NegoInput) => i.peserta.filter((p) => p.status === 'lanjut');

/** Checklist tutup tahap Klarifikasi & Negosiasi. */
export function negoChecklist(i: NegoInput): ChecklistItem[] {
    const belumFinal = i.peserta.filter((p) => !['tidak_hadir', 'lanjut'].includes(p.status));
    const lanjut = lanjutOf(i);
    const tanpaBa = lanjut.filter((p) => !p.ada_ba || p.status_ba === 'draft');
    const baBelumSetuju = lanjut.filter((p) => p.status_ba === 'pending_ba');
    return [
        item('peserta', 'Ada penyedia peserta negosiasi', i.peserta.length > 0, {
            hint: 'Belum ada penyedia yang dapat dinegosiasi (hasil evaluasi belum tersedia).',
        }),
        item('final', 'Status akhir setiap penyedia sudah ditetapkan', i.peserta.length > 0 && belumFinal.length === 0, {
            hint: `${belumFinal.length} penyedia masih menunggu atau ditunda — tetapkan hadir/tidak hadir dan hasilnya.`,
        }),
        item('ba', 'Berita acara diajukan untuk penyedia yang lanjut', lanjut.length === 0 || tanpaBa.length === 0, {
            hint: `${tanpaBa.length} penyedia yang lanjut belum memiliki berita acara yang diajukan.`,
        }),
        item('lanjut', 'Ada penyedia yang lanjut ke tahap berikutnya', lanjut.length > 0, {
            required: false,
            hint: 'Belum ada penyedia yang dinyatakan lanjut — penetapan pemenang tidak punya kandidat.',
        }),
        item('ba_setuju', 'Semua berita acara sudah disetujui', baBelumSetuju.length === 0, {
            required: false,
            hint: `${baBelumSetuju.length} berita acara masih menunggu persetujuan.`,
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluateNego(i: NegoInput): StageEvaluation {
    const final = i.peserta.filter((p) => ['tidak_hadir', 'lanjut'].includes(p.status)).length;
    const lanjut = lanjutOf(i).length;
    const ba = lanjutOf(i).filter((p) => p.status_ba !== 'draft' && p.ada_ba).length;
    return {
        data: {
            kpi: [
                kpiCard('Peserta', i.peserta.length, 'Penyedia dinegosiasi'),
                kpiCard('Status final', `${final}/${i.peserta.length}`, 'Hadir/tidak hadir ditetapkan', final === i.peserta.length && final > 0 ? 'success' : ''),
                kpiCard('Lanjut', lanjut, 'Ke penetapan pemenang'),
                kpiCard('BA diajukan', `${ba}/${lanjut}`, 'Dari penyedia yang lanjut'),
            ],
            tabel: {
                judul: 'Hasil klarifikasi & negosiasi',
                kolom: [
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'ronde', label: 'Ronde', align: 'center' },
                    { key: 'status', label: 'Hasil' },
                    { key: 'ba', label: 'Berita acara' },
                    { key: 'harga', label: 'Harga akhir', align: 'right' },
                ],
                baris: i.peserta.map((p) => ({
                    id: p.vendor_id,
                    nama: p.nama,
                    ronde: p.jumlah_ronde || '—',
                    status: pill(
                        STATUS_LABEL[p.status] ?? p.status,
                        p.status === 'lanjut' ? 'success' : p.status === 'tidak_hadir' ? 'danger' : 'warn',
                    ),
                    ba: p.ada_ba ? pill(BA_LABEL[p.status_ba] ?? p.status_ba, p.status_ba === 'approved' ? 'success' : p.status_ba === 'pending_ba' ? 'info' : 'warn') : '—',
                    harga: p.harga_akhir == null ? '—' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(p.harga_akhir),
                })),
                kosong: 'Belum ada penyedia peserta negosiasi.',
            },
        },
        checklist: negoChecklist(i),
    };
}

/** Muat masukan Negosiasi dari database. */
export async function loadNegoInput(c: StageContext): Promise<NegoInput> {
    const { knex, tenantId, paketId } = c;
    const ids = new Set<string>();
    const hasil = await safe(
        () => knex('evaluasi_hasil').where({ paket_id: paketId, instansi_id: tenantId }).select('vendor_id', 'evaluasi_hasil_rank') as unknown as Promise<Record<string, unknown>[]>,
        [] as Record<string, unknown>[],
    );
    for (const r of hasil) ids.add(String(r.vendor_id));
    const rows = await safe(
        () =>
            knex('negosiasi')
                .where({ paket_id: paketId, instansi_id: tenantId })
                .orderBy('negosiasi_ronde', 'asc')
                .select('vendor_id', 'negosiasi_ronde', 'negosiasi_harga_akhir', 'negosiasi_status', 'negosiasi_status_approval', 'negosiasi_ba_url') as unknown as Promise<
                Record<string, unknown>[]
            >,
        [] as Record<string, unknown>[],
    );
    for (const r of rows) ids.add(String(r.vendor_id));
    if (ids.size === 0) {
        // Cadangan seperti modul negosiasi: penyedia dengan pemeriksaan SPH lengkap.
        const res = await safe(
            async () =>
                (
                    await knex.raw(
                        `SELECT DISTINCT pp.vendor_id FROM penawaran_pemeriksaan pp JOIN paket_tahap pt ON pt.paket_tahap_id = pp.paket_tahap_id
                          WHERE pt.paket_id = ? AND pp.instansi_id = ? AND pp.pemeriksaan_status = 'lengkap'`,
                        [paketId, tenantId],
                    )
                ).rows as Record<string, unknown>[],
            [] as Record<string, unknown>[],
        );
        for (const r of res) ids.add(String(r.vendor_id));
    }
    const names = ids.size
        ? ((await knex('vendor').whereIn('vendor_id', [...ids]).where({ instansi_id: tenantId }).select('vendor_id', 'vendor_nama')) as Record<string, unknown>[])
        : [];
    const peserta = names.map((v) => {
        const vid = String(v.vendor_id);
        const mine = rows.filter((r) => String(r.vendor_id) === vid);
        const last = mine[mine.length - 1];
        const rk = hasil.find((r) => String(r.vendor_id) === vid);
        return {
            vendor_id: vid,
            nama: String(v.vendor_nama ?? ''),
            peringkat: rk?.evaluasi_hasil_rank == null ? null : Number(rk.evaluasi_hasil_rank),
            jumlah_ronde: mine.length,
            status: String(last?.negosiasi_status ?? 'menunggu'),
            status_ba: String(last?.negosiasi_status_approval ?? 'draft'),
            ada_ba: Boolean(last?.negosiasi_ba_url),
            harga_akhir: last?.negosiasi_harga_akhir == null ? null : Number(last.negosiasi_harga_akhir),
        };
    });
    peserta.sort((a, b) => (a.peringkat ?? 9999) - (b.peringkat ?? 9999) || a.nama.localeCompare(b.nama));
    return { peserta };
}

/** Handler tahap Klarifikasi & Negosiasi pada registry kertas kerja. */
export const negosiasiStage: StageHandler = {
    kode: 'klarifikasi_negosiasi',
    evaluate: async (c) => evaluateNego(await loadNegoInput(c)),
};
