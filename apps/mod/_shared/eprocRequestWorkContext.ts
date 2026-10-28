import type { Knex } from 'knex';
import { errValidate } from './fwUserFacingErrors.js';
import { REQUEST_MSG } from './eprocRequestHelpers.js';
import {
    getActorInstansiId,
    getActorJabatanContext,
    organisasiKodeAncestorLine,
    picklistOrganisasiForActor,
    STR_TABLE,
    type StrukturUserContext,
    type StrukturUserJabatanRow,
} from './eprocStruktur.js';

/** Konteks kerja modul request dari penempatan jabatan aktif. */
export type RequestWorkContext = {
    user_jabatan_id: string;
    user_id: string;
    organisasi_id: string;
    instansi_id: string;
    jabatan_id: string;
    /** Tenant konfigurasi (instansi) — hanya server, untuk loadFlags / master MD. */
    config_tenant_id: string;
    jabatan_nama: string;
    organisasi_nama: string;
    /** Kode jabatan actor. */
    jabatan_kode?: string;
    /** Kode organisasi actor (validasi Unit Pemohon hierarki). */
    organisasi_kode?: string;
};

/** Context dispatcher minimal untuk resolve jabatan. */
export type RequestWorkCtx = {
    userId: string;
};

const UUID_RE = /^[0-9a-f-]{36}$/i;

/** Normalisasi string payload. */
function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/**
 * Tenant konfigurasi = `instansi.tenant_id` (satu-satunya kolom tenant_id tersisa).
 * Organisasi hanya punya `instansi_id` — resolve lewat instansi induk bila perlu.
 */
async function resolveConfigTenantId(
    knex: Knex,
    organisasiId: string | null,
    instansiId: string | null,
): Promise<string> {
    let insId = trim(instansiId);
    if (insId === '') {
        const orgId = trim(organisasiId);
        if (orgId !== '' && (await knex.schema.hasTable(STR_TABLE.organisasi))) {
            const org = (await knex(STR_TABLE.organisasi)
                .where({ organisasi_id: orgId })
                .first('instansi_id')) as { instansi_id?: unknown } | undefined;
            insId = trim(org?.instansi_id);
        }
    }
    if (insId !== '' && (await knex.schema.hasTable(STR_TABLE.instansi))) {
        const ins = (await knex(STR_TABLE.instansi)
            .where({ instansi_id: insId })
            .first('tenant_id')) as { tenant_id?: unknown } | undefined;
        const tid = trim(ins?.tenant_id);
        if (tid !== '') return tid;
    }
    throw errValidate(REQUEST_MSG.TENANT);
}

/** Map penempatan struktur → RequestWorkContext (+ tenant). */
async function toWorkContext(
    knex: Knex,
    userId: string,
    row: StrukturUserJabatanRow | StrukturUserContext,
): Promise<RequestWorkContext> {
    const userJabatanId = trim(row.user_jabatan_id);
    const organisasiId = trim(row.organisasi_id);
    const instansiId = trim(row.instansi_id);
    const jabatanId = trim(row.jabatan_id);
    if (!userJabatanId || !organisasiId || !instansiId || !jabatanId) {
        throw errValidate('Anda belum memiliki penempatan jabatan aktif. Hubungi administrator.');
    }
    return {
        user_jabatan_id: userJabatanId,
        user_id: userId,
        organisasi_id: organisasiId,
        instansi_id: instansiId,
        jabatan_id: jabatanId,
        config_tenant_id: await resolveConfigTenantId(knex, organisasiId, instansiId),
        jabatan_nama: trim(row.jabatan) || 'Jabatan',
        organisasi_nama: trim(row.organisasi_nama) || 'Unit',
        jabatan_kode: trim(row.jabatan_kode) || undefined,
        organisasi_kode: trim(row.organisasi_kode) || undefined,
    };
}

/** Stempel organisasi dari pilihan unit (pengusul / pemohon). */
export type OrganisasiStamp = {
    instansi_id: string;
    organisasi_id: string;
    organisasi_kode: string;
    organisasi_nama: string;
};

/**
 * Organisasi aktif di jalur hierarki actor (kode unit → akar).
 * Dipakai Unit Pemohon (request) dan Unit Pengusul (plan).
 */
