import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    isKualifikasiKode,
    kualifikasiJudul,
    pilihKualifikasiUntukSisip,
    type KualifikasiKode,
    PENAWARAN_HARGA_KODE,
} from '../_shared/eprocKualifikasiHelpers.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    PAKET_AKTIF,
    PROCESS_MSG,
    UUID_RE,
    collectOpenBlockers,
    fetchTahap,
    loadStageContext,
    numOrNull,
    safe,
    textOrNull,
} from './stage-common.js';
import { blockersOf, saranOf } from './stages/checklist.js';
import { getStageHandler } from './stages/registry.js';
import { hapusDataTahap } from './stages/reset.js';

export { PROCESS_MSG };

/** Baris tahap kertas kerja (siap pakai UI). */
export type ProcessTahap = {
    paket_tahap_id: string;
    tahap_id: string | null;
    tahap_kode: string | null;
    tahap_nama: string;
    urutan: number;
    status: 'pending' | 'ongoing' | 'closed' | 'skipped';
    wajib: boolean;
    /** Jadwal rencana. */
    mulai: unknown;
    selesai: unknown;
    /** Tanggal aktual buka/tutup (boleh beda dari jadwal). */
    dibuka_pada: unknown;
    ditutup_pada: unknown;
    keterangan: string | null;
    /** Hambatan buka (hanya tahap menunggu): tahap sebelumnya belum selesai / ada tahap lain berjalan. */
    open_blockers: string[];
};

/**
 * Parse tanggal aktual dari payload (ISO / timestamp). Wajib diisi.
 * @param requiredMsg Pesan bila kosong.
 */
function parseAktualWajib(raw: unknown, requiredMsg: string): Date {
    if (raw == null || String(raw).trim() === '') throw errValidate(requiredMsg);
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) throw errValidate(PROCESS_MSG.AKTUAL_INVALID);
    return d;
}

/** Status tahap yang dikenali; nilai lain dianggap `pending`. */
const TAHAP_STATUS = new Set(['pending', 'ongoing', 'closed', 'skipped']);

/** Daftar baca-saja untuk pintu masuk modul (kertas kerja dibuka lewat paket tertentu). */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Hambatan buka tahap (sama dengan `collectOpenBlockers`, dihitung dari daftar tahap yang sudah dimuat). */
function openBlockersInMemory(all: ProcessTahap[], target: ProcessTahap): string[] {
    const blockers: string[] = [];
    const prev = all.filter((t) => t.urutan < target.urutan && t.status !== 'closed' && t.status !== 'skipped');
    if (prev.length) blockers.push(`${PROCESS_MSG.TAHAP_PREV_BELUM} (${prev.map((t) => t.tahap_nama).join(', ')})`);
    const ongoing = all.filter((t) => t.status === 'ongoing' && t.paket_tahap_id !== target.paket_tahap_id);
    if (ongoing.length) blockers.push(`${PROCESS_MSG.TAHAP_ADA_ONGOING} (${ongoing.map((t) => t.tahap_nama).join(', ')})`);
    return blockers;
}

/**
 * Muat kertas kerja satu paket: header paket + tahapan berurutan + tahap aktif default.
 * Tahap aktif = yang sedang berjalan; bila tidak ada, tahap pertama yang menunggu; bila semua selesai, tahap terakhir.
 */
