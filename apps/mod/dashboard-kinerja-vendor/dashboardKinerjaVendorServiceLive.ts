/** Query live dashboard kinerja penyedia. Seluruh akses data modul ada di file ini. */

import type { Knex } from 'knex';
import { escapeLikeFragment, listResponse } from '../_shared/fwModuleHelpers.js';
import {
    JENIS_OPTIONS,
    PREDIKAT_ORDER,
    halaman,
    labelJenis,
    parseKinerjaFilter,
    petakanVendor,
    predikatSkor,
    resolveKinerjaScope,
    ringkasanKosong,
    saringPredikat,
    seriBulan,
    seriJenis,
    susunRingkasan,
    urutkanPeringkat,
    type AntreanKinerja,
    type KinerjaFilter,
    type KinerjaOptions,
    type KinerjaScope,
    type PeringkatVendor,
    type UlasanSingkat,
} from './helpers.js';

/** Ketersediaan tabel dan kolom yang dipakai query. */
type FlagTabel = {
    siap: boolean;
    contract: boolean;
    title: boolean;
    nomor: boolean;
    pic: boolean;
    skor: boolean;
};

/** Angka dari count PostgreSQL. */
function angka(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Tanggal database menjadi ISO tanggal. */
function tanggalIso(value: unknown): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
    return date.toISOString().slice(0, 10);
}

/** Periksa tabel penilaian sebelum query agar layar kosong, bukan gagal. */
async function muatFlag(knex: Knex): Promise<FlagTabel> {
    const [review, vendor, contract, scores, kriteria] = await Promise.all([
        knex.schema.hasTable('vendor_performance_review'),
        knex.schema.hasTable('vendor'),
        knex.schema.hasTable('contract'),
        knex.schema.hasTable('vendor_performance_scores'),
        knex.schema.hasTable('vendor_performance_criterion'),
    ]);
    const [title, nomor, pic] = contract
        ? await Promise.all([
            knex.schema.hasColumn('contract', 'contract_title'),
            knex.schema.hasColumn('contract', 'contract_nomor'),
            knex.schema.hasColumn('contract', 'pic_user_id'),
        ])
        : [false, false, false];
    return { siap: review && vendor, contract, title, nomor, pic, skor: Boolean(scores && kriteria) };
}

/** Resolve grup pengguna. PIC hanya melihat kontrak yang dia tangani. */
export async function resolveKinerjaScopeLive(knex: Knex, userId: string): Promise<KinerjaScope> {
    const groups = await knex.schema.hasTable('fw_group_has_users')
        ? ((await knex('fw_group_has_users').where({ user_id: userId }).pluck('group_id')) as string[])
        : [];
    return resolveKinerjaScope(groups);
}

/** PIC tanpa kolom penanggung jawab kontrak mendapat keadaan kosong. */
function sesuaikanScope(scope: KinerjaScope, flags: FlagTabel): KinerjaScope {
    if (scope.kind === 'pic' && !flags.pic) {
        return {
            kind: 'pic',
            empty: true,
            message: 'Penilaian pada kontrak yang Anda tangani belum dapat ditampilkan. Hubungi administrator.',
            note: '',
        };
    }
    return scope;
}

/** Query dasar penilaian pada tenant, tahun, jenis, cari, dan lingkup. */
function reviewBase(
    knex: Knex,
    tenantId: string,
    userId: string,
    filter: KinerjaFilter,
    scope: KinerjaScope,
    flags: FlagTabel,
    options: { finalOnly: boolean; ignoreJenis?: boolean },
): Knex.QueryBuilder {
    let query = knex('vendor_performance_review as r')
        .join('vendor as v', function joinVendor() {
            this.on('v.vendor_id', '=', 'r.vendor_id').andOn('v.instansi_id', '=', 'r.instansi_id');
        })
        .where('r.instansi_id', tenantId);
    if (flags.contract) {
        query = query.leftJoin('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
        });
    }
    if (scope.empty) return query.whereRaw('1 = 0');
    if (scope.kind === 'pic') query = query.where('c.pic_user_id', userId);
    if (options.finalOnly) {
        query = query.where('r.review_status', 'finalized').whereNotNull('r.total_score');
        query = query.whereRaw('EXTRACT(YEAR FROM COALESCE(r.finalized_at, r.created_at)) = ?', [filter.tahun]);
    } else {
        query = query.whereRaw('EXTRACT(YEAR FROM r.created_at) = ?', [filter.tahun]);
    }
    if (!options.ignoreJenis && filter.jenis) query = query.andWhere('r.review_jenis', filter.jenis);
    if (filter.q) {
        const like = `%${escapeLikeFragment(filter.q)}%`;
        query = query.andWhere((builder) => {
            builder.where('v.vendor_nama', 'ilike', like).orWhere('v.vendor_kode', 'ilike', like);
        });
    }
    return query;
}