export async function resolveOrganisasiOnActorHierarchy(
    knex: Knex,
    work: RequestWorkContext,
    organisasiIdRaw: unknown,
): Promise<OrganisasiStamp | null> {
    const organisasiId = trim(organisasiIdRaw);
    if (organisasiId === '' || !UUID_RE.test(organisasiId)) {
        return null;
    }
    if (!(await knex.schema.hasTable(STR_TABLE.organisasi))) {
        return null;
    }
    const row = (await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: organisasiId, active: 1 })
        .first('organisasi_id', 'organisasi_nama', 'organisasi_kode', 'instansi_id')) as
        | Record<string, unknown>
        | undefined;
    if (!row?.organisasi_id) {
        throw errValidate('Unit tidak valid.');
    }
    let actorKode = String(work.organisasi_kode ?? '').trim();
    if (actorKode === '') {
        const actorOrg = (await knex(STR_TABLE.organisasi)
            .where({ organisasi_id: work.organisasi_id })
            .first('organisasi_kode')) as { organisasi_kode?: unknown } | undefined;
        actorKode = String(actorOrg?.organisasi_kode ?? '').trim();
    }
    const line = new Set(organisasiKodeAncestorLine(actorKode));
    const selectedKode = String(row.organisasi_kode ?? '').trim();
    if (line.size > 0 && selectedKode !== '' && !line.has(selectedKode)) {
        throw errValidate('Unit harus berada pada jalur hierarki unit Anda.');
    }
    const instansiId = String(row.instansi_id ?? '').trim() || work.instansi_id;
    return {
        instansi_id: instansiId,
        organisasi_id: String(row.organisasi_id),
        organisasi_kode: selectedKode,
        organisasi_nama: String(row.organisasi_nama ?? '').trim() || work.organisasi_nama,
    };
}

/**
 * Daftar untuk picker request.
 * - default / `flag=placements`: penempatan `user_jabatan` milik login (konteks kerja).
 * - `flag=hierarchy` | `unit_pemohon`: **organisasi** segaris kode unit actor → akar (Unit Pemohon; tanpa jabatan).
 */
export async function listUserJabatanForRequest(
    knex: Knex,
    ctx: RequestWorkCtx,
    params: Record<string, unknown> = {},
): Promise<Record<string, unknown>[]> {
    const userId = trim(ctx.userId);
    if (userId === '') return [];

    const mode = trim(params.flag ?? params.mode).toLowerCase();
    const hierarchy = mode === 'hierarchy' || mode === 'unit_pemohon' || mode === 'line' || mode === 'to_root';

    if (!hierarchy) {
        const all = await getActorJabatanContext(knex, userId, { flag: 'all' });
        const list = all.jabatan_list ?? [];
        return list.map((r) => {
            const jabatanNama = trim(r.jabatan) || 'Jabatan';
            const organisasiNama = trim(r.organisasi_nama) || 'Unit';
            return {
                user_jabatan_id: r.user_jabatan_id,
                user_id: all.user_id,
                jabatan_id: r.jabatan_id,
                jabatan_nama: jabatanNama,
                jabatan_kode: r.jabatan_kode ?? '',
                organisasi_id: r.organisasi_id,
                organisasi_nama: organisasiNama,
                organisasi_kode: r.organisasi_kode ?? '',
                instansi_id: r.instansi_id,
                label: `${jabatanNama} · ${organisasiNama}`,
            };
        });
    }

    const requestedUj = trim(params.user_jabatan_id);
    const actor = await getActorJabatanContext(knex, userId, {
        flag: 'primary',
        user_jabatan_id: requestedUj !== '' ? requestedUj : null,
    });
    if (!actor.user_jabatan_id) {
        return [];
    }

    const line = await picklistOrganisasiForActor(knex, userId, {
        flag: 'hierarchy',
        user_jabatan_id: actor.user_jabatan_id,
    });

    return line.map((r) => {
        const organisasiNama = trim(r.organisasi_nama) || 'Unit';
        return {
            actor_user_jabatan_id: actor.user_jabatan_id,
            user_jabatan_id: actor.user_jabatan_id,
            user_id: actor.user_id,
            /** Jabatan tetap penempatan login (bukan pilihan Unit Pemohon). */
            jabatan_id: actor.jabatan_id,
            jabatan_nama: trim(actor.jabatan) || 'Jabatan',
            jabatan_kode: actor.jabatan_kode ?? '',
            organisasi_id: r.organisasi_id != null ? String(r.organisasi_id) : '',
            organisasi_nama: organisasiNama,
            organisasi_kode: r.organisasi_kode != null ? String(r.organisasi_kode) : '',
            instansi_id: actor.instansi_id,
            label: organisasiNama,
        };
    });
}

