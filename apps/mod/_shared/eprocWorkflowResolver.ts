import type { Knex } from 'knex';
import {
    getActorJabatanContext,
    listJabatanHierarchyLine,
    listStrukturJabatan,
    organisasiKodeAncestorLine,
    STR_TABLE,
} from './eprocStruktur.js';
import { errValidate } from './fwUserFacingErrors.js';
import { WF_MSG, type WorkflowResolverType } from './eprocWorkflowTypes.js';

/** Penempatan pemohon dari helper actor. */
export type WfRequesterAssignment = {
    organisasi_id: string;
    instansi_id: string | null;
    organisasi_kode?: string | null;
    jabatan_kode?: string | null;
    user_jabatan_id?: string | null;
};

/** Unit organisasi minimal (jalur kode, bukan parent_id). */
export type WfOrgNode = {
    organisasi_id: string;
    parent_id: string | null;
    level_sort: number | null;
    organisasi_kode?: string | null;
};

/** Jabatan pada jalur kode konseptor (self → akar). */
export type WfJabatanNode = {
    jabatan_id: string;
    jabatan_kode: string | null;
    pejabat_user_id: string | null;
};

/** Target assignment dari policy node. */
export type WfAssignmentTarget = {
    resolver_type: WorkflowResolverType;
    target_config_json: Record<string, unknown>;
};

/** Store resolusi pejabat. */
export type WfOrgStore = {
    requesterAssignment(userId: string, userJabatanId?: string | null): Promise<WfRequesterAssignment | null>;
    getOrganisasi(organisasiId: string): Promise<WfOrgNode | null>;
    organisasiAncestorLine(organisasiKode: string, instansiId: string | null): Promise<WfOrgNode[]>;
    levelSort(organisasiLevelId: string): Promise<number | null>;
    kepalaUserId(organisasiId: string): Promise<string | null>;
    jabatanHolderUserId(jabatanId: string): Promise<string | null>;
    roleUserId(orgUnitId: string, roleKey: string): Promise<string | null>;
    jabatanAncestorLine(jabatanKode: string, instansiId: string | null): Promise<WfJabatanNode[]>;
};

/** user_id pertama dari daftar pejabat jabatan. */
function firstPejabatUserId(pejabat: unknown): string | null {
    if (!Array.isArray(pejabat) || pejabat.length === 0) return null;
    const uid = String((pejabat[0] as Record<string, unknown>)?.user_id ?? '').trim();
    return uid || null;
}

