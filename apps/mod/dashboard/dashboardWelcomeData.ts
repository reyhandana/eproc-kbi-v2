import type { Knex } from 'knex';

export type RoleView = 'developer' | 'generic';

/** Peran tampilan dashboard dari grup RBAC aktif. */
export function mapRoleView(activeGroupId: string, isAdmin: boolean): RoleView {
    if (isAdmin && (activeGroupId === '' || activeGroupId === 'developer')) {
        return 'developer';
    }
    const g = activeGroupId.trim();
    if (g === 'developer') {
        return 'developer';
    }
    return 'generic';
}

/** Grup efektif untuk payload dashboard (validasi keanggotaan). */
export async function resolveEffectiveGroupId(
    knex: Knex,
    userId: string,
    requested: unknown,
): Promise<string> {
    const req = typeof requested === 'string' ? requested.trim() : '';
    if (req !== '' && req !== '*') {
        const member = await knex('fw_group_has_users').where({ user_id: userId, group_id: req }).first();
        if (member !== undefined) {
            return req;
        }
    }
    const row = await knex('fw_group_has_users').where({ user_id: userId }).orderBy('group_id').first();
    return row !== undefined ? String((row as { group_id: string }).group_id) : '';
}

/** Ambil nilai count dari hasil Knex `.count()`. */
function readCount(rows: Record<string, unknown>[]): number {
    const row = rows[0];
    if (row === undefined) {
        return 0;
    }
    return Number(Object.values(row)[0] ?? 0);
}

/** Hitung baris aktif (kolom `active = 1`). */
async function countActive(knex: Knex, table: string): Promise<number> {
    return readCount(await knex(table).where('active', 1).count('* as c'));
}

/** Batas awal bulan kalender lokal server (YYYY-MM-01). */
function monthStartIso(monthsAgo = 0): string {
    const d = new Date();
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    d.setMonth(d.getMonth() - monthsAgo);
    return d.toISOString().slice(0, 10);
}

/**
 * Persentase pertumbuhan total aktif vs jumlah yang sudah ada di awal bulan ini.
 * Null jika tidak ada basis pembanding.
 */
async function momTrendPct(knex: Knex, table: string, currentTotal: number): Promise<number | null> {
    const startThisMonth = monthStartIso(0);
    const prevRows = await knex(table)
        .where('active', 1)
        .andWhere((qb) => {
            void qb.whereNull('created_at').orWhere('created_at', '<', startThisMonth);
        })
        .count('* as c');
    const prev = readCount(prevRows);
    if (prev <= 0) {
        return currentTotal > 0 ? 100 : null;
    }
    return Math.round(((currentTotal - prev) / prev) * 100);
}

/** Jumlah record baru per bulan (6 bulan terakhir) untuk sparkline. */
async function monthlySparkline(knex: Knex, table: string, months = 6): Promise<number[]> {
    const tasks = Array.from({ length: months }, (_, idx) => {
        const i = months - 1 - idx;
        const from = monthStartIso(i);
        let q = knex(table)
            .where('active', 1)
            .whereNotNull('created_at')
            .andWhere('created_at', '>=', from);
        if (i > 0) {
            q = q.andWhere('created_at', '<', monthStartIso(i - 1));
        }
        return q.count('* as c').then((rows: Record<string, unknown>[]) => readCount(rows));
    });
    return Promise.all(tasks);
}

/** Satu kartu statistik platform + tren + sparkline. */
export type PlatformStatCard = {
    total: number;
    trend_pct: number | null;
    sparkline: number[];
};

/** Statistik platform FW untuk peran developer. */
export async function fetchPlatformStats(knex: Knex) {
    const [totalUsers, totalGroups, totalModules] = await Promise.all([
        countActive(knex, 'fw_users'),
        countActive(knex, 'fw_groups'),
        knex('fw_modules')
            .where('active', 1)
            .count('* as c')
            .then((r: Record<string, unknown>[]) => readCount(r)),
    ]);

    const [usersTrend, groupsTrend, modulesTrend, usersSpark, groupsSpark, modulesSpark] =
        await Promise.all([
            momTrendPct(knex, 'fw_users', totalUsers),
            momTrendPct(knex, 'fw_groups', totalGroups),
            momTrendPct(knex, 'fw_modules', totalModules),
            monthlySparkline(knex, 'fw_users'),
            monthlySparkline(knex, 'fw_groups'),
            monthlySparkline(knex, 'fw_modules'),
        ]);

    return {
        total_users: totalUsers,
        total_groups: totalGroups,
        total_modules: totalModules,
        users: { total: totalUsers, trend_pct: usersTrend, sparkline: usersSpark } satisfies PlatformStatCard,
        groups: { total: totalGroups, trend_pct: groupsTrend, sparkline: groupsSpark } satisfies PlatformStatCard,
        modules: { total: totalModules, trend_pct: modulesTrend, sparkline: modulesSpark } satisfies PlatformStatCard,
    };
}

/** Query fw_berita published yang sedang dalam jendela publish_start … publish_end. */
function queryBeritaInPublishWindow(knex: Knex) {
    const now = knex.fn.now();
    return knex('fw_berita')
        .where({ status: 'published' })
        .where((b) => {
            void b.whereNull('publish_start').orWhere('publish_start', '<=', now);
        })
        .where((b) => {
            void b.whereNull('publish_end').orWhere('publish_end', '>=', now);
        });
}

/** Konten publik dari fw_berita (tanpa tenant koperasi). */
export async function fetchPublicContentFeed(knex: Knex) {
    let pengumuman: Record<string, unknown>[] = [];
    let berita: Record<string, unknown>[] = [];
    try {
        [pengumuman, berita] = await Promise.all([
            queryBeritaInPublishWindow(knex)
                .andWhere({ jenis: 'pengumuman' })
                .orderBy('pinned', 'desc')
                .orderBy('publish_start', 'desc')
                .orderBy('published_at', 'desc')
                .limit(4)
                .select('id', 'judul', 'ringkasan', 'gambar_url', 'published_at', 'publish_start', 'publish_end', 'jenis'),
            queryBeritaInPublishWindow(knex)
                .whereIn('jenis', ['berita', 'blog'])
                .orderBy('pinned', 'desc')
                .orderBy('publish_start', 'desc')
                .orderBy('published_at', 'desc')
                .limit(4)
                .select('id', 'judul', 'ringkasan', 'gambar_url', 'published_at', 'publish_start', 'publish_end', 'jenis'),
        ]);
    } catch {
        pengumuman = [];
        berita = [];
    }
    return { pengumuman, berita };
}
