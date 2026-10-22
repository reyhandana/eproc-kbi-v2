import { item } from './checklist.js';
import { kpiCard, pesertaPaket, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan Beauty Contest (dipisah dari DB agar mudah diuji). */
export type BcInput = {
    /** Sesi tahap (null = belum dijadwalkan). */
    sesi: { status: string; mulai: unknown; selesai: unknown; lokasi: string | null; metode: string | null } | null;
    /** Peserta + presensi/skor. */
    peserta: {
        vendor_id: string;
        nama: string;
        presensi: string;
        presensi_dikirim: boolean;
        skor: number | null;
        catatan: string | null;
    }[];
    /** Jumlah berkas berita acara sesi. */
    jumlahBa: number;
};

/** Label status kehadiran. */
const PRESENSI_LABEL: Record<string, string> = {
    menunggu: 'Menunggu',
    hadir: 'Hadir',
    tidak_hadir: 'Tidak hadir',
    ditolak: 'Ditolak',
};
/** Label status sesi. */
const SESI_LABEL: Record<string, string> = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai' };

/** Checklist tutup tahap Beauty Contest. */
export function bcChecklist(i: BcInput): ChecklistItem[] {
    const hadir = i.peserta.filter((p) => p.presensi === 'hadir');
    const belumVerif = i.peserta.filter((p) => p.presensi === 'menunggu' && p.presensi_dikirim);
    const tanpaSkor = hadir.filter((p) => p.skor == null);
    return [
        item('sesi', 'Sesi beauty contest sudah dijadwalkan', !!i.sesi, {
            hint: 'Jadwalkan sesi beauty contest terlebih dahulu.',
        }),
        item('verifikasi', 'Kehadiran yang dikirim penyedia sudah diverifikasi', belumVerif.length === 0, {
            hint: `${belumVerif.length} kehadiran penyedia belum diverifikasi.`,
        }),
        item('selesai', 'Sesi berstatus selesai', i.sesi?.status === 'selesai', {
            hint: 'Ubah status sesi menjadi selesai setelah presentasi berakhir.',
        }),
        item('skor', 'Semua penyedia yang hadir sudah diberi skor', hadir.length > 0 && tanpaSkor.length === 0, {
            hint: hadir.length === 0 ? 'Belum ada penyedia yang hadir.' : `${tanpaSkor.length} penyedia hadir belum diberi skor.`,
        }),
        item('ba', 'Berita acara sesi diunggah', i.jumlahBa > 0, {
            required: false,
            hint: 'Unggah berita acara beauty contest sebagai arsip.',
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluateBc(i: BcInput): StageEvaluation {
    const hadir = i.peserta.filter((p) => p.presensi === 'hadir').length;
    const skor = i.peserta.filter((p) => p.skor != null).length;
    return {
        data: {
            sesi: i.sesi,
            kpi: [
                kpiCard('Sesi', i.sesi ? (SESI_LABEL[i.sesi.status] ?? i.sesi.status) : 'Belum dijadwalkan', i.sesi?.lokasi || ''),
                kpiCard('Peserta', i.peserta.length, 'Penyedia terdaftar'),
                kpiCard('Hadir', `${hadir}/${i.peserta.length}`, 'Terverifikasi hadir'),
                kpiCard('Skor terisi', `${skor}/${hadir}`, 'Dari penyedia yang hadir'),
            ],
            tabel: {
                judul: 'Kehadiran & skor penyedia',
                kolom: [
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'presensi', label: 'Kehadiran' },
                    { key: 'skor', label: 'Skor', align: 'right' },
                    { key: 'catatan', label: 'Catatan' },
                ],
                baris: i.peserta.map((p) => ({
                    id: p.vendor_id,
                    nama: p.nama,
                    presensi: pill(
                        PRESENSI_LABEL[p.presensi] ?? p.presensi,
                        p.presensi === 'hadir' ? 'success' : p.presensi === 'menunggu' ? 'warn' : 'danger',
                    ),
                    skor: p.skor == null ? '—' : String(p.skor),
                    catatan: p.catatan || '—',
                })),
                kosong: 'Belum ada penyedia terdaftar pada paket ini.',
            },
        },
        checklist: bcChecklist(i),
    };
}

/** Muat masukan Beauty Contest dari database. */
export async function loadBcInput(c: StageContext): Promise<BcInput> {
    const { knex, tenantId, paketId, tahapId } = c;
    const sesi = await safe(
        () => knex('beauty_contest_sesi').where({ paket_tahap_id: tahapId, tenant_id: tenantId }).first() as Promise<Record<string, unknown> | undefined>,
        undefined,
    );
    const rows = await safe(
        () => knex('beauty_contest').where({ paket_tahap_id: tahapId, tenant_id: tenantId }) as unknown as Promise<Record<string, unknown>[]>,
        [] as Record<string, unknown>[],
    );
    const byVendor = new Map(rows.map((r) => [String(r.vendor_id), r]));
    const daftar = await pesertaPaket(knex, tenantId, paketId);
    // Baris BC untuk penyedia di luar undangan/paket_vendor tetap ditampilkan.
    const extra = rows.filter((r) => !daftar.some((d) => d.vendor_id === String(r.vendor_id)));
    if (extra.length) {
        const names = await knex('vendor').whereIn('vendor_id', extra.map((r) => r.vendor_id as string)).select('vendor_id', 'vendor_nama');
        for (const n of names) daftar.push({ vendor_id: String(n.vendor_id), vendor_nama: String(n.vendor_nama ?? '') });
    }
    let jumlahBa = 0;
    if (sesi) {
        const ba = await safe(
            () =>
                knex('beauty_contest_berkas')
                    .where({ beauty_contest_sesi_id: sesi.beauty_contest_sesi_id, berkas_jenis: 'berita_acara' })
                    .count({ c: '*' })
                    .first() as Promise<{ c?: string | number } | undefined>,
            undefined,
        );
        jumlahBa = Number(ba?.c ?? 0);
    }
    return {
        sesi: sesi
            ? {
                  status: String(sesi.sesi_status ?? 'dijadwalkan'),
                  mulai: sesi.sesi_mulai ?? null,
                  selesai: sesi.sesi_selesai ?? null,
                  lokasi: sesi.sesi_lokasi ? String(sesi.sesi_lokasi) : null,
                  metode: sesi.sesi_metode ? String(sesi.sesi_metode) : null,
              }
            : null,
        peserta: daftar.map((d) => {
            const r = byVendor.get(d.vendor_id);
            return {
                vendor_id: d.vendor_id,
                nama: d.vendor_nama,
                presensi: String(r?.beauty_contest_presensi_status ?? 'menunggu'),
                presensi_dikirim: r?.beauty_contest_presensi_waktu != null,
                skor: r?.beauty_contest_skor == null ? null : Number(r.beauty_contest_skor),
                catatan: r?.beauty_contest_catatan ? String(r.beauty_contest_catatan) : null,
            };
        }),
        jumlahBa,
    };
}

/** Handler tahap Beauty Contest pada registry kertas kerja. */
export const beautyContestStage: StageHandler = {
    kode: 'beauty_contest',
    evaluate: async (c) => evaluateBc(await loadBcInput(c)),
};