export async function prosesGet(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_NOT_FOUND);

    // Header paket (tenant diperiksa agar tidak lintas organisasi).
    const paket = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first(
            'paket_id', 'paket_kode', 'paket_judul', 'paket_status', 'paket_hps', 'metode_id', 'paket_pagu', 'paket_tkdn',
            'paket_deskripsi', 'paket_catatan', 'organisasi_id', 'jenis_pengadaan_id', 'kategori', 'jenis_kontrak', 'lokasi',
            'sumber_anggaran', 'kode_anggaran', 'tahun_anggaran', 'klasifikasi_usaha', 'aanwijzing_batas', 'paket_tender_ke',
        )) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(PROCESS_MSG.PAKET_NOT_FOUND);

    // Nama metode pengadaan (opsional).
    const metode = paket.metode_id
        ? ((await knex(MD_TABLE.metode)
              .where({ metode_id: paket.metode_id })
              .first('metode_nama', 'metode_kode')) as Record<string, unknown> | undefined)
        : undefined;

    // Tahapan paket berurutan + nama dari master tahap.
    const rows = (await knex('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_id', paketId)
        .orderBy('t.paket_tahap_urutan', 'asc')
        .select('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown>[];

    const tahap: ProcessTahap[] = rows.map((t, i) => {
        const st = String(t.paket_tahap_status ?? 'pending');
        return {
            paket_tahap_id: String(t.paket_tahap_id),
            tahap_id: t.tahap_id ? String(t.tahap_id) : null,
            tahap_kode: t.tahap_kode ? String(t.tahap_kode) : null,
            tahap_nama: String(t.tahap_nama ?? `Tahap ${i + 1}`),
            urutan: Number(t.paket_tahap_urutan ?? i + 1),
            status: (TAHAP_STATUS.has(st) ? st : 'pending') as ProcessTahap['status'],
            wajib: t.paket_tahap_wajib === true,
            mulai: t.paket_tahap_mulai ?? null,
            selesai: t.paket_tahap_selesai ?? null,
            dibuka_pada: t.paket_tahap_dibuka_pada ?? null,
            ditutup_pada: t.paket_tahap_ditutup_pada ?? null,
            keterangan: t.paket_tahap_keterangan ? String(t.paket_tahap_keterangan) : null,
            open_blockers: [],
        };
    });

    // Hambatan buka dihitung di memori dari urutan tahap (tanpa query tambahan per tahap).
    for (const t of tahap) {
        if (t.status === 'pending') t.open_blockers = openBlockersInMemory(tahap, t);
    }

    // Tahap aktif default untuk tab timeline.
    const aktif =
        tahap.find((t) => t.status === 'ongoing') ??
        tahap.find((t) => t.status === 'pending') ??
        tahap[tahap.length - 1] ??
        null;

    // Ringkasan untuk PIC pengadaan (dialog "Ringkasan Pengadaan").
    const ringkasan = await loadRingkasan(knex, tenantId, paketId, paket, tahap);

    return {
        ringkasan,
        paket: {
            paket_id: String(paket.paket_id),
            paket_kode: paket.paket_kode ?? null,
            paket_judul: paket.paket_judul ?? null,
            paket_status: paket.paket_status ?? null,
            paket_hps: paket.paket_hps ?? null,
            metode_nama: metode?.metode_nama ?? null,
            metode_kode: metode?.metode_kode ? String(metode.metode_kode) : null,
            metode_id: paket.metode_id ? String(paket.metode_id) : null,
            /** Paket boleh mengubah status tahap (diumumkan / berjalan / evaluasi). */
            paket_aktif: PAKET_AKTIF.has(String(paket.paket_status ?? '')),
        },
        tahap,
        tahap_aktif_id: aktif?.paket_tahap_id ?? null,
    };
}

/**
 * Ringkasan paket sebagai panduan PIC: identitas, anggaran, lingkup item, penyedia, persyaratan,
 * dokumen, tim, dan posisi tahapan. Hanya informasi penting — detail lengkap ada di Detail Paket.
 */
async function loadRingkasan(
    knex: Knex,
    tenantId: string,
    paketId: string,
    paket: Record<string, unknown>,
    tahap: ProcessTahap[],
) {
    // Nama referensi (jenis pengadaan, unit organisasi).
    const jenis = paket.jenis_pengadaan_id
        ? await safe(
              () =>
                  knex(MD_TABLE.jenisPengadaan)
                      .where({ jenis_pengadaan_id: paket.jenis_pengadaan_id, tenant_id: tenantId })
                      .first('jenis_pengadaan_nama') as Promise<Record<string, unknown> | undefined>,
              undefined,
          )
        : undefined;
    const unit = paket.organisasi_id
        ? await safe(
              () =>
                  knex(STR_TABLE.organisasi)
                      .where({ organisasi_id: paket.organisasi_id, tenant_id: tenantId })
                      .first('organisasi_nama') as Promise<Record<string, unknown> | undefined>,
              undefined,
          )
        : undefined;

    // Item pengadaan (lingkup): jumlah, total kuantitas, dan beberapa baris pertama.
    const itemRows = await safe(
        () =>
            knex('paket_item')
                .where({ paket_id: paketId })
                .orderBy('urutan', 'asc')
                .select('nama', 'qty', 'satuan', 'subtotal') as Promise<Record<string, unknown>[]>,
        [],
    );

    // Persyaratan yang dipilih untuk paket (wajib ditandai).
    const syaratRows = await safe(
        () =>
            knex('paket_persyaratan')
                .where({ paket_id: paketId })
                .orderBy('urutan', 'asc')
                .select('nama', 'wajib', 'dipilih') as Promise<Record<string, unknown>[]>,
        [],
    );
    const syarat = syaratRows.filter((r) => r.dipilih !== false);

    // Dokumen paket per jenis.
    const dokRows = await safe(
        () =>
            knex('paket_dokumen')
                .where({ paket_id: paketId })
                .select('paket_dokumen_label', 'paket_dokumen_jenis') as Promise<Record<string, unknown>[]>,
        [],
    );

    // Tim pengadaan; PIC utama = peran 'pengadaan'.
    const timRows = await safe(
        () =>
            knex('paket_tim as t')
                .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
                .where('t.paket_id', paketId)
                .orderByRaw(`CASE WHEN t.peran = 'pengadaan' THEN 0 ELSE 1 END`)
                .orderBy('u.nama', 'asc')
                .select('t.peran', 'u.nama', 'u.username') as Promise<Record<string, unknown>[]>,
        [],
    );

    // Penyedia: diundang = paket_vendor ∪ tender_undangan; mendaftar = sudah kirim submission (proposal awal).
    const diundangIds = new Set<string>();
    const pv = await safe(
        () => knex('paket_vendor').where({ paket_id: paketId }).select('vendor_id') as Promise<Record<string, unknown>[]>,
        [],
    );
    for (const r of pv) if (r.vendor_id) diundangIds.add(String(r.vendor_id));
    const tu = await safe(async () => {
        if (!(await knex.schema.hasTable('tender_undangan'))) return [] as Record<string, unknown>[];
        return (await knex('tender_undangan').where({ paket_id: paketId }).select('vendor_id')) as Record<string, unknown>[];
    }, [] as Record<string, unknown>[]);
    for (const r of tu) if (r.vendor_id) diundangIds.add(String(r.vendor_id));
    const mendaftarRows = await safe(async () => {
        if (!(await knex.schema.hasTable('bidding_submission')) || !(await knex.schema.hasTable('bidding_ronde'))) {
            return [] as Record<string, unknown>[];
        }
        return (await knex('bidding_submission as s')
            .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
            .where('pt.paket_id', paketId)
            .whereNotNull('s.bidding_submission_dikirim_pada')
            .distinct('s.vendor_id')) as Record<string, unknown>[];
    }, [] as Record<string, unknown>[]);

    // Posisi tahapan: aktif (berjalan, atau berikutnya yang menunggu) dan sesudahnya.
    const idxAktif = (() => {
        const run = tahap.findIndex((t) => t.status === 'ongoing');
        return run >= 0 ? run : tahap.findIndex((t) => t.status === 'pending');
    })();
    const brief = (t: ProcessTahap | undefined) =>
        t ? { tahap_nama: t.tahap_nama, status: t.status, mulai: t.mulai, selesai: t.selesai, urutan: t.urutan } : null;

    return {
        identitas: {
            jenis_pengadaan_nama: jenis?.jenis_pengadaan_nama ?? null,
            jenis_kontrak: textOrNull(paket.jenis_kontrak),
            kategori: textOrNull(paket.kategori),
            unit_nama: unit?.organisasi_nama ?? null,
            tahun_anggaran: numOrNull(paket.tahun_anggaran),
            lokasi: textOrNull(paket.lokasi),
            sumber_anggaran: textOrNull(paket.sumber_anggaran),
            kode_anggaran: textOrNull(paket.kode_anggaran),
            klasifikasi_usaha: textOrNull(paket.klasifikasi_usaha),
            tender_ke: numOrNull(paket.paket_tender_ke),
            deskripsi: textOrNull(paket.paket_deskripsi),
            catatan: textOrNull(paket.paket_catatan),
        },
        anggaran: {
            pagu: numOrNull(paket.paket_pagu),
            hps: numOrNull(paket.paket_hps),
            tkdn: numOrNull(paket.paket_tkdn),
        },
        lingkup: {
            jumlah_item: itemRows.length,
            total_qty: itemRows.reduce((a, r) => a + (numOrNull(r.qty) ?? 0), 0),
            item: itemRows.slice(0, 5).map((r) => ({
                nama: textOrNull(r.nama) ?? '—',
                qty: numOrNull(r.qty),
                satuan: textOrNull(r.satuan),
            })),
        },
        penyedia: {
            diundang: diundangIds.size,
            mendaftar: mendaftarRows.length,
        },
        persyaratan: {
            total: syarat.length,
            wajib: syarat.filter((r) => r.wajib === true).length,
            nama_wajib: syarat.filter((r) => r.wajib === true).slice(0, 6).map((r) => String(r.nama ?? '')),
        },
        dokumen: {
            total: dokRows.length,
            jenis: [...new Set(dokRows.map((r) => textOrNull(r.paket_dokumen_label) ?? textOrNull(r.paket_dokumen_jenis)).filter(Boolean))].slice(0, 6),
        },
        tim: timRows.map((r) => ({
            nama: textOrNull(r.nama) ?? textOrNull(r.username) ?? '—',
            peran: textOrNull(r.peran),
            pic_utama: String(r.peran ?? '') === 'pengadaan',
        })),
        jadwal: {
            total_tahap: tahap.length,
            selesai: tahap.filter((t) => t.status === 'closed' || t.status === 'skipped').length,
            aktif: idxAktif >= 0 ? { ...brief(tahap[idxAktif]), no: idxAktif + 1 } : null,
            berikut: idxAktif >= 0 ? brief(tahap[idxAktif + 1]) : null,
            tahap_awal: brief(tahap[0]),
            tahap_akhir: brief(tahap[tahap.length - 1]),
            aanwijzing_batas: paket.aanwijzing_batas ?? null,
        },
    };
}

/** Tolak buka bila urutan sequential belum terpenuhi. */
async function assertBolehBukaTahap(
    knex: Knex,
    paketId: string,
    tahapId: string,
    urutan: number,
): Promise<void> {
    const blockers = await collectOpenBlockers(knex, paketId, tahapId, urutan);
    if (blockers.length) throw errValidate(blockers[0]);
}

/** Buka tahap (pending → ongoing). Wajib tanggal aktual; tahap sebelumnya harus sudah ditutup. */
export async function tahapBuka(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    const expected = String(params.tahap_kode ?? '').trim() || null;
    if (!UUID_RE.test(paketId) || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, expected);
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);
    if (String(tahap.paket_tahap_status) !== 'pending') throw errValidate(PROCESS_MSG.TAHAP_STATUS_OPEN);

    const urutan = Number(tahap.paket_tahap_urutan ?? 0);
    await assertBolehBukaTahap(knex, paketId, tahapId, urutan);

    const dibukaPada = parseAktualWajib(params.dibuka_pada, PROCESS_MSG.AKTUAL_BUKA_REQUIRED);
    const stamp = knex.fn.now();

    await knex('paket_tahap').where({ paket_tahap_id: tahapId }).update({
        paket_tahap_status: 'ongoing',
        // Aktual saja — jangan timpa paket_tahap_mulai (jadwal rencana).
        paket_tahap_dibuka_pada: dibukaPada,
        updated_by: ctx.userId,
        updated_at: stamp,
    });
    const st = String(paket.paket_status);
    if (st === 'published' || st === 'draft') {
        await knex('paket').where({ paket_id: paketId }).update({
            paket_status: 'berjalan',
            updated_by: ctx.userId,
            updated_at: stamp,
        });
    }
    const bukaHandler = getStageHandler(kode);
    if (bukaHandler?.afterOpen) {
        await bukaHandler.afterOpen(await loadStageContext(knex, tenantId, paketId, tahapId, ctx.userId));
    }
    const nama = String(tahap.tahap_nama ?? kode ?? 'tahap');
    return {
        result: {
            ok: true,
            paket_tahap_id: tahapId,
            status: 'ongoing',
            tahap_kode: kode,
            dibuka_pada: dibukaPada.toISOString(),
        },
        message: `Tahap ${nama} dibuka.`,
    };
}