/** Resolve konteks jabatan dari params atau satu-satunya penempatan aktif (actor SSOT). */
export async function resolveRequestWorkContext(
    knex: Knex,
    ctx: RequestWorkCtx,
    params: Record<string, unknown>,
): Promise<RequestWorkContext> {
    const userId = trim(ctx.userId);
    if (userId === '') {
        throw errValidate(REQUEST_MSG.NOT_AVAILABLE);
    }
    const requestedId = trim(params.user_jabatan_id);
    if (requestedId !== '') {
        if (!UUID_RE.test(requestedId)) {
            throw errValidate('Penempatan jabatan tidak valid.');
        }
        const one = await getActorJabatanContext(knex, userId, { user_jabatan_id: requestedId });
        return toWorkContext(knex, userId, one);
    }

    const all = await getActorJabatanContext(knex, userId, { flag: 'all' });
    const list = all.jabatan_list ?? [];
    if (list.length === 0) {
        throw errValidate('Anda belum memiliki penempatan jabatan aktif. Hubungi administrator.');
    }
    if (list.length === 1) {
        return toWorkContext(knex, userId, list[0]!);
    }
    throw errValidate('Pilih jabatan aktif terlebih dahulu.');
}

/**
 * Tenant konfigurasi MD/WME dari organisasi/instansi penempatan `user_jabatan_id`.
 *
 * Identitas actor = `user_jabatan_id` (tabel `user_jabatan` **tanpa** kolom `instansi_id`).
 * Nilai yang dikembalikan = `organisasi.instansi_id` / `instansi.instansi_id` untuk tabel
 * domain yang masih bertenant (MD, workflow). Bukan `fw_users.meta.instansi_id`
 * dan bukan kolom pada `user_jabatan`. Header paket memakai `instansi_id` (skrip 443).
 */
export async function resolveActorConfigTenantId(
    knex: Knex,
    userId: string,
    userJabatanId?: string | null,
): Promise<string> {
    const work = await resolveRequestWorkContext(knex, { userId }, { user_jabatan_id: userJabatanId ?? '' });
    return work.config_tenant_id;
}

/**
 * Tenant konfigurasi dari payload modul (`user_jabatan_id`).
 * Hanya untuk `instansi.instansi_id` / flags lama — SELECT/INSERT data memakai `resolveActorInstansiId`.
 */
export async function resolveActorTenantId(
    knex: Knex,
    userId: string,
    params: Record<string, unknown> = {},
): Promise<string> {
    const work = await resolveRequestWorkContext(knex, { userId }, params);
    return work.config_tenant_id;
}

/**
 * `instansi_id` actor dari penempatan jabatan (`user_jabatan_id` di payload).
 * Sumber SELECT/INSERT tabel domain yang kolomnya `instansi_id`.
 */
export async function resolveActorInstansiId(
    knex: Knex,
    userId: string,
    params: Record<string, unknown> = {},
): Promise<string> {
    const work = await resolveRequestWorkContext(knex, { userId }, params);
    return work.instansi_id;
}

/**
 * `instansi_id` untuk master data / config — dari `user_instansi`, tanpa wajib jabatan aktif.
 * Opsional `params.instansi_id` bila user punya akses ke beberapa instansi.
 */
export async function resolveMasterDataInstansiId(
    knex: Knex,
    userId: string,
    params: Record<string, unknown> = {},
): Promise<string> {
    const uid = trim(userId);
    if (uid === '') {
        throw errValidate(REQUEST_MSG.TENANT);
    }
    const prefer = trim(params.instansi_id);
    const instansiId = await getActorInstansiId(knex, uid, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate('Instansi belum terpasang pada akun Anda. Hubungi administrator.');
    }
    return instansiId;
}

/**
 * Tenant konfigurasi dari `user_instansi` (instansi aktif actor → `instansi.instansi_id`).
 * Jalur interim modul tahap (`stage-*`) sebelum picker jabatan penuh.
 */
