import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { resolveActorInstansiId, resolveMasterDataInstansiId } from './eprocRequestWorkContext.js';
import { type EprocCtx } from './eprocTenant.js';
import { resolveVendorActor } from './eprocVendorHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import {
    evaluateCondition,
    knexWfOrgStore,
    resolveAssigneeUserId,
    type WfAssignmentTarget,
} from './eprocWorkflowResolver.js';
import {
    WF_MSG,
    WF_TABLE,
    type WorkflowAdhocParams,
    type WorkflowCompleteParams,
    type WorkflowDecisionCode,
    type WorkflowPreviewParams,
    type WorkflowResolverType,
    type WorkflowRoutingMode,
    type WorkflowStartParams,
} from './eprocWorkflowTypes.js';

/** Node definisi + policy ringkas. */
type DefNode = {
    id: string;
    node_key: string;
    node_type: string;
    label: string;
    sort_order: number;
    is_mandatory: number;
    config_json: Record<string, unknown>;
    resolver_type: WorkflowResolverType | null;
    target_config_json: Record<string, unknown>;
    routing_mode: WorkflowRoutingMode;
    allow_override: number;
    candidate_scope_json: Record<string, unknown>;
    adhoc_actions: string[];
};

/** Transaksi atau knex. */
type Db = Knex | Knex.Transaction;

/** UUID routing option — beda dari option_key (mis. to_budget). */
const ROUTING_OPTION_ID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Cocokkan opsi routing by option_key; by id hanya jika selected berbentuk UUID (hindari cast error PG). */
function applyRoutingOptionSelectedFilter(q: Knex.QueryBuilder, selected: string): void {
    const key = selected.trim();
    q.where(function routingOptionSelected() {
        void this.where(`${WF_TABLE.routingOptions}.option_key`, key);
        if (ROUTING_OPTION_ID_RE.test(key)) {
            void this.orWhere(`${WF_TABLE.routingOptions}.id`, key);
        }
    });
}

/** Modul profil penyedia: akun vendor tidak punya penempatan jabatan internal. */
const VENDOR_PROFILE_MODULES = new Set(['vendor-profile', 'vendor-profile-edit', 'vendor']);

/**
 * Instansi instance workflow.
 * `instansi_id` yang sudah diketahui (data penyedia) tidak menuntut penempatan jabatan.
 * Akun yang tertaut ke penyedia memakai instansi penyedia itu, bukan jabatan.
 */
async function instansiOf(
    knex: Db,
    ctx: EprocCtx,
    userJabatanId?: string | null,
    explicitInstansiId?: string | null,
): Promise<string> {
    const given = String(explicitInstansiId ?? '').trim();
    if (given !== '') {
        return given;
    }
    const db = knex as Knex;
    if (VENDOR_PROFILE_MODULES.has(String(ctx.moduleId ?? ''))) {
        const vendorLink = await resolveVendorActor(db, ctx.userId);
        if (vendorLink?.instansi_id) {
            return vendorLink.instansi_id;
        }
        return resolveMasterDataInstansiId(db, ctx.userId, {});
    }
    return resolveActorInstansiId(db, ctx.userId, {
        user_jabatan_id: userJabatanId ?? ctx.userJabatanId,
    });
}

/** Jalankan dalam transaksi bila belum. */
async function withTrx<T>(knex: Knex, fn: (trx: Knex.Transaction) => Promise<T>): Promise<T> {
    if ((knex as Knex.Transaction).isTransaction) {
        return fn(knex as Knex.Transaction);
    }
    return knex.transaction(fn);
}

/** Tulis audit append-only. */
async function writeWfAudit(
    knex: Db,
    opts: {
        tenantId: string;
        instanceId?: string | null;
        taskId?: string | null;
        actorId?: string | null;
        eventType: string;
        before?: unknown;
        after?: unknown;
        correlationId?: string | null;
    },
): Promise<void> {
    await knex(WF_TABLE.audit).insert({
        id: randomUUID(),
        instansi_id: opts.tenantId,
        instance_id: opts.instanceId ?? null,
        task_id: opts.taskId ?? null,
        actor_id: opts.actorId ?? null,
        event_type: opts.eventType,
        before_json: opts.before ? JSON.stringify(opts.before) : null,
        after_json: opts.after ? JSON.stringify(opts.after) : null,
        correlation_id: opts.correlationId ?? null,
        occurred_at: new Date(),
    });
}

/** Enqueue outbox event. */
async function enqueueOutbox(
    knex: Db,
    tenantId: string,
    eventKey: string,
    aggregateId: string,
    payload: Record<string, unknown>,
): Promise<void> {
    await knex(WF_TABLE.outbox).insert({
        id: randomUUID(),
        instansi_id: tenantId,
        event_key: eventKey,
        aggregate_id: aggregateId,
        payload_json: JSON.stringify(payload),
        published_at: new Date(),
        processed_at: null,
        retry_count: 0,
        created_at: new Date(),
    });
}

/** Muat definition + published version untuk workflow_key. */
async function loadPublishedVersion(
    knex: Db,
    tenantId: string,
    workflowKey: string,
): Promise<{ definition: Record<string, unknown>; version: Record<string, unknown> }> {
    const definition = (await knex(WF_TABLE.definitions)
        .where({ instansi_id: tenantId, workflow_key: workflowKey, is_enabled: 1 })
        .first()) as Record<string, unknown> | undefined;
    if (!definition) throw errValidate(WF_MSG.NO_DEFINITION);

    const version = (await knex(WF_TABLE.versions)
        .where({ definition_id: definition.id, instansi_id: tenantId, status: 'published' })
        .orderBy('version_no', 'desc')
        .first()) as Record<string, unknown> | undefined;
    if (!version) throw errValidate(WF_MSG.NO_PUBLISHED);
    return { definition, version };
}

