import type { Knex } from 'knex';
import { aanwijzingGet } from '../_shared/eprocAanwijzingService.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan pengguna ruang E-Aanwijzing. */
export const SAP_MSG = {
    PAKET_REQUIRED: 'Pilih paket pengadaan terlebih dahulu.',
    PAKET_NOT_FOUND: 'Paket pengadaan tidak ditemukan.',
    TAHAP_NOT_FOUND: 'Tahap aanwijzing tidak ditemukan pada paket ini.',
    MEETING_REQUIRED: 'Jadwal aanwijzing belum diatur. Lengkapi setup terlebih dahulu.',
} as const;

/** Format UUID v1–v5. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Pintu masuk modul. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/**
 * Bundel ruang kerja: paket + tahap + meeting aktif + bahan materi + peserta + forum.
 */
export async function prosesGet(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = resolveTenantId(ctx);
    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId) throw errValidate(SAP_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(paketId)) throw errValidate(SAP_MSG.PAKET_NOT_FOUND);

    const paket = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first('paket_id', 'paket_kode', 'paket_judul', 'paket_status', 'metode_id')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(SAP_MSG.PAKET_NOT_FOUND);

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
    if (!tahapRow) throw errValidate(SAP_MSG.TAHAP_NOT_FOUND);

    const tahapId = String(tahapRow.paket_tahap_id);
    const detail = (await aanwijzingGet(knex, ctx as TahapCtx, { paket_tahap_id: tahapId })) as {
        aanwijzing?: Record<string, unknown> | null;
        hadir?: Record<string, unknown>[];
        forum?: Record<string, unknown>[];
        berkas?: Record<string, unknown>[];
    };
    const aw = detail?.aanwijzing ?? null;
    if (!aw) throw errValidate(SAP_MSG.MEETING_REQUIRED);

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
        },
        tahap: {
            paket_tahap_id: tahapId,
            tahap_kode: tahapRow.tahap_kode ? String(tahapRow.tahap_kode) : 'aanwijzing',
            tahap_nama: String(tahapRow.tahap_nama ?? 'Aanwijzing'),
            status: String(tahapRow.paket_tahap_status ?? 'pending'),
        },
        aanwijzing: {
            ada: true,
            aanwijzing_id: String(aw.aanwijzing_id),
            nomor: aw.aanwijzing_nomor ?? null,
            mulai: aw.aanwijzing_mulai ?? null,
            selesai: aw.aanwijzing_selesai ?? null,
            metode: aw.aanwijzing_metode ? String(aw.aanwijzing_metode) : null,
            lokasi: aw.aanwijzing_lokasi ?? null,
            link: aw.aanwijzing_link ?? null,
            map_url: aw.aanwijzing_map_url ?? null,
            pic: aw.aanwijzing_pic ?? null,
            status: aw.aanwijzing_status ? String(aw.aanwijzing_status) : null,
            keterangan: aw.aanwijzing_keterangan ?? null,
        },
        bahan,
        hadir: Array.isArray(detail?.hadir) ? detail.hadir : [],
        forum: Array.isArray(detail?.forum) ? detail.forum : [],
    };
}