/** Tutup tahap (ongoing → closed) dengan aturan kelengkapan per kode tahap. */
export async function tahapTutup(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    const expected = String(params.tahap_kode ?? '').trim() || null;
    if (!UUID_RE.test(paketId) || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, expected);
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);
    if (String(tahap.paket_tahap_status) !== 'ongoing') throw errValidate(PROCESS_MSG.TAHAP_STATUS_CLOSE);

    // Aturan tutup keras per tahap (registry); tahap tanpa entri hanya memakai aturan lifecycle umum.
    const handler = getStageHandler(kode);
    const stageCtx = handler ? await loadStageContext(knex, tenantId, paketId, tahapId, ctx.userId) : null;
    if (handler?.evaluate && stageCtx) {
        const ev = await handler.evaluate(stageCtx);
        const hard = blockersOf(ev.checklist);
        if (hard.length) throw errValidate(hard[0]);
    } else {
        await handler?.validateClose?.(knex, tenantId, paketId, tahapId);
    }

    const ditutupPada = parseAktualWajib(params.ditutup_pada, PROCESS_MSG.AKTUAL_TUTUP_REQUIRED);
    /** Catatan penutupan opsional (form penyelesaian tahap). */
    const catatanRaw = params.catatan != null ? String(params.catatan).trim() : '';
    const stamp = knex.fn.now();
    const patch: Record<string, unknown> = {
        paket_tahap_status: 'closed',
        // Aktual saja — jangan timpa paket_tahap_selesai (jadwal rencana).
        paket_tahap_ditutup_pada: ditutupPada,
        updated_by: ctx.userId,
        updated_at: stamp,
    };
    if (catatanRaw) patch.paket_tahap_keterangan = catatanRaw.slice(0, 2000);
    await knex('paket_tahap').where({ paket_tahap_id: tahapId }).update(patch);
    if (stageCtx) await handler?.afterClose?.(stageCtx);
    const nama = String(tahap.tahap_nama ?? kode ?? 'tahap');
    return {
        result: {
            ok: true,
            paket_tahap_id: tahapId,
            status: 'closed',
            tahap_kode: kode,
            ditutup_pada: ditutupPada.toISOString(),
        },
        message: `Tahap ${nama} ditutup.`,
    };
}

