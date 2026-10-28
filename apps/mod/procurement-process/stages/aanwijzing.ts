import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../../_shared/eprocRequestWorkContext.js';
import { AANWIJZING_MSG, canTandaiSelesai, isAanwijzingDimulai, isSesiSelesai, statusRiwayatTampil } from '../../_shared/eprocAanwijzingHelpers.js';
import { type EprocCtx } from '../../_shared/eprocTenant.js';
import { errValidate } from '../../_shared/fwUserFacingErrors.js';
import { PAKET_AKTIF, PROCESS_MSG, UUID_RE, collectOpenBlockers, fetchTahap, safe } from '../stage-common.js';
import type { StageHandler } from './types.js';

/**
 * Ringkasan operasional tahap Aanwijzing: jadwal, metode (onsite/online/e-aanwijzing), kehadiran, berkas BA.
 */
export async function aanwijzingRingkas(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!paketId || !UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);
    if (!tahapId || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, 'aanwijzing');
    void kode;

    const tahapStatus = String(tahap.paket_tahap_status ?? 'pending');
    const paketStatus = String(paket.paket_status ?? '');
    const paketAktif = PAKET_AKTIF.has(paketStatus);

    const paketRow = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first('paket_kode', 'paket_judul')) as Record<string, unknown> | undefined;

    /** Semua meeting tahap; aktif = dijadwalkan|berlangsung. */
    const semua = await safe(
        () =>
            knex('aanwijzing')
                .where({ paket_tahap_id: tahapId, tenant_id: tenantId })
                .orderBy('created_at', 'desc')
                .select(
                    'aanwijzing_id',
                    'aanwijzing_nomor',
                    'aanwijzing_keterangan',
                    'aanwijzing_mulai',
                    'aanwijzing_selesai',
                    'aanwijzing_metode',
                    'aanwijzing_lokasi',
                    'aanwijzing_link',
                    'aanwijzing_map_url',
                    'aanwijzing_pic',
                    'aanwijzing_pic_wa',
                    'aanwijzing_status',
                    'aanwijzing_sesi_dibuka_pada',
                    'aanwijzing_sesi_ditutup_pada',
                    'aanwijzing_catatan',
                    'dibatalkan_pada',
                    'dibatalkan_alasan',
                    'created_at',
                ) as Promise<Record<string, unknown>[]>,
        [],
    );
    const aktifSet = new Set(['dijadwalkan', 'berlangsung']);
    // Tahap ditutup → tidak ada meeting aktif: kartu setup hilang dan semua meeting masuk riwayat.
    const tahapDitutup = tahapStatus === 'closed';
    const aw = tahapDitutup ? undefined : semua.find((r) => aktifSet.has(String(r.aanwijzing_status ?? '')));
    const riwayatRows = semua.filter((r) => tahapDitutup || !aktifSet.has(String(r.aanwijzing_status ?? '')));

    // Kartu riwayat «terlaksana» ditampilkan lengkap: ambil kehadiran + berkas semua meeting riwayat sekali jalan.
    const riwayatIds = riwayatRows.map((r) => String(r.aanwijzing_id));
    const riwayatPresensi = riwayatIds.length
        ? await safe(
              () =>
                  knex('aanwijzing_presensi')
                      .where({ tenant_id: tenantId })
                      .whereIn('aanwijzing_id', riwayatIds)
                      .select('aanwijzing_id', 'aanwijzing_presensi_status') as Promise<Record<string, unknown>[]>,
              [],
          )
        : [];
    const riwayatBerkas = riwayatIds.length
        ? await safe(
              () =>
                  knex('aanwijzing_berkas')
                      .where({ tenant_id: tenantId })
                      .whereIn('aanwijzing_id', riwayatIds)
                      .orderBy('created_at', 'asc')
                      .select(
                          'aanwijzing_id',
                          'aanwijzing_berkas_id',
                          'aanwijzing_berkas_jenis',
                          'aanwijzing_berkas_nama',
                          'aanwijzing_berkas_url',
                      ) as Promise<Record<string, unknown>[]>,
              [],
          )
        : [];

    const riwayat = riwayatRows.map((r) => {
        const rid = String(r.aanwijzing_id);
        const presc = riwayatPresensi.filter((p) => String(p.aanwijzing_id) === rid);
        const berk = riwayatBerkas.filter((b) => String(b.aanwijzing_id) === rid);
        return {
            ada: true,
            aanwijzing_id: rid,
            nomor: r.aanwijzing_nomor ?? null,
            keterangan: r.aanwijzing_keterangan ?? null,
            mulai: r.aanwijzing_mulai ?? null,
            selesai: r.aanwijzing_selesai ?? null,
            metode: r.aanwijzing_metode ? String(r.aanwijzing_metode) : null,
            lokasi: r.aanwijzing_lokasi ?? null,
            link: r.aanwijzing_link ?? null,
            map_url: r.aanwijzing_map_url ?? null,
            pic: r.aanwijzing_pic ?? null,
            pic_wa: r.aanwijzing_pic_wa ?? null,
            status: statusRiwayatTampil(r.aanwijzing_status, tahapStatus),
            catatan: r.aanwijzing_catatan ?? null,
            dibatalkan_pada: r.dibatalkan_pada ?? null,
            dibatalkan_alasan: r.dibatalkan_alasan ?? null,
            created_at: r.created_at ?? null,
            kehadiran: {
                total: presc.length,
                hadir: presc.filter((p) => p.aanwijzing_presensi_status === 'hadir').length,
                menunggu: presc.filter((p) => p.aanwijzing_presensi_status === 'menunggu').length,
            },
            berita_acara: berk.filter((b) => b.aanwijzing_berkas_jenis === 'berita_acara').length,
            bahan: berk
                .filter((b) => b.aanwijzing_berkas_jenis === 'materi')
                .map((b) => ({
                    aanwijzing_berkas_id: String(b.aanwijzing_berkas_id),
                    nama: String(b.aanwijzing_berkas_nama ?? 'Bahan'),
                    url: String(b.aanwijzing_berkas_url ?? ''),
                })),
        };
    });

    let kehadiran = { total: 0, hadir: 0, menunggu: 0, tidak_hadir: 0, ditolak: 0 };
    let berkas = { total: 0, berita_acara: 0 };
    /** Bahan setup (jenis materi) untuk meeting aktif. */
    let bahan: { aanwijzing_berkas_id: string; nama: string; url: string; created_at: unknown }[] = [];
    if (aw?.aanwijzing_id) {
        const mid = String(aw.aanwijzing_id);
        const presc = await safe(
            () =>
                knex('aanwijzing_presensi')
                    .where({ aanwijzing_id: mid, tenant_id: tenantId })
                    .select('aanwijzing_presensi_status') as Promise<Record<string, unknown>[]>,
            [],
        );
        kehadiran = {
            total: presc.length,
            hadir: presc.filter((r) => r.aanwijzing_presensi_status === 'hadir').length,
            menunggu: presc.filter((r) => r.aanwijzing_presensi_status === 'menunggu').length,
            tidak_hadir: presc.filter((r) => r.aanwijzing_presensi_status === 'tidak_hadir').length,
            ditolak: presc.filter((r) => r.aanwijzing_presensi_status === 'ditolak').length,
        };
        const berk = await safe(
            () =>
                knex('aanwijzing_berkas')
                    .where({ aanwijzing_id: mid, tenant_id: tenantId })
                    .select(
                        'aanwijzing_berkas_id',
                        'aanwijzing_berkas_jenis',
                        'aanwijzing_berkas_nama',
                        'aanwijzing_berkas_url',
                        'created_at',
                    ) as Promise<Record<string, unknown>[]>,
            [],
        );
        berkas = {
            total: berk.length,
            berita_acara: berk.filter((r) => r.aanwijzing_berkas_jenis === 'berita_acara').length,
        };
        bahan = berk
            .filter((r) => r.aanwijzing_berkas_jenis === 'materi')
            .map((r) => ({
                aanwijzing_berkas_id: String(r.aanwijzing_berkas_id),
                nama: String(r.aanwijzing_berkas_nama ?? 'Bahan'),
                url: String(r.aanwijzing_berkas_url ?? ''),
                created_at: r.created_at ?? null,
            }));
    }

    const metode = aw?.aanwijzing_metode ? String(aw.aanwijzing_metode) : null;
    // Hambatan keras (memblokir tutup) vs saran lunak (hanya informasi di dialog tutup).
    const closeBlockers: string[] = [];
    const closeSaran: string[] = [];
    if (!aw || !aw.aanwijzing_mulai) closeBlockers.push('Jadwal aanwijzing belum diatur.');
    else if (!isSesiSelesai(aw)) closeBlockers.push(AANWIJZING_MSG.TUTUP_SESI_BELUM_SELESAI);
    if (aw && berkas.berita_acara === 0) closeSaran.push('Berita acara belum diunggah (disarankan sebelum menutup tahap).');

    const openBlockers =
        tahapStatus === 'pending'
            ? await collectOpenBlockers(knex, paketId, tahapId, Number(tahap.paket_tahap_urutan ?? 0))
            : [];

    return {
        tahap: {
            paket_tahap_id: String(tahap.paket_tahap_id),
            tahap_kode: 'aanwijzing',
            tahap_nama: String(tahap.tahap_nama ?? 'Aanwijzing'),
            status: tahapStatus,
            mulai: tahap.paket_tahap_mulai ?? null,
            selesai: tahap.paket_tahap_selesai ?? null,
            dibuka_pada: tahap.paket_tahap_dibuka_pada ?? null,
            ditutup_pada: tahap.paket_tahap_ditutup_pada ?? null,
        },
        paket: {
            paket_id: paketId,
            paket_kode: paketRow?.paket_kode ?? null,
            paket_judul: paketRow?.paket_judul ?? null,
            paket_status: paketStatus,
        },
        aanwijzing: aw
            ? {
                  ada: true,
                  aanwijzing_id: String(aw.aanwijzing_id),
                  nomor: aw.aanwijzing_nomor ?? null,
                  keterangan: aw.aanwijzing_keterangan ?? null,
                  mulai: aw.aanwijzing_mulai ?? null,
                  selesai: aw.aanwijzing_selesai ?? null,
                  metode,
                  lokasi: aw.aanwijzing_lokasi ?? null,
                  link: aw.aanwijzing_link ?? null,
                  map_url: aw.aanwijzing_map_url ?? null,
                  pic: aw.aanwijzing_pic ?? null,
                  pic_wa: aw.aanwijzing_pic_wa ?? null,
                  status: aw.aanwijzing_status ? String(aw.aanwijzing_status) : null,
                  catatan: aw.aanwijzing_catatan ?? null,
              }
            : { ada: false, status: null },
        riwayat,
        bahan,
        kehadiran,
        berkas,
        aksi: {
            can_open: paketAktif && tahapStatus === 'pending' && openBlockers.length === 0,
            // Tutup tahap: jadwal ada dan sesi sudah selesai.
            can_close: paketAktif && tahapStatus === 'ongoing' && !!aw?.aanwijzing_mulai && isSesiSelesai(aw),
            // Pembatalan hanya sebelum aanwijzing dimulai (sesi belum dibuka, status belum berlangsung).
            can_batal: paketAktif && !!aw?.aanwijzing_id && !isAanwijzingDimulai(aw),
            // Ubah setup & batal hanya sebelum sesi berlangsung; berita acara hanya setelah sesi selesai.
            can_ubah: paketAktif && !!aw?.aanwijzing_id && !isAanwijzingDimulai(aw),
            can_buat_ba: paketAktif && !!aw?.aanwijzing_id && isSesiSelesai(aw),
            can_tandai_selesai: paketAktif && !!aw?.aanwijzing_id && canTandaiSelesai(aw),
            can_buat_baru: paketAktif && !aw && !tahapDitutup,
            can_buka_process: paketAktif && metode === 'hybrid' && !!aw?.aanwijzing_id,
            open_blockers: openBlockers,
            close_blockers: closeBlockers,
            close_saran: closeSaran,
            paket_aktif: paketAktif,
        },
    };
}

