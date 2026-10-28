import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../_shared/eprocRequestWorkContext.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';

/** Pintu masuk RBAC. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Filter status tahap / pengumuman yang diizinkan (DB: draf|diterbitkan|ditarik). */
const TAHAP_FILTER = ['pending', 'ongoing', 'closed', 'skipped'] as const;
const PENG_FILTER = ['belum', 'draf', 'diterbitkan', 'ditarik'] as const;

/**
 * Daftar pengadaan yang punya tahap Pengumuman (1 baris per tahap).
 * Filter: tahun, status tahap, status pengumuman, keyword.
 */
export async function pengumumanList(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const { page, limit, offset } = parsePageLimit(params, 20);
    const keyword = String(params.keyword ?? '').trim();
    const tahun = Number(params.tahun) || 0;
    const tahapStatus = String(params.tahap_status ?? '').trim().toLowerCase();
    const pengStatus = String(params.pengumuman_status ?? '').trim().toLowerCase();

    /** Query dasar: hanya paket yang punya tahap kode pengumuman. */
    const base = () => {
        let q = knex('paket_tahap as pt')
            .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
            .leftJoin('paket_pengumuman as pg', function () {
                this.on('pg.paket_tahap_id', '=', 'pt.paket_tahap_id').andOn('pg.tenant_id', '=', 'pt.tenant_id');
            })
            .where('pt.tenant_id', tenantId)
            .whereRaw(`LOWER(COALESCE(t.tahap_kode, '')) = 'pengumuman'`)
            .whereNotIn('p.paket_status', ['draft', 'dibatalkan']);
        if (tahun > 0) q = q.where('p.tahun_anggaran', tahun);
        return applyKeywordIlike(q, keyword, [
            'p.paket_judul',
            'p.paket_kode',
            'pg.pengumuman_nomor',
            'pg.pengumuman_judul',
        ]);
    };

    /** Terapkan filter status. */
    const withFilters = <T extends Knex.QueryBuilder>(q: T): T => {
        let out = q;
        if ((TAHAP_FILTER as readonly string[]).includes(tahapStatus)) {
            out = out.where('pt.paket_tahap_status', tahapStatus) as T;
        }
        if (pengStatus === 'belum') {
            out = out.whereNull('pg.paket_pengumuman_id') as T;
        } else if ((PENG_FILTER as readonly string[]).includes(pengStatus) && pengStatus !== 'belum') {
            out = out.where('pg.pengumuman_status', pengStatus) as T;
        }
        return out;
    };

    const totalRow = (await withFilters(base()).count({ c: '*' }).first()) as { c?: string | number } | undefined;
    const total = Number(totalRow?.c ?? 0);

    const rows = (await withFilters(base())
        .select(
            'pt.paket_tahap_id',
            'pt.paket_tahap_status',
            'pt.paket_tahap_mulai',
            'pt.paket_tahap_selesai',
            'pt.paket_tahap_dibuka_pada',
            'pt.paket_tahap_ditutup_pada',
            'p.paket_id',
            'p.paket_kode',
            'p.paket_judul',
            'p.paket_status',
            'p.tahun_anggaran',
            'm.metode_nama',
            'm.metode_kode',
            'pg.paket_pengumuman_id',
            'pg.pengumuman_nomor',
            'pg.pengumuman_judul',
            'pg.pengumuman_status',
            'pg.pengumuman_mulai',
            'pg.pengumuman_batas_akhir',
            'pg.pengumuman_diterbitkan_pada',
        )
        .orderByRaw('pt.paket_tahap_status = ? DESC', ['ongoing'])
        .orderBy('p.tahun_anggaran', 'desc')
        .orderBy('p.created_at', 'desc')
        .limit(limit)
        .offset(offset)) as Record<string, unknown>[];

    const groupedTahap = (await base()
        .select('pt.paket_tahap_status as st', knex.raw('COUNT(*)::int AS c'))
        .groupBy('pt.paket_tahap_status')) as { st: string; c: number }[];
    const tahap_counts: Record<string, number> = { pending: 0, ongoing: 0, closed: 0, skipped: 0 };
    for (const g of groupedTahap) tahap_counts[g.st] = Number(g.c);

    const groupedPeng = (await base()
        .select(knex.raw("COALESCE(pg.pengumuman_status, 'belum') AS st"), knex.raw('COUNT(*)::int AS c'))
        .groupByRaw("COALESCE(pg.pengumuman_status, 'belum')")) as { st: string; c: number }[];
    const pengumuman_counts: Record<string, number> = { belum: 0, draf: 0, diterbitkan: 0, ditarik: 0 };
    for (const g of groupedPeng) pengumuman_counts[g.st] = Number(g.c);

    const tahunRows = (await base()
        .distinct('p.tahun_anggaran')
        .whereNotNull('p.tahun_anggaran')
        .orderBy('p.tahun_anggaran', 'desc')
        .select('p.tahun_anggaran')) as { tahun_anggaran: number }[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            tahap_counts,
            pengumuman_counts,
            tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)),
        },
    };
}