/** Muat nodes + policies untuk version. */
async function loadDefNodes(knex: Db, tenantId: string, versionId: string): Promise<DefNode[]> {
    const nodes = (await knex(WF_TABLE.nodes)
        .where({ version_id: versionId, instansi_id: tenantId })
        .orderBy('sort_order', 'asc')) as Record<string, unknown>[];

    const result: DefNode[] = [];
    for (const n of nodes) {
        const assign = (await knex(WF_TABLE.assignment).where({ node_id: n.id }).first()) as
            | Record<string, unknown>
            | undefined;
        const routing = (await knex(WF_TABLE.routing).where({ node_id: n.id }).first()) as
            | Record<string, unknown>
            | undefined;
        const adhoc = (await knex(WF_TABLE.adhoc).where({ node_id: n.id }).first()) as
            | Record<string, unknown>
            | undefined;
        const cfg =
            typeof n.config_json === 'string'
                ? (JSON.parse(n.config_json) as Record<string, unknown>)
                : ((n.config_json as Record<string, unknown>) ?? {});
        const targetCfg = assign
            ? typeof assign.target_config_json === 'string'
                ? (JSON.parse(String(assign.target_config_json)) as Record<string, unknown>)
                : ((assign.target_config_json as Record<string, unknown>) ?? {})
            : {};
        const scope = routing
            ? typeof routing.candidate_scope_json === 'string'
                ? (JSON.parse(String(routing.candidate_scope_json)) as Record<string, unknown>)
                : ((routing.candidate_scope_json as Record<string, unknown>) ?? {})
            : {};
        const actionsRaw = adhoc?.allowed_actions_json;
        const actions = Array.isArray(actionsRaw)
            ? (actionsRaw as string[])
            : typeof actionsRaw === 'string'
              ? (JSON.parse(actionsRaw) as string[])
              : [];
        result.push({
            id: String(n.id),
            node_key: String(n.node_key),
            node_type: String(n.node_type),
            label: String(n.label),
            sort_order: Number(n.sort_order),
            is_mandatory: Number(n.is_mandatory ?? 1),
            config_json: cfg,
            resolver_type: (assign?.resolver_type as WorkflowResolverType) ?? null,
            target_config_json: targetCfg,
            routing_mode: (String(routing?.mode ?? 'AUTO') as WorkflowRoutingMode) || 'AUTO',
            allow_override: Number(routing?.allow_override ?? 0),
            candidate_scope_json: scope,
            adhoc_actions: actions.map(String),
        });
    }
    return result;
}

/** Edges version. */
async function loadEdges(knex: Db, versionId: string): Promise<Record<string, unknown>[]> {
    return (await knex(WF_TABLE.edges).where({ version_id: versionId }).orderBy('priority', 'asc')) as Record<
        string,
        unknown
    >[];
}

/** Urutan eksekusi: START → … → END, dengan CONDITION dievaluasi. */
function planLinearPath(
    nodes: DefNode[],
    edges: Record<string, unknown>[],
    context: Record<string, unknown>,
): DefNode[] {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const start = nodes.find((n) => n.node_type === 'START') ?? nodes[0];
    if (!start) return [];
    const path: DefNode[] = [];
    let cur: DefNode | undefined = start;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        path.push(cur);
        if (cur.node_type === 'END') break;

        if (cur.node_type === 'CONDITION') {
            const cond = (cur.config_json.rule as Record<string, unknown>) ?? cur.config_json;
            const ok = evaluateCondition(cond, context);
            const outEdges = edges
                .filter((e) => String(e.from_node_id) === cur!.id)
                .sort((a, b) => Number(a.priority ?? 100) - Number(b.priority ?? 100));
            const code = ok ? 'on_true' : 'on_false';
            const hit =
                outEdges.find((e) => String(e.decision_code ?? '') === code) ??
                outEdges.find((e) => String(e.decision_code ?? '') === (ok ? 'true' : 'false')) ??
                outEdges[0];
            cur = hit ? byId.get(String(hit.to_node_id)) : undefined;
            continue;
        }

        // Default maju: utamakan APPROVE / VERIFY (bukan REDIRECT opsional), lalu priority terendah.
        const outEdges = edges
            .filter((e) => String(e.from_node_id) === cur!.id)
            .sort((a, b) => Number(a.priority ?? 100) - Number(b.priority ?? 100));
        const nextEdge =
            outEdges.find((e) => {
                const c = String(e.decision_code ?? '').toUpperCase();
                return c === 'APPROVE' || c === 'VERIFY' || c === '';
            }) ??
            outEdges.find((e) => String(e.decision_code ?? '').toUpperCase() !== 'REDIRECT') ??
            outEdges[0];
        if (nextEdge) {
            cur = byId.get(String(nextEdge.to_node_id));
            continue;
        }
        // Fallback sequential by sort_order
        const idx = nodes.findIndex((n) => n.id === cur!.id);
        cur = idx >= 0 ? nodes[idx + 1] : undefined;
    }
    return path;
}

/** Node yang menghasilkan task manusia. */
function isTaskNode(nodeType: string): boolean {
    return nodeType === 'APPROVAL' || nodeType === 'VERIFICATION' || nodeType === 'REVIEW';
}

/** Preview entry routing. */
export async function previewWorkflow(
    knex: Knex,
    ctx: EprocCtx,
    params: WorkflowPreviewParams,
): Promise<{
    valid: boolean;
    definition_version: number;
    entry_routing: {
        mode: WorkflowRoutingMode;
        selection_required: boolean;
        default_option_id: string | null;
        options: Array<{ option_id: string; label: string; target_kind: string; target_label: string }>;
    };
    warnings: string[];
}> {
    const tenantId = await instansiOf(knex, ctx, params.user_jabatan_id);
    const { version } = await loadPublishedVersion(knex, tenantId, params.workflow_key);
    const nodes = await loadDefNodes(knex, tenantId, String(version.id));
    const edges = await loadEdges(knex, String(version.id));
    const path = planLinearPath(nodes, edges, params.context);
    const start = path[0];
    const mode = start?.routing_mode ?? 'AUTO';
    const optionsRows = start
        ? ((await knex(WF_TABLE.routingOptions)
              .join(WF_TABLE.routing, `${WF_TABLE.routing}.id`, `${WF_TABLE.routingOptions}.routing_policy_id`)
              .where(`${WF_TABLE.routing}.node_id`, start.id)
              .orderBy(`${WF_TABLE.routingOptions}.sort_order`, 'asc')
              .select(`${WF_TABLE.routingOptions}.*`)) as Record<string, unknown>[])
        : [];
    const options = optionsRows.map((o) => ({
        option_id: String(o.option_key ?? o.id),
        label: String(o.label),
        target_kind: 'NODE',
        target_label: String(o.label),
    }));
    return {
        valid: true,
        definition_version: Number(version.version_no),
        entry_routing: {
            mode,
            selection_required: mode === 'MANUAL',
            default_option_id: options[0]?.option_id ?? null,
            options,
        },
        warnings: [],
    };
}