/** Handler tahap Aanwijzing untuk registry kertas kerja: jadwal diatur dan sesi selesai sebelum tutup. */
export const aanwijzingStage: StageHandler = {
    kode: 'aanwijzing',
    async validateClose(knex, tenantId, _paketId, tahapId) {
        const aw = await safe(
            () =>
                knex('aanwijzing')
                    .where({ paket_tahap_id: tahapId, tenant_id: tenantId })
                    .whereNot('aanwijzing_status', 'dibatalkan')
                    .orderBy('created_at', 'desc')
                    .first(
                        'aanwijzing_mulai',
                        'aanwijzing_selesai',
                        'aanwijzing_metode',
                        'aanwijzing_status',
                        'aanwijzing_sesi_dibuka_pada',
                        'aanwijzing_sesi_ditutup_pada',
                    ) as Promise<Record<string, unknown> | undefined>,
            undefined,
        );
        if (!aw || !aw.aanwijzing_mulai) {
            throw errValidate('Jadwal aanwijzing belum diatur. Lengkapi lewat Setup Aanwijzing.');
        }
        // Sesi harus sudah selesai sebelum tahap boleh ditutup.
        if (!isSesiSelesai(aw)) throw errValidate(AANWIJZING_MSG.TUTUP_SESI_BELUM_SELESAI);
    },
};
