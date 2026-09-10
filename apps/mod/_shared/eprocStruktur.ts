import type { Knex } from 'knex';
import { errValidate } from './fwUserFacingErrors.js';

/** Nama tabel struktur organisasi (tanpa prefiks str_). */
export const STR_TABLE = {
    instansi: 'instansi',
    instansiLevel: 'instansi_level',
    organisasiLevel: 'organisasi_level',
    organisasi: 'organisasi',
    jabatan: 'jabatan',
    userJabatan: 'user_jabatan',
    userInstansi: 'user_instansi',
} as const;

/** Pesan validasi struktur untuk pengguna. */
export const STRUKTUR_MSG = {
    USER_REQUIRED: 'Pengguna tidak ditemukan.',
    ORG_ID_REQUIRED: 'Unit kerja wajib dipilih.',
    INSTANSI_ID_REQUIRED: 'Instansi wajib dipilih.',
    JABATAN_ID_REQUIRED: 'Jabatan wajib dipilih.',
    KODE_REQUIRED: 'Kode wajib diisi.',
    NAMA_REQUIRED: 'Nama wajib diisi.',
    DUP_KODE: 'Kode sudah dipakai.',
    STILL_REFERENCED: 'Data masih dipakai dan tidak dapat dihapus.',
    FROM_JABATAN: 'Akses instansi ini berasal dari jabatan aktif dan tidak dapat dihapus.',
    PARENT_SELF: 'Induk tidak boleh data yang sama.',
    LEVEL_REQUIRED: 'Level instansi wajib dipilih.',
    LEVEL_NAMA_REQUIRED: 'Nama level wajib diisi.',
    LEVEL_SORT_REQUIRED: 'Urutan level wajib diisi.',
    LEVEL_DUP_NAMA: 'Nama level sudah dipakai.',
    LEVEL_DUP_SORT: 'Urutan level sudah dipakai.',
} as const;

/** Flag konteks user: jabatan utama aktif (default) atau semua penugasan aktif. */
export type StrukturUserFlag = 'primary' | 'all';

/** Flag daftar jabatan: per unit organisasi atau seluruh instansi. */
export type StrukturJabatanListFlag = 'unit' | 'instansi';

/** Satu penugasan jabatan user. */
export type StrukturUserJabatanRow = {
    user_jabatan_id: string;
    jabatan_id: string;
    jabatan: string | null;
    jabatan_singkat: string | null;
    jabatan_kode: string | null;
    status_kepala: number;
    level_sort: number | null;
    is_primary: number;
    organisasi_id: string;
    organisasi_kode: string | null;
    organisasi_nama: string | null;
    instansi_id: string | null;
    instansi_nama: string | null;
    instansi_kode: string | null;
};

/** Konteks struktur + jabatan untuk satu pengguna. */
export type StrukturUserContext = {
    user_id: string;
    nama: string | null;
    username: string | null;
    jabatan_id: string | null;
    user_jabatan_id: string | null;
    jabatan: string | null;
    jabatan_singkat: string | null;
    jabatan_kode: string | null;
    status_kepala: number;
    level_sort: number | null;
    organisasi_id: string | null;
    organisasi_kode: string | null;
    organisasi_nama: string | null;
    instansi_id: string | null;
    instansi_nama: string | null;
    instansi_kode: string | null;
    jabatan_list?: StrukturUserJabatanRow[];
};

/** Baris jabatan + pejabat untuk picklist / master. */
export type StrukturJabatanListRow = Record<string, unknown> & {
    jabatan_id: string;
    pejabat: Array<Record<string, unknown>>;
};

/** Baris instansi untuk boot / picklist UI. */
export type UserDomainInstansiRow = {
    instansi_id: string;
    instansi_kode: string | null;
    instansi_nama: string | null;
    instansi_singkat: string | null;
};

/** Konteks domain user untuk boot Vue. */
export type UserDomainContextBoot = {
    instansi: UserDomainInstansiRow | null;
    jabatan: {
        user_jabatan_id: string | null;
        jabatan_id: string | null;
        jabatan: string | null;
        jabatan_kode: string | null;
        jabatan_singkat: string | null;
        is_primary: number;
    } | null;
    organisasi: {
        organisasi_id: string | null;
        organisasi_kode: string | null;
        organisasi_nama: string | null;
    } | null;
    instansi_list: UserDomainInstansiRow[];
};

/** Trim string. */
export function trimStr(v: unknown): string {
    return String(v ?? '').trim();
}

/** UUID non-kosong atau null. */
export function uuidOrNull(v: unknown): string | null {
    const s = trimStr(v);
    return s === '' ? null : s;
}

