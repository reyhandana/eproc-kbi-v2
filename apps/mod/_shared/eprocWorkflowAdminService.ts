import { createHash, randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    parseOptionalUuid,
    requireUuid,
} from './eprocMdHelpers.js';
import {
    getActorInstansiId,
    picklistJabatanForActor,
    picklistOrganisasiForActor,
    STR_TABLE,
} from './eprocStruktur.js';
import { WF_TABLE } from './eprocWorkflowTypes.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import {
    MODULE_KEYS,
    NODE_TYPES,
    parseDefinitionPayload,
    parseEdgePayload,
    parseNodePayload,
    planNodeReorder,
    RESOLVER_TYPES,
    ROUTING_MODES,
    validateGraphForPublish,
    WF_ADMIN_MSG,
    type GraphEdge,
    type GraphNode,
    type NodePayload,
} from './eprocWorkflowAdminHelpers.js';

/** Context dispatcher (subset). */
export type WfAdminCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Payload dispatcher. */
export type WfAdminParams = Record<string, unknown>;

/** Alias internal. */
type Ctx = WfAdminCtx;
/** Alias internal. */
type Params = WfAdminParams;

/** tenant_id dari instansi jabatan actor — bukan `fw_users.meta`. */
async function tenantOf(knex: Knex, ctx: Ctx): Promise<string> {
    const instansiId = await getActorInstansiId(knex, ctx.userId);
    if (!instansiId) {
        throw errValidate('Anda belum memiliki penempatan instansi aktif. Hubungi administrator.');
    }
    const row = (await knex(STR_TABLE.instansi)
        .where({ instansi_id: instansiId })
        .first('tenant_id')) as { tenant_id?: unknown } | undefined;
    const tenantId = String(row?.tenant_id ?? '').trim();
    if (!tenantId) {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
    return tenantId;
}

/** Hitung count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/FK/CHECK jadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) throw errValidate(MASTER_DATA_MSG.DUPLICATE);
    if (isPgForeignKeyViolation(err)) throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
    if (isPgCheckViolation(err)) throw errValidate(MASTER_DATA_MSG.CHECK_FAILED);
    throw err;
}

/** Jejak audit bila tabel ada. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    entity: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, {
        tenantId,
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Pastikan tabel WME siap. */
async function assertWfTables(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable(WF_TABLE.definitions))) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
}

/** Ambil definisi milik tenant. */
async function getDefinition(knex: Knex | Knex.Transaction, id: string, tenantId: string): Promise<Record<string, unknown>> {
    const row = await knex(WF_TABLE.definitions).where({ id, tenant_id: tenantId }).first();
    if (!row) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    return row as Record<string, unknown>;
}

/** Ambil versi milik definisi. */
async function getVersion(
    knex: Knex | Knex.Transaction,
    versionId: string,
    definitionId: string,
    tenantId: string,
): Promise<Record<string, unknown>> {
    const row = await knex(WF_TABLE.versions)
        .where({ id: versionId, definition_id: definitionId, tenant_id: tenantId })
        .first();
    if (!row) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    return row as Record<string, unknown>;
}

/** Versi kerja: draf terbaru, atau versi terbit terbaru. */
async function loadWorkingVersion(
    knex: Knex | Knex.Transaction,
    definitionId: string,
    tenantId: string,
): Promise<Record<string, unknown> | null> {
    const draft = (await knex(WF_TABLE.versions)
        .where({ definition_id: definitionId, tenant_id: tenantId, status: 'draft' })
        .orderBy('version_no', 'desc')
        .first()) as Record<string, unknown> | undefined;
    if (draft) return draft;
    const published = (await knex(WF_TABLE.versions)
        .where({ definition_id: definitionId, tenant_id: tenantId, status: 'published' })
        .orderBy('version_no', 'desc')
        .first()) as Record<string, unknown> | undefined;
    return published ?? null;
}

/** Tolak mutasi bila versi sudah terbit. */
function assertDraft(version: Record<string, unknown>): void {
    if (String(version.status) !== 'draft') {
        throw errValidate(WF_ADMIN_MSG.DRAFT_ONLY);
    }
}

/** Parse JSON kolom. */
function asObject(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
    if (typeof value === 'string' && value.trim()) {
        try {
            const parsed = JSON.parse(value) as unknown;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                return parsed as Record<string, unknown>;
            }
        } catch {
            return {};
        }
    }
    return {};
}

