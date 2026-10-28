/**
 * Agregat live beranda admin dari tabel fw_* (bukan impor handler tools / home-developer).
 */
import type { Knex } from 'knex';
import type {
    AdminHomeStats,
    AdminHomeSummary,
    HomeActivityRow,
    HomeAntrianRow,
    HomeKerjaRow,
} from './home-adminDummy.js';
import { bebanKerjaAktifPercent, bebanKerjaSections } from './helpers.js';

/** Nama bulan singkat untuk label aktivitas. */
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Flag tabel/kolom yang dicek sekali per muat beranda. */
type TableFlags = {
    users: boolean;
    modules: boolean;
    sessions: boolean;
    logActivity: boolean;
    sessionLogoutAt: boolean;
    sessionTimeLogout: boolean;
    sessionActive: boolean;
    sessionCreatedAt: boolean;
    sessionGroupId: boolean;
    logCreatedAt: boolean;
    logDate: boolean;
    logUsername: boolean;
    logModule: boolean;
    logAction: boolean;
    logStatus: boolean;
};

/** Baris modul nonaktif untuk daftar kerja. */
type ModuleListRow = {
    module_id?: unknown;
    name?: unknown;
    active?: unknown;
};

/** Baris sesi untuk antrian. */
type SessionListRow = {
    session_id?: unknown;
    user_id?: unknown;
    group_id?: unknown;
    created_at?: unknown;
    time_login?: unknown;
    username?: unknown;
    nama?: unknown;
};

/** Baris jejak fw_log_activity. */
type LogListRow = {
    username?: unknown;
    user_id?: unknown;
    module?: unknown;
    action?: unknown;
    status?: unknown;
    created_at?: unknown;
    date?: unknown;
};

/** ISO timestamp atau null bila nilai tanggal tidak valid. */
function isoTimestamp(value: unknown): string | null {
    if (value == null || value === '') return null;
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Label tanggal Indonesia singkat dari nilai DB. */
function formatWaktuId(value: unknown): string {
    if (value == null || value === '') return '—';
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) return '—';
    const day = date.getUTCDate();
    const month = BULAN_ID[date.getUTCMonth()] ?? String(date.getUTCMonth() + 1);
    return `${day} ${month} ${date.getUTCFullYear()}`;
}

/** Angka aman dari count Postgres. */
function angka(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Nada aktivitas dari status jejak. */
function severityLog(status: string): HomeActivityRow['severity'] {
    const normalized = status.trim().toLowerCase();
    if (normalized === 'ok' || normalized === 'success') return 'success';
    if (normalized === 'error' || normalized === 'fail' || normalized === 'failed') return 'warn';
    return 'info';
}

/** Judul aktivitas dari aksi jejak. */
function titleLog(action: string, moduleId: string): string {
    const aksi = action.trim().toLowerCase();
    if (aksi.includes('login')) return 'Login';
    if (aksi.includes('logout')) return 'Logout';
    if (aksi.includes('update')) return 'Data diperbarui';
    if (aksi.includes('insert') || aksi.includes('create')) return 'Data dibuat';
    if (moduleId) return `Aktivitas ${moduleId}`;
    return 'Aktivitas sistem';
}

/** Cek tabel/kolom fw_* yang dipakai query beranda. */
async function loadTableFlags(knex: Knex): Promise<TableFlags> {
    const [users, modules, sessions, logActivity] = await Promise.all([
        knex.schema.hasTable('fw_users'),
        knex.schema.hasTable('fw_modules'),
        knex.schema.hasTable('fw_sessions'),
        knex.schema.hasTable('fw_log_activity'),
    ]);
    const [sessionLogoutAt, sessionTimeLogout, sessionActive, sessionCreatedAt, sessionGroupId] = sessions
        ? await Promise.all([
              knex.schema.hasColumn('fw_sessions', 'logout_at'),
              knex.schema.hasColumn('fw_sessions', 'time_logout'),
              knex.schema.hasColumn('fw_sessions', 'active'),
              knex.schema.hasColumn('fw_sessions', 'created_at'),
              knex.schema.hasColumn('fw_sessions', 'group_id'),
          ])
        : [false, false, false, false, false];
    const [logCreatedAt, logDate, logUsername, logModule, logAction, logStatus] = logActivity
        ? await Promise.all([
              knex.schema.hasColumn('fw_log_activity', 'created_at'),
              knex.schema.hasColumn('fw_log_activity', 'date'),
              knex.schema.hasColumn('fw_log_activity', 'username'),
              knex.schema.hasColumn('fw_log_activity', 'module'),
              knex.schema.hasColumn('fw_log_activity', 'action'),
              knex.schema.hasColumn('fw_log_activity', 'status'),
          ])
        : [false, false, false, false, false, false];
    return {
        users,
        modules,
        sessions,
        logActivity,
        sessionLogoutAt,
        sessionTimeLogout,
        sessionActive,
        sessionCreatedAt,
        sessionGroupId,
        logCreatedAt,
        logDate,
        logUsername,
        logModule,
        logAction,
        logStatus,
    };
}

/** Profil sapaan dari fw_users saja (tanpa struktur instansi). */
async function loadProfile(knex: Knex, userId: string, flags: TableFlags): Promise<AdminHomeSummary['profile']> {
    const profile: AdminHomeSummary['profile'] = {
        display_name: 'Pengguna',
        unit_nama: 'Admin sistem',
        last_login: null,
    };
    if (!flags.users) return profile;
    /** Baris akun untuk sapaan. */
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null }
        | undefined;
    profile.display_name = String(user?.nama ?? user?.username ?? 'Pengguna').trim() || 'Pengguna';
    profile.last_login = isoTimestamp(user?.last_login);
    return profile;
}