export async function resolveTenantFromUserInstansi(
    knex: Knex,
    userId: string,
    params: Record<string, unknown> = {},
): Promise<string> {
    const uid = trim(userId);
    if (uid === '') {
        throw errValidate(REQUEST_MSG.TENANT);
    }
    const prefer = trim(params.instansi_id);
    const instansiId = await getActorInstansiId(knex, uid, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate('Instansi belum terpasang pada akun Anda. Hubungi administrator.');
    }
    return resolveConfigTenantId(knex, null, instansiId);
}

/** Scope visibilitas baris transaksi: jabatan_id (rekan se-jabatan) atau organisasi. */
export type ActorVisibilityScope = { jabatan_id: string } | { organisasi_id: string };

/**
 * Kunci where untuk list/get transaksi milik actor.
 * Prefer `jabatan_id` bila kolom ada di tabel; else `organisasi_id`.
 */
export async function resolveWorkVisibilityScope(
    knex: Knex,
    work: RequestWorkContext,
    table = 'request',
): Promise<ActorVisibilityScope> {
    if ((await knex.schema.hasColumn(table, 'jabatan_id')) && work.jabatan_id) {
        return { jabatan_id: work.jabatan_id };
    }
    return { organisasi_id: work.organisasi_id };
}

/**
 * Terapkan scope visibilitas ke query (sinkron).
 * Jangan `return q.where(...)` dari fungsi async — Knex thenable akan mengeksekusi query.
 */
export function applyWorkVisibility(
    q: Knex.QueryBuilder,
    scope: ActorVisibilityScope,
    alias = 'r',
): Knex.QueryBuilder {
    if ('jabatan_id' in scope) {
        return q.where(`${alias}.jabatan_id`, scope.jabatan_id);
    }
    return q.where(`${alias}.organisasi_id`, scope.organisasi_id);
}

/**
 * Scope list/get header paket ke instansi actor (pengganti `paket.instansi_id`).
 * Jangan `return q.where(...)` dari fungsi async.
 */
export function applyPaketInstansiVisibility(
    q: Knex.QueryBuilder,
    instansiId: string,
    alias = 'p',
): Knex.QueryBuilder {
    return q.where(`${alias}.instansi_id`, instansiId);
}

/**
 * Subquery `instansi_id` se-tenant konfigurasi.
 * Dipakai modul yang sudah punya `tenantId` (MD) tanpa resolve jabatan ulang.
 */
export function instansiIdsForConfigTenant(knex: Knex, tenantId: string): Knex.QueryBuilder {
    return knex('instansi').where({ tenant_id: tenantId }).select('instansi_id');
}

/** Stempel identitas actor pada baris header `paket` (insert/update). */
export function stampPaketWorkContext(
    target: Record<string, unknown>,
    work: RequestWorkContext,
): void {
    target.user_jabatan_id = work.user_jabatan_id;
    target.user_id = work.user_id;
    target.jabatan_id = work.jabatan_id;
    target.jabatan_nama = work.jabatan_nama;
    target.instansi_id = work.instansi_id;
    if (!target.organisasi_id) {
        target.organisasi_id = work.organisasi_id;
        target.organisasi_nama = work.organisasi_nama;
    } else if (!target.organisasi_nama) {
        target.organisasi_nama = work.organisasi_nama;
    }
}

/**
 * Scope lintas unit se-instansi (monitoring / inbox / summary pengadaan).
 * Query harus sudah `join organisasi as org` (atau alias lain) ke `r.organisasi_id`.
 */
export function applyInstansiVisibility(
    q: Knex.QueryBuilder,
    instansiId: string,
    orgAlias = 'org',
): Knex.QueryBuilder {
    return q.andWhere(`${orgAlias}.instansi_id`, instansiId);
}

/**
 * PR disetujui pada seluruh unit se-instansi (join `org` wajib).
 * Dipakai inbox pengadaan — bukan scope jabatan/unit pribadi.
 */
export function approvedRequestsAtInstansi(knex: Knex, instansiId: string): Knex.QueryBuilder {
    return knex('request as r')
        .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
        .where({ 'r.request_status': 'disetujui' })
        .andWhere('org.instansi_id', instansiId);
}

/** Alias list penempatan — dipakai handler modul mana pun yang daftarkan `user_jabatan_list`. */
export async function userJabatanListForModule(
    knex: Knex,
    ctx: RequestWorkCtx,
    params: Record<string, unknown> = {},
): Promise<Record<string, unknown>[]> {
    return listUserJabatanForRequest(knex, ctx, params);
}