/**
 * Kembali ke tahap sebelumnya: hapus seluruh data tahap aktif, kembalikan statusnya ke menunggu,
 * lalu buka ulang tahap sebelumnya yang sudah selesai (data tahap sebelumnya dipertahankan).
 * Hanya dari tahap aktif (berjalan, atau menunggu yang pertama); tahap yang dilewati tidak ikut dibuka.
 */
export async function tahapKembali(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    /** Alasan opsional untuk jejak audit. */
    const alasan = String(params.alasan ?? '').trim().slice(0, 2000);
    if (!UUID_RE.test(paketId) || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, null);
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);
    const status = String(tahap.paket_tahap_status);
    if (status !== 'ongoing' && status !== 'pending') throw errValidate(PROCESS_MSG.TAHAP_KEMBALI_STATUS);

    const urutan = Number(tahap.paket_tahap_urutan ?? 0);
    // Tahap aktif: tidak ada tahap lain berjalan dan semua tahap sebelumnya sudah selesai/dilewati (untuk tahap menunggu).
    const blockers = await collectOpenBlockers(knex, paketId, tahapId, urutan);
    if (status === 'pending' && blockers.length) throw errValidate(PROCESS_MSG.TAHAP_KEMBALI_BUKAN_AKTIF);
    if (status === 'ongoing' && (await knex('paket_tahap').where({ paket_id: paketId, paket_tahap_status: 'ongoing' }).whereNot('paket_tahap_id', tahapId).first('paket_tahap_id'))) {
        throw errValidate(PROCESS_MSG.TAHAP_KEMBALI_BUKAN_AKTIF);
    }
    // Tahap setelahnya harus belum disentuh (urutan wajib berjalan maju).
    const lanjut = await knex('paket_tahap')
        .where({ paket_id: paketId })
        .where('paket_tahap_urutan', '>', urutan)
        .whereIn('paket_tahap_status', ['ongoing', 'closed'])
        .first('paket_tahap_id');
    if (lanjut) throw errValidate(PROCESS_MSG.TAHAP_KEMBALI_LANJUT);

    // Tahap sebelumnya = tahap selesai terdekat sebelum tahap aktif (tahap dilewati tidak dibuka ulang).
    const prev = (await knex('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_id', paketId)
        .where('t.paket_tahap_urutan', '<', urutan)
        .where('t.paket_tahap_status', 'closed')
        .orderBy('t.paket_tahap_urutan', 'desc')
        .first('t.paket_tahap_id', 't.paket_tahap_status', 't.paket_tahap_ditutup_pada', 't.paket_tahap_keterangan', 'mt.tahap_nama', 'mt.tahap_kode')) as
        | Record<string, unknown>
        | undefined;
    if (!prev) throw errValidate(PROCESS_MSG.TAHAP_KEMBALI_TIDAK_ADA);

    const namaIni = String(tahap.tahap_nama ?? kode ?? 'tahap');
    const namaPrev = String(prev.tahap_nama ?? prev.tahap_kode ?? 'tahap sebelumnya');
    let dihapus: Record<string, number> = {};

    await knex.transaction(async (trx) => {
        // 1) Hapus semua data tahap aktif.
        dihapus = await hapusDataTahap(trx, { tenantId, paketId, tahapId, kode });

        const stamp = trx.fn.now();
        // 2) Tahap aktif kembali menunggu (aktual dibersihkan; jadwal rencana tetap).
        await trx('paket_tahap').where({ paket_tahap_id: tahapId }).update({
            paket_tahap_status: 'pending',
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_keterangan: null,
            updated_by: ctx.userId,
            updated_at: stamp,
        });
        // 3) Tahap sebelumnya dibuka ulang (waktu buka aktual asli dipertahankan).
        await trx('paket_tahap').where({ paket_tahap_id: String(prev.paket_tahap_id) }).update({
            paket_tahap_status: 'ongoing',
            paket_tahap_ditutup_pada: null,
            paket_tahap_keterangan: null,
            updated_by: ctx.userId,
            updated_at: stamp,
        });
        // 4) Jejak audit (tabel audit opsional di lingkungan lama).
        if (await trx.schema.hasTable('audit_log')) {
            await writeAudit(trx, {
                tenantId,
                entity: 'paket_tahap',
                id: tahapId,
                action: 'kembali',
                before: { tahap: namaIni, status, tahap_sebelumnya: namaPrev, tahap_sebelumnya_status: 'closed' },
                after: { tahap_status: 'pending', tahap_sebelumnya_status: 'ongoing', data_dihapus: dihapus, alasan: alasan || null },
                userId: ctx.userId,
            });
        }
    });

    return {
        result: {
            ok: true,
            paket_tahap_id: String(prev.paket_tahap_id),
            status: 'ongoing',
            tahap_kode: prev.tahap_kode ? String(prev.tahap_kode) : null,
            tahap_dikosongkan_id: tahapId,
            data_dihapus: dihapus,
        },
        message: `Kembali ke tahap ${namaPrev}. Data tahap ${namaIni} dihapus dan tahap ${namaPrev} dibuka ulang.`,
    };
}

