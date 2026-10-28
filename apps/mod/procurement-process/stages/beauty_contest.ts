import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../../_shared/eprocRequestWorkContext.js';
import { isSesiAktif } from '../../_shared/eprocBeautyContestHelpers.js';
import { type EprocCtx } from '../../_shared/eprocTenant.js';
import { errValidate } from '../../_shared/fwUserFacingErrors.js';
import { PAKET_AKTIF, PROCESS_MSG, UUID_RE, collectOpenBlockers, fetchTahap, kpiCard, pesertaPaket, pill, safe } from '../stage-common.js';
import { item } from './checklist.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Satu sesi beauty contest (satu penyedia) pada masukan aturan. */
export type BcSesiInput = {
    id: string;
    vendor_id: string;
    vendor_nama: string;
    /** dijadwalkan | berlangsung | selesai | dibatalkan. */
    status: string;
    mulai: unknown;
    selesai: unknown;
    lokasi: string | null;
    metode: string | null;
    presensi: string;
    presensi_dikirim: boolean;
    skor: number | null;
    catatan: string | null;
    /** Jumlah berkas berita acara sesi. */
    jumlahBa: number;
};

/** Masukan murni aturan Beauty Contest (dipisah dari DB agar mudah diuji). */
export type BcInput = {
    /** Semua sesi tahap (termasuk dibatalkan = riwayat). */
    sesi: BcSesiInput[];
    /** Penyedia peserta paket (untuk cakupan sesi). */
    peserta: { vendor_id: string; nama: string }[];
};

/** Label status kehadiran. */
const PRESENSI_LABEL: Record<string, string> = {
    menunggu: 'Menunggu',
    hadir: 'Hadir',
    tidak_hadir: 'Tidak hadir',
    ditolak: 'Ditolak',
};
/** Label status sesi. */
const SESI_LABEL: Record<string, string> = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };

/** Sesi yang dihitung (dibatalkan = riwayat, tidak ikut aturan). */
function efektif(i: BcInput): BcSesiInput[] {
    return i.sesi.filter((s) => s.status !== 'dibatalkan');
}