/** Normalisasi flag user (default primary). */
export function parseStrukturUserFlag(raw: unknown): StrukturUserFlag {
    const f = trimStr(raw).toLowerCase();
    if (f === 'all') return 'all';
    return 'primary';
}

/** Normalisasi flag list jabatan. */
export function parseStrukturJabatanListFlag(raw: unknown): StrukturJabatanListFlag {
    const f = trimStr(raw).toLowerCase();
    if (f === 'instansi') return 'instansi';
    return 'unit';
}

/** Pilih penugasan utama: is_primary=1, else baris pertama. */
export function pickPrimaryAssignment(rows: StrukturUserJabatanRow[]): StrukturUserJabatanRow | null {
    if (!rows.length) return null;
    const primary = rows.find((r) => r.is_primary === 1);
    return primary ?? rows[0] ?? null;
}

/** Map baris query ke StrukturUserJabatanRow. */
export function mapUserJabatanRow(row: Record<string, unknown>): StrukturUserJabatanRow {
    return {
        user_jabatan_id: String(row.user_jabatan_id ?? ''),
        jabatan_id: String(row.jabatan_id ?? ''),
        jabatan: row.jabatan != null ? String(row.jabatan) : null,
        jabatan_singkat: row.jabatan_singkat != null ? String(row.jabatan_singkat) : null,
        jabatan_kode: row.jabatan_kode != null ? String(row.jabatan_kode) : null,
        status_kepala: Number(row.status_kepala) === 1 ? 1 : 0,
        level_sort: row.level_sort != null ? Number(row.level_sort) : null,
        is_primary: Number(row.is_primary) === 1 ? 1 : 0,
        organisasi_id: String(row.organisasi_id ?? ''),
        organisasi_kode: row.organisasi_kode != null ? String(row.organisasi_kode) : null,
        organisasi_nama: row.organisasi_nama != null ? String(row.organisasi_nama) : null,
        instansi_id: row.instansi_id != null ? String(row.instansi_id) : null,
        instansi_nama: row.instansi_nama != null ? String(row.instansi_nama) : null,
        instansi_kode: row.instansi_kode != null ? String(row.instansi_kode) : null,
    };
}

/** Resolve user_id dari user_id atau username/login. */
export async function resolveStrukturUserId(
    knex: Knex,
    input: { user_id?: string | null; login?: string | null },
): Promise<string> {
    const uid = trimStr(input.user_id);
    if (uid) {
        const row = await knex('fw_users').where('user_id', uid).first('user_id');
        if (!row) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
        return uid;
    }
    const login = trimStr(input.login);
    if (!login) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
    const row = await knex('fw_users')
        .where('username', login)
        .orWhere('user_id', login)
        .first('user_id');
    if (!row?.user_id) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
    return String(row.user_id);
}