/** Knex store — actor lewat eprocStruktur; hierarki lewat kode unit. */
export function knexWfOrgStore(knex: Knex, tenantId: string): WfOrgStore {
    return {
        async requesterAssignment(userId, userJabatanId) {
            const ctx = await getActorJabatanContext(knex, userId, {
                user_jabatan_id: userJabatanId,
            });
            if (!ctx.organisasi_id) return null;
            return {
                organisasi_id: ctx.organisasi_id,
                instansi_id: ctx.instansi_id,
                organisasi_kode: ctx.organisasi_kode,
                jabatan_kode: ctx.jabatan_kode,
                user_jabatan_id: ctx.user_jabatan_id,
            };
        },
        async getOrganisasi(organisasiId) {
            const row = (await knex(STR_TABLE.organisasi)
                .where({ organisasi_id: organisasiId, instansi_id: tenantId })
                .first('organisasi_id', 'parent_id', 'level_sort', 'organisasi_kode')) as
                | Record<string, unknown>
                | undefined;
            if (!row) return null;
            return {
                organisasi_id: String(row.organisasi_id),
                parent_id: row.parent_id ? String(row.parent_id) : null,
                level_sort: row.level_sort == null ? null : Number(row.level_sort),
                organisasi_kode: row.organisasi_kode != null ? String(row.organisasi_kode) : null,
            };
        },
        async organisasiAncestorLine(organisasiKode, instansiId) {
            const line = organisasiKodeAncestorLine(organisasiKode);
            if (line.length === 0) return [];
            let q = knex(STR_TABLE.organisasi)
                .where({ instansi_id: tenantId, active: 1 })
                .whereIn('organisasi_kode', line)
                .select('organisasi_id', 'parent_id', 'level_sort', 'organisasi_kode', 'instansi_id');
            if (instansiId) {
                q = q.andWhere('instansi_id', instansiId);
            }
            const rows = (await q) as Record<string, unknown>[];
            const byKode = new Map(rows.map((r) => [String(r.organisasi_kode ?? ''), r]));
            return line
                .map((kode) => byKode.get(kode))
                .filter((r): r is Record<string, unknown> => Boolean(r))
                .map((row) => ({
                    organisasi_id: String(row.organisasi_id),
                    parent_id: row.parent_id ? String(row.parent_id) : null,
                    level_sort: row.level_sort == null ? null : Number(row.level_sort),
                    organisasi_kode: row.organisasi_kode != null ? String(row.organisasi_kode) : null,
                }));
        },
        async levelSort(organisasiLevelId) {
            const row = (await knex(STR_TABLE.organisasiLevel)
                .where({ organisasi_level_id: organisasiLevelId, instansi_id: tenantId })
                .first('organisasi_level_sort')) as Record<string, unknown> | undefined;
            return row ? Number(row.organisasi_level_sort) : null;
        },
        async kepalaUserId(organisasiId) {
            const rows = await listStrukturJabatan(knex, { flag: 'unit', organisasi_id: organisasiId });
            const kepala = rows.find((r) => Number(r.status_kepala) === 1) ?? rows[0];
            return firstPejabatUserId(kepala?.pejabat);
        },
        async jabatanHolderUserId(jabatanId) {
            const jab = (await knex(STR_TABLE.jabatan)
                .where({ jabatan_id: jabatanId, instansi_id: tenantId, active: 1 })
                .first('organisasi_id')) as Record<string, unknown> | undefined;
            const orgId = jab?.organisasi_id != null ? String(jab.organisasi_id) : '';
            if (!orgId) return null;
            const rows = await listStrukturJabatan(knex, { flag: 'unit', organisasi_id: orgId });
            const hit = rows.find((r) => r.jabatan_id === jabatanId);
            return firstPejabatUserId(hit?.pejabat);
        },
        async roleUserId(orgUnitId, roleKey) {
            // Role fungsional belum ada di master; fallback kepala unit.
            const kepala = await this.kepalaUserId(orgUnitId);
            if (kepala) return kepala;
            void roleKey;
            return null;
        },
        async jabatanAncestorLine(jabatanKode, instansiId) {
            if (!jabatanKode || !instansiId) return [];
            const rows = await listJabatanHierarchyLine(knex, {
                jabatan_kode: jabatanKode,
                instansi_id: instansiId,
            });
            return rows.map((row) => ({
                jabatan_id: String(row.jabatan_id),
                jabatan_kode: row.jabatan_kode != null ? String(row.jabatan_kode) : null,
                pejabat_user_id: firstPejabatUserId(row.pejabat),
            }));
        },
    };
}

/** Atasan pertama pada jalur jabatan konseptor (lewati diri sendiri). */
async function assigneeFromKonseptorLine(
    store: WfOrgStore,
    assignment: WfRequesterAssignment | null,
    requesterUserId: string,
): Promise<string | null> {
    const kode = String(assignment?.jabatan_kode ?? '').trim();
    if (!kode) return null;
    const line = await store.jabatanAncestorLine(kode, assignment?.instansi_id ?? null);
    for (const jab of line) {
        // Lewati level jabatan pemohon (rekan se-jabatan bukan atasan konseptor).
        if (String(jab.jabatan_kode ?? '').trim() === kode) continue;
        const uid = String(jab.pejabat_user_id ?? '').trim();
        if (uid && uid !== requesterUserId) return uid;
    }
    return null;
}

