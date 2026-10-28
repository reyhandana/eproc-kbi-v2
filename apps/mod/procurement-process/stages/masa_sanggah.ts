import { item } from './checklist.js';
import { kpiCard, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap Masa Sanggah. */
export type SanggahInput = {
    sanggah: {
        sanggah_id: string;
        vendor_nama: string;
        alasan: string;
        /** diajukan | diproses | diterima | ditolak */
        status: string;
        keputusan: string | null;
    }[];
};

/** Label status sanggahan. */
const STATUS_LABEL: Record<string, string> = {
    diajukan: 'Diajukan',
    diproses: 'Sedang ditinjau',
    diterima: 'Diterima',
    ditolak: 'Ditolak',
};

/** Sanggahan masih terbuka (belum diputuskan). */
const terbuka = (s: { status: string }) => ['diajukan', 'diproses'].includes(s.status);

/** Checklist tutup tahap Masa Sanggah. */
export function sanggahChecklist(i: SanggahInput): ChecklistItem[] {
    const buka = i.sanggah.filter(terbuka).length;
    const diterima = i.sanggah.filter((s) => s.status === 'diterima').length;
    return [
        item('terbuka', 'Semua sanggahan sudah diputuskan', buka === 0, {
            hint: `${buka} sanggahan masih terbuka — putuskan diterima atau ditolak.`,
        }),
        item('diterima', 'Tidak ada sanggahan yang diterima', diterima === 0, {
            required: false,
            hint: `${diterima} sanggahan diterima — tinjau ulang penetapan sebelum menutup tahap.`,
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluateSanggah(i: SanggahInput): StageEvaluation {
    const count = (st: string) => i.sanggah.filter((s) => s.status === st).length;
    const buka = i.sanggah.filter(terbuka).length;
    return {
        data: {
            kpi: [
                kpiCard('Sanggahan masuk', i.sanggah.length, i.sanggah.length ? '' : 'Belum ada sanggahan'),
                kpiCard('Terbuka', buka, 'Belum diputuskan', buka ? 'warn' : ''),
                kpiCard('Diterima', count('diterima'), 'Sesuai', count('diterima') ? 'danger' : ''),
                kpiCard('Ditolak', count('ditolak'), 'Tidak sesuai'),
            ],
            tabel: {
                judul: 'Sanggahan penyedia',
                kolom: [
                    { key: 'vendor', label: 'Penyedia' },
                    { key: 'alasan', label: 'Alasan' },
                    { key: 'status', label: 'Status' },
                    { key: 'keputusan', label: 'Tindak lanjut' },
                ],
                baris: i.sanggah.map((s) => ({
                    id: s.sanggah_id,
                    vendor: s.vendor_nama,
                    alasan: s.alasan.length > 80 ? `${s.alasan.slice(0, 80)}…` : s.alasan || '—',
                    status: pill(STATUS_LABEL[s.status] ?? s.status, s.status === 'diterima' ? 'danger' : s.status === 'ditolak' ? 'success' : 'warn'),
                    keputusan: s.keputusan || '—',
                })),
                kosong: 'Belum ada sanggahan pada masa sanggah ini.',
            },
        },
        checklist: sanggahChecklist(i),
    };
}

/** Muat masukan Masa Sanggah dari database. */
export async function loadSanggahInput(c: StageContext): Promise<SanggahInput> {
    const { knex, tenantId, paketId } = c;
    const rows = await safe(
        async () =>
            (
                await knex.raw(
                    `SELECT s.sanggah_id, v.vendor_nama, s.sanggah_alasan, s.sanggah_status, s.sanggah_tindak_lanjut
                       FROM sanggah s JOIN vendor v ON v.vendor_id = s.vendor_id
                      WHERE s.paket_id = ? AND s.instansi_id = ? ORDER BY s.created_at DESC`,
                    [paketId, tenantId],
                )
            ).rows as Record<string, unknown>[],
        [] as Record<string, unknown>[],
    );
    return {
        sanggah: rows.map((r) => ({
            sanggah_id: String(r.sanggah_id),
            vendor_nama: String(r.vendor_nama ?? ''),
            alasan: String(r.sanggah_alasan ?? ''),
            status: String(r.sanggah_status ?? 'diajukan'),
            keputusan: r.sanggah_tindak_lanjut ? String(r.sanggah_tindak_lanjut) : null,
        })),
    };
}

/** Handler tahap Masa Sanggah pada registry kertas kerja. */
export const masaSanggahStage: StageHandler = {
    kode: 'masa_sanggah',
    evaluate: async (c) => evaluateSanggah(await loadSanggahInput(c)),
};
