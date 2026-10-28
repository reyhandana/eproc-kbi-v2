import { item } from './checklist.js';
import { kpiCard, pesertaPaket, pill, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap Pra/Pascakualifikasi. */
export type KualInput = {
    /** Setup kualifikasi tahap (null = belum diatur). */
    kual: { status: string; passingGrade: number | null } | null;
    peserta: {
        vendor_id: string;
        nama: string;
        skor: number | null;
        /** menunggu | lolos | gugur */
        hasil: string;
    }[];
};

/** Label hasil kualifikasi. */
const HASIL_LABEL: Record<string, string> = { menunggu: 'Menunggu', lolos: 'Lolos', gugur: 'Tidak lolos' };
/** Label status kualifikasi. */
const STATUS_LABEL: Record<string, string> = { draft: 'Draf', berjalan: 'Berjalan', selesai: 'Selesai' };

/** Checklist tutup tahap kualifikasi. */
export function kualChecklist(i: KualInput): ChecklistItem[] {
    const menunggu = i.peserta.filter((p) => p.hasil === 'menunggu');
    const lolos = i.peserta.filter((p) => p.hasil === 'lolos').length;
    return [
        item('setup', 'Penilaian kualifikasi sudah diatur dan dimulai', !!i.kual && i.kual.status !== 'draft', {
            hint: !i.kual ? 'Atur penilaian kualifikasi (passing grade, jadwal) terlebih dahulu.' : 'Mulai penilaian kualifikasi (status masih draf).',
        }),
        item('peserta', 'Ada penyedia peserta kualifikasi', i.peserta.length > 0, { hint: 'Belum ada penyedia peserta kualifikasi.' }),
        item('putusan', 'Semua penyedia sudah diputuskan (lolos / tidak lolos)', i.peserta.length > 0 && menunggu.length === 0, {
            hint: `${menunggu.length} penyedia belum diputuskan.`,
        }),
        item('lolos', 'Ada penyedia yang lolos', lolos > 0, {
            required: false,
            hint: 'Tidak ada penyedia yang lolos — tahap berikutnya tidak punya peserta.',
        }),
        item('selesai', 'Status penilaian ditandai selesai', i.kual?.status === 'selesai', {
            required: false,
            hint: 'Tandai penilaian kualifikasi sebagai selesai di modul kualifikasi.',
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluateKual(i: KualInput, judul: string): StageEvaluation {
    const lolos = i.peserta.filter((p) => p.hasil === 'lolos').length;
    const gugur = i.peserta.filter((p) => p.hasil === 'gugur').length;
    const putus = lolos + gugur;
    return {
        data: {
            kpi: [
                kpiCard(judul, i.kual ? (STATUS_LABEL[i.kual.status] ?? i.kual.status) : 'Belum diatur', i.kual?.passingGrade != null ? `Passing grade ${i.kual.passingGrade}` : ''),
                kpiCard('Peserta', i.peserta.length),
                kpiCard('Diputuskan', `${putus}/${i.peserta.length}`, 'Lolos + tidak lolos', putus === i.peserta.length && putus > 0 ? 'success' : ''),
                kpiCard('Lolos', lolos, `${gugur} tidak lolos`, lolos ? 'success' : ''),
            ],
            tabel: {
                judul: `Hasil ${judul.toLowerCase()}`,
                kolom: [
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'skor', label: 'Skor', align: 'right' },
                    { key: 'hasil', label: 'Hasil' },
                ],
                baris: i.peserta.map((p) => ({
                    id: p.vendor_id,
                    nama: p.nama,
                    skor: p.skor == null ? '—' : String(p.skor),
                    hasil: pill(HASIL_LABEL[p.hasil] ?? p.hasil, p.hasil === 'lolos' ? 'success' : p.hasil === 'gugur' ? 'danger' : 'warn'),
                })),
                kosong: 'Belum ada penyedia peserta kualifikasi.',
            },
        },
        checklist: kualChecklist(i),
    };
}

/** Muat masukan kualifikasi dari database. */
export async function loadKualInput(c: StageContext): Promise<KualInput> {
    const { knex, tenantId, paketId, tahapId } = c;
    const kual = await safe(
        () => knex('kualifikasi').where({ paket_tahap_id: tahapId, instansi_id: tenantId }).first() as Promise<Record<string, unknown> | undefined>,
        undefined,
    );
    const rows = kual
        ? await safe(
              () => knex('kualifikasi_peserta').where({ kualifikasi_id: kual.kualifikasi_id as string }) as unknown as Promise<Record<string, unknown>[]>,
              [] as Record<string, unknown>[],
          )
        : [];
    const byVendor = new Map(rows.map((r) => [String(r.vendor_id), r]));
    const undangan = await safe(
        async () => (await knex('tender_undangan').where({ paket_id: paketId, instansi_id: tenantId }).pluck('vendor_id')) as string[],
        [] as string[],
    );
    const ids = new Set<string>([...undangan.map(String), ...rows.map((r) => String(r.vendor_id))]);
    // Nama penyedia: peserta paket (undangan ∪ paket_vendor) + penyedia yang hanya ada pada baris kualifikasi.
    const daftar = await pesertaPaket(knex, tenantId, paketId);
    const nama = new Map(daftar.map((d) => [d.vendor_id, d.vendor_nama]));
    const kurang = [...ids].filter((id) => !nama.has(id));
    if (kurang.length) {
        for (const v of await knex('vendor').whereIn('vendor_id', kurang).select('vendor_id', 'vendor_nama')) {
            nama.set(String(v.vendor_id), String(v.vendor_nama ?? ''));
        }
    }
    return {
        kual: kual
            ? {
                  status: String(kual.kualifikasi_status ?? 'draft'),
                  passingGrade: kual.kualifikasi_passing_grade == null ? null : Number(kual.kualifikasi_passing_grade),
              }
            : null,
        peserta: [...ids]
            .map((vid) => {
                const r = byVendor.get(vid);
                return {
                    vendor_id: vid,
                    nama: nama.get(vid) ?? vid,
                    skor: r?.kualifikasi_peserta_skor == null ? null : Number(r.kualifikasi_peserta_skor),
                    hasil: String(r?.kualifikasi_peserta_hasil ?? 'menunggu'),
                };
            })
            .sort((a, b) => a.nama.localeCompare(b.nama)),
    };
}

/** Pabrik handler untuk satu kode kualifikasi. */
function makeKualStage(kode: 'kualifikasi' | 'prakualifikasi' | 'pascakualifikasi', judul: string): StageHandler {
    return { kode, evaluate: async (c) => evaluateKual(await loadKualInput(c), judul) };
}

/** Handler tahap Kualifikasi (katalog remap 268). */
export const kualifikasiStage = makeKualStage('kualifikasi', 'Kualifikasi');
/** Alias legacy Prakualifikasi. */
export const prakualifikasiStage = makeKualStage('prakualifikasi', 'Kualifikasi');
/** Alias legacy Pascakualifikasi. */
export const pascakualifikasiStage = makeKualStage('pascakualifikasi', 'Kualifikasi');
