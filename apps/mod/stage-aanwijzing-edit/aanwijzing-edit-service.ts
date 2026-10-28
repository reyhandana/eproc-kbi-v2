import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../_shared/eprocRequestWorkContext.js';
import { AANWIJZING_STATUS_AKTIF, assertBolehDiubah } from '../_shared/eprocAanwijzingHelpers.js';
import { aanwijzingGet, aanwijzingUpsert } from '../_shared/eprocAanwijzingService.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan pengguna form setup aanwijzing. */
export const SAE_MSG = {
    PAKET_REQUIRED: 'Pilih paket pengadaan terlebih dahulu.',
    PAKET_NOT_FOUND: 'Paket pengadaan tidak ditemukan.',
    TAHAP_NOT_FOUND: 'Tahap aanwijzing tidak ditemukan pada paket ini.',
} as const;

/** Format UUID v1–v5. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Pintu masuk modul (form dibuka per paket/tahap). */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/**
 * Muat konteks form: header paket + baris tahap aanwijzing + data meeting (bila ada).
 */
export async function aanwijzingFormGet(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId) throw errValidate(SAE_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(paketId)) throw errValidate(SAE_MSG.PAKET_NOT_FOUND);

    const paket = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first('paket_id', 'paket_kode', 'paket_judul', 'paket_status', 'metode_id')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(SAE_MSG.PAKET_NOT_FOUND);

    const metode = paket.metode_id
        ? ((await knex(MD_TABLE.metode)
              .where({ metode_id: paket.metode_id })
              .first('metode_nama', 'metode_kode')) as Record<string, unknown> | undefined)
        : undefined;

    const tahapIdParam = String(params.paket_tahap_id ?? '').trim();
    let tahapRow: Record<string, unknown> | undefined;
    if (tahapIdParam && UUID_RE.test(tahapIdParam)) {
        tahapRow = (await knex('paket_tahap as t')
            .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
            .where('t.paket_tahap_id', tahapIdParam)
            .where('t.paket_id', paketId)
            .first('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown> | undefined;
    }
    if (!tahapRow) {
        tahapRow = (await knex('paket_tahap as t')
            .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
            .where('t.paket_id', paketId)
            .whereRaw(`LOWER(COALESCE(mt.tahap_kode, '')) = 'aanwijzing'`)
            .orderBy('t.paket_tahap_urutan', 'asc')
            .first('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown> | undefined;
    }
    if (!tahapRow) throw errValidate(SAE_MSG.TAHAP_NOT_FOUND);

    // Tim pengadaan paket (peran 'pengadaan') sebagai pilihan PIC.
    const timRows = (await knex('paket_tim as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
        .where({ 't.paket_id': paketId, 't.peran': 'pengadaan' })
        .orderBy('u.nama', 'asc')
        .select('t.user_id', 'u.nama', 'u.username')) as Record<string, unknown>[];
    const timPengadaan = timRows.map((r) => ({
        user_id: String(r.user_id),
        nama: String(r.nama || r.username || r.user_id),
    }));

    const tahapId = String(tahapRow.paket_tahap_id);
    // Detail meeting lewat layanan domain (null jika belum di-setup).
    const detail = (await aanwijzingGet(knex, ctx as TahapCtx, { paket_tahap_id: tahapId })) as {
        aanwijzing?: Record<string, unknown> | null;
        riwayat?: unknown[];
        berkas?: Record<string, unknown>[];
    };
    const aw = detail?.aanwijzing ?? null;
    const berkas = Array.isArray(detail?.berkas) ? detail.berkas : [];
    const bahan = berkas
        .filter((b) => String(b.aanwijzing_berkas_jenis ?? '') === 'materi')
        .map((b) => ({
            aanwijzing_berkas_id: String(b.aanwijzing_berkas_id),
            nama: String(b.aanwijzing_berkas_nama ?? 'Bahan'),
            url: String(b.aanwijzing_berkas_url ?? ''),
            created_at: b.created_at ?? null,
        }));

    return {
        paket: {
            paket_id: String(paket.paket_id),
            paket_kode: paket.paket_kode ?? null,
            paket_judul: paket.paket_judul ?? null,
            paket_status: paket.paket_status ?? null,
            metode_nama: metode?.metode_nama ?? null,
            metode_kode: metode?.metode_kode ? String(metode.metode_kode) : null,
            metode_id: paket.metode_id ? String(paket.metode_id) : null,
        },
        tahap: {
            paket_tahap_id: tahapId,
            tahap_kode: tahapRow.tahap_kode ? String(tahapRow.tahap_kode) : 'aanwijzing',
            tahap_nama: String(tahapRow.tahap_nama ?? 'Aanwijzing'),
            status: String(tahapRow.paket_tahap_status ?? 'pending'),
            mulai: tahapRow.paket_tahap_mulai ?? null,
            selesai: tahapRow.paket_tahap_selesai ?? null,
            keterangan: tahapRow.paket_tahap_keterangan ? String(tahapRow.paket_tahap_keterangan) : null,
            urutan: Number(tahapRow.paket_tahap_urutan ?? 0),
        },
        aanwijzing: aw
            ? {
                  ada: true,
                  aanwijzing_id: String(aw.aanwijzing_id),
                  nomor: aw.aanwijzing_nomor ?? null,
                  keterangan: aw.aanwijzing_keterangan ?? null,
                  mulai: aw.aanwijzing_mulai ?? null,
                  selesai: aw.aanwijzing_selesai ?? null,
                  metode: aw.aanwijzing_metode ? String(aw.aanwijzing_metode) : 'offline',
                  lokasi: aw.aanwijzing_lokasi ?? null,
                  link: aw.aanwijzing_link ?? null,
                  map_url: aw.aanwijzing_map_url ?? null,
                  pic: aw.aanwijzing_pic ?? null,
                  pic_wa: aw.aanwijzing_pic_wa ?? null,
                  status: aw.aanwijzing_status ? String(aw.aanwijzing_status) : 'dijadwalkan',
                  catatan: aw.aanwijzing_catatan ?? null,
              }
            : { ada: false },
        tim_pengadaan: timPengadaan,
        bahan,
        riwayat: Array.isArray(detail?.riwayat) ? detail.riwayat : [],
    };
}

/** Simpan / buat jadwal aanwijzing (wrapper ke layanan domain). */
export async function aanwijzingFormSave(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!tahapId || !UUID_RE.test(tahapId)) throw errValidate(SAE_MSG.TAHAP_NOT_FOUND);
    // Setup hanya boleh diubah sebelum sesi dimulai (meeting aktif yang sudah berjalan ditolak).
    const aktif = (await knex('aanwijzing')
        .where({ paket_tahap_id: tahapId, tenant_id: await resolveActorTenantId(knex, ctx.userId, params) })
        .whereIn('aanwijzing_status', [...AANWIJZING_STATUS_AKTIF])
        .first()) as Record<string, unknown> | undefined;
    if (aktif) assertBolehDiubah(aktif);
    return aanwijzingUpsert(knex, ctx as TahapCtx, {
        paket_tahap_id: tahapId,
        aanwijzing_mulai: params.aanwijzing_mulai,
        aanwijzing_selesai: params.aanwijzing_selesai,
        aanwijzing_metode: params.aanwijzing_metode,
        aanwijzing_lokasi: params.aanwijzing_lokasi,
        aanwijzing_link: params.aanwijzing_link,
        aanwijzing_map_url: params.aanwijzing_map_url,
        aanwijzing_pic: params.aanwijzing_pic,
        aanwijzing_pic_wa: params.aanwijzing_pic_wa,
        aanwijzing_keterangan: params.aanwijzing_keterangan,
        aanwijzing_catatan: params.aanwijzing_catatan,
        // Status tidak diatur dari form: meeting baru = dijadwalkan, meeting lama tetap.
    });
}