/** Start workflow instance + task pertama. */
export async function startWorkflow(
    knex: Knex,
    ctx: EprocCtx,
    params: WorkflowStartParams,
): Promise<{ instance_id: string; status: string; current_nodes: Array<{ instance_node_id: string; label: string }> }> {
    const tenantId = await instansiOf(knex, ctx, params.user_jabatan_id, params.instansi_id);
    return withTrx(knex, async (trx) => {
        if (params.idempotency_key) {
            const existing = (await trx(WF_TABLE.instances)
                .where({ instansi_id: tenantId, idempotency_key: params.idempotency_key })
                .first()) as Record<string, unknown> | undefined;
            if (existing) {
                const nodes = (await trx(WF_TABLE.instanceNodes)
                    .where({ instance_id: existing.id, status: 'ACTIVE' })) as Record<string, unknown>[];
                return {
                    instance_id: String(existing.id),
                    status: String(existing.status),
                    current_nodes: nodes.map((n) => ({
                        instance_node_id: String(n.id),
                        label: String(n.label),
                    })),
                };
            }
        }

        const { definition, version } = await loadPublishedVersion(trx, tenantId, params.workflow_key);
        const nodes = await loadDefNodes(trx, tenantId, String(version.id));
        const edges = await loadEdges(trx, String(version.id));
        const path = planLinearPath(nodes, edges, params.context);

        // Entry MANUAL/HYBRID: jika option dipilih, potong path mulai dari target.
        let effectivePath = path;
        const selected = params.entry_routing?.selected_option_id?.trim();
        if (selected && path[0]) {
            const optQ = trx(WF_TABLE.routingOptions)
                .join(WF_TABLE.routing, `${WF_TABLE.routing}.id`, `${WF_TABLE.routingOptions}.routing_policy_id`)
                .where(`${WF_TABLE.routing}.node_id`, path[0].id);
            applyRoutingOptionSelectedFilter(optQ, selected);
            const opt = (await optQ.first(`${WF_TABLE.routingOptions}.to_node_id`)) as
                | { to_node_id?: string }
                | undefined;
            if (!opt?.to_node_id && path[0].routing_mode === 'MANUAL') {
                throw errValidate(WF_MSG.ROUTE_INVALID);
            }
            if (opt?.to_node_id) {
                const idx = path.findIndex((n) => n.id === String(opt.to_node_id));
                if (idx >= 0) effectivePath = path.slice(idx);
            }
        } else if (path[0]?.routing_mode === 'MANUAL') {
            throw errValidate(WF_MSG.ROUTE_REQUIRED);
        }

        const instanceId = randomUUID();
        const now = new Date();
        try {
            await trx(WF_TABLE.instances).insert({
                id: instanceId,
                instansi_id: tenantId,
                definition_id: definition.id,
                version_id: version.id,
                workflow_key: params.workflow_key,
                module_key: params.business_ref.module_key,
                entity_type: params.business_ref.entity_type,
                entity_id: params.business_ref.entity_id,
                status: 'RUNNING',
                outcome: null,
                started_by: params.actor_id,
                started_at: now,
                context_snapshot_json: JSON.stringify(params.context ?? {}),
                lock_version: 1,
                idempotency_key: params.idempotency_key ?? null,
                correlation_id: params.correlation_id ?? null,
                created_at: now,
                updated_at: now,
            });
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            if (msg.includes('uq_workflow_instances_active')) {
                throw errValidate(WF_MSG.ACTIVE_EXISTS);
            }
            throw e;
        }

        const orgStore = knexWfOrgStore(trx, tenantId);
        const currentNodes: Array<{ instance_node_id: string; label: string }> = [];
        let urutan = 0;
        let firstTaskOpened = false;

        // PARALLEL_FORK: aktifkan semua cabang task bersamaan.
        const forkIdx = effectivePath.findIndex((n) => n.node_type === 'PARALLEL_FORK');
        if (forkIdx >= 0) {
            const joinIdx = effectivePath.findIndex((n) => n.node_type === 'PARALLEL_JOIN');
            const branchNodes = effectivePath
                .slice(forkIdx + 1, joinIdx >= 0 ? joinIdx : undefined)
                .filter((n) => isTaskNode(n.node_type));
            const joinGroup = randomUUID();
            for (const node of branchNodes) {
                const created = await activateTaskNode(trx, {
                    tenantId,
                    instanceId,
                    node,
                    urutan: ++urutan,
                    requesterId: params.actor_id,
                    context: params.context,
                    orgStore,
                    status: 'OPEN',
                    joinGroupId: joinGroup,
                });
                currentNodes.push(created);
                firstTaskOpened = true;
            }
        } else {
            for (const node of effectivePath) {
                if (!isTaskNode(node.node_type)) continue;
                urutan += 1;
                const status = firstTaskOpened ? 'PENDING' : 'OPEN';
                const created = await activateTaskNode(trx, {
                    tenantId,
                    instanceId,
                    node,
                    urutan,
                    requesterId: params.actor_id,
                    context: params.context,
                    orgStore,
                    status,
                });
                if (!firstTaskOpened) {
                    currentNodes.push(created);
                    firstTaskOpened = true;
                }
            }
        }

        if (!firstTaskOpened) {
            await trx(WF_TABLE.instances).where({ id: instanceId }).update({
                status: 'COMPLETED',
                outcome: 'APPROVED',
                completed_at: now,
                updated_at: now,
            });
            await enqueueOutbox(trx, tenantId, 'workflow.instance.completed', instanceId, {
                workflow_instance_id: instanceId,
                workflow_key: params.workflow_key,
                business_ref: params.business_ref,
                outcome: 'APPROVED',
                correlation_id: params.correlation_id ?? null,
            });
        }

        await writeWfAudit(trx, {
            tenantId,
            instanceId,
            actorId: params.actor_id,
            eventType: 'INSTANCE_STARTED',
            after: { workflow_key: params.workflow_key, entity_id: params.business_ref.entity_id },
            correlationId: params.correlation_id,
        });
        await enqueueOutbox(trx, tenantId, 'workflow.instance.started', instanceId, {
            workflow_instance_id: instanceId,
            workflow_key: params.workflow_key,
            business_ref: params.business_ref,
            correlation_id: params.correlation_id ?? null,
        });

        return { instance_id: instanceId, status: 'RUNNING', current_nodes: currentNodes };
    });
}