/** Parse nilai tanggal DB / ISO menjadi Date (tanggal lokal); null jika invalid. */
function parseTahapDate(raw: unknown): Date | null {
    if (raw == null || raw === '') return null;
    const d = raw instanceof Date ? new Date(raw.getTime()) : new Date(String(raw));
    if (Number.isNaN(d.getTime())) return null;
    return d;
}

/** Durasi hari rencana (selesai − mulai); minimal 1. */
function durationDays(mulai: unknown, selesai: unknown): number | null {
    const a = parseTahapDate(mulai);
    const b = parseTahapDate(selesai);
    if (!a || !b) return null;
    const a0 = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const b0 = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    const d = Math.round((b0.getTime() - a0.getTime()) / 86_400_000);
    return d >= 1 ? d : 1;
}

/** Tambah N hari kalender (jam dipertahankan dari basis). */
function addCalendarDays(base: Date, days: number): Date {
    const x = new Date(base.getTime());
    x.setDate(x.getDate() + days);
    return x;
}

/** Hari ini pukul 08:00 lokal (sama pola form paket-edit). */
function todayAtEight(): Date {
    const d = new Date();
    d.setHours(8, 0, 0, 0);
    return d;
}

/**
 * Susun ulang jadwal rencana semua tahap `pending` berantai.
 * Anchor = selesai tahap closed/ongoing terakhir (urut); bila kosong → mulai pending pertama / hari ini.
 * Durasi per pending: durasi lama bila ada, else `default_day` katalog (min 1).
 * Tahap skipped/ongoing/closed tidak digeser.
 */
