import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../../_shared/eprocAudit.js';
import { MD_TABLE } from '../../_shared/eprocMdHelpers.js';
import {
    defaultKerahasiaanDariMetode,
    defaultSkemaDariMetode,
    parseKerahasiaan,
    type BiddingKerahasiaan,
} from '../../_shared/eprocPenawaranHelpers.js';
import { type EprocCtx } from '../../_shared/eprocTenant.js';
import { errValidate } from '../../_shared/fwUserFacingErrors.js';
import { item } from './checklist.js';
import { kpiCard, pesertaPaket, pill, PAKET_AKTIF, PROCESS_MSG, UUID_RE, collectOpenBlockers, fetchTahap, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Skema pengiriman: 1 amplop (satu_file) atau 2 amplop (dua_file). */
export type BiddingSkema = 'satu_file' | 'dua_file';
/** Status subproses pembukaan penawaran. */
export type BiddingPembukaan = 'belum' | 'teknis' | 'selesai';
export type { BiddingKerahasiaan };

/** Masukan murni aturan tahap Bidding. */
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
        dikirim_pada?: unknown;
        harga?: number | null;
        revisi?: number;
    }[];
    /** Satu file (teknis+harga) atau dua file (harga dikunci sampai evaluasi teknis). */
    skema?: BiddingSkema;
    /** Subproses pembukaan — bukan tahap timeline terpisah. */
    pembukaan?: BiddingPembukaan;
    /** Tersegel sampai pembukaan, atau terbuka (live) selama Bidding. */
    kerahasiaan?: BiddingKerahasiaan;
};

/** Pesan pengguna tahap Bidding di kertas kerja. */
const BD_MSG = {
    SKEMA: 'Pilih skema dokumen: 1 amplop atau 2 amplop.',
    KERAHASIAAN: 'Pilih kerahasiaan: tersegel atau terbuka.',
    JADWAL: 'Tanggal mulai dan batas akhir pemasukan wajib diisi.',
    JADWAL_URUT: 'Batas akhir pemasukan harus setelah waktu mulai.',
    SUDAH_DIBUKA: 'Pengaturan skema tidak dapat diubah setelah penawaran dibuka.',
    BELUM_MASUK: 'Belum ada penawaran yang dapat dibuka.',
    SUDAH_FINAL: 'Pembukaan penawaran sudah difinalisasi.',
    MODE_TERBUKA: 'Mode terbuka tidak memakai finalisasi pembukaan — isi sudah terlihat sejak pengiriman.',
} as const;

export { parseKerahasiaan, defaultKerahasiaanDariMetode, defaultSkemaDariMetode };

/** Label status pemeriksaan. */
const PEMERIKSAAN_LABEL: Record<string, string> = {
    menunggu: 'Menunggu',
    lengkap: 'Lengkap',
    tidak_lengkap: 'Tidak lengkap',
    revisi: 'Perlu revisi',
};

/** Normalisasi skema dari payload/DB. */
export function parseSkema(raw: unknown): BiddingSkema {
    return String(raw ?? '').trim() === 'dua_file' ? 'dua_file' : 'satu_file';
}

/** Normalisasi status pembukaan. */
export function parsePembukaan(raw: unknown): BiddingPembukaan {
    const v = String(raw ?? '').trim();
    if (v === 'teknis' || v === 'selesai') return v;
    return 'belum';
}

/** Persen partisipasi (sudah kirim / total peserta). */
export function partisipasiPersen(peserta: { sudah_kirim: boolean }[]): number {
    if (!peserta.length) return 0;
    return Math.round((100 * peserta.filter((p) => p.sudah_kirim).length) / peserta.length);
}

/** Mode terbuka: tidak perlu ritual pembukaan. */
export function isKerahasiaanTerbuka(i: PenawaranInput): boolean {
    return parseKerahasiaan(i.kerahasiaan) === 'terbuka';
}

/** Sampul dianggap terbuka: mode live, unseal, atau subproses pembukaan (dua file = teknis cukup). */
export function isSampulTerbuka(i: PenawaranInput): boolean {
    if (isKerahasiaanTerbuka(i)) return true;
    const masuk = i.peserta.filter((p) => p.sudah_kirim);
    if (!masuk.length) return false;
    const pembukaan = parsePembukaan(i.pembukaan);
    if (pembukaan === 'selesai') return true;
    if (parseSkema(i.skema) === 'dua_file' && pembukaan === 'teknis') return true;
    return masuk.every((p) => !p.tersegel);
}