/** Buat instance node + task untuk satu langkah. */
async function activateTaskNode(
    trx: Knex.Transaction,
    opts: {
        tenantId: string;
        instanceId: string;
        node: DefNode;
        urutan: number;
        requesterId: string;
        context: Record<string, unknown>;
        orgStore: ReturnType<typeof knexWfOrgStore>;
        status: 'OPEN' | 'PENDING';
        joinGroupId?: string;
    },
): Promise<{ instance_node_id: string; label: string }> {
    let userId: string | null = null;
    if (opts.node.resolver_type) {
        const target: WfAssignmentTarget = {
            resolver_type: opts.node.resolver_type,
            target_config_json: opts.node.target_config_json,
        };
        userId = await resolveAssigneeUserId(opts.orgStore, opts.requesterId, target, opts.context);
        if (userId === opts.requesterId) {
            // Skip self-approval: jangan buat task; caller harus handle — di sini tetap buat ke user lain bila ada fallback USER di config.
            const fallbackUser = String(opts.node.target_config_json.fallback_user_id ?? '').trim();
            userId = fallbackUser || userId;
        }
    }
    if (!userId) throw errValidate(WF_MSG.ASSIGNEE_MISSING);

    const instanceNodeId = randomUUID();
    const now = new Date();
    await trx(WF_TABLE.instanceNodes).insert({
        id: instanceNodeId,
        instance_id: opts.instanceId,
        instansi_id: opts.tenantId,
        definition_node_id: opts.node.id,
        node_key: opts.node.node_key,
        node_type: opts.node.node_type,
        label: opts.node.label,
        source: 'DEFINITION',
        status: opts.status === 'OPEN' ? 'ACTIVE' : 'PENDING',
        started_at: opts.status === 'OPEN' ? now : null,
        created_by: opts.requesterId,
        created_at: now,
    });
    const taskId = randomUUID();
    await trx(WF_TABLE.tasks).insert({
        id: taskId,
        instansi_id: opts.tenantId,
        instance_id: opts.instanceId,
        instance_node_id: instanceNodeId,
        urutan: opts.urutan,
        assigned_user_id: userId,
        status: opts.status,
        lock_version: 1,
        created_at: now,
        updated_at: now,
    });
    if (opts.joinGroupId) {
        await trx(WF_TABLE.tokens).insert({
            id: randomUUID(),
            instance_id: opts.instanceId,
            instansi_id: opts.tenantId,
            instance_node_id: instanceNodeId,
            branch_key: opts.node.node_key,
            status: 'ACTIVE',
            join_group_id: opts.joinGroupId,
            created_at: now,
        });
    }
    await writeWfAudit(trx, {
        tenantId: opts.tenantId,
        instanceId: opts.instanceId,
        taskId,
        actorId: opts.requesterId,
        eventType: 'TASK_CREATED',
        after: { assigned_user_id: userId, label: opts.node.label },
    });
    return { instance_node_id: instanceNodeId, label: opts.node.label };
}