/** Batasi query ke penyedia yang lolos saringan predikat. */
function batasiVendor(query: Knex.QueryBuilder, vendorIds: readonly string[] | null): Knex.QueryBuilder {
    if (!vendorIds) return query;
    if (!vendorIds.length) return query.whereRaw('1 = 0');
    return query.whereIn('r.vendor_id', vendorIds);
}

/** Agregat rata-rata final per penyedia. Predikat dihitung di aplikasi. */
async function muatPeringkat(
    knex: Knex,
    tenantId: string,
    userId: string,
    filter: KinerjaFilter,
    scope: KinerjaScope,
    flags: FlagTabel,
): Promise<PeringkatVendor[]> {
    const query = reviewBase(knex, tenantId, userId, filter, scope, flags, { finalOnly: true });
    const titleSql = flags.title
        ? `(ARRAY_AGG(c.contract_title ORDER BY COALESCE(r.finalized_at, r.created_at) DESC) FILTER (WHERE c.contract_title IS NOT NULL AND btrim(c.contract_title) <> ''))[1]`
        : `''`;
    const rows = await query
        .select('r.vendor_id')
        .select('v.vendor_nama as nama')
        .select('v.vendor_kode as kode')
        .select(knex.raw('ROUND(AVG(r.total_score)::numeric, 1) AS skor'))
        .select(knex.raw('COUNT(r.vendor_performance_review_id)::int AS jumlah'))
        .select(knex.raw('COUNT(DISTINCT r.contract_id)::int AS jumlah_kontrak'))
        .select(knex.raw(`${titleSql} AS kontrak_terakhir`))
        .groupBy('r.vendor_id', 'v.vendor_nama', 'v.vendor_kode');
    return rows
        .map((row) => petakanVendor(row as Record<string, unknown>))
        .filter((row): row is PeringkatVendor => row != null);
}

/** Hitung antrean dari status yang belum dikunci. */
async function muatAntrean(
    knex: Knex,
    tenantId: string,
    userId: string,
    filter: KinerjaFilter,
    scope: KinerjaScope,
    flags: FlagTabel,
): Promise<AntreanKinerja> {
    const rows = await reviewBase(knex, tenantId, userId, filter, scope, flags, { finalOnly: false })
        .whereNot('r.review_status', 'finalized')
        .select('r.review_status')
        .count({ jumlah: 'r.vendor_performance_review_id' })
        .groupBy('r.review_status');
    const antrean: AntreanKinerja = { draft: 0, proses: 0, disetujui: 0 };
    for (const row of rows as { review_status?: unknown; jumlah?: unknown }[]) {
        const status = String(row.review_status ?? '');
        const jumlah = angka(row.jumlah);
        if (status === 'draft') antrean.draft += jumlah;
        else if (status === 'submitted' || status === 'under_review') antrean.proses += jumlah;
        else if (status === 'approved') antrean.disetujui += jumlah;
    }
    return antrean;
}

/** Jumlah penilaian final per bulan. */
async function muatTren(
    knex: Knex,
    tenantId: string,
    userId: string,
    filter: KinerjaFilter,
    scope: KinerjaScope,
    flags: FlagTabel,
    vendorIds: readonly string[] | null,
): Promise<{ label: string; jumlah: number }[]> {
    const rows = await batasiVendor(
        reviewBase(knex, tenantId, userId, filter, scope, flags, { finalOnly: true }),
        vendorIds,
    )
        .select(knex.raw('EXTRACT(MONTH FROM COALESCE(r.finalized_at, r.created_at))::int AS bulan'))
        .count({ jumlah: 'r.vendor_performance_review_id' })
        .groupByRaw('EXTRACT(MONTH FROM COALESCE(r.finalized_at, r.created_at))');
    const jumlah = Array.from({ length: 12 }, () => 0);
    for (const row of rows as { bulan?: unknown; jumlah?: unknown }[]) {
        const index = angka(row.bulan) - 1;
        if (index >= 0 && index < 12) jumlah[index] = angka(row.jumlah);
    }
    return seriBulan(jumlah);
}