/** Checklist tutup tahap Beauty Contest (berbasis semua sesi penyedia). */
export function bcChecklist(i: BcInput): ChecklistItem[] {
    const sesi = efektif(i);
    const aktif = sesi.filter((s) => isSesiAktif(s.status));
    const belumVerif = sesi.filter((s) => s.presensi === 'menunggu' && s.presensi_dikirim);
    const selesai = sesi.filter((s) => s.status === 'selesai');
    const hadir = selesai.filter((s) => s.presensi === 'hadir');
    const tanpaSkor = hadir.filter((s) => s.skor == null);
    const tanpaSesi = i.peserta.filter((p) => !sesi.some((s) => s.vendor_id === p.vendor_id));
    const tanpaBa = selesai.filter((s) => s.jumlahBa === 0);
    return [
        item('sesi', 'Sesi beauty contest sudah dijadwalkan', sesi.length > 0, {
            hint: 'Jadwalkan sesi beauty contest untuk setidaknya satu penyedia.',
        }),
        item('aktif', 'Semua sesi sudah selesai atau dibatalkan', aktif.length === 0, {
            hint: `${aktif.length} sesi masih dijadwalkan/berlangsung. Selesaikan atau batalkan terlebih dahulu.`,
        }),
        item('verifikasi', 'Kehadiran yang dikirim penyedia sudah diverifikasi', belumVerif.length === 0, {
            hint: `${belumVerif.length} kehadiran penyedia belum diverifikasi.`,
        }),
        item('skor', 'Semua penyedia yang hadir sudah diberi skor', hadir.length > 0 && tanpaSkor.length === 0, {
            hint: hadir.length === 0 ? 'Belum ada penyedia yang hadir pada sesi selesai.' : `${tanpaSkor.length} penyedia hadir belum diberi skor.`,
        }),
        item('cakupan', 'Semua penyedia peserta sudah punya sesi', tanpaSesi.length === 0, {
            required: false,
            hint: `${tanpaSesi.length} penyedia peserta belum dijadwalkan beauty contest.`,
        }),
        item('ba', 'Berita acara setiap sesi selesai tersedia', tanpaBa.length === 0, {
            required: false,
            hint: `${tanpaBa.length} sesi selesai belum memiliki berita acara.`,
        }),
    ];
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluateBc(i: BcInput): StageEvaluation {
    const sesi = efektif(i);
    const hadir = sesi.filter((s) => s.presensi === 'hadir').length;
    const skor = sesi.filter((s) => s.skor != null).length;
    const aktif = sesi.filter((s) => isSesiAktif(s.status)).length;
    return {
        data: {
            kpi: [
                kpiCard('Sesi', sesi.length, `${aktif} aktif`),
                kpiCard('Penyedia terjadwal', `${new Set(sesi.map((s) => s.vendor_id)).size}/${i.peserta.length}`, 'Dari peserta paket'),
                kpiCard('Hadir', `${hadir}/${sesi.length}`, 'Terverifikasi hadir'),
                kpiCard('Skor terisi', `${skor}/${hadir}`, 'Dari penyedia yang hadir'),
            ],
            tabel: {
                judul: 'Sesi, kehadiran & skor penyedia',
                kolom: [
                    { key: 'nama', label: 'Penyedia' },
                    { key: 'status', label: 'Sesi' },
                    { key: 'presensi', label: 'Kehadiran' },
                    { key: 'skor', label: 'Skor', align: 'right' },
                    { key: 'catatan', label: 'Catatan' },
                ],
                baris: sesi.map((s) => ({
                    id: s.id,
                    nama: s.vendor_nama,
                    status: pill(SESI_LABEL[s.status] ?? s.status, s.status === 'selesai' ? 'success' : s.status === 'berlangsung' ? 'warn' : 'info'),
                    presensi: pill(
                        PRESENSI_LABEL[s.presensi] ?? s.presensi,
                        s.presensi === 'hadir' ? 'success' : s.presensi === 'menunggu' ? 'warn' : 'danger',
                    ),
                    skor: s.skor == null ? '—' : String(s.skor),
                    catatan: s.catatan || '—',
                })),
                kosong: 'Belum ada sesi beauty contest. Jadwalkan sesi per penyedia.',
            },
        },
        checklist: bcChecklist(i),
    };
}

/** Muat semua sesi tahap (dengan kehadiran/skor + jumlah BA) dari database. */
export async function loadBcSesi(knex: Knex, tenantId: string, tahapId: string): Promise<(BcSesiInput & { raw: Record<string, unknown> })[]> {
    const rows = await safe(
        () =>
            knex('beauty_contest_sesi as s')
                .leftJoin('vendor as v', 'v.vendor_id', 's.vendor_id')
                .leftJoin('beauty_contest as b', 'b.beauty_contest_sesi_id', 's.beauty_contest_sesi_id')
                .where({ 's.paket_tahap_id': tahapId, 's.tenant_id': tenantId })
                .orderBy('s.created_at', 'desc')
                .select(
                    's.*',
                    'v.vendor_nama',
                    'b.beauty_contest_presensi_status',
                    'b.beauty_contest_presensi_waktu',
                    'b.beauty_contest_skor',
                    'b.beauty_contest_catatan',
                ) as unknown as Promise<Record<string, unknown>[]>,
        [] as Record<string, unknown>[],
    );
    const ids = rows.map((r) => String(r.beauty_contest_sesi_id));
    const baRows = ids.length
        ? await safe(
              () =>
                  knex('beauty_contest_berkas')
                      .whereIn('beauty_contest_sesi_id', ids)
                      .where({ berkas_jenis: 'berita_acara' })
                      .groupBy('beauty_contest_sesi_id')
                      .select('beauty_contest_sesi_id')
                      .count({ c: '*' }) as unknown as Promise<{ beauty_contest_sesi_id: string; c: string | number }[]>,
              [] as { beauty_contest_sesi_id: string; c: string | number }[],
          )
        : [];
    const baMap = new Map(baRows.map((r) => [String(r.beauty_contest_sesi_id), Number(r.c)]));
    return rows.map((r) => ({
        id: String(r.beauty_contest_sesi_id),
        vendor_id: String(r.vendor_id ?? ''),
        vendor_nama: String(r.vendor_nama ?? '—'),
        status: String(r.sesi_status ?? 'dijadwalkan'),
        mulai: r.sesi_mulai ?? null,
        selesai: r.sesi_selesai ?? null,
        lokasi: r.sesi_lokasi ? String(r.sesi_lokasi) : null,
        metode: r.sesi_metode ? String(r.sesi_metode) : null,
        presensi: String(r.beauty_contest_presensi_status ?? 'menunggu'),
        presensi_dikirim: r.beauty_contest_presensi_waktu != null,
        skor: r.beauty_contest_skor == null ? null : Number(r.beauty_contest_skor),
        catatan: r.beauty_contest_catatan ? String(r.beauty_contest_catatan) : null,
        jumlahBa: baMap.get(String(r.beauty_contest_sesi_id)) ?? 0,
        raw: r,
    }));
}

/** Muat masukan Beauty Contest dari database. */
export async function loadBcInput(c: StageContext): Promise<BcInput> {
    const { knex, tenantId, paketId, tahapId } = c;
    const sesi = await loadBcSesi(knex, tenantId, tahapId);
    const daftar = await pesertaPaket(knex, tenantId, paketId);
    return {
        sesi: sesi.map(({ raw: _raw, ...s }) => s),
        peserta: daftar.map((d) => ({ vendor_id: d.vendor_id, nama: d.vendor_nama })),
    };
}

/**
 * Ringkasan operasional tahap Beauty Contest untuk panel kertas kerja:
 * sesi aktif (banyak, satu per penyedia), riwayat (selesai/dibatalkan), penyedia yang belum punya sesi, checklist & aksi.
 */
export async function beautyContestRingkas(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!paketId || !UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);
    if (!tahapId || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap } = await fetchTahap(knex, tenantId, paketId, tahapId, 'beauty_contest');
    const tahapStatus = String(tahap.paket_tahap_status ?? 'pending');
    const paketStatus = String(paket.paket_status ?? '');
    const paketAktif = PAKET_AKTIF.has(paketStatus);
    const tahapDitutup = tahapStatus === 'closed';
    const paketRow = (await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first('paket_kode', 'paket_judul')) as Record<string, unknown> | undefined;

    const semua = await loadBcSesi(knex, tenantId, tahapId);
    const peserta = await pesertaPaket(knex, tenantId, paketId);

    /** Bentuk satu sesi untuk kartu panel. */
    const bentuk = (s: (typeof semua)[number]) => ({
        beauty_contest_sesi_id: s.id,
        nomor: s.raw.sesi_nomor ?? null,
        vendor_id: s.vendor_id,
        vendor_nama: s.vendor_nama,
        keterangan: s.raw.sesi_keterangan ?? null,
        mulai: s.mulai,
        selesai: s.selesai,
        metode: s.metode,
        lokasi: s.lokasi,
        link: s.raw.sesi_link ?? null,
        map_url: s.raw.sesi_map_url ?? null,
        pic: s.raw.sesi_pic ?? null,
        pic_wa: s.raw.sesi_pic_wa ?? null,
        // Tahap ditutup → sesi yang masih aktif tampil sebagai riwayat.
        status: tahapDitutup && isSesiAktif(s.status) ? 'selesai' : s.status,
        catatan: s.raw.sesi_catatan ?? null,
        dimulai_pada: s.raw.sesi_dimulai_pada ?? null,
        diselesaikan_pada: s.raw.sesi_diselesaikan_pada ?? null,
        dibatalkan_pada: s.raw.dibatalkan_pada ?? null,
        dibatalkan_alasan: s.raw.dibatalkan_alasan ?? null,
        created_at: s.raw.created_at ?? null,
        presensi: s.presensi,
        presensi_dikirim: s.presensi_dikirim,
        skor: s.skor,
        penilaian_catatan: s.catatan,
        berita_acara: s.jumlahBa,
    });
    const aktif = semua.filter((s) => !tahapDitutup && isSesiAktif(s.status)).map(bentuk);
    const riwayat = semua.filter((s) => tahapDitutup || !isSesiAktif(s.status)).map(bentuk);

    const efektifSesi = semua.filter((s) => s.status !== 'dibatalkan');
    // Penyedia peserta yang belum punya sesi aktif → boleh dibuatkan sesi baru.
    const adaAktif = new Set(semua.filter((s) => isSesiAktif(s.status)).map((s) => s.vendor_id));
    const pesertaBelum = peserta.filter((p) => !adaAktif.has(p.vendor_id)).map((p) => ({ vendor_id: p.vendor_id, nama: p.vendor_nama, pernah: semua.some((s) => s.vendor_id === p.vendor_id) }));

    const input: BcInput = { sesi: semua.map(({ raw: _raw, ...s }) => s), peserta: peserta.map((p) => ({ vendor_id: p.vendor_id, nama: p.vendor_nama })) };
    const checklist = bcChecklist(input);
    const closeBlockers = checklist.filter((x) => x.required && !x.done).map((x) => x.hint || x.label);
    const closeSaran = checklist.filter((x) => !x.required && !x.done).map((x) => x.hint || x.label);

    const openBlockers = tahapStatus === 'pending' ? await collectOpenBlockers(knex, paketId, tahapId, Number(tahap.paket_tahap_urutan ?? 0)) : [];

    return {
        tahap: {
            paket_tahap_id: String(tahap.paket_tahap_id),
            tahap_kode: 'beauty_contest',
            tahap_nama: String(tahap.tahap_nama ?? 'Beauty Contest'),
            status: tahapStatus,
            mulai: tahap.paket_tahap_mulai ?? null,
            selesai: tahap.paket_tahap_selesai ?? null,
            dibuka_pada: tahap.paket_tahap_dibuka_pada ?? null,
            ditutup_pada: tahap.paket_tahap_ditutup_pada ?? null,
        },
        paket: { paket_id: paketId, paket_kode: paketRow?.paket_kode ?? null, paket_judul: paketRow?.paket_judul ?? null, paket_status: paketStatus },
        aktif,
        riwayat,
        peserta_belum: pesertaBelum,
        ringkasan: {
            sesi_total: efektifSesi.length,
            sesi_aktif: aktif.length,
            peserta_total: peserta.length,
            hadir: efektifSesi.filter((s) => s.presensi === 'hadir').length,
            menunggu: efektifSesi.filter((s) => s.presensi === 'menunggu' && s.presensi_dikirim).length,
            skor_terisi: efektifSesi.filter((s) => s.skor != null).length,
        },
        checklist,
        aksi: {
            can_open: paketAktif && tahapStatus === 'pending' && openBlockers.length === 0,
            can_close: paketAktif && tahapStatus === 'ongoing',
            can_buat: paketAktif && !tahapDitutup && pesertaBelum.length > 0,
            open_blockers: openBlockers,
            close_blockers: closeBlockers,
            close_saran: closeSaran,
            paket_aktif: paketAktif,
        },
    };
}

/** Handler tahap Beauty Contest pada registry kertas kerja. */
export const beautyContestStage: StageHandler = {
    kode: 'beauty_contest',
    evaluate: async (c) => evaluateBc(await loadBcInput(c)),
};