async function reschedulePendingTahapJadwal(
    trx: Knex.Transaction | Knex,
    paketId: string,
    userId: string,
): Promise<number> {
    const rows = (await trx('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_id', paketId)
        .orderBy('t.paket_tahap_urutan', 'asc')
        .select(
            't.paket_tahap_id',
            't.paket_tahap_status',
            't.paket_tahap_mulai',
            't.paket_tahap_selesai',
            't.paket_tahap_dibuka_pada',
            't.paket_tahap_ditutup_pada',
            'mt.default_day',
        )) as Record<string, unknown>[];

    let cursor: Date | null = null;
    for (const r of rows) {
        const st = String(r.paket_tahap_status ?? '');
        if (st !== 'closed' && st !== 'ongoing') continue;
        const end =
            parseTahapDate(r.paket_tahap_selesai) ||
            parseTahapDate(r.paket_tahap_ditutup_pada) ||
            parseTahapDate(r.paket_tahap_dibuka_pada) ||
            parseTahapDate(r.paket_tahap_mulai);
        if (end) cursor = end;
    }
    if (!cursor) {
        const firstPend = rows.find(
            (r) => String(r.paket_tahap_status) === 'pending' && parseTahapDate(r.paket_tahap_mulai),
        );
        cursor = firstPend ? parseTahapDate(firstPend.paket_tahap_mulai)! : todayAtEight();
    }

    const stamp = trx.fn.now();
    let updated = 0;
    for (const r of rows) {
        if (String(r.paket_tahap_status) !== 'pending') continue;
        const dur =
            durationDays(r.paket_tahap_mulai, r.paket_tahap_selesai) ??
            Math.max(1, Number(r.default_day) || 1);
        const mulai = new Date(cursor!.getTime());
        const selesai = addCalendarDays(mulai, dur);
        await trx('paket_tahap').where({ paket_tahap_id: r.paket_tahap_id }).update({
            paket_tahap_mulai: mulai,
            paket_tahap_selesai: selesai,
            updated_by: userId,
            updated_at: stamp,
        });
        cursor = selesai;
        updated += 1;
    }
    return updated;
}

/**
 * Lewati tahap (pending → skipped). Alasan wajib; tetap di timeline.
 * Jadwal tahap `pending` berikutnya disusun ulang berantai.
 */
export async function tahapSkip(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    const alasan = String(params.alasan ?? '').trim();
    if (!UUID_RE.test(paketId) || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);
    if (!alasan) throw errValidate(PROCESS_MSG.TAHAP_SKIP_ALASAN);

    const { paket, tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, null);
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);
    if (String(tahap.paket_tahap_status) !== 'pending') throw errValidate(PROCESS_MSG.TAHAP_STATUS_SKIP);
    if (tahap.paket_tahap_wajib === true) throw errValidate(PROCESS_MSG.TAHAP_WAJIB_SKIP);

    const nama = String(tahap.tahap_nama ?? kode ?? 'tahap');
    let jadwalUpdated = 0;
    await knex.transaction(async (trx) => {
        const stamp = trx.fn.now();
        await trx('paket_tahap').where({ paket_tahap_id: tahapId }).update({
            paket_tahap_status: 'skipped',
            paket_tahap_ditutup_pada: stamp,
            paket_tahap_keterangan: alasan.slice(0, 2000),
            updated_by: ctx.userId,
            updated_at: stamp,
        });
        jadwalUpdated = await reschedulePendingTahapJadwal(trx, paketId, ctx.userId);
    });
    return {
        result: {
            ok: true,
            paket_tahap_id: tahapId,
            status: 'skipped',
            tahap_kode: kode,
            jadwal_disesuaikan: jadwalUpdated,
        },
        message:
            jadwalUpdated > 0
                ? `Tahap ${nama} dilewati. Jadwal ${jadwalUpdated} tahap menunggu disesuaikan.`
                : `Tahap ${nama} dilewati.`,
    };
}

/**
 * Batalkan lewati (skipped → pending) + susun ulang jadwal pending.
 */