/** Jumlah penilaian final per jenis. Filter jenis diabaikan supaya tiga batang tetap utuh. */
async function muatJenis(
    knex: Knex,
    tenantId: string,
    userId: string,
    filter: KinerjaFilter,
    scope: KinerjaScope,
    flags: FlagTabel,
    vendorIds: readonly string[] | null,
): Promise<{ labels: string[]; series: number[] }> {
    const rows = await batasiVendor(
        reviewBase(knex, tenantId, userId, filter, scope, flags, { finalOnly: true, ignoreJenis: true }),
        vendorIds,
    )
        .select('r.review_jenis')
        .count({ jumlah: 'r.vendor_performance_review_id' })
        .groupBy('r.review_jenis');
    const counts: Partial<Record<string, number>> = {};
    for (const row of rows as { review_jenis?: unknown; jumlah?: unknown }[]) {
        counts[String(row.review_jenis ?? '')] = angka(row.jumlah);
    }
    return seriJenis(counts);
}

/** Rata-rata nilai indikator pada penilaian final. */
async function muatIndikator(
    knex: Knex,
    tenantId: string,
    userId: string,
    filter: KinerjaFilter,
    scope: KinerjaScope,
    flags: FlagTabel,
    vendorIds: readonly string[] | null,
): Promise<{ labels: string[]; series: number[] }> {
    if (!flags.skor) return { labels: [], series: [] };
    const rows = await batasiVendor(
        reviewBase(knex, tenantId, userId, filter, scope, flags, { finalOnly: true })
            .join('vendor_performance_scores as s', function joinSkor() {
                this.on('s.vendor_performance_review_id', '=', 'r.vendor_performance_review_id')
                    .andOn('s.instansi_id', '=', 'r.instansi_id');
            })
            .join('vendor_performance_criterion as k', function joinKriteria() {
                this.on('k.vendor_performance_criterion_id', '=', 's.vendor_performance_criterion_id')
                    .andOn('k.instansi_id', '=', 's.instansi_id');
            }),
        vendorIds,
    )
        .select('k.criterion_nama as nama')
        .select(knex.raw('ROUND(AVG(s.score_nilai)::numeric, 1) AS nilai'))
        .groupBy('k.criterion_nama')
        .orderByRaw('MIN(k.criterion_urutan) ASC')
        .limit(8);
    const labels: string[] = [];
    const series: number[] = [];
    for (const row of rows as { nama?: unknown; nilai?: unknown }[]) {
        const nama = String(row.nama ?? '').trim();
        if (!nama) continue;
        labels.push(nama);
        series.push(angka(row.nilai));
    }
    return { labels, series };
}

/** Delapan penilaian final terbaru pada populasi tersaring. */
async function muatTerbaru(
    knex: Knex,
    tenantId: string,
    userId: string,
    filter: KinerjaFilter,
    scope: KinerjaScope,
    flags: FlagTabel,
    vendorIds: readonly string[] | null,
): Promise<UlasanSingkat[]> {
    let query = batasiVendor(
        reviewBase(knex, tenantId, userId, filter, scope, flags, { finalOnly: true }),
        vendorIds,
    )
        .select(
            'r.vendor_performance_review_id',
            'r.vendor_id',
            'v.vendor_nama',
            'r.contract_id',
            'r.review_jenis',
            'r.total_score',
        )
        .select(knex.raw('COALESCE(r.finalized_at, r.created_at) AS waktu'));
    if (flags.title) query = query.select('c.contract_title');
    if (flags.nomor) query = query.select('c.contract_nomor');
    const rows = await query
        .orderByRaw('COALESCE(r.finalized_at, r.created_at) DESC')
        .limit(8);
    return (rows as Record<string, unknown>[]).map((row) => {
        const skor = angka(row.total_score);
        return {
            vendor_performance_review_id: String(row.vendor_performance_review_id ?? ''),
            vendor_id: String(row.vendor_id ?? ''),
            vendor_nama: String(row.vendor_nama ?? '').trim() || 'Penyedia tanpa nama',
            contract_id: String(row.contract_id ?? ''),
            contract_title: String(row.contract_title ?? '').trim(),
            contract_nomor: String(row.contract_nomor ?? '').trim(),
            review_jenis: String(row.review_jenis ?? ''),
            jenis_label: labelJenis(row.review_jenis),
            total_score: skor,
            predikat: predikatSkor(skor) ?? 'Perlu Perbaikan',
            waktu: tanggalIso(row.waktu),
        };
    });
}

