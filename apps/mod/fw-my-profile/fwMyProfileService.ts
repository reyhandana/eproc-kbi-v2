import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { escapeLikeFragment, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';

type ActionRow = { module_id: string; action_id: string };

/** Normalisasi status log ke label UI. */
function normalizeStatusLabel(status: unknown): { label: string; severity: string } {
  const raw = String(status ?? '').trim().toLowerCase();
  if (raw === '' || raw === 'ok' || raw === 'success' || raw === 'berhasil') {
    return { label: 'Berhasil', severity: 'success' };
  }
  return { label: 'Gagal', severity: 'danger' };
}

/** Klasifikasi aktivitas dari action_id + status. */
function resolveActivityMeta(actionId: string, status: unknown): { label: string; type: string } {
  const a = actionId.toLowerCase();
  const st = String(status ?? '').trim().toLowerCase();
  const ok = st === '' || st === 'ok' || st === 'success' || st === 'berhasil';

  if (a.includes('login') || a === 'auth_login' || a === 'user_login') {
    return ok ? { label: 'Login Berhasil', type: 'login_ok' } : { label: 'Login Gagal', type: 'login_fail' };
  }
  if (a.includes('delete') || a.includes('hapus')) return { label: 'Hapus Data', type: 'delete' };
  if (a.includes('insert') || a.includes('create') || a.includes('tambah')) return { label: 'Buat Data', type: 'create' };
  if (a.includes('update') || a.includes('edit') || a.includes('ubah')) return { label: 'Ubah Data', type: 'update' };
  if (a.includes('approve') || a.includes('verifikasi')) return { label: 'Approval', type: 'approval' };
  const human = actionId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return { label: human, type: 'other' };
}

/** Ringkas user-agent menjadi label perangkat. */
function parseUserAgentLabel(ua: unknown): string {
  const s = String(ua ?? '').trim();
  if (s === '') return '—';
  let browser = 'Lainnya';
  if (/Edg\//i.test(s)) browser = 'Edge';
  else if (/Chrome\//i.test(s) && !/Edg\//i.test(s)) browser = 'Chrome';
  else if (/Firefox\//i.test(s)) browser = 'Firefox';
  else if (/Safari\//i.test(s) && !/Chrome/i.test(s)) browser = 'Safari';
  let os = 'Lainnya';
  if (/Windows NT 10/i.test(s)) os = 'Windows 10';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/iPhone|iPad/i.test(s)) os = 'iOS';
  else if (/Mac OS X/i.test(s)) os = 'macOS';
  else if (/Linux/i.test(s)) os = 'Linux';
  return `${browser} · ${os}`;
}

/** Ringkas payload log untuk kolom detail. */
function summarizeDetail(actionDesc: string, data: unknown): string {
  const base = actionDesc.trim();
  if (data === null || data === undefined || data === '') return base || '—';
  const raw = String(data).trim();
  if (raw === '') return base || '—';
  if (raw.length <= 120) return base ? `${base} — ${raw}` : raw;
  return base ? `${base} — ${raw.slice(0, 117)}…` : `${raw.slice(0, 117)}…`;
}

/** Daftar log aktivitas hanya untuk user login (paginasi). */
export async function listMyActivityLog(
  knex: Knex,
  userId: string,
  params: Record<string, unknown>,
) {
  const { page, limit, offset } = parsePageLimit(params, 10);
  const keyword = String(params.keyword ?? '').trim();

  let q = knex('fw_log_activity as t1')
    .leftJoin('fw_sessions as s', 's.session_id', 't1.session_id')
    .leftJoin('fw_modules as m', 'm.module_id', 't1.module')
    .leftJoin('fw_actions as a', function joinActions() {
      this.on('a.module_id', '=', 't1.module').andOn('a.action_id', '=', 't1.action');
    })
    .where('t1.user_id', userId);

  if (keyword !== '') {
    const kw = `%${escapeLikeFragment(keyword)}%`;
    q = q.where((b) => {
      void b
        .where('t1.module', 'ilike', kw)
        .orWhere('m.name', 'ilike', kw)
        .orWhere('t1.action', 'ilike', kw)
        .orWhere('a.description', 'ilike', kw)
        .orWhere('t1.remote_addr', 'ilike', kw)
        .orWhere('t1.data', 'ilike', kw);
    });
  }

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
      't1.module',
      't1.action',
      't1.status',
      't1.data',
      't1.remote_addr',
      'm.name as module_name',
      'm.icon as module_icon',
      'a.description as action_desc',
      's.user_agent',
    );

  const items = (rows as Record<string, unknown>[]).map((row) => {
    const actionId = String(row.action ?? '');
    const meta = resolveActivityMeta(actionId, row.status);
    const statusUi = normalizeStatusLabel(row.status);
    return {
      id: Number(row.id),
      date: row.date != null ? String(row.date) : null,
      activity_label: meta.label,
      activity_type: meta.type,
      module_id: String(row.module ?? ''),
      module_name: String(row.module_name ?? row.module ?? ''),
      module_icon: row.module_icon != null ? String(row.module_icon) : null,
      action_id: actionId,
      detail: summarizeDetail(String(row.action_desc ?? ''), row.data),
      remote_addr: row.remote_addr != null ? String(row.remote_addr) : '',
      device_label: parseUserAgentLabel(row.user_agent),
      status_label: statusUi.label,
      status_severity: statusUi.severity,
    };
  });

  return listResponse(items, total, page, limit);
}

/** Gabungkan action efektif user dari grup + override user. */
async function loadEffectiveActions(knex: Knex, userId: string): Promise<ActionRow[]> {
  const raw = await knex.raw(
    `(SELECT gha.module_id AS module_id, gha.action_id AS action_id
      FROM fw_group_has_users AS ghu
      INNER JOIN fw_group_has_actions AS gha ON ghu.group_id = gha.group_id
      WHERE ghu.user_id = ?)
     UNION
     (SELECT module_id, action_id FROM fw_user_has_actions WHERE user_id = ?)`,
    [userId, userId],
  );

  let rows: Record<string, unknown>[] = [];
  const rawAny = raw as { rows?: Record<string, unknown>[] } | Record<string, unknown>[][];
  if (rawAny && !Array.isArray(rawAny) && Array.isArray(rawAny.rows)) {
    rows = rawAny.rows;
  } else if (Array.isArray(raw) && Array.isArray(raw[0])) {
    rows = raw[0] as Record<string, unknown>[];
  }

  const seen = new Set<string>();
  const actions: ActionRow[] = [];
  for (const r of rows) {
    const moduleId = String(r.module_id ?? '');
    const actionId = String(r.action_id ?? '');
    const k = `${moduleId}\0${actionId}`;
    if (!moduleId || !actionId || seen.has(k)) continue;
    seen.add(k);
    actions.push({ module_id: moduleId, action_id: actionId });
  }
  actions.sort((a, b) => {
    const c = a.module_id.localeCompare(b.module_id);
    return c !== 0 ? c : a.action_id.localeCompare(b.action_id);
  });
  return actions;
}

/** Ringkasan otoritas / RBAC user login. */
export async function getMyUserAuthority(knex: Knex, userId: string, isAdmin: boolean) {
  const groups = await knex('fw_group_has_users as ghu')
    .join('fw_groups as g', 'g.group_id', 'ghu.group_id')
    .where('ghu.user_id', userId)
    .where('g.active', 1)
    .orderBy('g.name')
    .select('g.group_id', 'g.name', 'g.description');

  if (isAdmin) {
    const modCount = await knex('fw_modules').where('active', 1).count('* as c').first();
    const actCount = await knex('fw_actions').count('* as c').first();
    return {
      is_admin: true,
      groups,
      module_count: Number((modCount as Record<string, unknown> | undefined)?.c ?? 0),
      action_count: Number((actCount as Record<string, unknown> | undefined)?.c ?? 0),
      modules: [],
    };
  }

  const actions = await loadEffectiveActions(knex, userId);
  const moduleIds = [...new Set(actions.map((a) => a.module_id))];

  let moduleRows: Record<string, unknown>[] = [];
  if (moduleIds.length > 0) {
    moduleRows = await knex('fw_modules')
      .whereIn('module_id', moduleIds)
      .where('active', 1)
      .orderBy('menu')
      .orderBy('sort_order')
      .select('module_id', 'name', 'menu', 'icon', 'description');
  }

  const actionDescRows =
    moduleIds.length > 0
      ? await knex('fw_actions').whereIn('module_id', moduleIds).select('module_id', 'action_id', 'description')
      : [];

  const descMap = new Map<string, string>();
  for (const r of actionDescRows as Record<string, unknown>[]) {
    descMap.set(`${String(r.module_id)}\0${String(r.action_id)}`, String(r.description ?? ''));
  }

  const byModule = new Map<string, ActionRow[]>();
  for (const a of actions) {
    if (!byModule.has(a.module_id)) byModule.set(a.module_id, []);
    byModule.get(a.module_id)!.push(a);
  }

  const modules = moduleRows.map((m) => {
    const mid = String(m.module_id);
    const modActions = (byModule.get(mid) ?? []).map((a) => ({
      action_id: a.action_id,
      description: descMap.get(`${mid}\0${a.action_id}`) ?? a.action_id,
    }));
    return {
      module_id: mid,
      name: m.name,
      menu: m.menu,
      icon: m.icon,
      description: m.description,
      actions: modActions,
    };
  });

  return {
    is_admin: false,
    groups,
    module_count: modules.length,
    action_count: actions.length,
    modules,
  };
}

/** Daftar notifikasi user login. */
export async function listMyNotifikasi(
  knex: Knex,
  userId: string,
  params: Record<string, unknown>,
) {
  const { page, limit, offset } = parsePageLimit(params, 10);
  const unreadOnly =
    params.unread_only === true ||
    params.unread_only === 1 ||
    params.unread_only === '1' ||
    String(params.unread_only).toLowerCase() === 'true';

  let q = knex('fw_notifikasi').where('user_id', userId);
  if (unreadOnly) q = q.whereNull('read_at');

  const countRow = await q.clone().clearSelect().clearOrder().count('* as c').first();
  const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

  const rows = await q
    .clone()
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .limit(limit)
    .offset(offset)
    .select(
      'id',
      'jenis',
      'judul',
      'pesan',
      'read_at',
      'module_id',
      'entity_type',
      'entity_id',
      'created_at',
    );

  return listResponse(rows, total, page, limit);
}

/** Tandai satu notifikasi dibaca (milik user login). */
export async function markMyNotifikasiRead(knex: Knex, userId: string, params: Record<string, unknown>) {
  const id = Number(params.id);
  if (!Number.isFinite(id) || id <= 0) throw errValidate('Notifikasi tidak valid.');
  const row = await knex('fw_notifikasi').where({ id }).first();
  if (!row) throw errValidate('Notifikasi tidak ditemukan.');
  if (String((row as Record<string, unknown>).user_id) !== userId) {
    throw errValidate('Anda tidak dapat mengubah notifikasi ini.');
  }
  const now = new Date();
  await knex('fw_notifikasi').where({ id, user_id: userId }).whereNull('read_at').update({
    read_at: now,
    updated_at: now,
  });
  return { ok: true };
}

/** Tandai semua notifikasi user login sebagai dibaca. */
export async function markAllMyNotifikasiRead(knex: Knex, userId: string) {
  const now = new Date();
  const updated = await knex('fw_notifikasi')
    .where('user_id', userId)
    .whereNull('read_at')
    .update({ read_at: now, updated_at: now });
  return { ok: true, updated: Number(updated) };
}