export async function tahapUnskip(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!UUID_RE.test(paketId) || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const { paket, tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, null);
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);
    if (String(tahap.paket_tahap_status) !== 'skipped') throw errValidate(PROCESS_MSG.TAHAP_STATUS_UNSKIP);

    const nama = String(tahap.tahap_nama ?? kode ?? 'tahap');
    let jadwalUpdated = 0;
    await knex.transaction(async (trx) => {
        const stamp = trx.fn.now();
        await trx('paket_tahap').where({ paket_tahap_id: tahapId }).update({
            paket_tahap_status: 'pending',
            paket_tahap_ditutup_pada: null,
            updated_by: ctx.userId,
            updated_at: stamp,
        });
        jadwalUpdated = await reschedulePendingTahapJadwal(trx, paketId, ctx.userId);
    });
    return {
        result: {
            ok: true,
            paket_tahap_id: tahapId,
            status: 'pending',
            tahap_kode: kode,
            jadwal_disesuaikan: jadwalUpdated,
        },
        message:
            jadwalUpdated > 0
                ? `Tahap ${nama} dikembalikan. Jadwal ${jadwalUpdated} tahap menunggu disesuaikan.`
                : `Tahap ${nama} dikembalikan ke menunggu.`,
    };
}

/**
 * Katalog md_tahap + flag sudah dipakai di paket (untuk dialog sisip).
 */
export async function tahapKatalog(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    if (!UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);

    const paket = (await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first('paket_id')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(PROCESS_MSG.PAKET_NOT_FOUND);

    const dipakai = (await knex('paket_tahap as pt')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 'pt.tahap_id')
        .where('pt.paket_id', paketId)
        .select('pt.tahap_id', 'mt.tahap_kode')) as { tahap_id: string; tahap_kode?: string }[];
    const used = new Set(dipakai.map((r) => String(r.tahap_id)));
    /** Pra dan pasca memakai satu slot; salah satu sudah ada → keduanya tidak bisa disisip lagi. */
    const kualDipakai = dipakai.some((r) => isKualifikasiKode(r.tahap_kode));

    const rows = (await knex(MD_TABLE.tahap)
        .orderBy('tahap_nama', 'asc')
        .select('tahap_id', 'tahap_kode', 'tahap_nama', 'tahap_kategori', 'default_day')) as Record<
        string,
        unknown
    >[];

    return rows.map((r) => {
        const kode = String(r.tahap_kode ?? '');
        return {
            tahap_id: String(r.tahap_id),
            tahap_kode: kode,
            tahap_nama: String(r.tahap_nama ?? ''),
            tahap_kategori: r.tahap_kategori != null ? String(r.tahap_kategori) : null,
            default_day: r.default_day != null ? Number(r.default_day) : null,
            sudah_dipakai: used.has(String(r.tahap_id)) || (isKualifikasiKode(kode) && kualDipakai),
        };
    });
}

/**
 * Sisip tahap dari katalog setelah posisi tertentu; renumber urutan;
 * lalu susun ulang jadwal semua tahap `pending` (termasuk baris baru).
 */