/** Tahun yang muncul pada penilaian, plus tahun berjalan. */
async function muatTahun(knex: Knex, tenantId: string, scope: KinerjaScope, flags: FlagTabel, userId: string): Promise<number[]> {
    const sekarang = new Date().getFullYear();
    if (!flags.siap || scope.empty) return [sekarang];
    let query = knex('vendor_performance_review as r').where('r.instansi_id', tenantId);
    if (scope.kind === 'pic' && flags.contract) {
        query = query
            .leftJoin('contract as c', function joinContract() {
                this.on('c.contract_id', '=', 'r.contract_id').andOn('c.instansi_id', '=', 'r.instansi_id');
            })
            .where('c.pic_user_id', userId);
    }
    const rows = await query
        .distinct(knex.raw('EXTRACT(YEAR FROM COALESCE(r.finalized_at, r.created_at))::int AS tahun'))
        .whereRaw('COALESCE(r.finalized_at, r.created_at) IS NOT NULL');
    const years = new Set<number>([sekarang]);
    for (const row of rows as { tahun?: unknown }[]) {
        const tahun = angka(row.tahun);
        if (tahun >= 2000 && tahun <= 2100) years.add(tahun);
    }
    return [...years].sort((a, b) => b - a);
}

/** Opsi filter live. */
export async function getKinerjaOptionsLive(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
): Promise<KinerjaOptions> {
    const flags = await muatFlag(knex);
    const scope = sesuaikanScope(await resolveKinerjaScopeLive(knex, userId), flags);
    const tahun = flags.siap ? await muatTahun(knex, tenantId, scope, flags, userId) : [new Date().getFullYear()];
    return {
        data_source: 'live',
        is_dummy: false,
        tahun_options: tahun,
        predikat: PREDIKAT_ORDER.map((label) => ({ value: label, label })),
        jenis: JENIS_OPTIONS.map((item) => ({ value: item.value, label: item.label })),
        scope,
    };
}

/** Seluruh widget live. Kartu dan donut mengabaikan filter predikat. */
export async function getKinerjaSummaryLive(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const filter = parseKinerjaFilter(params);
    const flags = await muatFlag(knex);
    const scope = sesuaikanScope(await resolveKinerjaScopeLive(knex, userId), flags);
    if (!flags.siap || scope.empty) return ringkasanKosong('live', scope, filter);
    const semua = await muatPeringkat(knex, tenantId, userId, filter, scope, flags);
    const tersaring = saringPredikat(semua, filter.predikat);
    const vendorIds = filter.predikat ? tersaring.map((row) => row.vendor_id) : null;
    const [antrean, tren, jenis, indikator, terbaru] = await Promise.all([
        muatAntrean(knex, tenantId, userId, filter, scope, flags),
        muatTren(knex, tenantId, userId, filter, scope, flags, vendorIds),
        muatJenis(knex, tenantId, userId, filter, scope, flags, vendorIds),
        muatIndikator(knex, tenantId, userId, filter, scope, flags, vendorIds),
        muatTerbaru(knex, tenantId, userId, filter, scope, flags, vendorIds),
    ]);
    return susunRingkasan({
        source: 'live',
        scope,
        filter,
        semua,
        tersaring,
        antrean,
        indikator,
        tren,
        jenis,
        terbaru,
    });
}

/** Peringkat berhalaman. Urutan predikat dihitung dulu supaya saringan konsisten dengan kartu. */
export async function getKinerjaRankingLive(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const filter = parseKinerjaFilter(params);
    const flags = await muatFlag(knex);
    const scope = sesuaikanScope(await resolveKinerjaScopeLive(knex, userId), flags);
    if (!flags.siap || scope.empty) return listResponse([], 0, filter.page, filter.limit);
    const semua = await muatPeringkat(knex, tenantId, userId, filter, scope, flags);
    const tersaring = urutkanPeringkat(saringPredikat(semua, filter.predikat), filter.sort_field, filter.sort_order);
    return listResponse(halaman(tersaring, filter.page, filter.limit), tersaring.length, filter.page, filter.limit);
}