/** Parse array JSON. */
function asStringArray(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    if (typeof value === 'string' && value.trim()) {
        try {
            const parsed = JSON.parse(value) as unknown;
            return Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
            return [];
        }
    }
    return [];
}

/**
 * Serialisasi nilai untuk kolom JSONB via Knex/pg.
 * Array JS dikirim driver pg sebagai array Postgres (`{a,b}`), bukan JSON — wajib stringify.
 */
function toJsonb(value: unknown, fallback: unknown = {}): string {
    if (value === null || value === undefined) return JSON.stringify(fallback);
    if (typeof value === 'string') {
        const t = value.trim();
        if (!t) return JSON.stringify(fallback);
        try {
            JSON.parse(t);
            return t;
        } catch {
            return JSON.stringify(fallback);
        }
    }
    return JSON.stringify(value);
}

/** Tulis policy assignment/routing/adhoc untuk node. */
async function upsertNodePolicies(
    trx: Knex.Transaction,
    tenantId: string,
    nodeId: string,
    payload: NodePayload,
): Promise<void> {
    await trx(WF_TABLE.assignment).where({ node_id: nodeId }).delete();
    await trx(WF_TABLE.routing).where({ node_id: nodeId }).delete();
    await trx(WF_TABLE.adhoc).where({ node_id: nodeId }).delete();

    if (payload.resolver_type) {
        await trx(WF_TABLE.assignment).insert({
            id: randomUUID(),
            node_id: nodeId,
            tenant_id: tenantId,
            resolver_type: payload.resolver_type,
            target_config_json: toJsonb(payload.target_config, {}),
            fallback_policy: payload.fallback_policy,
            task_assignment_mode: 'DIRECT',
        });
    }

    const [routing] = (await trx(WF_TABLE.routing)
        .insert({
            id: randomUUID(),
            node_id: nodeId,
            tenant_id: tenantId,
            mode: payload.routing_mode,
            default_edge_id: null,
            candidate_scope_json: toJsonb(payload.candidate_scope, {}),
            allow_override: payload.allow_override,
            reason_required: payload.reason_required,
        })
        .returning('*')) as Record<string, unknown>[];

    if (payload.adhoc_actions.length > 0) {
        await trx(WF_TABLE.adhoc).insert({
            id: randomUUID(),
            node_id: nodeId,
            tenant_id: tenantId,
            allowed_actions_json: toJsonb(payload.adhoc_actions, []),
            candidate_scope_json: toJsonb(payload.candidate_scope, {}),
            max_nodes: payload.max_nodes,
            max_depth: payload.max_depth,
            resume_policy: 'RETURN_TO_REQUESTING_TASK',
        });
    }
    void routing;
}

/** Salin nodes + policy + edges ke versi baru. */
async function cloneVersionGraph(
    trx: Knex.Transaction,
    tenantId: string,
    fromVersionId: string,
    toVersionId: string,
): Promise<void> {
    const nodes = (await trx(WF_TABLE.nodes).where({ version_id: fromVersionId }).orderBy('sort_order', 'asc')) as Record<
        string,
        unknown
    >[];
    const idMap = new Map<string, string>();
    for (const n of nodes) {
        const newId = randomUUID();
        idMap.set(String(n.id), newId);
        await trx(WF_TABLE.nodes).insert({
            id: newId,
            version_id: toVersionId,
            tenant_id: tenantId,
            node_key: n.node_key,
            node_type: n.node_type,
            label: n.label,
            sort_order: n.sort_order,
            is_mandatory: n.is_mandatory,
            config_json: toJsonb(n.config_json, {}),
        });
        const assign = (await trx(WF_TABLE.assignment).where({ node_id: n.id }).first()) as Record<string, unknown> | undefined;
        if (assign) {
            await trx(WF_TABLE.assignment).insert({
                id: randomUUID(),
                node_id: newId,
                tenant_id: tenantId,
                resolver_type: assign.resolver_type,
                target_config_json: toJsonb(assign.target_config_json, {}),
                fallback_policy: assign.fallback_policy,
                task_assignment_mode: assign.task_assignment_mode ?? 'DIRECT',
            });
        }
        const routing = (await trx(WF_TABLE.routing).where({ node_id: n.id }).first()) as Record<string, unknown> | undefined;
        if (routing) {
            await trx(WF_TABLE.routing).insert({
                id: randomUUID(),
                node_id: newId,
                tenant_id: tenantId,
                mode: routing.mode,
                default_edge_id: null,
                candidate_scope_json: toJsonb(routing.candidate_scope_json, {}),
                allow_override: routing.allow_override,
                reason_required: routing.reason_required,
            });
        }
        const adhoc = (await trx(WF_TABLE.adhoc).where({ node_id: n.id }).first()) as Record<string, unknown> | undefined;
        if (adhoc) {
            await trx(WF_TABLE.adhoc).insert({
                id: randomUUID(),
                node_id: newId,
                tenant_id: tenantId,
                allowed_actions_json: toJsonb(adhoc.allowed_actions_json, []),
                candidate_scope_json: toJsonb(adhoc.candidate_scope_json, {}),
                max_nodes: adhoc.max_nodes,
                max_depth: adhoc.max_depth,
                resume_policy: adhoc.resume_policy,
            });
        }
    }
    const edges = (await trx(WF_TABLE.edges).where({ version_id: fromVersionId })) as Record<string, unknown>[];
    for (const e of edges) {
        const fromId = idMap.get(String(e.from_node_id));
        const toId = idMap.get(String(e.to_node_id));
        if (!fromId || !toId) continue;
        await trx(WF_TABLE.edges).insert({
            id: randomUUID(),
            version_id: toVersionId,
            tenant_id: tenantId,
            from_node_id: fromId,
            to_node_id: toId,
            decision_code: e.decision_code,
            priority: e.priority,
            condition_json: e.condition_json == null ? null : toJsonb(e.condition_json, null),
        });
    }
}