/**
 * Filter sesi hidup: logout_at / time_logout kosong, atau active=1;
 * selain itu jendela created_at 24 jam.
 */
function applyLiveSessionFilter(query: Knex.QueryBuilder, knex: Knex, flags: TableFlags): Knex.QueryBuilder {
    if (flags.sessionLogoutAt) {
        return query.whereNull('s.logout_at');
    }
    if (flags.sessionTimeLogout) {
        return query.whereNull('s.time_logout');
    }
    if (flags.sessionActive) {
        return query.andWhere('s.active', 1);
    }
    if (flags.sessionCreatedAt) {
        return query.where('s.created_at', '>=', knex.raw("NOW() - INTERVAL '24 hours'"));
    }
    return query.whereRaw('1 = 0');
}

/** Kartu perlu tindakan: modul menu yang nonaktif — buka user & group, bukan tools developer. */
function bangunPerluTindakan(nonaktif: number): AdminHomeSummary['perlu_tindakan'] {
    /** Satu kartu bila ada modul menu mati; kosong bila semua aktif. */
    const items: AdminHomeSummary['perlu_tindakan'] = [];
    if (nonaktif > 0) {
        items.push({
            key: 'modul_nonaktif',
            title: 'Modul menu nonaktif',
            desc: 'Ada modul yang tampil di menu tetapi statusnya nonaktif. Tinjau hak akses pengguna dan grup.',
            badge: `${nonaktif} modul`,
            severity: 'warn',
            module_id: 'user-group-management',
        });
    }
    return items;
}

/** Map baris modul nonaktif ke daftar kerja. */
function barisKerja(row: ModuleListRow): HomeKerjaRow {
    const moduleId = String(row.module_id ?? '').trim();
    return {
        module_id: moduleId,
        kode: moduleId || '—',
        judul: String(row.name ?? '').trim() || moduleId || '—',
        status: 'Nonaktif',
        status_severity: 'warn',
    };
}

/** Map baris sesi ke antrian dengan tautan pengelolaan user. */
function barisAntrian(row: SessionListRow): HomeAntrianRow {
    const username = String(row.username ?? '').trim();
    const nama = String(row.nama ?? '').trim();
    const groupId = String(row.group_id ?? '').trim();
    const kode = username || String(row.user_id ?? '').trim() || '—';
    const judul = [nama || kode, groupId].filter(Boolean).join(' · ') || kode;
    return {
        session_id: String(row.session_id ?? ''),
        kode,
        judul,
        created_at: isoTimestamp(row.created_at ?? row.time_login),
        deep_link: '/m/user-group-management',
    };
}

/** Aktivitas fw_log_activity hari ini, limit 8. */
async function loadAktivitas(knex: Knex, flags: TableFlags): Promise<HomeActivityRow[]> {
    if (!flags.logActivity) return [];
    let query = knex('fw_log_activity as l');
    if (flags.logCreatedAt) {
        query = query.whereRaw('l.created_at::date = CURRENT_DATE');
    } else if (flags.logDate) {
        query = query.whereRaw('l.date::date = CURRENT_DATE');
    } else {
        return [];
    }
    const cols: Array<string | Knex.Raw> = [];
    if (flags.logUsername) cols.push('l.username');
    if (flags.logModule) cols.push('l.module');
    if (flags.logAction) cols.push('l.action');
    if (flags.logStatus) cols.push('l.status');
    if (flags.logCreatedAt) cols.push('l.created_at');
    else if (flags.logDate) cols.push('l.date');
    cols.push('l.user_id');
    const orderCol = flags.logCreatedAt ? 'l.created_at' : 'l.date';
    /** Jejak hari ini, dipotong 8. */
    const rows = (await query.orderBy(orderCol, 'desc').limit(8).select(cols)) as LogListRow[];
    return rows.map((row) => {
        const action = String(row.action ?? '').trim();
        const moduleId = String(row.module ?? '').trim();
        const username = String(row.username ?? row.user_id ?? '').trim();
        return {
            title: titleLog(action, moduleId),
            desc: [username, [moduleId, action].filter(Boolean).join(' / ')].filter(Boolean).join(' — ') || 'Jejak sistem',
            waktu: formatWaktuId(row.created_at ?? row.date),
            severity: severityLog(String(row.status ?? '')),
        };
    });
}