/** Konteks user + jabatan + instansi + organisasi (sumber: user_jabatan, bukan meta). */
export async function getStrukturUserContext(
    knex: Knex,
    input: {
        user_id?: string | null;
        login?: string | null;
        flag?: StrukturUserFlag | string | null;
    },
): Promise<StrukturUserContext> {
    const flag = parseStrukturUserFlag(input.flag);
    const userId = await resolveStrukturUserId(knex, input);

    const fw = await knex('fw_users')
        .where('user_id', userId)
        .select('user_id', 'username', 'nama')
        .first();

    const sqlInstansiId = 'COALESCE(uj.instansi_id, j.instansi_id, o.instansi_id)';

    const assignRows = (await knex(`${STR_TABLE.userJabatan} as uj`)
        .innerJoin(`${STR_TABLE.jabatan} as j`, 'j.jabatan_id', 'uj.jabatan_id')
        .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'uj.organisasi_id')
        .leftJoin(`${STR_TABLE.instansi} as ins`, knex.raw(`ins.instansi_id = ${sqlInstansiId}`))
        .where('uj.user_id', userId)
        .where('uj.active', 1)
        .where('j.active', 1)
        .where((b) => {
            void b.where('o.active', 1).orWhereNull('o.active');
        })
        .orderBy('uj.is_primary', 'desc')
        .orderBy('uj.user_jabatan_id', 'desc')
        .select(
            'uj.user_jabatan_id',
            'uj.is_primary',
            'j.jabatan_id',
            knex.raw('COALESCE(uj.jabatan_nama, j.jabatan_nama) AS jabatan'),
            'j.jabatan_singkat',
            knex.raw('COALESCE(uj.jabatan_kode, j.jabatan_kode) AS jabatan_kode'),
            'j.status_kepala',
            'j.level_sort',
            knex.raw(`${sqlInstansiId} AS instansi_id`),
            'uj.organisasi_id',
            knex.raw('COALESCE(uj.organisasi_kode, o.organisasi_kode) AS organisasi_kode'),
            knex.raw('COALESCE(uj.organisasi_nama, o.organisasi_nama) AS organisasi_nama'),
            'ins.instansi_nama',
            'ins.instansi_kode',
        )) as Record<string, unknown>[];

    const jabatanList = assignRows.map((r) => mapUserJabatanRow(r));
    const picked = pickPrimaryAssignment(jabatanList);

    const empty: StrukturUserContext = {
        user_id: userId,
        nama: fw?.nama != null ? String(fw.nama) : null,
        username: fw?.username != null ? String(fw.username) : null,
        jabatan_id: null,
        user_jabatan_id: null,
        jabatan: null,
        jabatan_singkat: null,
        jabatan_kode: null,
        status_kepala: 0,
        level_sort: null,
        organisasi_id: null,
        organisasi_kode: null,
        organisasi_nama: null,
        instansi_id: null,
        instansi_nama: null,
        instansi_kode: null,
    };

    if (!picked) {
        return flag === 'all' ? { ...empty, jabatan_list: [] } : empty;
    }

    const ctx: StrukturUserContext = {
        user_id: userId,
        nama: empty.nama,
        username: empty.username,
        jabatan_id: picked.jabatan_id,
        user_jabatan_id: picked.user_jabatan_id,
        jabatan: picked.jabatan,
        jabatan_singkat: picked.jabatan_singkat,
        jabatan_kode: picked.jabatan_kode,
        status_kepala: picked.status_kepala,
        level_sort: picked.level_sort,
        organisasi_id: picked.organisasi_id,
        organisasi_kode: picked.organisasi_kode,
        organisasi_nama: picked.organisasi_nama,
        instansi_id: picked.instansi_id,
        instansi_nama: picked.instansi_nama,
        instansi_kode: picked.instansi_kode,
    };

    if (flag === 'all') {
        ctx.jabatan_list = jabatanList;
    }

    return ctx;
}

/** Subquery agregat pejabat aktif per jabatan_id. */
function pejabatAggSubquery(knex: Knex, filterOrganisasiId?: string) {
    let qb = knex(`${STR_TABLE.userJabatan} as uja`)
        .select(
            'uja.jabatan_id',
            knex.raw(
                `COALESCE(json_agg(json_build_object(
          'user_id', fu.user_id,
          'nama', fu.nama,
          'user_jabatan_id', uja.user_jabatan_id,
          'is_primary', uja.is_primary
        ) ORDER BY uja.is_primary DESC, uja.user_jabatan_id) FILTER (WHERE fu.user_id IS NOT NULL), '[]'::json) AS pejabat`,
            ),
        )
        .leftJoin('fw_users as fu', 'fu.user_id', 'uja.user_id')
        .where('uja.active', 1)
        .groupBy('uja.jabatan_id');

    if (filterOrganisasiId) {
        qb = qb.where('uja.organisasi_id', filterOrganisasiId);
    }
    return qb;
}

/** Parse array pejabat dari json_agg. */
function parsePejabat(raw: unknown): Array<Record<string, unknown>> {
    let pejabat: unknown = raw;
    if (typeof pejabat === 'string') {
        try {
            pejabat = JSON.parse(pejabat);
        } catch {
            pejabat = [];
        }
    }
    return Array.isArray(pejabat) ? (pejabat as Array<Record<string, unknown>>) : [];
}

/**
 * Daftar jabatan + pejabat.
 * flag=unit → organisasi_id wajib. flag=instansi → instansi_id wajib.
 */