/** Muat nodes + policy untuk versi. */
async function loadNodesWithPolicies(
    knex: Knex | Knex.Transaction,
    versionId: string,
): Promise<Record<string, unknown>[]> {
    const nodes = (await knex(WF_TABLE.nodes).where({ version_id: versionId }).orderBy('sort_order', 'asc')) as Record<
        string,
        unknown
    >[];
    const result: Record<string, unknown>[] = [];
    for (const n of nodes) {
        const assign = (await knex(WF_TABLE.assignment).where({ node_id: n.id }).first()) as Record<string, unknown> | undefined;
        const routing = (await knex(WF_TABLE.routing).where({ node_id: n.id }).first()) as Record<string, unknown> | undefined;
        const adhoc = (await knex(WF_TABLE.adhoc).where({ node_id: n.id }).first()) as Record<string, unknown> | undefined;
        result.push({
            ...n,
            resolver_type: assign?.resolver_type ?? null,
            target_config: asObject(assign?.target_config_json),
            fallback_policy: assign?.fallback_policy ?? 'BLOCK',
            routing_mode: routing?.mode ?? 'AUTO',
            allow_override: Number(routing?.allow_override ?? 0),
            reason_required: Number(routing?.reason_required ?? 0),
            candidate_scope: asObject(routing?.candidate_scope_json),
            adhoc_actions: asStringArray(adhoc?.allowed_actions_json),
            max_nodes: Number(adhoc?.max_nodes ?? 3),
            max_depth: Number(adhoc?.max_depth ?? 2),
        });
    }
    return result;
}

/** Muat edges versi. */
async function loadEdges(knex: Knex | Knex.Transaction, versionId: string): Promise<Record<string, unknown>[]> {
    return (await knex(WF_TABLE.edges).where({ version_id: versionId }).orderBy('priority', 'asc')) as Record<
        string,
        unknown
    >[];
}

/** Checksum isi versi untuk audit publish. */
function versionChecksum(nodes: Record<string, unknown>[], edges: Record<string, unknown>[]): string {
    return createHash('sha256')
        .update(JSON.stringify({ nodes, edges }))
        .digest('hex')
        .slice(0, 64);
}