/** Checklist tutup tahap Bidding. */
export function penawaranChecklist(i: PenawaranInput): ChecklistItem[] {
    const masuk = i.peserta.filter((p) => p.sudah_kirim);
    const tersegel = masuk.filter((p) => p.tersegel).length;
    const belumPeriksa = masuk.filter((p) => !['lengkap', 'tidak_lengkap'].includes(p.pemeriksaan));
    const lengkap = masuk.filter((p) => p.pemeriksaan === 'lengkap').length;
    const berjalan = i.ronde.filter((r) => r.status === 'ongoing').length;
    const live = isKerahasiaanTerbuka(i);
    const sampulOk = isSampulTerbuka(i);
    const items: ChecklistItem[] = [
        item('masuk', 'Ada penawaran yang masuk', masuk.length > 0, { hint: 'Belum ada penyedia yang mengirim penawaran.' }),
        item('ronde', 'Tidak ada ronde penawaran yang masih berjalan', berjalan === 0, {
            hint: 'Tutup ronde penawaran yang masih berjalan terlebih dahulu.',
        }),
    ];
    if (!live) {
        items.push(
            item('sampul', 'Pembukaan penawaran sudah dilakukan', sampulOk, {
                hint: sampulOk
                    ? ''
                    : tersegel
                      ? `${tersegel} penawaran masih tersegel — finalisasi pembukaan di tahap Bidding.`
                      : 'Belum ada penawaran untuk dibuka.',
            }),
        );
    }
    items.push(
        item('diperiksa', 'Semua penawaran sudah diperiksa', masuk.length > 0 && belumPeriksa.length === 0, {
            hint: `${belumPeriksa.length} penawaran belum diputuskan (lengkap / tidak lengkap).`,
        }),
        item('lengkap', 'Ada penawaran yang dinyatakan lengkap', lengkap > 0, {
            required: false,
            hint: 'Belum ada penawaran lengkap — tahap evaluasi berikutnya tidak punya peserta.',
        }),
    );
    return items;
}

