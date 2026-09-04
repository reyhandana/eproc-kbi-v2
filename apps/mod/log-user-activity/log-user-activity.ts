import type { Knex } from 'knex';
import { applyKeywordIlike, escapeLikeFragment, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas retensi log untuk pesan UI (hari). */
const LOG_RETENTION_DAYS = 90;

type ActivityMeta = {
    label: string;
    type: string;
    dot_severity: string;
    is_risky: boolean;
};

/** Normalisasi status log ke label UI. */
function normalizeStatusLabel(status: unknown): { label: string; severity: string } {
    const raw = String(status ?? '').trim().toLowerCase();
    if (raw === '' || raw === 'ok' || raw === 'success' || raw === 'berhasil') {
        return { label: 'Berhasil', severity: 'success' };
    }
    return { label: 'Gagal', severity: 'danger' };
}

/** Klasifikasi aktivitas dari action_id + status. */
function resolveActivityMeta(actionId: string, status: unknown): ActivityMeta {
    const a = actionId.toLowerCase();
    const st = String(status ?? '').trim().toLowerCase();
    const ok = st === '' || st === 'ok' || st === 'success' || st === 'berhasil';

    if (a.includes('login') || a === 'auth_login' || a === 'user_login') {
        if (ok) {
            return { label: 'Login Berhasil', type: 'login_ok', dot_severity: 'info', is_risky: false };
        }
        return { label: 'Login Gagal', type: 'login_fail', dot_severity: 'danger', is_risky: true };
    }
    if (a.includes('delete') || a.includes('hapus') || a.includes('remove')) {
        return { label: 'Hapus Data', type: 'delete', dot_severity: 'help', is_risky: !ok };
    }
    if (a.includes('insert') || a.includes('create') || a.includes('tambah') || a.includes('add')) {
        return { label: 'Buat Data', type: 'create', dot_severity: 'info', is_risky: !ok };
    }
    if (a.includes('update') || a.includes('edit') || a.includes('ubah') || a.includes('save')) {
        return { label: 'Ubah Data', type: 'update', dot_severity: 'info', is_risky: !ok };
    }
    if (a.includes('approve') || a.includes('verifikasi') || a.includes('approval') || a.includes('setuju')) {
        return { label: 'Approval', type: 'approval', dot_severity: 'success', is_risky: !ok };
    }
    const human = actionId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return { label: human, type: 'other', dot_severity: 'secondary', is_risky: !ok };
}

/** Ekstrak versi browser dari string user-agent. */
function extractBrowserVersion(ua: string, browser: string): string {
    if (browser === 'Edge') {
        const m = ua.match(/Edg\/([\d.]+)/i);
        return m?.[1]?.split('.')[0] ?? '';
    }
    if (browser === 'Chrome') {
        const m = ua.match(/Chrome\/([\d.]+)/i);
        return m?.[1]?.split('.')[0] ?? '';
    }
    if (browser === 'Firefox') {
        const m = ua.match(/Firefox\/([\d.]+)/i);
        return m?.[1]?.split('.')[0] ?? '';
    }
    if (browser === 'Safari') {
        const m = ua.match(/Version\/([\d.]+)/i);
        return m?.[1]?.split('.')[0] ?? '';
    }
    return '';
}

/** Ringkas user-agent menjadi browser + OS untuk kolom perangkat. */
function parseUserAgent(ua: unknown): { browser: string; browser_version: string; os: string; label: string } {
    const s = String(ua ?? '').trim();
    if (s === '') {
        return { browser: '—', browser_version: '', os: '—', label: '—' };
    }
    let browser = 'Lainnya';
    if (/Edg\//i.test(s)) browser = 'Edge';
    else if (/Chrome\//i.test(s) && !/Edg\//i.test(s)) browser = 'Chrome';
    else if (/Firefox\//i.test(s)) browser = 'Firefox';
    else if (/Safari\//i.test(s) && !/Chrome/i.test(s)) browser = 'Safari';

    const browserVersion = extractBrowserVersion(s, browser);

    let os = 'Lainnya';
    if (/Windows NT 10\.0/i.test(s)) os = 'Windows 10';
    else if (/Windows NT 11\.0/i.test(s)) os = 'Windows 11';
    else if (/Android/i.test(s)) {
        const m = s.match(/Android\s+([\d.]+)/i);
        os = m ? `Android ${m[1]}` : 'Android';
    } else if (/iPhone|iPad|iOS/i.test(s)) os = 'iOS';
    else if (/Mac OS X/i.test(s)) os = 'macOS';
    else if (/Linux/i.test(s)) os = 'Linux';

    const browserLabel = browserVersion !== '' ? `${browser} ${browserVersion}` : browser;
    return { browser, browser_version: browserVersion, os, label: `${browserLabel} · ${os}` };
}

/** Ringkas payload JSON log untuk kolom detail. */
function summarizeDetail(actionDesc: string, data: unknown): string {
    const base = actionDesc.trim();
    if (data === null || data === undefined || data === '') {
        return base || '—';
    }
    const raw = String(data).trim();
    if (raw === '') {
        return base || '—';
    }
    try {
        const parsed = JSON.parse(raw) as unknown;
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
            const o = parsed as Record<string, unknown>;
            const keys = ['message', 'detail', 'nama', 'name', 'id', 'sm_id', 'sk_id', 'user_id'];
            for (const k of keys) {
                if (o[k] !== undefined && o[k] !== null && String(o[k]).trim() !== '') {
                    const frag = `${k}: ${String(o[k])}`;
                    return base ? `${base} — ${frag}` : frag;
                }
            }
            const compact = JSON.stringify(o);
            if (compact.length <= 120) {
                return base ? `${base} — ${compact}` : compact;
            }
            return base ? `${base} — ${compact.slice(0, 117)}…` : `${compact.slice(0, 117)}…`;
        }
    } catch {
        // bukan JSON — pakai teks mentah
    }
    if (raw.length <= 140) {
        return base ? `${base} — ${raw}` : raw;
    }
    return base ? `${base} — ${raw.slice(0, 137)}…` : `${raw.slice(0, 137)}…`;
}

/** Query dasar join log aktivitas + sesi + modul + aksi + user. */
function baseLogQuery(knex: Knex) {
    return knex('fw_log_activity as t1')
        .leftJoin('fw_sessions as s', 's.session_id', 't1.session_id')
        .leftJoin('fw_modules as m', 'm.module_id', 't1.module')
        .leftJoin('fw_actions as a', function joinActions() {
            this.on('a.module_id', '=', 't1.module').andOn('a.action_id', '=', 't1.action');
        })
        .leftJoin('fw_users as u', 'u.user_id', 't1.user_id');
}

/** Terapkan filter daftar log dari payload UI. */
function applyLogFilters(q: Knex.QueryBuilder, params: Record<string, unknown>): Knex.QueryBuilder {
    const moduleId = String(params.module_id ?? '').trim();
    if (moduleId !== '') {
        void q.where('t1.module', moduleId);
    }

    const actionId = String(params.action_id ?? '').trim();
    if (actionId !== '') {
        void q.where('t1.action', actionId);
    }

    const userId = String(params.user_id ?? '').trim();
    if (userId !== '') {
        void q.where('t1.user_id', userId);
    }

    const activityType = String(params.activity_type ?? '').trim();
    if (activityType !== '') {
        void q.where((b) => {
            if (activityType === 'login_ok') {
                void b.where('t1.action', 'ilike', '%login%').where((b2) => {
                    void b2.whereNull('t1.status').orWhere('t1.status', 'ilike', 'ok').orWhere('t1.status', '');
                });
            } else if (activityType === 'login_fail') {
                void b.where('t1.action', 'ilike', '%login%').whereNot((b2) => {
                    void b2.whereNull('t1.status').orWhere('t1.status', 'ilike', 'ok').orWhere('t1.status', '');
                });
            } else if (activityType === 'delete') {
                void b.where((b2) => {
                    void b2
                        .where('t1.action', 'ilike', '%delete%')
                        .orWhere('t1.action', 'ilike', '%hapus%')
                        .orWhere('t1.action', 'ilike', '%remove%');
                });
            } else if (activityType === 'create') {
                void b.where((b2) => {
                    void b2
                        .where('t1.action', 'ilike', '%insert%')
                        .orWhere('t1.action', 'ilike', '%create%')
                        .orWhere('t1.action', 'ilike', '%tambah%')
                        .orWhere('t1.action', 'ilike', '%add%');
                });
            } else if (activityType === 'update') {
                void b.where((b2) => {
                    void b2
                        .where('t1.action', 'ilike', '%update%')
                        .orWhere('t1.action', 'ilike', '%edit%')
                        .orWhere('t1.action', 'ilike', '%ubah%')
                        .orWhere('t1.action', 'ilike', '%save%');
                });
            } else if (activityType === 'approval') {
                void b.where((b2) => {
                    void b2
                        .where('t1.action', 'ilike', '%approve%')
                        .orWhere('t1.action', 'ilike', '%verifikasi%')
                        .orWhere('t1.action', 'ilike', '%approval%')
                        .orWhere('t1.action', 'ilike', '%setuju%');
                });
            } else if (activityType === 'risky') {
                void b.where((b2) => {
                    void b2.whereNot((b3) => {
                        void b3.whereNull('t1.status').orWhere('t1.status', 'ilike', 'ok').orWhere('t1.status', '');
                    });
                });
            }
        });
    }

    const statusFilter = String(params.status ?? '').trim().toLowerCase();
    if (statusFilter === 'ok') {
        void q.where((b) => {
            void b.whereNull('t1.status').orWhere('t1.status', 'ilike', 'ok').orWhere('t1.status', '');
        });
    } else if (statusFilter === 'fail') {
        void q.whereNot((b) => {
            void b.whereNull('t1.status').orWhere('t1.status', 'ilike', 'ok').orWhere('t1.status', '');
        });
    }

    const tglFrom = String(params.tgl_from ?? params.mulai ?? '').trim();
    if (tglFrom !== '') {
        void q.whereRaw('t1.date::date >= ?::date', [tglFrom.slice(0, 10)]);
    }
    const tglTo = String(params.tgl_to ?? params.selesai ?? '').trim();
    if (tglTo !== '') {
        void q.whereRaw('t1.date::date <= ?::date', [tglTo.slice(0, 10)]);
    }

    const keyword = String(params.keyword ?? params.filter ?? '').trim();
    if (keyword !== '') {
        const kw = `%${escapeLikeFragment(keyword)}%`;
        void q.where((b) => {
            void b
                .where('t1.username', 'ilike', kw)
                .orWhere('u.nama', 'ilike', kw)
                .orWhere('t1.module', 'ilike', kw)
                .orWhere('m.name', 'ilike', kw)
                .orWhere('t1.action', 'ilike', kw)
                .orWhere('a.description', 'ilike', kw)
                .orWhere('t1.remote_addr', 'ilike', kw)
                .orWhere('t1.data', 'ilike', kw);
        });
    }

    return q;
}

/** Ambil nama grup user (CSV) untuk satu user_id. */
async function loadUserGroupLabels(knex: Knex, userIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (userIds.length === 0) {
        return map;
    }
    const rows = await knex('fw_group_has_users as gu')
        .join('fw_groups as g', 'g.group_id', 'gu.group_id')
        .whereIn('gu.user_id', userIds)
        .groupBy('gu.user_id')
        .select('gu.user_id')
        .select(knex.raw("string_agg(g.name, ', ' ORDER BY g.name) as group_names"));
    for (const row of rows as Record<string, unknown>[]) {
        map.set(String(row.user_id), String(row.group_names ?? ''));
    }
    return map;
}

/** Transform baris query ke payload baris tabel UI. */
function mapLogRow(
    row: Record<string, unknown>,
    groupMap: Map<string, string>,
): Record<string, unknown> {
    const actionId = String(row.action ?? '');
    const actionDesc = String(row.action_desc ?? '');
    const meta = resolveActivityMeta(actionId, row.status);
    const statusUi = normalizeStatusLabel(row.status);
    const device = parseUserAgent(row.user_agent);
    const userId = String(row.user_id ?? '');
    const groups = groupMap.get(userId) ?? '';

    return {
        id: Number(row.id),
        date: row.date != null ? String(row.date) : null,
        user_id: userId,
        username: String(row.username ?? ''),
        nama: String(row.nama ?? row.username ?? ''),
        avatar: row.avatar != null ? String(row.avatar) : null,
        role_label: groups || (Number(row.isadmin) === 1 ? 'Administrator' : 'User'),
        activity_label: meta.label,
        activity_type: meta.type,
        activity_dot_severity: meta.dot_severity,
        module_id: String(row.module ?? ''),
        module_name: String(row.module_name ?? row.module ?? ''),
        module_icon: row.module_icon != null ? String(row.module_icon) : null,
        action_id: actionId,
        action_desc: actionDesc,
        detail: summarizeDetail(actionDesc, row.data),
        data_raw: row.data != null ? String(row.data) : null,
        remote_addr: row.remote_addr != null ? String(row.remote_addr) : '',
        device_browser: device.browser,
        device_browser_version: device.browser_version,
        device_os: device.os,
        device_label: device.label,
        status: row.status != null ? String(row.status) : 'ok',
        status_label: statusUi.label,
        status_severity: statusUi.severity,
        is_risky: meta.is_risky,
        session_id: row.session_id != null ? String(row.session_id) : null,
    };
}

/** Daftar log aktivitas dengan paginasi server-side. */
async function dataList(knex: Knex, params: Record<string, unknown>) {
    const { page, limit, offset } = parsePageLimit(params, 10);

    let q = baseLogQuery(knex);
    q = applyLogFilters(q, params);

    const countRow = await q.clone().clearOrder().count('t1.id as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

    const rows = await q
        .clone()
        .orderBy('t1.date', 'desc')
        .limit(limit)
        .offset(offset)
        .select(
            't1.id',
            't1.date',
            't1.session_id',
            't1.user_id',
            't1.username',
            't1.module',
            't1.action',
            't1.status',
            't1.data',
            't1.remote_addr',
            'm.name as module_name',
            'm.icon as module_icon',
            'a.description as action_desc',
            'u.nama',
            'u.avatar',
            'u.isadmin',
            's.user_agent',
        );

    const userIds = [...new Set((rows as Record<string, unknown>[]).map((r) => String(r.user_id ?? '')).filter(Boolean))];
    const [groupMap] = await Promise.all([
        loadUserGroupLabels(knex, userIds),
    ]);
    const items = (rows as Record<string, unknown>[]).map((r) => mapLogRow(r, groupMap));

    return listResponse(items, total, page, limit);
}

/** Ringkasan KPI dashboard log aktivitas. */
async function dataSummary(knex: Knex, params: Record<string, unknown>) {
    let baseQ = baseLogQuery(knex);
    baseQ = applyLogFilters(baseQ, params);

    const totalRow = await baseQ.clone().clearOrder().count('t1.id as c').first();
    const total = Number((totalRow as Record<string, unknown> | undefined)?.c ?? 0);

    const usersTodayRow = await knex('fw_log_activity as t1')
        .whereRaw('t1.date::date = CURRENT_DATE')
        .countDistinct('t1.user_id as c')
        .first();
    const usersToday = Number((usersTodayRow as Record<string, unknown> | undefined)?.c ?? 0);

    const usersYesterdayRow = await knex('fw_log_activity as t1')
        .whereRaw("t1.date::date = CURRENT_DATE - INTERVAL '1 day'")
        .countDistinct('t1.user_id as c')
        .first();
    const usersYesterday = Number((usersYesterdayRow as Record<string, unknown> | undefined)?.c ?? 0);

    const actTodayRow = await knex('fw_log_activity as t1').whereRaw('t1.date::date = CURRENT_DATE').count('t1.id as c').first();
    const actToday = Number((actTodayRow as Record<string, unknown> | undefined)?.c ?? 0);

    const actYesterdayRow = await knex('fw_log_activity as t1')
        .whereRaw("t1.date::date = CURRENT_DATE - INTERVAL '1 day'")
        .count('t1.id as c')
        .first();
    const actYesterday = Number((actYesterdayRow as Record<string, unknown> | undefined)?.c ?? 0);

    const riskyRow = await baseQ
        .clone()
        .clearOrder()
        .whereNot((b) => {
            void b.whereNull('t1.status').orWhere('t1.status', 'ilike', 'ok').orWhere('t1.status', '');
        })
        .count('t1.id as c')
        .first();
    const risky = Number((riskyRow as Record<string, unknown> | undefined)?.c ?? 0);

    const avgRow = await knex('fw_log_activity as t1')
        .whereRaw("t1.date::date >= CURRENT_DATE - INTERVAL '29 days'")
        .select(knex.raw('COUNT(*)::float / 30.0 as avg_daily'))
        .first();
    const avgDaily = Math.round(Number((avgRow as Record<string, unknown> | undefined)?.avg_daily ?? 0));

    const pct = (cur: number, prev: number): number | null => {
        if (prev <= 0) {
            return cur > 0 ? 100 : null;
        }
        return Math.round(((cur - prev) / prev) * 1000) / 10;
    };

    return {
        retention_days: LOG_RETENTION_DAYS,
        total_aktivitas: total,
        user_aktif_hari_ini: usersToday,
        user_aktif_pct: pct(usersToday, usersYesterday),
        aktivitas_hari_ini: actToday,
        aktivitas_hari_ini_pct: pct(actToday, actYesterday),
        aktivitas_berisiko: risky,
        rata_rata_harian: avgDaily,
    };
}

/** Detail satu baris log (dialog). */
async function dataDetail(knex: Knex, params: Record<string, unknown>) {
    const id = Number(params.id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
        throw new Error('ERR_VALIDATE_422: id log wajib');
    }
    const row = await baseLogQuery(knex)
        .where('t1.id', id)
        .first(
            't1.id',
            't1.date',
            't1.session_id',
            't1.user_id',
            't1.username',
            't1.module',
            't1.action',
            't1.status',
            't1.data',
            't1.remote_addr',
            't1.client_addr',
            'm.name as module_name',
            'm.icon as module_icon',
            'a.description as action_desc',
            'u.nama',
            'u.avatar',
            'u.isadmin',
            's.user_agent',
            's.ip_address',
        );
    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: log tidak ditemukan');
    }
    const uid = String((row as Record<string, unknown>).user_id ?? '');
    const groupMap = await loadUserGroupLabels(knex, [uid]);
    return mapLogRow(row as Record<string, unknown>, groupMap);
}

/** Picklist modul untuk filter. */
async function picklistModules(knex: Knex, params: Record<string, unknown>) {
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('fw_modules').where({ active: 1 }).orderBy('name');
    if (keyword !== '') {
        q = applyKeywordIlike(q, keyword, ['module_id', 'name', 'menu']);
    }
    const rows = await q.limit(500).select('module_id', 'name', 'icon');
    return (rows as Record<string, unknown>[]).map((r) => ({
        module_id: String(r.module_id),
        name: String(r.name ?? ''),
        icon: r.icon != null ? String(r.icon) : null,
        label: `${String(r.name ?? r.module_id)} (${String(r.module_id)})`,
    }));
}

/** Picklist aksi (opsional filter modul). */
async function picklistActions(knex: Knex, params: Record<string, unknown>) {
    const moduleId = String(params.module_id ?? '').trim();
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('fw_actions').orderBy('module_id').orderBy('action_id');
    if (moduleId !== '') {
        q = q.where('module_id', moduleId);
    }
    if (keyword !== '') {
        q = applyKeywordIlike(q, keyword, ['action_id', 'description', 'module_id']);
    }
    const rows = await q.limit(500).select('module_id', 'action_id', 'description');
    return (rows as Record<string, unknown>[]).map((r) => ({
        module_id: String(r.module_id),
        action_id: String(r.action_id),
        description: String(r.description ?? ''),
        label: `${String(r.action_id)} — ${String(r.description ?? r.action_id)}`,
    }));
}

/** Picklist user untuk filter. */
async function picklistUsers(knex: Knex, params: Record<string, unknown>) {
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('fw_users').where({ active: 1 }).orderBy('nama');
    if (keyword !== '') {
        q = applyKeywordIlike(q, keyword, ['user_id', 'username', 'nama', 'email']);
    }
    const rows = await q.limit(300).select('user_id', 'username', 'nama', 'avatar');
    return (rows as Record<string, unknown>[]).map((r) => ({
        user_id: String(r.user_id),
        username: String(r.username ?? ''),
        nama: String(r.nama ?? ''),
        avatar: r.avatar != null ? String(r.avatar) : null,
        label: `${String(r.nama ?? r.username)} (${String(r.username ?? r.user_id)})`,
    }));
}

/** Export CSV (maks 5000 baris) sesuai filter aktif. */
async function dataExport(knex: Knex, params: Record<string, unknown>) {
    const limit = Math.min(Math.max(Number(params.limit ?? 5000) || 5000, 1), 5000);
    let q = baseLogQuery(knex);
    q = applyLogFilters(q, params);
    const rows = await q
        .clone()
        .orderBy('t1.date', 'desc')
        .limit(limit)
        .select(
            't1.id',
            't1.date',
            't1.user_id',
            't1.username',
            't1.module',
            't1.action',
            't1.status',
            't1.data',
            't1.remote_addr',
            'm.name as module_name',
            'a.description as action_desc',
            'u.nama',
            's.user_agent',
        );
    const userIds = [...new Set((rows as Record<string, unknown>[]).map((r) => String(r.user_id ?? '')).filter(Boolean))];
    const [groupMap] = await Promise.all([
        loadUserGroupLabels(knex, userIds),
    ]);
    const items = (rows as Record<string, unknown>[]).map((r) => mapLogRow(r, groupMap));
    return { rows: items, count: items.length, retention_days: LOG_RETENTION_DAYS };
}

export default {
    async handle(
        knex: Knex,
        ctx: Ctx,
        option: string,
        action: string,
        params: Record<string, unknown>,
    ): Promise<unknown> {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        if (option === 'data' && action === 'list') {
            return dataList(knex, params);
        }
        if (option === 'data' && action === 'summary') {
            return dataSummary(knex, params);
        }
        if (option === 'data' && action === 'detail') {
            return dataDetail(knex, params);
        }
        if (option === 'data' && action === 'export') {
            return dataExport(knex, params);
        }
        if (option === 'picklist' && action === 'modules') {
            return picklistModules(knex, params);
        }
        if (option === 'picklist' && action === 'actions') {
            return picklistActions(knex, params);
        }
        if (option === 'picklist' && action === 'users') {
            return picklistUsers(knex, params);
        }

        throw new Error('ERR_ACTION_404: Action tidak dikenal');
    },
};