/** Katalog definisi + versi aktif. */
async function definitionList(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    await assertWfTables(knex);
    const q = knex(`${WF_TABLE.definitions} as d`).where('d.tenant_id', tenantId);
    const moduleKey = String(params.module_key ?? '').trim().toUpperCase();
    if (moduleKey) q.andWhere('d.module_key', moduleKey);
    const enabled = String(params.is_enabled ?? '').trim();
    if (enabled === '1' || enabled === '0') q.andWhere('d.is_enabled', Number(enabled));
    const kw = String(params.keyword ?? '').trim();
    if (kw) applyKeywordIlike(q, kw, ['d.workflow_key', 'd.name']);

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = (await q
        .clone()
        .select(
            'd.id',
            'd.workflow_key',
            'd.name',
            'd.module_key',
            'd.is_enabled',
            'd.updated_at',
            knex.raw(
                `(SELECT v.version_no FROM ${WF_TABLE.versions} v
                  WHERE v.definition_id = d.id AND v.status = 'published'
                  ORDER BY v.version_no DESC LIMIT 1) AS published_version`,
            ),
            knex.raw(
                `(SELECT v.status FROM ${WF_TABLE.versions} v
                  WHERE v.definition_id = d.id
                  ORDER BY CASE v.status WHEN 'draft' THEN 0 WHEN 'published' THEN 1 ELSE 2 END, v.version_no DESC
                  LIMIT 1) AS working_status`,
            ),
            knex.raw(
                `(SELECT count(*)::int FROM ${WF_TABLE.versions} v WHERE v.definition_id = d.id) AS version_count`,
            ),
        )
        .orderBy('d.is_enabled', 'desc')
        .orderBy('d.name', 'asc')
        .offset(offset)
        .limit(limit)) as Record<string, unknown>[];

    const summaryBase = knex(WF_TABLE.definitions).where({ tenant_id: tenantId });
    const [allRow, onRow, pubRow] = await Promise.all([
        summaryBase.clone().count({ c: '*' }).first(),
        summaryBase.clone().where({ is_enabled: 1 }).count({ c: '*' }).first(),
        knex(`${WF_TABLE.versions} as v`)
            .join(`${WF_TABLE.definitions} as d`, 'd.id', 'v.definition_id')
            .where({ 'd.tenant_id': tenantId, 'v.status': 'published' })
            .countDistinct({ c: 'd.id' })
            .first(),
    ]);
    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            total: countNum(allRow as Record<string, unknown> | undefined),
            enabled: countNum(onRow as Record<string, unknown> | undefined),
            published: countNum(pubRow as Record<string, unknown> | undefined),
        },
    };
}