export async function listStrukturJabatan(
    knex: Knex,
    params: Record<string, unknown>,
): Promise<StrukturJabatanListRow[]> {
    const flag = parseStrukturJabatanListFlag(params.flag);

    if (flag === 'unit') {
        const organisasiId = uuidOrNull(params.organisasi_id);
        if (!organisasiId) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);

        const rows = await knex(`${STR_TABLE.jabatan} as j`)
            .select(
                'j.*',
                knex.raw('o.organisasi_nama'),
                knex.raw("COALESCE(pb.pejabat, '[]'::json) AS pejabat"),
            )
            .leftJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'j.organisasi_id')
            .leftJoin(pejabatAggSubquery(knex, organisasiId).as('pb'), 'pb.jabatan_id', 'j.jabatan_id')
            .where('j.organisasi_id', organisasiId)
            .where('j.active', 1)
            .orderBy([
                { column: 'j.status_kepala', order: 'desc' },
                { column: 'j.level_sort', order: 'asc' },
                { column: 'j.jabatan_kode', order: 'asc' },
            ]);

        return (rows as Record<string, unknown>[]).map((row) => ({
            ...row,
            jabatan_id: String(row.jabatan_id),
            pejabat: parsePejabat(row.pejabat),
        }));
    }

    const instansiId = uuidOrNull(params.instansi_id);
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);

    const rows = await knex(`${STR_TABLE.jabatan} as j`)
        .select(
            'j.*',
            knex.raw('o.organisasi_nama'),
            knex.raw('o.organisasi_kode AS organisasi_kode_unit'),
            knex.raw("COALESCE(pb.pejabat, '[]'::json) AS pejabat"),
        )
        .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'j.organisasi_id')
        .leftJoin(pejabatAggSubquery(knex).as('pb'), 'pb.jabatan_id', 'j.jabatan_id')
        .where('j.instansi_id', instansiId)
        .where('j.active', 1)
        .where('o.active', 1)
        .orderBy([
            { column: 'o.organisasi_kode', order: 'asc' },
            { column: 'j.status_kepala', order: 'desc' },
            { column: 'j.jabatan_kode', order: 'asc' },
        ]);

    return (rows as Record<string, unknown>[]).map((row) => ({
        ...row,
        jabatan_id: String(row.jabatan_id),
        pejabat: parsePejabat(row.pejabat),
    }));
}

/** Map baris instansi picklist. */
function mapInstansiPicklistRow(row: Record<string, unknown>): UserDomainInstansiRow {
    return {
        instansi_id: String(row.instansi_id),
        instansi_kode: row.instansi_kode != null ? String(row.instansi_kode) : null,
        instansi_nama: row.instansi_nama != null ? String(row.instansi_nama) : null,
        instansi_singkat: row.instansi_singkat != null ? String(row.instansi_singkat) : null,
    };
}

/** Picklist instansi dari user_instansi (cakupan actor). */
export async function picklistInstansiForActor(knex: Knex, userId: string): Promise<UserDomainInstansiRow[]> {
    const uid = trimStr(userId);
    if (!uid) return [];
    if (!(await knex.schema.hasTable(STR_TABLE.userInstansi))) {
        return [];
    }
    const rows = (await knex(`${STR_TABLE.userInstansi} as ui`)
        .innerJoin(`${STR_TABLE.instansi} as i`, 'i.instansi_id', 'ui.instansi_id')
        .where('ui.user_id', uid)
        .select('i.instansi_id', 'i.instansi_kode', 'i.instansi_nama', 'i.instansi_singkat')
        .orderBy('i.instansi_kode')) as Record<string, unknown>[];
    return rows.map(mapInstansiPicklistRow);
}

/**
 * Konteks domain untuk `/api/fw/boot` — instansi aktif dari user_jabatan.is_primary = 1.
 */
export async function buildUserDomainContextForBoot(
    knex: Knex,
    userId: string,
    _actorUser?: Record<string, unknown>,
): Promise<UserDomainContextBoot> {
    const empty: UserDomainContextBoot = {
        instansi: null,
        jabatan: null,
        organisasi: null,
        instansi_list: [],
    };
    try {
        if (!(await knex.schema.hasTable(STR_TABLE.userJabatan))) {
            return empty;
        }
    } catch {
        return empty;
    }

    const struktur = await getStrukturUserContext(knex, { user_id: userId, flag: 'primary' });
    let instansi_list: UserDomainInstansiRow[] = [];
    try {
        instansi_list = await picklistInstansiForActor(knex, userId);
    } catch {
        instansi_list = [];
    }

    const instansi: UserDomainInstansiRow | null =
        struktur.instansi_id != null
            ? {
                  instansi_id: struktur.instansi_id,
                  instansi_kode: struktur.instansi_kode,
                  instansi_nama: struktur.instansi_nama,
                  instansi_singkat:
                      instansi_list.find((r) => r.instansi_id === struktur.instansi_id)?.instansi_singkat ??
                      null,
              }
            : null;

    const jabatan =
        struktur.user_jabatan_id != null
            ? {
                  user_jabatan_id: struktur.user_jabatan_id,
                  jabatan_id: struktur.jabatan_id,
                  jabatan: struktur.jabatan,
                  jabatan_kode: struktur.jabatan_kode,
                  jabatan_singkat: struktur.jabatan_singkat,
                  is_primary: 1,
              }
            : null;

    const organisasi =
        struktur.organisasi_id != null
            ? {
                  organisasi_id: struktur.organisasi_id,
                  organisasi_kode: struktur.organisasi_kode,
                  organisasi_nama: struktur.organisasi_nama,
              }
            : null;

    return { instansi, jabatan, organisasi, instansi_list };
}