export async function tahapSisip(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const masterTahapId = String(params.tahap_id ?? '').trim();
    const afterIdRaw = params.after_paket_tahap_id != null ? String(params.after_paket_tahap_id).trim() : '';
    const afterId = afterIdRaw && UUID_RE.test(afterIdRaw) ? afterIdRaw : null;
    if (!UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(masterTahapId)) throw errValidate(PROCESS_MSG.TAHAP_KATALOG_NOT_FOUND);

    const paket = (await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first('paket_id', 'paket_status')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(PROCESS_MSG.PAKET_NOT_FOUND);
    if (!PAKET_AKTIF.has(String(paket.paket_status))) throw errValidate(PROCESS_MSG.PAKET_TIDAK_AKTIF);

    const master = (await knex(MD_TABLE.tahap)
        .where({ tahap_id: masterTahapId })
        .first('tahap_id', 'tahap_kode', 'tahap_nama', 'default_day')) as Record<string, unknown> | undefined;
    if (!master) throw errValidate(PROCESS_MSG.TAHAP_KATALOG_NOT_FOUND);

    const existing = (await knex('paket_tahap as pt')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 'pt.tahap_id')
        .where('pt.paket_id', paketId)
        .orderBy('pt.paket_tahap_urutan', 'asc')
        .select('pt.paket_tahap_id', 'pt.tahap_id', 'mt.tahap_kode', 'pt.paket_tahap_urutan')) as {
        paket_tahap_id: string;
        tahap_id: string;
        tahap_kode?: string;
        paket_tahap_urutan?: number;
    }[];

    const dup = existing.find((r) => String(r.tahap_id) === masterTahapId);
    if (dup) throw errValidate(PROCESS_MSG.TAHAP_DUPLIKAT);

    let targetMaster = master;
    const masterKode = String(master.tahap_kode ?? '');
    if (isKualifikasiKode(masterKode)) {
        if (existing.some((r) => isKualifikasiKode(r.tahap_kode))) {
            throw errValidate(PROCESS_MSG.TAHAP_KUAL_SATU);
        }
        let insertAt = 0;
        if (afterId) {
            const idx = existing.findIndex((r) => String(r.paket_tahap_id) === afterId);
            if (idx < 0) throw errValidate(PROCESS_MSG.TAHAP_AFTER_NOT_FOUND);
            insertAt = idx + 1;
        }
        const penawaran = existing.find((r) => String(r.tahap_kode ?? '') === PENAWARAN_HARGA_KODE);
        const jenis = pilihKualifikasiUntukSisip(
            insertAt,
            penawaran ? Number(penawaran.paket_tahap_urutan ?? existing.indexOf(penawaran) + 1) : null,
        );
        if (jenis !== masterKode) {
            const ganti = (await knex(MD_TABLE.tahap)
                .where({ tahap_kode: jenis })
                .first('tahap_id', 'tahap_kode', 'tahap_nama', 'default_day')) as Record<string, unknown> | undefined;
            if (!ganti) throw errValidate(PROCESS_MSG.TAHAP_KATALOG_NOT_FOUND);
            targetMaster = ganti;
        }
    }

    const targetTahapId = String(targetMaster.tahap_id);
    const newId = randomUUID();
    const nama = isKualifikasiKode(String(targetMaster.tahap_kode ?? ''))
        ? kualifikasiJudul(String(targetMaster.tahap_kode) as KualifikasiKode)
        : String(targetMaster.tahap_nama ?? targetMaster.tahap_kode ?? 'tahap');
    let jadwalUpdated = 0;

    await knex.transaction(async (trx) => {
        const rows = existing.map((r) => ({ paket_tahap_id: r.paket_tahap_id }));

        let insertAt = 0;
        if (afterId) {
            const idx = rows.findIndex((r) => String(r.paket_tahap_id) === afterId);
            if (idx < 0) throw errValidate(PROCESS_MSG.TAHAP_AFTER_NOT_FOUND);
            insertAt = idx + 1;
        }

        const stamp = trx.fn.now();
        await trx('paket_tahap').insert({
            paket_tahap_id: newId,
            tenant_id: tenantId,
            paket_id: paketId,
            tahap_id: targetTahapId,
            paket_tahap_urutan: rows.length + 1,
            paket_tahap_status: 'pending',
            paket_tahap_wajib: false,
            paket_tahap_mulai: null,
            paket_tahap_selesai: null,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: stamp,
            updated_at: stamp,
        });

        const ordered = [
            ...rows.slice(0, insertAt).map((r) => String(r.paket_tahap_id)),
            newId,
            ...rows.slice(insertAt).map((r) => String(r.paket_tahap_id)),
        ];
        for (let i = 0; i < ordered.length; i += 1) {
            await trx('paket_tahap').where({ paket_tahap_id: ordered[i] }).update({
                paket_tahap_urutan: i + 1,
                updated_by: ctx.userId,
                updated_at: stamp,
            });
        }

        jadwalUpdated = await reschedulePendingTahapJadwal(trx, paketId, ctx.userId);
    });

    return {
        result: {
            ok: true,
            paket_tahap_id: newId,
            tahap_id: targetTahapId,
            tahap_kode: String(targetMaster.tahap_kode ?? ''),
            status: 'pending',
            jadwal_disesuaikan: jadwalUpdated,
        },
        message:
            jadwalUpdated > 0
                ? `Tahap ${nama} disisipkan. Jadwal ${jadwalUpdated} tahap menunggu disesuaikan.`
                : `Tahap ${nama} disisipkan.`,
    };
}


/**
 * Ringkasan generik satu tahap: info tahap + paket + data domain tahap (`evaluate` registry) + checklist tutup + hak aksi.
 * Tahap tanpa `evaluate` mengembalikan data kosong (panel generik).
 */
export async function tahapRingkas(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const c = await loadStageContext(knex, tenantId, paketId, tahapId, ctx.userId);
    const handler = getStageHandler(c.tahapKode);
    const ev = handler?.evaluate ? await handler.evaluate(c) : { data: {}, checklist: [] };

    const tahapStatus = String(c.tahap.paket_tahap_status ?? 'pending');
    const paketStatus = String(c.paket.paket_status ?? '');
    const paketAktif = PAKET_AKTIF.has(paketStatus);
    const openBlockers =
        tahapStatus === 'pending'
            ? await collectOpenBlockers(knex, paketId, tahapId, Number(c.tahap.paket_tahap_urutan ?? 0))
            : [];

    return {
        tahap: {
            paket_tahap_id: tahapId,
            tahap_kode: c.tahapKode,
            tahap_nama: String(c.tahap.tahap_nama ?? c.tahapKode),
            status: tahapStatus,
            mulai: c.tahap.paket_tahap_mulai ?? null,
            selesai: c.tahap.paket_tahap_selesai ?? null,
            dibuka_pada: c.tahap.paket_tahap_dibuka_pada ?? null,
            ditutup_pada: c.tahap.paket_tahap_ditutup_pada ?? null,
        },
        paket: {
            paket_id: paketId,
            paket_kode: c.paket.paket_kode ?? null,
            paket_judul: c.paket.paket_judul ?? null,
            paket_status: paketStatus,
            metode_kode: c.metodeKode || null,
            metode_nama: c.metodeNama,
        },
        ...ev.data,
        checklist: ev.checklist,
        aksi: {
            can_open: paketAktif && tahapStatus === 'pending' && openBlockers.length === 0,
            can_close: paketAktif && tahapStatus === 'ongoing',
            open_blockers: openBlockers,
            close_blockers: blockersOf(ev.checklist),
            close_saran: saranOf(ev.checklist),
            paket_aktif: paketAktif,
        },
    };
}
