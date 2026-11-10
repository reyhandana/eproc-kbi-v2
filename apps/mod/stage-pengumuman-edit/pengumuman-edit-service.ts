import type { Knex } from 'knex';
import {
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import {
    lampiranDelete,
    lampiranUpload,
    pengumumanGet as pengumumanDetail,
    pengumumanSimpan,
    pengumumanTarik,
    pengumumanTerbitkan,
} from '../_shared/eprocPengumumanService.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

export { lampiranDelete, lampiranUpload, pengumumanSimpan, pengumumanTarik, pengumumanTerbitkan };

/** Pesan pengguna form pengumuman. */
export const SPE_MSG = {
    PAKET_REQUIRED: 'Pilih paket pengadaan terlebih dahulu.',
    PAKET_NOT_FOUND: 'Paket pengadaan tidak ditemukan.',
    TAHAP_NOT_FOUND: 'Tahap pengumuman tidak ditemukan pada paket ini.',
} as const;

/** Format UUID v1–v5. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Pintu masuk modul (form dibuka per paket/tahap). */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/**
 * Muat konteks form: header paket + baris tahap pengumuman + data pengumuman tersimpan
 * (isian, kelengkapan, lampiran, hak aksi) dari layanan bersama.
 */
export async function pengumumanGet(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId) throw errValidate(SPE_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(paketId)) throw errValidate(SPE_MSG.PAKET_NOT_FOUND);

    const hasPublikasi = await knex.schema.hasColumn('paket', 'pakai_publikasi');
    const paket = (await knex('paket').where({ paket_id: paketId })
        .first(
            'paket_id',
            'paket_kode',
            'paket_judul',
            'paket_status',
            'metode_id',
            ...(hasPublikasi ? (['pakai_publikasi'] as const) : []),
        )) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(SPE_MSG.PAKET_NOT_FOUND);

    const metode = paket.metode_id
        ? ((await knex(MD_TABLE.metode)
              .where({ metode_id: paket.metode_id })
              .first('metode_nama', 'metode_kode')) as Record<string, unknown> | undefined)
        : undefined;

    // Tahap pengumuman: by id eksplisit, atau cari kode 'pengumuman' pada paket.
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
            .whereRaw(`LOWER(COALESCE(mt.tahap_kode, '')) = 'pengumuman'`)
            .orderBy('t.paket_tahap_urutan', 'asc')
            .first('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown> | undefined;
    }
    if (!tahapRow) throw errValidate(SPE_MSG.TAHAP_NOT_FOUND);

    // Detail pengumuman (null bila belum pernah disimpan) — sumber kebenaran form.
    const detail = await pengumumanDetail(knex, ctx, { paket_tahap_id: String(tahapRow.paket_tahap_id) });

    return {
        detail,
        paket: {
            paket_id: String(paket.paket_id),
            paket_kode: paket.paket_kode ?? null,
            paket_judul: paket.paket_judul ?? null,
            paket_status: paket.paket_status ?? null,
            metode_nama: metode?.metode_nama ?? null,
            metode_kode: metode?.metode_kode ? String(metode.metode_kode) : null,
            metode_id: paket.metode_id ? String(paket.metode_id) : null,
            pakai_publikasi: paket.pakai_publikasi === true,
        },
        tahap: {
            paket_tahap_id: String(tahapRow.paket_tahap_id),
            tahap_kode: tahapRow.tahap_kode ? String(tahapRow.tahap_kode) : 'pengumuman',
            tahap_nama: String(tahapRow.tahap_nama ?? 'Pengumuman'),
            status: String(tahapRow.paket_tahap_status ?? 'pending'),
            mulai: tahapRow.paket_tahap_mulai ?? null,
            selesai: tahapRow.paket_tahap_selesai ?? null,
            keterangan: tahapRow.paket_tahap_keterangan ? String(tahapRow.paket_tahap_keterangan) : null,
            urutan: Number(tahapRow.paket_tahap_urutan ?? 0),
        },
    };
}