/** Apakah pasangan user–instansi masih didukung jabatan aktif. */
export async function userInstansiFromJabatan(
    knex: Knex,
    userId: string,
    instansiId: string,
): Promise<boolean> {
    const uid = trimStr(userId);
    const iid = uuidOrNull(instansiId);
    if (!uid || !iid) return false;
    const row = await knex(`${STR_TABLE.userJabatan} as uj`)
        .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'uj.organisasi_id')
        .where('uj.user_id', uid)
        .where('uj.active', 1)
        .where('o.instansi_id', iid)
        .where((b) => {
            void b.where('o.active', 1).orWhereNull('o.active');
        })
        .first('uj.user_jabatan_id');
    return Boolean(row);
}

/** Sinkron user_instansi dari jabatan aktif (idempoten). */
export async function refreshUserInstansi(knex: Knex, userId: string, tenantId?: string): Promise<{ ok: true }> {
    const uid = trimStr(userId);
    if (!uid) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
    const tenantSql = tenantId
        ? knex.raw(
              `
      INSERT INTO ${STR_TABLE.userInstansi} (user_id, instansi_id, tenant_id)
      SELECT DISTINCT uj.user_id, o.instansi_id, o.tenant_id
      FROM ${STR_TABLE.userJabatan} uj
      INNER JOIN ${STR_TABLE.organisasi} o ON o.organisasi_id = uj.organisasi_id
      WHERE uj.user_id = ? AND uj.active = 1 AND COALESCE(o.active, 1) = 1
      ON CONFLICT (user_id, instansi_id) DO NOTHING
      `,
              [uid],
          )
        : knex.raw(
              `
      INSERT INTO ${STR_TABLE.userInstansi} (user_id, instansi_id, tenant_id)
      SELECT DISTINCT uj.user_id, o.instansi_id, o.tenant_id
      FROM ${STR_TABLE.userJabatan} uj
      INNER JOIN ${STR_TABLE.organisasi} o ON o.organisasi_id = uj.organisasi_id
      WHERE uj.user_id = ? AND uj.active = 1 AND COALESCE(o.active, 1) = 1
      ON CONFLICT (user_id, instansi_id) DO NOTHING
      `,
              [uid],
          );
    await tenantSql;
    return { ok: true };
}

/** Picklist unit kerja aktif (untuk usulan / filter). */
export async function listOrganisasiPicklist(
    knex: Knex,
    params: { tenant_id: string; instansi_id?: string | null },
): Promise<Array<Record<string, unknown>>> {
    const tenantId = trimStr(params.tenant_id);
    if (!tenantId) return [];
    if (!(await knex.schema.hasTable(STR_TABLE.organisasi))) {
        return [];
    }
    let q = knex(STR_TABLE.organisasi)
        .where({ tenant_id: tenantId, active: 1 })
        .select('organisasi_id', 'organisasi_kode', 'organisasi_nama', 'instansi_id', 'parent_id')
        .orderBy('organisasi_kode');
    const instansiId = uuidOrNull(params.instansi_id);
    if (instansiId) {
        q = q.andWhere('instansi_id', instansiId);
    }
    return q;
}

/** Cari user aktif untuk assign pejabat. */
export async function picklistFwUsers(
    knex: Knex,
    params: { keyword?: string; limit?: number; include_id?: string | null },
): Promise<Array<{ user_id: string; nama: string | null; username: string | null }>> {
    const keyword = trimStr(params.keyword);
    const limit = Math.min(Math.max(Number(params.limit) || 20, 1), 50);
    const includeId = trimStr(params.include_id);
    let q = knex('fw_users').where('active', 1).select('user_id', 'nama', 'username').orderBy('nama').limit(limit);
    if (keyword) {
        const like = `%${keyword.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
        q = q.andWhere((b) => {
            void b.where('nama', 'ilike', like).orWhere('username', 'ilike', like).orWhere('user_id', 'ilike', like);
        });
    }
    let rows = (await q) as Array<{ user_id: string; nama: string | null; username: string | null }>;
    if (includeId && !rows.some((r) => r.user_id === includeId)) {
        const extra = await knex('fw_users')
            .where({ user_id: includeId, active: 1 })
            .select('user_id', 'nama', 'username')
            .first();
        if (extra) rows = [extra as typeof rows[0], ...rows];
    }
    return rows;
}