/** Resolve user_id penerima task dari policy assignment. */
export async function resolveAssigneeUserId(
    store: WfOrgStore,
    requesterUserId: string,
    target: WfAssignmentTarget,
    context: Record<string, unknown>,
): Promise<string> {
    const cfg = target.target_config_json ?? {};
    const actorUj =
        String(context.actor_user_jabatan_id ?? context.user_jabatan_id ?? '').trim() || null;
    const assignment = await store.requesterAssignment(requesterUserId, actorUj);
    const originUnit =
        String(context.origin_unit_id ?? context.organisasi_id ?? assignment?.organisasi_id ?? '').trim() ||
        null;

    switch (target.resolver_type) {
        case 'USER': {
            const uid = String(cfg.user_id ?? cfg.userId ?? '').trim();
            if (!uid) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            return uid;
        }
        case 'POSITION': {
            const jabatanId = String(cfg.jabatan_id ?? cfg.position_id ?? '').trim();
            const userId = jabatanId ? await store.jabatanHolderUserId(jabatanId) : null;
            if (!userId) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            return userId;
        }
        case 'ORIGIN_ORG_HEAD': {
            if (!originUnit) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            const headUserId = await store.kepalaUserId(originUnit);
            if (!headUserId || headUserId === requesterUserId) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            return headUserId;
        }
        case 'REQUESTER_SUPERVISOR': {
            const fromLine = await assigneeFromKonseptorLine(store, assignment, requesterUserId);
            if (fromLine) return fromLine;
            if (!originUnit) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            const userId = await store.kepalaUserId(originUnit);
            if (!userId || userId === requesterUserId) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            return userId;
        }
        case 'ANCESTOR_ORG_HEAD': {
            const levelId = String(cfg.organisasi_level_id ?? cfg.org_level_id ?? '').trim();
            const wantSort = levelId
                ? await store.levelSort(levelId)
                : cfg.level_sort != null
                  ? Number(cfg.level_sort)
                  : null;
            const origin = originUnit ? await store.getOrganisasi(originUnit) : null;
            const originKode = String(
                context.origin_unit_kode ?? origin?.organisasi_kode ?? assignment?.organisasi_kode ?? '',
            ).trim();
            if (!originKode) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            const line = await store.organisasiAncestorLine(originKode, assignment?.instansi_id ?? null);
            const match =
                wantSort != null ? line.find((org) => org.level_sort === wantSort) : line[1] ?? line[0];
            if (match) {
                const userId = await store.kepalaUserId(match.organisasi_id);
                if (!userId) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
                return userId;
            }
            throw errValidate(WF_MSG.ASSIGNEE_MISSING);
        }
        case 'ORG_UNIT_ROLE': {
            const orgId = String(cfg.org_unit_id ?? cfg.organisasi_id ?? originUnit ?? '').trim();
            const roleKey = String(cfg.role_key ?? '').trim();
            if (!orgId) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            const userId = await store.roleUserId(orgId, roleKey);
            if (!userId) throw errValidate(WF_MSG.ASSIGNEE_MISSING);
            return userId;
        }
        default: {
            const _exhaustive: never = target.resolver_type;
            void _exhaustive;
            throw errValidate(WF_MSG.ASSIGNEE_MISSING);
        }
    }
}

/** Evaluasi condition DSL sederhana { field, operator, value } atau { all: [...] }. */
export function evaluateCondition(
    condition: Record<string, unknown> | null | undefined,
    context: Record<string, unknown>,
): boolean {
    if (!condition || Object.keys(condition).length === 0) return true;
    if (Array.isArray(condition.all)) {
        return (condition.all as Record<string, unknown>[]).every((c) => evaluateCondition(c, context));
    }
    if (Array.isArray(condition.any)) {
        return (condition.any as Record<string, unknown>[]).some((c) => evaluateCondition(c, context));
    }
    const field = String(condition.field ?? '');
    const op = String(condition.operator ?? 'eq');
    const expected = condition.value;
    const actual = context[field];
    switch (op) {
        case 'eq':
            return actual == expected;
        case 'ne':
            return actual != expected;
        case 'gt':
            return Number(actual) > Number(expected);
        case 'gte':
            return Number(actual) >= Number(expected);
        case 'lt':
            return Number(actual) < Number(expected);
        case 'lte':
            return Number(actual) <= Number(expected);
        case 'in':
            return Array.isArray(expected) && expected.includes(actual);
        case 'not_in':
            return Array.isArray(expected) && !expected.includes(actual);
        case 'is_null':
            return actual == null || actual === '';
        default:
            return false;
    }
}