/** Selesaikan task. */
export async function completeTask(
    knex: Knex,
    ctx: EprocCtx,
    params: WorkflowCompleteParams,
): Promise<{ instance_id: string; instance_status: string; outcome: string | null }> {
    const tenantId = await instansiOf(knex, ctx, params.user_jabatan_id);
    return withTrx(knex, async (trx) => {
        const task = (await trx(WF_TABLE.tasks)
            .where({ id: params.task_id, instansi_id: tenantId })
            .forUpdate()
            .first()) as Record<string, unknown> | undefined;
        if (!task) throw errValidate(WF_MSG.TASK_NOT_FOUND);

        const canAct =
            String(task.assigned_user_id) === params.actor_id ||
            (await hasDelegation(trx, tenantId, String(task.assigned_user_id), params.actor_id));
        if (!canAct) throw errValidate(WF_MSG.TASK_NOT_OWNER);
        if (!['OPEN', 'CLAIMED'].includes(String(task.status))) throw errValidate(WF_MSG.TASK_NOT_OPEN);
        if (
            params.expected_task_version != null &&
            Number(task.lock_version) !== Number(params.expected_task_version)
        ) {
            throw errValidate(WF_MSG.VERSION_CONFLICT);
        }

        const instance = (await trx(WF_TABLE.instances)
            .where({ id: task.instance_id, instansi_id: tenantId })
            .forUpdate()
            .first()) as Record<string, unknown> | undefined;
        if (!instance) throw errValidate(WF_MSG.TASK_NOT_FOUND);

        const now = new Date();
        await trx(WF_TABLE.decisions).insert({
            id: randomUUID(),
            instansi_id: tenantId,
            task_id: task.id,
            decision: params.decision,
            actor_id: params.actor_id,
            comment: params.comment ?? null,
            decision_payload_json: JSON.stringify({}),
            decided_at: now,
        });
        await trx(WF_TABLE.tasks).where({ id: task.id }).update({
            status: 'COMPLETED',
            comment: params.comment ?? null,
            completed_at: now,
            lock_version: Number(task.lock_version) + 1,
            updated_at: now,
        });
        await trx(WF_TABLE.instanceNodes).where({ id: task.instance_node_id }).update({
            status: 'DONE',
            ended_at: now,
        });
        await writeWfAudit(trx, {
            tenantId,
            instanceId: String(instance.id),
            taskId: String(task.id),
            actorId: params.actor_id,
            eventType: 'DECISION_RECORDED',
            after: { decision: params.decision },
        });

        if (params.decision === 'REJECT') {
            await closeInstance(trx, tenantId, instance, 'REJECTED', 'REJECTED', params.actor_id, now);
            return { instance_id: String(instance.id), instance_status: 'REJECTED', outcome: 'REJECTED' };
        }
        if (params.decision === 'RETURN_FOR_REVISION') {
            await trx(WF_TABLE.tasks)
                .where({ instance_id: instance.id })
                .whereIn('status', ['OPEN', 'PENDING', 'CLAIMED'])
                .update({ status: 'SKIPPED', updated_at: now });
            await trx(WF_TABLE.instances).where({ id: instance.id }).update({
                status: 'WAITING_REVISION',
                updated_at: now,
            });
            await enqueueOutbox(trx, tenantId, 'workflow.revision.requested', String(instance.id), {
                workflow_instance_id: instance.id,
                workflow_key: instance.workflow_key,
                business_ref: {
                    module_key: instance.module_key,
                    entity_type: instance.entity_type,
                    entity_id: instance.entity_id,
                },
            });
            return {
                instance_id: String(instance.id),
                instance_status: 'WAITING_REVISION',
                outcome: null,
            };
        }

        // Parallel join ALL: tunggu semua task OPEN/PENDING di join group selesai.
        const token = (await trx(WF_TABLE.tokens)
            .where({ instance_node_id: task.instance_node_id })
            .first()) as Record<string, unknown> | undefined;
        if (token?.join_group_id) {
            const siblings = (await trx(WF_TABLE.tokens).where({
                join_group_id: token.join_group_id,
                instance_id: instance.id,
            })) as Record<string, unknown>[];
            const nodeIds = siblings.map((s) => String(s.instance_node_id));
            const openCount = Number(
                (
                    await trx(WF_TABLE.tasks)
                        .whereIn('instance_node_id', nodeIds)
                        .whereIn('status', ['OPEN', 'PENDING', 'CLAIMED', 'PAUSED'])
                        .count<{ c: string }>('id as c')
                        .first()
                )?.c ?? 0,
            );
            if (openCount > 0) {
                return { instance_id: String(instance.id), instance_status: 'RUNNING', outcome: null };
            }
        }

        // HYBRID/MANUAL: opsi redirect ke node lain (mis. Unit Anggaran) — sisipkan jalur baru.
        const selectedOpt = String(params.next_routing?.selected_option_id ?? '').trim();
        if (selectedOpt) {
            await trx(WF_TABLE.routeDecisions).insert({
                id: randomUUID(),
                instansi_id: tenantId,
                instance_id: instance.id,
                from_node_id: task.instance_node_id,
                selected_target_json: JSON.stringify(params.next_routing),
                decision_source: 'OVERRIDE',
                decided_by: params.actor_id,
                decided_at: now,
            });
            const inode = (await trx(WF_TABLE.instanceNodes)
                .where({ id: task.instance_node_id })
                .first()) as Record<string, unknown> | undefined;
            const defNodeId = inode?.definition_node_id ? String(inode.definition_node_id) : '';
            let opt: { to_node_id?: string } | undefined;
            if (defNodeId) {
                const optQ = trx(WF_TABLE.routingOptions)
                    .join(WF_TABLE.routing, `${WF_TABLE.routing}.id`, `${WF_TABLE.routingOptions}.routing_policy_id`)
                    .where(`${WF_TABLE.routing}.node_id`, defNodeId);
                applyRoutingOptionSelectedFilter(optQ, selectedOpt);
                opt = (await optQ.first(`${WF_TABLE.routingOptions}.to_node_id`)) as
                    | { to_node_id?: string }
                    | undefined;
            }
            if (!opt?.to_node_id) throw errValidate(WF_MSG.ROUTE_INVALID);

            // Lewati sisa PENDING jalur default; bangun ulang dari node tujuan.
            await trx(WF_TABLE.tasks)
                .where({ instance_id: instance.id, status: 'PENDING' })
                .update({ status: 'SKIPPED', updated_at: now });
            await trx(WF_TABLE.instanceNodes)
                .where({ instance_id: instance.id, status: 'PENDING' })
                .update({ status: 'SKIPPED' });

            const nodes = await loadDefNodes(trx, tenantId, String(instance.version_id));
            const edges = await loadEdges(trx, String(instance.version_id));
            const byId = new Map(nodes.map((n) => [n.id, n]));
            const startNode = byId.get(String(opt.to_node_id));
            if (!startNode) throw errValidate(WF_MSG.ROUTE_INVALID);
            const ctxSnap =
                typeof instance.context_snapshot_json === 'string'
                    ? (JSON.parse(String(instance.context_snapshot_json)) as Record<string, unknown>)
                    : ((instance.context_snapshot_json as Record<string, unknown>) ?? {});
            // Rencanakan dari target: tempel START palsu dengan edge ke target lewat path walk.
            const tail = planLinearPathFrom(startNode, nodes, edges, ctxSnap);
            const orgStore = knexWfOrgStore(trx, tenantId);
            const maxUrutan = Number(
                (
                    await trx(WF_TABLE.tasks)
                        .where({ instance_id: instance.id })
                        .max({ n: 'urutan' })
                        .first()
                )?.n ?? 0,
            );
            let urutan = maxUrutan;
            let opened = false;
            for (const node of tail) {
                if (!isTaskNode(node.node_type)) continue;
                urutan += 1;
                await activateTaskNode(trx, {
                    tenantId,
                    instanceId: String(instance.id),
                    node,
                    urutan,
                    requesterId: String(instance.started_by ?? params.actor_id),
                    context: ctxSnap,
                    orgStore,
                    status: opened ? 'PENDING' : 'OPEN',
                });
                opened = true;
            }
            if (!opened) {
                await closeInstance(trx, tenantId, instance, 'COMPLETED', 'APPROVED', params.actor_id, now);
                return { instance_id: String(instance.id), instance_status: 'COMPLETED', outcome: 'APPROVED' };
            }
            return { instance_id: String(instance.id), instance_status: 'RUNNING', outcome: null };
        }

        // Aktifkan task PENDING berikutnya (sequential / jalur default).
        const next = (await trx(WF_TABLE.tasks)
            .where({ instance_id: instance.id, status: 'PENDING' })
            .orderBy('urutan', 'asc')
            .first()) as Record<string, unknown> | undefined;
        if (next) {
            await trx(WF_TABLE.tasks).where({ id: next.id }).update({ status: 'OPEN', updated_at: now });
            await trx(WF_TABLE.instanceNodes).where({ id: next.instance_node_id }).update({
                status: 'ACTIVE',
                started_at: now,
            });
            return { instance_id: String(instance.id), instance_status: 'RUNNING', outcome: null };
        }

        const outcome = params.decision === 'VERIFY' ? 'VERIFIED' : 'APPROVED';
        await closeInstance(trx, tenantId, instance, 'COMPLETED', outcome, params.actor_id, now);
        return { instance_id: String(instance.id), instance_status: 'COMPLETED', outcome };
    });
}

/** Rencana path mulai dari node tertentu (bukan dari START). */
function planLinearPathFrom(
    start: DefNode,
    nodes: DefNode[],
    edges: Record<string, unknown>[],
    context: Record<string, unknown>,
): DefNode[] {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const path: DefNode[] = [];
    let cur: DefNode | undefined = start;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        path.push(cur);
        if (cur.node_type === 'END') break;
        if (cur.node_type === 'CONDITION') {
            const cond = (cur.config_json.rule as Record<string, unknown>) ?? cur.config_json;
            const ok = evaluateCondition(cond, context);
            const outEdges = edges
                .filter((e) => String(e.from_node_id) === cur!.id)
                .sort((a, b) => Number(a.priority ?? 100) - Number(b.priority ?? 100));
            const code = ok ? 'on_true' : 'on_false';
            const hit =
                outEdges.find((e) => String(e.decision_code ?? '') === code) ??
                outEdges.find((e) => String(e.decision_code ?? '') === (ok ? 'true' : 'false')) ??
                outEdges[0];
            cur = hit ? byId.get(String(hit.to_node_id)) : undefined;
            continue;
        }
        const outEdges = edges
            .filter((e) => String(e.from_node_id) === cur!.id)
            .sort((a, b) => Number(a.priority ?? 100) - Number(b.priority ?? 100));
        const nextEdge =
            outEdges.find((e) => {
                const c = String(e.decision_code ?? '').toUpperCase();
                return c === 'APPROVE' || c === 'VERIFY' || c === '';
            }) ??
            outEdges.find((e) => String(e.decision_code ?? '').toUpperCase() !== 'REDIRECT') ??
            outEdges[0];
        cur = nextEdge ? byId.get(String(nextEdge.to_node_id)) : undefined;
    }
    return path;
}