/** Detail definisi + versi kerja + graf. */
async function definitionGet(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const id = requireUuid(params.id ?? params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const definition = await getDefinition(knex, id, tenantId);
    const versionHint = parseOptionalUuid(params.version_id);
    const version = versionHint
        ? await getVersion(knex, versionHint, id, tenantId)
        : await loadWorkingVersion(knex, id, tenantId);
    if (!version) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    const [nodes, edges, versions] = await Promise.all([
        loadNodesWithPolicies(knex, String(version.id)),
        loadEdges(knex, String(version.id)),
        knex(WF_TABLE.versions)
            .where({ definition_id: id, tenant_id: tenantId })
            .orderBy('version_no', 'desc')
            .select('id', 'version_no', 'status', 'published_at', 'checksum', 'created_at'),
    ]);
    return { ...definition, version, nodes, edges, versions };
}

/** Ubah nama/modul/aktif (bukan kunci proses). */
async function definitionUpdate(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const id = requireUuid(params.id ?? params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const before = await getDefinition(knex, id, tenantId);
    const payload = parseDefinitionPayload({
        ...params,
        workflow_key: before.workflow_key,
    });
    try {
        await knex(WF_TABLE.definitions).where({ id, tenant_id: tenantId }).update({
            name: payload.name,
            module_key: payload.module_key,
            is_enabled: payload.is_enabled,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'workflow_definition', id, 'update', before, payload);
    return definitionGet(knex, ctx, { id });
}

/** Hapus definisi yang belum punya versi terbit dan belum punya instance. */
async function definitionDelete(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const id = requireUuid(params.id ?? params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const before = await getDefinition(knex, id, tenantId);
    const published = await knex(WF_TABLE.versions).where({ definition_id: id, status: 'published' }).first();
    if (published) throw errValidate(WF_ADMIN_MSG.CANNOT_DELETE_PUBLISHED);
    const inst = await knex(WF_TABLE.instances).where({ definition_id: id }).first();
    if (inst) throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
    await knex(WF_TABLE.definitions).where({ id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'workflow_definition', id, 'delete', before, null);
    return { ok: true };
}

/** Buat draf baru dari versi terbit (immutable). */
async function versionCreateDraft(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id ?? params.id, MASTER_DATA_MSG.NOT_FOUND);
    await getDefinition(knex, definitionId, tenantId);
    const existingDraft = await knex(WF_TABLE.versions)
        .where({ definition_id: definitionId, tenant_id: tenantId, status: 'draft' })
        .first();
    if (existingDraft) {
        return definitionGet(knex, ctx, { id: definitionId, version_id: String(existingDraft.id) });
    }
    const published = (await knex(WF_TABLE.versions)
        .where({ definition_id: definitionId, tenant_id: tenantId, status: 'published' })
        .orderBy('version_no', 'desc')
        .first()) as Record<string, unknown> | undefined;
    if (!published) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    const maxRow = (await knex(WF_TABLE.versions)
        .where({ definition_id: definitionId })
        .max({ n: 'version_no' })
        .first()) as { n?: number } | undefined;
    const verId = randomUUID();
    await knex.transaction(async (trx) => {
        await trx(WF_TABLE.versions).insert({
            id: verId,
            definition_id: definitionId,
            tenant_id: tenantId,
            version_no: Number(maxRow?.n ?? 1) + 1,
            status: 'draft',
            created_by: ctx.userId,
            updated_by: ctx.userId,
        });
        await cloneVersionGraph(trx, tenantId, String(published.id), verId);
    });
    await audit(knex, ctx, tenantId, 'workflow_version', verId, 'create_draft', published, { version_id: verId });
    return definitionGet(knex, ctx, { id: definitionId, version_id: verId });
}

/** Publikasikan draf setelah validasi graf. */
async function versionPublish(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id ?? params.id, MASTER_DATA_MSG.NOT_FOUND);
    await getDefinition(knex, definitionId, tenantId);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const nodes = await loadNodesWithPolicies(knex, versionId);
    const edges = await loadEdges(knex, versionId);
    const graphNodes: GraphNode[] = nodes.map((n) => ({
        id: String(n.id),
        node_key: String(n.node_key),
        node_type: String(n.node_type),
        resolver_type: n.resolver_type ? String(n.resolver_type) : null,
    }));
    const graphEdges: GraphEdge[] = edges.map((e) => ({
        from_node_id: String(e.from_node_id),
        to_node_id: String(e.to_node_id),
    }));
    const errors = validateGraphForPublish(graphNodes, graphEdges);
    if (errors.length) throw errValidate(errors[0]);
    const checksum = versionChecksum(nodes, edges);
    await knex.transaction(async (trx) => {
        await trx(WF_TABLE.versions)
            .where({ definition_id: definitionId, tenant_id: tenantId, status: 'published' })
            .update({ status: 'retired', updated_by: ctx.userId, updated_at: trx.fn.now() });
        await trx(WF_TABLE.versions).where({ id: versionId }).update({
            status: 'published',
            published_at: trx.fn.now(),
            checksum,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
    });
    await audit(knex, ctx, tenantId, 'workflow_version', versionId, 'publish', version, { checksum });
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Sisip langkah pada draf. */
async function nodeInsert(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const payload = parseNodePayload(params);
    const maxRow = (await knex(WF_TABLE.nodes).where({ version_id: versionId }).max({ n: 'sort_order' }).first()) as
        | { n?: number }
        | undefined;
    const id = randomUUID();
    try {
        await knex.transaction(async (trx) => {
            await trx(WF_TABLE.nodes).insert({
                id,
                version_id: versionId,
                tenant_id: tenantId,
                node_key: payload.node_key,
                node_type: payload.node_type,
                label: payload.label,
                sort_order: Number(maxRow?.n ?? 0) + 1,
                is_mandatory: payload.is_mandatory,
                config_json: toJsonb({}, {}),
            });
            await upsertNodePolicies(trx, tenantId, id, payload);
        });
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'workflow_node', id, 'insert', null, payload);
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Ubah langkah pada draf. */
async function nodeUpdate(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const nodeId = requireUuid(params.node_id ?? params.id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const before = (await knex(WF_TABLE.nodes).where({ id: nodeId, version_id: versionId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!before) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    const payload = parseNodePayload(params);
    try {
        await knex.transaction(async (trx) => {
            await trx(WF_TABLE.nodes).where({ id: nodeId }).update({
                node_key: payload.node_key,
                node_type: payload.node_type,
                label: payload.label,
                is_mandatory: payload.is_mandatory,
                updated_at: trx.fn.now(),
            });
            await upsertNodePolicies(trx, tenantId, nodeId, payload);
        });
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'workflow_node', nodeId, 'update', before, payload);
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Hapus langkah (bukan START/END). */
async function nodeDelete(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const nodeId = requireUuid(params.node_id ?? params.id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const before = (await knex(WF_TABLE.nodes).where({ id: nodeId, version_id: versionId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!before) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    if (String(before.node_type) === 'START' || String(before.node_type) === 'END') {
        throw errValidate(WF_ADMIN_MSG.START_END_REQUIRED);
    }
    await knex.transaction(async (trx) => {
        await trx(WF_TABLE.edges)
            .where({ version_id: versionId })
            .where((q) => q.where({ from_node_id: nodeId }).orWhere({ to_node_id: nodeId }))
            .delete();
        await trx(WF_TABLE.nodes).where({ id: nodeId }).delete();
    });
    await audit(knex, ctx, tenantId, 'workflow_node', nodeId, 'delete', before, null);
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Ubah urutan langkah. */
async function nodeReorder(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const existing = (await knex(WF_TABLE.nodes).where({ version_id: versionId }).select('id')) as { id: string }[];
    const ordered = planNodeReorder(
        existing.map((r) => String(r.id)),
        params.ordered_ids,
    );
    await knex.transaction(async (trx) => {
        let i = 1;
        for (const id of ordered) {
            await trx(WF_TABLE.nodes).where({ id }).update({ sort_order: i, updated_at: trx.fn.now() });
            i += 1;
        }
    });
    void tenantId;
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Tambah jalur. */
async function edgeInsert(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const payload = parseEdgePayload(params);
    const fromOk = await knex(WF_TABLE.nodes).where({ id: payload.from_node_id, version_id: versionId }).first();
    const toOk = await knex(WF_TABLE.nodes).where({ id: payload.to_node_id, version_id: versionId }).first();
    if (!fromOk || !toOk) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    const id = randomUUID();
    await knex(WF_TABLE.edges).insert({
        id,
        version_id: versionId,
        tenant_id: tenantId,
        from_node_id: payload.from_node_id,
        to_node_id: payload.to_node_id,
        decision_code: payload.decision_code,
        priority: payload.priority,
        condition_json: payload.condition ? toJsonb(payload.condition, null) : null,
    });
    await audit(knex, ctx, tenantId, 'workflow_edge', id, 'insert', null, payload);
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Ubah jalur. */
async function edgeUpdate(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const edgeId = requireUuid(params.edge_id ?? params.id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const before = await knex(WF_TABLE.edges).where({ id: edgeId, version_id: versionId }).first();
    if (!before) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    const payload = parseEdgePayload(params);
    await knex(WF_TABLE.edges).where({ id: edgeId }).update({
        from_node_id: payload.from_node_id,
        to_node_id: payload.to_node_id,
        decision_code: payload.decision_code,
        priority: payload.priority,
        condition_json: payload.condition ? toJsonb(payload.condition, null) : null,
    });
    await audit(knex, ctx, tenantId, 'workflow_edge', edgeId, 'update', before, payload);
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Hapus jalur. */
async function edgeDelete(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = await tenantOf(knex, ctx, params);
    const definitionId = requireUuid(params.definition_id, MASTER_DATA_MSG.NOT_FOUND);
    const versionId = requireUuid(params.version_id, MASTER_DATA_MSG.NOT_FOUND);
    const edgeId = requireUuid(params.edge_id ?? params.id, MASTER_DATA_MSG.NOT_FOUND);
    const version = await getVersion(knex, versionId, definitionId, tenantId);
    assertDraft(version);
    const before = await knex(WF_TABLE.edges).where({ id: edgeId, version_id: versionId }).first();
    if (!before) throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    await knex(WF_TABLE.edges).where({ id: edgeId }).delete();
    await audit(knex, ctx, tenantId, 'workflow_edge', edgeId, 'delete', before, null);
    return definitionGet(knex, ctx, { id: definitionId, version_id: versionId });
}

/** Pilihan module_key. */
function pickModuleKey() {
    return MODULE_KEYS.map((value) => ({ value, label: value }));
}

/** Pilihan jenis langkah. */
function pickNodeType() {
    return NODE_TYPES.map((value) => ({ value, label: value }));
}

/** Pilihan resolver. */
function pickResolver() {
    return RESOLVER_TYPES.map((value) => ({ value, label: value }));
}

/** Pilihan mode routing. */
function pickRoutingMode() {
    return ROUTING_MODES.map((value) => ({ value, label: value }));
}

/** Pilihan level organisasi di instansi actor. */
async function pickOrganisasiLevel(knex: Knex, ctx: Ctx) {
    const tenantId = await tenantOf(knex, ctx, params);
    return knex(STR_TABLE.organisasiLevel)
        .where({ tenant_id: tenantId })
        .select('organisasi_level_id', 'organisasi_level_nama', 'organisasi_level_sort')
        .orderBy('organisasi_level_sort');
}

/** Pilihan unit di instansi actor. */
async function pickOrganisasi(knex: Knex, ctx: Ctx) {
    return picklistOrganisasiForActor(knex, ctx.userId);
}

/** Pilihan jabatan di instansi actor. */
async function pickJabatan(knex: Knex, ctx: Ctx) {
    return picklistJabatanForActor(knex, ctx.userId);
}

/**
 * Dispatch action admin WME (tanpa authorize — caller wajib authorize dulu).
 * `allowed` membatasi action yang boleh dipanggil modul tipis (list / view / edit).
 */
export async function dispatchWorkflowAdmin(
    knex: Knex,
    ctx: WfAdminCtx,
    option: string,
    action: string,
    params: WfAdminParams,
    allowed: ReadonlySet<string>,
): Promise<unknown> {
    const actionId = `${option}_${action}`;
    if (!allowed.has(actionId)) {
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    }
    const key = `${option}.${action}`;
    switch (key) {
        case 'data.list':
        case 'definition.list':
            return definitionList(knex, ctx, params);
        case 'definition.get':
            return definitionGet(knex, ctx, params);
        case 'definition.insert':
        case 'definition.copy':
            throw errValidate(WF_ADMIN_MSG.NO_CATALOG_CREATE);
        case 'definition.update':
            return definitionUpdate(knex, ctx, params);
        case 'definition.delete':
            return definitionDelete(knex, ctx, params);
        case 'version.create_draft':
            return versionCreateDraft(knex, ctx, params);
        case 'version.publish':
            return versionPublish(knex, ctx, params);
        case 'node.insert':
            return nodeInsert(knex, ctx, params);
        case 'node.update':
            return nodeUpdate(knex, ctx, params);
        case 'node.delete':
            return nodeDelete(knex, ctx, params);
        case 'node.reorder':
            return nodeReorder(knex, ctx, params);
        case 'edge.insert':
            return edgeInsert(knex, ctx, params);
        case 'edge.update':
            return edgeUpdate(knex, ctx, params);
        case 'edge.delete':
            return edgeDelete(knex, ctx, params);
        case 'picklist.module_key':
            return pickModuleKey();
        case 'picklist.node_type':
            return pickNodeType();
        case 'picklist.resolver':
            return pickResolver();
        case 'picklist.routing_mode':
            return pickRoutingMode();
        case 'picklist.organisasi_level':
            return pickOrganisasiLevel(knex, ctx);
        case 'picklist.organisasi':
            return pickOrganisasi(knex, ctx);
        case 'picklist.jabatan':
            return pickJabatan(knex, ctx);
        default:
            throw new Error(`ERR_ACTION_404: ${actionId}`);
    }
}

/** Action katalog (modul `workflow`). */
export const WF_LIST_ACTIONS = new Set([
    'data_list',
    'definition_list',
    'definition_update',
    'definition_delete',
    'definition_insert',
    'definition_copy',
    'picklist_module_key',
]);

/** Action baca rancangan (modul `workflow-view`). */
export const WF_VIEW_ACTIONS = new Set([
    'data_list',
    'definition_get',
    'version_create_draft',
    'picklist_module_key',
    'picklist_node_type',
    'picklist_resolver',
    'picklist_routing_mode',
]);

/** Action ubah rancangan (modul `workflow-edit`). */
export const WF_EDIT_ACTIONS = new Set([
    'data_list',
    'definition_get',
    'version_create_draft',
    'version_publish',
    'node_insert',
    'node_update',
    'node_delete',
    'node_reorder',
    'edge_insert',
    'edge_update',
    'edge_delete',
    'picklist_module_key',
    'picklist_node_type',
    'picklist_resolver',
    'picklist_routing_mode',
    'picklist_organisasi_level',
    'picklist_organisasi',
    'picklist_jabatan',
]);