/** Ringkasan + checklist dari masukan murni. */
export function evaluatePenawaran(i: PenawaranInput): StageEvaluation {
    const masuk = i.peserta.filter((p) => p.sudah_kirim);
    const lengkap = masuk.filter((p) => p.pemeriksaan === 'lengkap').length;
    const tersegel = masuk.filter((p) => p.tersegel).length;
    const diperiksa = masuk.filter((p) => ['lengkap', 'tidak_lengkap'].includes(p.pemeriksaan)).length;
    const sampulOk = isSampulTerbuka(i);
    return {
        data: {
            kpi: [
                kpiCard('Penawaran masuk', `${masuk.length}/${i.peserta.length}`, 'Dari penyedia terdaftar'),
                kpiCard('Pembukaan', sampulOk ? (parseSkema(i.skema) === 'dua_file' && parsePembukaan(i.pembukaan) === 'teknis' ? 'Teknis' : 'Dibuka') : 'Belum', sampulOk ? '' : 'Tersegel', sampulOk ? 'success' : 'warn'),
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

/** Apakah tabel pengaturan Bidding (skrip 263) sudah ada. */
async function hasPengaturan(knex: Knex): Promise<boolean> {
    return knex.schema.hasTable('bidding_pengaturan');
}

/** Baris pengaturan satu tahap (kosong bila tabel/baris belum ada). */
async function loadPengaturan(knex: Knex, tenantId: string, tahapId: string): Promise<Record<string, unknown> | undefined> {
    if (!(await hasPengaturan(knex))) return undefined;
    return (await knex('bidding_pengaturan').where({ paket_tahap_id: tahapId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
}

/** Sisip atau perbarui pengaturan tahap. */
async function upsertPengaturan(knex: Knex, tenantId: string, tahapId: string, userId: string, patch: Record<string, unknown>): Promise<void> {
    if (!(await hasPengaturan(knex))) return;
    const now = knex.fn.now();
    const ada = await knex('bidding_pengaturan').where({ paket_tahap_id: tahapId }).first('bidding_pengaturan_id');
    if (ada) {
        await knex('bidding_pengaturan').where({ paket_tahap_id: tahapId }).update({ ...patch, updated_by: userId, updated_at: now });
        return;
    }
    await knex('bidding_pengaturan').insert({
        bidding_pengaturan_id: randomUUID(),
        tenant_id: tenantId,
        paket_tahap_id: tahapId,
        bidding_pengaturan_skema: 'satu_file',
        bidding_pengaturan_kerahasiaan: 'tersegel',
        bidding_pengaturan_pembukaan_status: 'belum',
        created_by: userId,
        updated_by: userId,
        created_at: now,
        updated_at: now,
        ...patch,
    });
}

/** Apakah kolom kerahasiaan (skrip 264) sudah ada. */
async function hasKerahasiaanCol(knex: Knex): Promise<boolean> {
    return knex.schema.hasColumn('bidding_pengaturan', 'bidding_pengaturan_kerahasiaan');
}

/** Baca kerahasiaan dari baris pengaturan atau default metode. */
function kerahasiaanDari(cfg: Record<string, unknown> | undefined, metodeKode: unknown): BiddingKerahasiaan {
    if (cfg && Object.prototype.hasOwnProperty.call(cfg, 'bidding_pengaturan_kerahasiaan')) {
        return parseKerahasiaan(cfg.bidding_pengaturan_kerahasiaan);
    }
    return defaultKerahasiaanDariMetode(metodeKode);
}

/** Baca skema amplop dari baris pengaturan atau default metode. */
function skemaDari(cfg: Record<string, unknown> | undefined, metodeKode: unknown): BiddingSkema {
    if (cfg && cfg.bidding_pengaturan_skema != null && String(cfg.bidding_pengaturan_skema).trim() !== '') {
        return parseSkema(cfg.bidding_pengaturan_skema);
    }
    return defaultSkemaDariMetode(metodeKode);
}

/** Parse tanggal dari payload / DatePicker. */
function parseWhen(raw: unknown, requiredMsg?: string): Date | null {
    if (raw == null || String(raw).trim() === '') {
        if (requiredMsg) throw errValidate(requiredMsg);
        return null;
    }
    const d = raw instanceof Date ? raw : new Date(String(raw));
    if (Number.isNaN(d.getTime())) throw errValidate(requiredMsg || PROCESS_MSG.AKTUAL_INVALID);
    return d;
}

/** Nama tampilan pengguna (petugas pembukaan). */
async function namaUser(knex: Knex, userId: string | null | undefined): Promise<string | null> {
    if (!userId) return null;
    const row = (await knex('fw_users').where({ user_id: userId }).first('nama', 'username')) as { nama?: string; username?: string } | undefined;
    const n = String(row?.nama || row?.username || '').trim();
    return n || userId;
}

/** Buat ronde standar bila tahap belum punya, agar penyedia dapat mengirim. */
export async function ensureRondeBidding(
    c: StageContext,
    extra: { skema?: BiddingSkema; kerahasiaan?: BiddingKerahasiaan; mulai?: Date | null; selesai?: Date | null } = {},
): Promise<string | null> {
    const { knex } = c;
    if (!(await knex.schema.hasTable('bidding_ronde'))) return null;
    const ada = (await knex('bidding_ronde').where({ paket_tahap_id: c.tahapId }).first('bidding_ronde_id')) as { bidding_ronde_id?: string } | undefined;
    if (ada?.bidding_ronde_id) return String(ada.bidding_ronde_id);
    const tipe = (await knex(MD_TABLE.biddingTipeRonde).where({ bidding_tipe_ronde_kode: 'harga' }).first('bidding_tipe_ronde_id')) as { bidding_tipe_ronde_id?: string } | undefined;
    if (!tipe?.bidding_tipe_ronde_id) return null;
    const tahap = c.tahap;
    const rondeId = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        bidding_ronde_id: rondeId,
        tenant_id: c.tenantId,
        paket_tahap_id: c.tahapId,
        bidding_ronde_urutan: 1,
        bidding_ronde_label: 'Bidding',
        bidding_tipe_ronde_id: tipe.bidding_tipe_ronde_id,
        bidding_ronde_wajib_dokumen: true,
        bidding_ronde_wajib_harga: true,
        bidding_ronde_ceiling_otomatis: false,
        bidding_ronde_wajib_perbaikan_harga: false,
        bidding_ronde_mulai: extra.mulai ?? tahap.paket_tahap_mulai ?? null,
        bidding_ronde_selesai: extra.selesai ?? tahap.paket_tahap_selesai ?? null,
        bidding_ronde_status: String(tahap.paket_tahap_status) === 'ongoing' ? 'ongoing' : 'draft',
        created_by: c.userId,
        updated_by: c.userId,
        created_at: now,
        updated_at: now,
    };
    await knex('bidding_ronde').insert(row);
    const kerahasiaan = extra.kerahasiaan ?? defaultKerahasiaanDariMetode(c.metodeKode);
    const skema = extra.skema ?? defaultSkemaDariMetode(c.metodeKode);
    const patch: Record<string, unknown> = {
        bidding_pengaturan_skema: parseSkema(skema),
    };
    if (await hasKerahasiaanCol(knex)) {
        patch.bidding_pengaturan_kerahasiaan = kerahasiaan;
    }
    await upsertPengaturan(knex, c.tenantId, c.tahapId, c.userId, patch);
    if (await knex.schema.hasTable('bidding_ronde_peserta')) {
        const rows = (await knex.raw(
            `SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
             UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?`,
            [c.paketId, c.tenantId, c.paketId, c.tenantId],
        )) as { rows?: { vendor_id: string }[] };
        const peserta = (rows.rows ?? []).map((r) => ({
            bidding_ronde_peserta_id: randomUUID(),
            tenant_id: c.tenantId,
            bidding_ronde_id: rondeId,
            vendor_id: r.vendor_id,
            bidding_ronde_peserta_status: 'included',
            created_by: c.userId,
            updated_by: c.userId,
        }));
        if (peserta.length) {
            await knex('bidding_ronde_peserta').insert(peserta).onConflict(['bidding_ronde_id', 'vendor_id']).ignore();
        }
    }
    return rondeId;
}

/** Muat masukan Penawaran dari database. */
export async function loadPenawaranInput(c: StageContext): Promise<PenawaranInput> {
    const { knex, tenantId, paketId, tahapId } = c;
    const cfg = await loadPengaturan(knex, tenantId, tahapId);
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
                            l.bidding_submission_dikirim_pada AS dikirim_pada,
                            l.bidding_submission_harga AS harga,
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
    const extraIds = subRows.map((r) => String(r.vendor_id)).filter((id) => !daftar.some((d) => d.vendor_id === id));
    if (extraIds.length) {
        const names = await knex('vendor').whereIn('vendor_id', extraIds).select('vendor_id', 'vendor_nama');
        for (const n of names) daftar.push({ vendor_id: String(n.vendor_id), vendor_nama: String(n.vendor_nama ?? '') });
    }
    return {
        ronde: rondeRows.map((r) => ({ status: String(r.status ?? ''), tersegel: Number(r.tersegel ?? 0) })),
        skema: skemaDari(cfg, c.metodeKode),
        pembukaan: parsePembukaan(cfg?.bidding_pengaturan_pembukaan_status),
        kerahasiaan: kerahasiaanDari(cfg, c.metodeKode),
        peserta: daftar.map((d) => {
            const r = byVendor.get(d.vendor_id);
            const hargaRaw = r?.harga;
            return {
                vendor_id: d.vendor_id,
                nama: d.vendor_nama,
                sudah_kirim: !!r,
                tersegel: r ? r.disegel !== false : false,
                pemeriksaan: String(r?.pemeriksaan ?? 'menunggu'),
                dokumen_total: Number(r?.dokumen_total ?? 0),
                dokumen_ok: Number(r?.dokumen_ok ?? 0),
                dikirim_pada: r?.dikirim_pada ?? null,
                harga: hargaRaw == null || hargaRaw === '' ? null : Number(hargaRaw),
                revisi: r ? 1 : 0,
            };
        }),
    };
}

/** Ringkasan operasional panel Bidding (pengaturan, register, partisipasi). */
export async function penawaranRingkas(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!paketId || !UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);
    if (!tahapId || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, 'bidding');
    void kode;
    const tahapStatus = String(tahap.paket_tahap_status ?? 'pending');
    const paketAktif = PAKET_AKTIF.has(String(paket.paket_status ?? ''));
    const openBlockers = tahapStatus === 'pending' ? await collectOpenBlockers(knex, paketId, tahapId, Number(tahap.paket_tahap_urutan ?? 0)) : [];

    const metode = (await knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where({ 'p.paket_id': paketId, 'p.tenant_id': tenantId })
        .first('m.metode_nama', 'm.metode_kode')) as { metode_nama?: string; metode_kode?: string } | undefined;

    const cfg = await loadPengaturan(knex, tenantId, tahapId);
    const ronde = (await safe(
        () =>
            knex('bidding_ronde')
                .where({ paket_tahap_id: tahapId, tenant_id: tenantId })
                .orderBy('bidding_ronde_urutan', 'asc')
                .first('bidding_ronde_id', 'bidding_ronde_status', 'bidding_ronde_mulai', 'bidding_ronde_selesai') as Promise<
                Record<string, unknown> | undefined
            >,
        undefined,
    )) as Record<string, unknown> | undefined;

    const c: StageContext = {
        knex,
        tenantId,
        paketId,
        tahapId,
        tahapKode: 'bidding',
        paket,
        tahap,
        metodeKode: String(metode?.metode_kode ?? ''),
        userId: ctx.userId,
    };
    const input = await loadPenawaranInput(c);
    const ev = evaluatePenawaran(input);
    const masuk = input.peserta.filter((p) => p.sudah_kirim);
    const skema = skemaDari(cfg, metode?.metode_kode);
    const kerahasiaan = kerahasiaanDari(cfg, metode?.metode_kode);
    const live = kerahasiaan === 'terbuka';
    const pembukaan = live
        ? 'selesai'
        : cfg
          ? parsePembukaan(cfg.bidding_pengaturan_pembukaan_status)
          : isSampulTerbuka(input)
            ? 'selesai'
            : 'belum';
    const petugas = cfg?.bidding_pengaturan_pembukaan_oleh
        ? await namaUser(knex, String(cfg.bidding_pengaturan_pembukaan_oleh))
        : null;
    const hargaTerbuka = live || pembukaan === 'selesai' || (skema === 'satu_file' && isSampulTerbuka({ ...input, kerahasiaan }));

    return {
        tahap: {
            paket_tahap_id: tahapId,
            status: tahapStatus,
            mulai: tahap.paket_tahap_mulai ?? ronde?.bidding_ronde_mulai ?? null,
            selesai: tahap.paket_tahap_selesai ?? ronde?.bidding_ronde_selesai ?? null,
        },
        paket: {
            paket_id: paketId,
            metode_nama: metode?.metode_nama ?? null,
            metode_kode: metode?.metode_kode ?? null,
        },
        pengaturan: {
            skema,
            kerahasiaan,
            skema_default: defaultSkemaDariMetode(metode?.metode_kode),
            kerahasiaan_default: defaultKerahasiaanDariMetode(metode?.metode_kode),
            mulai: ronde?.bidding_ronde_mulai ?? tahap.paket_tahap_mulai ?? null,
            selesai: ronde?.bidding_ronde_selesai ?? tahap.paket_tahap_selesai ?? null,
        },
        pembukaan: {
            status: pembukaan,
            catatan: cfg?.bidding_pengaturan_pembukaan_catatan ?? null,
            petugas,
            pada: cfg?.bidding_pengaturan_pembukaan_pada ?? null,
            jenis_dokumen: skema === 'dua_file' ? '2 Amplop' : '1 Amplop',
            diterima: masuk.length,
        },
        register: masuk.map((p) => ({
            vendor_id: p.vendor_id,
            nama: p.nama,
            dikirim_pada: p.dikirim_pada ?? null,
            status_pembukaan: live || (hargaTerbuka && !p.tersegel) ? 'dibuka' : 'tersegel',
            nilai: live || (hargaTerbuka && !p.tersegel) ? p.harga ?? null : null,
            terkunci: !(live || (hargaTerbuka && !p.tersegel)),
        })),
        partisipasi: {
            persen: partisipasiPersen(input.peserta),
            baris: input.peserta.map((p) => ({
                vendor_id: p.vendor_id,
                nama: p.nama,
                status: p.sudah_kirim ? 'terkirim' : 'belum',
                revisi: p.sudah_kirim ? p.revisi || 1 : 0,
                dikirim_pada: p.dikirim_pada ?? null,
            })),
        },
        checklist: ev.checklist,
        aksi: {
            can_open: paketAktif && tahapStatus === 'pending' && openBlockers.length === 0,
            can_close: paketAktif && tahapStatus === 'ongoing',
            can_simpan: paketAktif && (tahapStatus === 'pending' || tahapStatus === 'ongoing') && (live || pembukaan === 'belum'),
            can_buka_pembukaan: !live && paketAktif && tahapStatus === 'ongoing' && masuk.length > 0 && pembukaan === 'belum',
            can_lihat_modul: tahapStatus !== 'pending' && tahapStatus !== 'skipped',
            open_blockers: openBlockers,
            close_blockers: ev.checklist.filter((x) => x.required !== false && !x.done).map((x) => x.hint || x.label),
            close_saran: ev.checklist.filter((x) => x.required === false && !x.done).map((x) => x.hint || x.label),
            paket_aktif: paketAktif,
        },
    };
}

/** Simpan pengaturan & jadwal Bidding. */
export async function penawaranSimpan(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!UUID_RE.test(paketId) || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap } = await fetchTahap(knex, tenantId, paketId, tahapId, 'bidding');
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);
    const tahapStatus = String(tahap.paket_tahap_status ?? 'pending');
    if (tahapStatus !== 'pending' && tahapStatus !== 'ongoing') throw errValidate(PROCESS_MSG.TAHAP_STATUS_CLOSE);

    const metodeRow = (await knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where({ 'p.paket_id': paketId, 'p.tenant_id': tenantId })
        .first('m.metode_kode')) as { metode_kode?: string } | undefined;
    const metodeKode = String(metodeRow?.metode_kode ?? '');
    let skema = defaultSkemaDariMetode(metodeKode);
    if (params.skema != null && String(params.skema).trim() !== '') {
        const rawSkema = String(params.skema).trim();
        if (!['satu_file', 'dua_file'].includes(rawSkema)) throw errValidate(BD_MSG.SKEMA);
        skema = parseSkema(rawSkema);
    }
    let kerahasiaan = defaultKerahasiaanDariMetode(metodeKode);
    if (params.kerahasiaan != null && String(params.kerahasiaan).trim() !== '') {
        const raw = String(params.kerahasiaan).trim();
        if (raw !== 'tersegel' && raw !== 'terbuka') throw errValidate(BD_MSG.KERAHASIAAN);
        kerahasiaan = parseKerahasiaan(raw);
    }
    const mulai = parseWhen(params.mulai, BD_MSG.JADWAL);
    const selesai = parseWhen(params.selesai, BD_MSG.JADWAL);
    if (!mulai || !selesai) throw errValidate(BD_MSG.JADWAL);
    if (selesai.getTime() <= mulai.getTime()) throw errValidate(BD_MSG.JADWAL_URUT);

    const cfg = await loadPengaturan(knex, tenantId, tahapId);
    const cfgLive = kerahasiaanDari(cfg, metodeKode) === 'terbuka' || kerahasiaan === 'terbuka';
    if (cfg && !cfgLive && parsePembukaan(cfg.bidding_pengaturan_pembukaan_status) !== 'belum') {
        throw errValidate(BD_MSG.SUDAH_DIBUKA);
    }
    const existing = (await knex('bidding_ronde').where({ paket_tahap_id: tahapId, tenant_id: tenantId }).first('bidding_ronde_id')) as Record<string, unknown> | undefined;

    const c: StageContext = {
        knex,
        tenantId,
        paketId,
        tahapId,
        tahapKode: 'bidding',
        paket,
        tahap,
        metodeKode,
        userId: ctx.userId,
    };
    const rondeId = existing?.bidding_ronde_id
        ? String(existing.bidding_ronde_id)
        : await ensureRondeBidding(c, { skema, kerahasiaan, mulai, selesai });
    const now = knex.fn.now();
    if (rondeId) {
        await knex('bidding_ronde').where({ bidding_ronde_id: rondeId }).update({
            bidding_ronde_mulai: mulai,
            bidding_ronde_selesai: selesai,
            updated_by: ctx.userId,
            updated_at: now,
        });
    }
    const patch: Record<string, unknown> = {
        bidding_pengaturan_skema: skema,
    };
    if (await hasKerahasiaanCol(knex)) {
        patch.bidding_pengaturan_kerahasiaan = kerahasiaan;
    }
    await upsertPengaturan(knex, tenantId, tahapId, ctx.userId, patch);
    await knex('paket_tahap').where({ paket_tahap_id: tahapId }).update({
        paket_tahap_mulai: mulai,
        paket_tahap_selesai: selesai,
        updated_by: ctx.userId,
        updated_at: now,
    });
    if (await knex.schema.hasTable('audit_log')) {
        await writeAudit(knex, {
            tenantId,
            userId: ctx.userId,
            entity: 'paket_tahap',
            id: tahapId,
            action: 'ubah',
            after: { skema, kerahasiaan, mulai: mulai.toISOString(), selesai: selesai.toISOString() },
        });
    }
    return { result: { ok: true }, message: 'Pengaturan Bidding disimpan.' };
}

/** Finalisasi pembukaan (subproses): satu file membuka harga; dua file hanya teknis. */
export async function penawaranBuka(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!UUID_RE.test(paketId) || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap } = await fetchTahap(knex, tenantId, paketId, tahapId, 'bidding');
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);
    if (String(tahap.paket_tahap_status) !== 'ongoing') throw errValidate(PROCESS_MSG.TAHAP_STATUS_CLOSE);

    const cfg = await loadPengaturan(knex, tenantId, tahapId);
    const metodeRow = (await knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where({ 'p.paket_id': paketId, 'p.tenant_id': tenantId })
        .first('m.metode_kode')) as { metode_kode?: string } | undefined;
    if (kerahasiaanDari(cfg, metodeRow?.metode_kode) === 'terbuka') {
        throw errValidate(BD_MSG.MODE_TERBUKA);
    }
    const ronde = (await knex('bidding_ronde').where({ paket_tahap_id: tahapId, tenant_id: tenantId }).first('bidding_ronde_id')) as Record<string, unknown> | undefined;
    if (!ronde?.bidding_ronde_id) throw errValidate(BD_MSG.BELUM_MASUK);

    const skema = parseSkema(cfg?.bidding_pengaturan_skema);
    const current = parsePembukaan(cfg?.bidding_pengaturan_pembukaan_status);
    if (current === 'selesai' || (skema === 'dua_file' && current === 'teknis')) throw errValidate(BD_MSG.SUDAH_FINAL);

    const nSub = Number((await knex('bidding_submission').where({ bidding_ronde_id: ronde.bidding_ronde_id, tenant_id: tenantId }).count('* as n').first())?.n ?? 0);
    if (nSub < 1) throw errValidate(BD_MSG.BELUM_MASUK);

    const catatan = params.catatan == null ? null : String(params.catatan).trim() || null;
    const next: BiddingPembukaan = skema === 'dua_file' ? 'teknis' : 'selesai';
    const now = knex.fn.now();

    // Satu file: buka sampul harga. Dua file: harga tetap tersegel sampai evaluasi teknis.
    if (skema === 'satu_file') {
        await knex('bidding_submission')
            .where({ bidding_ronde_id: ronde.bidding_ronde_id, tenant_id: tenantId, bidding_submission_disegel: true })
            .update({ bidding_submission_disegel: false, updated_by: ctx.userId, updated_at: now, approved_by: ctx.userId });
    }
    await upsertPengaturan(knex, tenantId, tahapId, ctx.userId, {
        bidding_pengaturan_pembukaan_status: next,
        bidding_pengaturan_pembukaan_catatan: catatan,
        bidding_pengaturan_pembukaan_oleh: ctx.userId,
        bidding_pengaturan_pembukaan_pada: now,
    });
    if (await knex.schema.hasTable('audit_log')) {
        await writeAudit(knex, {
            tenantId,
            userId: ctx.userId,
            entity: 'bidding_ronde',
            id: String(ronde.bidding_ronde_id),
            action: 'buka',
            after: { pembukaan: next, skema, catatan },
        });
    }
    return {
        result: { ok: true, pembukaan: next },
        message: next === 'teknis' ? 'Pembukaan dokumen teknis dicatat. Harga tetap terkunci.' : 'Pembukaan penawaran difinalisasi.',
    };
}

/** Handler tahap Bidding pada registry kertas kerja. */
export const penawaranStage: StageHandler = {
    kode: 'bidding',
    evaluate: async (c) => evaluatePenawaran(await loadPenawaranInput(c)),
    afterOpen: async (c) => {
        await ensureRondeBidding(c);
    },
    afterClose: async (c) => {
        if (!(await c.knex.schema.hasTable('bidding_ronde'))) return;
        await c.knex('bidding_ronde')
            .where({ paket_tahap_id: c.tahapId, bidding_ronde_status: 'ongoing' })
            .update({ bidding_ronde_status: 'closed', updated_by: c.userId, updated_at: c.knex.fn.now() });
    },
};