/** Tutup instance + outbox. */
async function closeInstance(
    trx: Knex.Transaction,
    tenantId: string,
    instance: Record<string, unknown>,
    status: string,
    outcome: string,
    actorId: string,
    now: Date,
): Promise<void> {
    await trx(WF_TABLE.tasks)
        .where({ instance_id: instance.id })
        .whereIn('status', ['OPEN', 'PENDING', 'CLAIMED', 'PAUSED'])
        .update({ status: 'SKIPPED', updated_at: now });
    await trx(WF_TABLE.instances).where({ id: instance.id }).update({
        status,
        outcome,
        completed_at: now,
        updated_at: now,
    });
    const eventKey = status === 'REJECTED' ? 'workflow.instance.rejected' : 'workflow.instance.completed';
    await enqueueOutbox(trx, tenantId, eventKey, String(instance.id), {
        workflow_instance_id: instance.id,
        workflow_key: instance.workflow_key,
        business_ref: {
            module_key: instance.module_key,
            entity_type: instance.entity_type,
            entity_id: instance.entity_id,
        },
        outcome,
    });
    await writeWfAudit(trx, {
        tenantId,
        instanceId: String(instance.id),
        actorId,
        eventType: status === 'REJECTED' ? 'INSTANCE_REJECTED' : 'INSTANCE_COMPLETED',
        after: { outcome },
    });
}

/** Cek delegasi aktif. */
async function hasDelegation(knex: Db, tenantId: string, fromUserId: string, toUserId: string): Promise<boolean> {
    if (!(await knex.schema.hasTable(WF_TABLE.delegations))) return false;
    const now = new Date();
    const row = await knex(WF_TABLE.delegations)
        .where({
            instansi_id: tenantId,
            from_user_id: fromUserId,
            to_user_id: toUserId,
            status: 'ACTIVE',
        })
        .where('start_at', '<=', now)
        .where('end_at', '>=', now)
        .first();
    return row != null;
}

/** Ad-hoc REQUEST_REVIEW / RETURN. */
export async function createAdhocRequest(
    knex: Knex,
    ctx: EprocCtx,
    params: WorkflowAdhocParams,
): Promise<{ adhoc_request_id: string }> {
    const tenantId = await instansiOf(knex, ctx, params.user_jabatan_id);
    return withTrx(knex, async (trx) => {
        const task = (await trx(WF_TABLE.tasks)
            .where({ id: params.task_id, instansi_id: tenantId })
            .forUpdate()
            .first()) as Record<string, unknown> | undefined;
        if (!task) throw errValidate(WF_MSG.TASK_NOT_FOUND);
        if (String(task.assigned_user_id) !== params.actor_id) throw errValidate(WF_MSG.TASK_NOT_OWNER);
        if (!['OPEN', 'CLAIMED'].includes(String(task.status))) throw errValidate(WF_MSG.TASK_NOT_OPEN);

        const inode = (await trx(WF_TABLE.instanceNodes).where({ id: task.instance_node_id }).first()) as
            | Record<string, unknown>
            | undefined;
        const defNodeId = inode?.definition_node_id ? String(inode.definition_node_id) : null;
        const adhocPol = defNodeId
            ? ((await trx(WF_TABLE.adhoc).where({ node_id: defNodeId }).first()) as Record<string, unknown> | undefined)
            : undefined;
        const allowed = adhocPol?.allowed_actions_json
            ? (typeof adhocPol.allowed_actions_json === 'string'
                  ? (JSON.parse(String(adhocPol.allowed_actions_json)) as string[])
                  : (adhocPol.allowed_actions_json as string[]))
            : ['REQUEST_REVIEW', 'RETURN_FOR_REVISION'];
        if (!allowed.includes(params.action)) throw errValidate(WF_MSG.ADHOC_NOT_ALLOWED);

        if (params.action === 'RETURN_FOR_REVISION') {
            await completeTask(trx as unknown as Knex, ctx, {
                task_id: params.task_id,
                decision: 'RETURN_FOR_REVISION',
                comment: params.reason,
                actor_id: params.actor_id,
            });
            return { adhoc_request_id: randomUUID() };
        }

        const depth = Number(
            (
                await trx(WF_TABLE.adhocRequests)
                    .where({ instance_id: task.instance_id, state: 'OPEN' })
                    .count<{ c: string }>('id as c')
                    .first()
            )?.c ?? 0,
        );
        const maxDepth = Number(adhocPol?.max_depth ?? 2);
        if (depth >= maxDepth) throw errValidate(WF_MSG.LOOP_DEPTH);

        const adhocId = randomUUID();
        const now = new Date();
        await trx(WF_TABLE.adhocRequests).insert({
            id: adhocId,
            instansi_id: tenantId,
            instance_id: task.instance_id,
            source_task_id: task.id,
            action: params.action,
            requested_by: params.actor_id,
            target_json: JSON.stringify(params.targets ?? []),
            reason: params.reason ?? null,
            state: 'OPEN',
            resume_task_id: task.id,
            created_at: now,
        });

        if (params.blocking !== false) {
            await trx(WF_TABLE.tasks).where({ id: task.id }).update({ status: 'PAUSED', updated_at: now });
        }

        const targets = params.targets ?? [];
        for (const t of targets) {
            const reviewerId = String(t.user_id ?? '').trim();
            if (!reviewerId) continue;
            const inodeId = randomUUID();
            await trx(WF_TABLE.instanceNodes).insert({
                id: inodeId,
                instance_id: task.instance_id,
                instansi_id: tenantId,
                definition_node_id: null,
                node_key: `ADHOC_REVIEW_${randomUUID().slice(0, 8)}`,
                node_type: 'REVIEW',
                label: t.label ?? 'Review tambahan',
                source: 'AD_HOC',
                status: 'ACTIVE',
                parent_adhoc_request_id: adhocId,
                started_at: now,
                created_by: params.actor_id,
                created_at: now,
            });
            await trx(WF_TABLE.tasks).insert({
                id: randomUUID(),
                instansi_id: tenantId,
                instance_id: task.instance_id,
                instance_node_id: inodeId,
                urutan: Number(task.urutan) + 100,
                assigned_user_id: reviewerId,
                status: 'OPEN',
                lock_version: 1,
                created_at: now,
                updated_at: now,
            });
        }

        await writeWfAudit(trx, {
            tenantId,
            instanceId: String(task.instance_id),
            taskId: String(task.id),
            actorId: params.actor_id,
            eventType: 'ADHOC_REQUESTED',
            after: { action: params.action, adhoc_id: adhocId },
        });
        return { adhoc_request_id: adhocId };
    });
}