/** Agregat beranda admin dari tabel fw_*. */
export async function getAdminHomeSummaryLive(
    knex: Knex,
    ctx: { userId: string },
    _params: Record<string, unknown> = {},
): Promise<AdminHomeSummary> {
    /** Flag keberadaan tabel/kolom fw_* untuk query ini. */
    const flags = await loadTableFlags(knex);
    if (!flags.users || !flags.modules) {
        throw new Error('Tabel sistem tidak tersedia.');
    }

    /** Nama dan last login dari fw_users. */
    const profile = await loadProfile(knex, ctx.userId, flags);

    /** Hitungan pengguna aktif. Galat query utama tidak ditelan. */
    const penggunaRow = (await knex('fw_users').where({ active: 1 }).count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const pengguna_aktif = angka(penggunaRow?.c);

    /** Hitungan modul aktif. Galat query utama tidak ditelan. */
    const modulRow = (await knex('fw_modules').where({ active: 1 }).count({ c: '*' }).first()) as { c?: unknown } | undefined;
    const modul_aktif = angka(modulRow?.c);

    let sesi = 0;
    /** Baris sesi hidup untuk antrian. */
    let antrianRows: SessionListRow[] = [];
    if (flags.sessions) {
        /** Query sesi hidup atau jendela 24 jam (tanpa join). */
        const baseSesi = applyLiveSessionFilter(knex('fw_sessions as s'), knex, flags);
        /** Hitungan sesi hidup atau jendela 24 jam. Galat query utama tidak ditelan. */
        const sesiRow = (await baseSesi.clone().count({ c: '*' }).first()) as { c?: unknown } | undefined;
        sesi = angka(sesiRow?.c);

        const sesiCols = ['s.session_id', 's.user_id', 'u.username as username', 'u.nama as nama'];
        if (flags.sessionGroupId) sesiCols.push('s.group_id');
        if (flags.sessionCreatedAt) sesiCols.push('s.created_at');
        const orderCol = flags.sessionCreatedAt ? 's.created_at' : 's.session_id';
        antrianRows = (await applyLiveSessionFilter(knex('fw_sessions as s'), knex, flags)
            .leftJoin('fw_users as u', 'u.user_id', 's.user_id')
            .orderBy(orderCol, 'desc')
            .limit(8)
            .select(sesiCols)) as SessionListRow[];
    }

    let jejak_hari_ini = 0;
    if (flags.logActivity && (flags.logCreatedAt || flags.logDate)) {
        let jejakQuery = knex('fw_log_activity');
        if (flags.logCreatedAt) {
            jejakQuery = jejakQuery.whereRaw('created_at::date = CURRENT_DATE');
        } else {
            jejakQuery = jejakQuery.whereRaw('date::date = CURRENT_DATE');
        }
        /** Hitungan jejak hari ini. Galat query utama tidak ditelan. */
        const jejakRow = (await jejakQuery.count({ c: '*' }).first()) as { c?: unknown } | undefined;
        jejak_hari_ini = angka(jejakRow?.c);
    }

    /** Empat KPI sistem yang dikirim ke UI. */
    const stats: AdminHomeStats = {
        pengguna_aktif,
        modul_aktif,
        sesi,
        jejak_hari_ini,
    };

    /** Modul onmenu yang nonaktif — sumber perlu tindakan dan daftar kerja. */
    const kerjaRows = (await knex('fw_modules')
        .where({ active: 0, onmenu: 1 })
        .orderBy('name', 'asc')
        .limit(8)
        .select('module_id', 'name', 'active')) as ModuleListRow[];

    /** Jumlah modul menu nonaktif untuk badge perlu tindakan. */
    const nonaktifRow = (await knex('fw_modules').where({ active: 0, onmenu: 1 }).count({ c: '*' }).first()) as
        | { c?: unknown }
        | undefined;
    const nonaktif = angka(nonaktifRow?.c);

    /** Jejak fw_log_activity hari ini, dipotong 8. */
    const aktivitas = await loadAktivitas(knex, flags);

    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: bangunPerluTindakan(nonaktif),
        daftar_kerja: kerjaRows.map((row) => barisKerja(row)),
        antrian: antrianRows.map((row) => barisAntrian(row)),
        aktivitas,
    };
}