/** Setelah review ad-hoc selesai — resume task asal bila semua child done. */
export async function maybeResumeAfterAdhocReview(knex: Db, tenantId: string, completedTaskId: string): Promise<void> {
    const task = (await knex(WF_TABLE.tasks).where({ id: completedTaskId, instansi_id: tenantId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!task) return;
    const inode = (await knex(WF_TABLE.instanceNodes).where({ id: task.instance_node_id }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!inode || String(inode.source) !== 'AD_HOC' || !inode.parent_adhoc_request_id) return;

    const adhocId = String(inode.parent_adhoc_request_id);
    const childNodes = (await knex(WF_TABLE.instanceNodes).where({
        parent_adhoc_request_id: adhocId,
    })) as Record<string, unknown>[];
    const childIds = childNodes.map((n) => String(n.id));
    const open = Number(
        (
            await knex(WF_TABLE.tasks)
                .whereIn('instance_node_id', childIds)
                .whereIn('status', ['OPEN', 'CLAIMED', 'PAUSED'])
                .count<{ c: string }>('id as c')
                .first()
        )?.c ?? 0,
    );
    if (open > 0) return;

    const adhoc = (await knex(WF_TABLE.adhocRequests).where({ id: adhocId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!adhoc?.resume_task_id) return;
    await knex(WF_TABLE.tasks)
        .where({ id: adhoc.resume_task_id })
        .update({ status: 'OPEN', updated_at: new Date() });
    await knex(WF_TABLE.adhocRequests).where({ id: adhocId }).update({
        state: 'COMPLETED',
        completed_at: new Date(),
    });
}

/** Resume setelah revisi dokumen. */
export async function resumeInstance(
    knex: Knex,
    ctx: EprocCtx,
    params: { instance_id: string; actor_id: string; context?: Record<string, unknown>; reason?: string },
): Promise<{ instance_id: string }> {
    const tenantId = await instansiOf(knex, ctx);
    return withTrx(knex, async (trx) => {
        const instance = (await trx(WF_TABLE.instances)
            .where({ id: params.instance_id, instansi_id: tenantId })
            .forUpdate()
            .first()) as Record<string, unknown> | undefined;
        if (!instance || String(instance.status) !== 'WAITING_REVISION') {
            throw errValidate('Proses tidak sedang menunggu revisi.');
        }
        const now = new Date();
        if (params.context) {
            await trx(WF_TABLE.instances).where({ id: instance.id }).update({
                context_snapshot_json: JSON.stringify(params.context),
                status: 'RUNNING',
                updated_at: now,
            });
        } else {
            await trx(WF_TABLE.instances).where({ id: instance.id }).update({
                status: 'RUNNING',
                updated_at: now,
            });
        }
        // Buka kembali task terakhir yang minta revisi (atau task OPEN pertama yang di-skip — buat ulang dari PENDING).
        const lastDecision = (await trx(WF_TABLE.decisions)
            .join(WF_TABLE.tasks, `${WF_TABLE.tasks}.id`, `${WF_TABLE.decisions}.task_id`)
            .where(`${WF_TABLE.tasks}.instance_id`, String(instance.id))
            .where(`${WF_TABLE.decisions}.decision`, 'RETURN_FOR_REVISION')
            .orderBy(`${WF_TABLE.decisions}.decided_at`, 'desc')
            .first(`${WF_TABLE.tasks}.id as task_id`)) as { task_id?: string } | undefined;
        if (lastDecision?.task_id) {
            await trx(WF_TABLE.tasks).where({ id: lastDecision.task_id }).update({
                status: 'OPEN',
                completed_at: null,
                updated_at: now,
            });
        }
        await writeWfAudit(trx, {
            tenantId,
            instanceId: String(instance.id),
            actorId: params.actor_id,
            eventType: 'INSTANCE_RESUMED',
            after: { reason: params.reason ?? null },
        });
        return { instance_id: String(instance.id) };
    });
}

/** Daftar task terbuka untuk user (shape kompatibel approval_tugas). */
export async function listTasksForUser(
    knex: Knex,
    ctx: EprocCtx,
): Promise<
    Array<{
        approval_tugas_id: string;
        instansi_id: string;
        approval_instance_id: string;
        approval_tugas_urutan: number;
        approval_tugas_user_id: string;
        approval_tugas_status: string;
        approval_tugas_catatan: string | null;
        approval_tugas_kanal: string;
    }>
> {
    const tenantId = await instansiOf(knex, ctx);
    const rows = (await knex(WF_TABLE.tasks)
        .where({ instansi_id: tenantId, assigned_user_id: ctx.userId })
        .whereIn('status', ['OPEN', 'CLAIMED'])
        .orderBy('created_at', 'asc')) as Record<string, unknown>[];
    return rows.map((r) => ({
        approval_tugas_id: String(r.id),
        instansi_id: String(r.instansi_id),
        approval_instance_id: String(r.instance_id),
        approval_tugas_urutan: Number(r.urutan),
        approval_tugas_user_id: String(r.assigned_user_id),
        approval_tugas_status: mapTaskStatusOut(String(r.status)),
        approval_tugas_catatan: r.comment != null ? String(r.comment) : null,
        approval_tugas_kanal: 'in_app',
    }));
}

/** Map status task WME → label lama UI. */
function mapTaskStatusOut(status: string): string {
    switch (status) {
        case 'OPEN':
        case 'CLAIMED':
            return 'menunggu';
        case 'PENDING':
            return 'tertunda';
        case 'COMPLETED':
            return 'disetujui';
        case 'SKIPPED':
            return 'dilewati';
        case 'PAUSED':
            return 'paused';
        case 'CANCELLED':
            return 'dibatalkan';
        default:
            return status.toLowerCase();
    }
}

/** Map keputusan lama / UI → WME. */
export function mapLegacyKeputusan(k: string): WorkflowDecisionCode {
    const v = k.trim().toLowerCase();
    if (v === 'approve' || v === 'setujui' || v === 'disetujui') return 'APPROVE';
    if (v === 'verify' || v === 'verifikasi') return 'VERIFY';
    if (v === 'redirect' || v === 'alihkan') return 'APPROVE';
    if (v === 'reject' || v === 'tolak' || v === 'ditolak') return 'REJECT';
    if (v === 'kembali' || v === 'revisi' || v === 'dikembalikan') return 'RETURN_FOR_REVISION';
    return 'APPROVE';
}

/** Map status instance WME → status approval_instance lama. */
export function mapInstanceStatusOut(status: string, outcome?: string | null): string {
    if (status === 'COMPLETED' && (outcome === 'APPROVED' || outcome === 'VERIFIED')) return 'disetujui';
    if (status === 'REJECTED' || outcome === 'REJECTED') return 'ditolak';
    if (status === 'WAITING_REVISION') return 'dikembalikan';
    if (status === 'CANCELLED') return 'dibatalkan';
    return 'menunggu';
}

/** Available actions untuk task. */
export async function getAvailableActions(
    knex: Knex,
    ctx: EprocCtx,
    taskId: string,
): Promise<{
    task_id: string;
    actions: Array<{ action: string; label: string; reason_required?: boolean; target_selection?: unknown }>;
    next_routing: { mode: string; default_option_id: string | null; options: unknown[] };
}> {
    const tenantId = await instansiOf(knex, ctx);
    const task = (await knex(WF_TABLE.tasks).where({ id: taskId, instansi_id: tenantId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!task) throw errValidate(WF_MSG.TASK_NOT_FOUND);
    const inode = (await knex(WF_TABLE.instanceNodes).where({ id: task.instance_node_id }).first()) as
        | Record<string, unknown>
        | undefined;
    const defNodeId = inode?.definition_node_id ? String(inode.definition_node_id) : null;
    const nodeType = String(inode?.node_type ?? 'APPROVAL').toUpperCase();
    const adhoc = defNodeId
        ? ((await knex(WF_TABLE.adhoc).where({ node_id: defNodeId }).first()) as Record<string, unknown> | undefined)
        : undefined;
    const routing = defNodeId
        ? ((await knex(WF_TABLE.routing).where({ node_id: defNodeId }).first()) as Record<string, unknown> | undefined)
        : undefined;
    const mode = String(routing?.mode ?? 'AUTO').toUpperCase();
    const primaryLabel = nodeType === 'VERIFICATION' ? 'Verifikasi' : 'Setujui';
    const primaryAction = nodeType === 'VERIFICATION' ? 'VERIFY' : 'APPROVE';
    const actions: Array<{ action: string; label: string; reason_required?: boolean }> = [
        { action: primaryAction, label: primaryLabel },
        { action: 'REJECT', label: 'Tolak', reason_required: true },
        { action: 'RETURN_FOR_REVISION', label: 'Kembalikan', reason_required: true },
    ];
    const allowed = adhoc?.allowed_actions_json
        ? (typeof adhoc.allowed_actions_json === 'string'
              ? (JSON.parse(String(adhoc.allowed_actions_json)) as string[])
              : (adhoc.allowed_actions_json as string[]))
        : [];
    if (allowed.includes('REQUEST_REVIEW')) {
        actions.push({ action: 'REQUEST_REVIEW', label: 'Minta Review', reason_required: true });
    }
    const optionsRows = defNodeId
        ? ((await knex(WF_TABLE.routingOptions)
              .join(WF_TABLE.routing, `${WF_TABLE.routing}.id`, `${WF_TABLE.routingOptions}.routing_policy_id`)
              .where(`${WF_TABLE.routing}.node_id`, defNodeId)
              .orderBy(`${WF_TABLE.routingOptions}.sort_order`, 'asc')
              .select(`${WF_TABLE.routingOptions}.*`)) as Record<string, unknown>[])
        : [];
    const options = optionsRows.map((o) => ({
        option_id: String(o.option_key ?? o.id),
        label: String(o.label ?? o.option_key ?? ''),
        to_node_id: String(o.to_node_id ?? ''),
    }));
    return {
        task_id: taskId,
        actions,
        next_routing: {
            mode,
            default_option_id: options[0]?.option_id ?? null,
            options,
        },
    };
}

/** Ringkasan instance. */
export async function getInstanceSummary(
    knex: Knex,
    ctx: EprocCtx,
    instanceId: string,
): Promise<Record<string, unknown>> {
    const tenantId = await instansiOf(knex, ctx);
    const instance = (await knex(WF_TABLE.instances)
        .where({ id: instanceId, instansi_id: tenantId })
        .first()) as Record<string, unknown> | undefined;
    if (!instance) throw errValidate(WF_MSG.TASK_NOT_FOUND);
    const tasks = (await knex(WF_TABLE.tasks).where({ instance_id: instanceId }).orderBy('urutan', 'asc')) as Record<
        string,
        unknown
    >[];
    return {
        instance_id: instance.id,
        status: instance.status,
        outcome: instance.outcome,
        workflow_key: instance.workflow_key,
        tasks: tasks.map((t) => ({
            task_id: t.id,
            urutan: t.urutan,
            status: t.status,
            assigned_user_id: t.assigned_user_id,
        })),
    };
}

/** Proses outbox untuk subscriber domain (idempotent). */
export async function processOutboxForSubscriber(
    knex: Knex,
    tenantId: string,
    subscriber: string,
    handler: (event: { id: string; event_key: string; payload: Record<string, unknown> }) => Promise<void>,
): Promise<number> {
    const rows = (await knex(WF_TABLE.outbox)
        .where({ instansi_id: tenantId })
        .whereNull('processed_at')
        .orderBy('created_at', 'asc')
        .limit(50)) as Record<string, unknown>[];
    let n = 0;
    for (const row of rows) {
        const exists = await knex(WF_TABLE.receipts).where({ subscriber, event_id: row.id }).first();
        if (exists) continue;
        const payload =
            typeof row.payload_json === 'string'
                ? (JSON.parse(String(row.payload_json)) as Record<string, unknown>)
                : ((row.payload_json as Record<string, unknown>) ?? {});
        await handler({ id: String(row.id), event_key: String(row.event_key), payload });
        await knex(WF_TABLE.receipts).insert({
            id: randomUUID(),
            instansi_id: tenantId,
            subscriber,
            event_id: row.id,
            received_at: new Date(),
            processed_at: new Date(),
        });
        n += 1;
    }
    return n;
}
