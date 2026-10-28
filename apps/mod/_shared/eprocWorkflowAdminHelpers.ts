import { parseBoolean, requireText } from './eprocMdHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Jenis node definisi Fase 1 (dokumen §4.1; PARALLEL/SYSTEM di luar editor MVP). */
export const NODE_TYPES = [
    'START',
    'END',
    'APPROVAL',
    'VERIFICATION',
    'REVIEW',
    'CONDITION',
    'ASSIGNMENT',
] as const;

/** Mode routing per node (dokumen §4.2). */
export const ROUTING_MODES = ['AUTO', 'MANUAL', 'HYBRID', 'CONDITIONAL'] as const;

/** Resolver penerima (dokumen §3.2). */
export const RESOLVER_TYPES = [
    'ORIGIN_ORG_HEAD',
    'ANCESTOR_ORG_HEAD',
    'POSITION',
    'USER',
    'ORG_UNIT_ROLE',
    'REQUESTER_SUPERVISOR',
    'ACTOR_MANAGER',
    'DYNAMIC_FIELD',
] as const;

/** Tindakan ad-hoc yang boleh dikonfigurasi di Fase 1. */
export const ADHOC_ACTIONS = ['REQUEST_REVIEW', 'RETURN_FOR_REVISION'] as const;

/** Module key bisnis yang dikenal katalog. */
export const MODULE_KEYS = ['PROCUREMENT', 'VENDOR_MANAGEMENT', 'CONTRACT'] as const;

/** Pesan validasi admin workflow. */
export const WF_ADMIN_MSG = {
    KEY_REQUIRED: 'Kunci proses wajib diisi.',
    KEY_INVALID: 'Kunci proses hanya huruf, angka, dan garis bawah (contoh PURCHASE_REQUEST_APPROVAL).',
    NAME_REQUIRED: 'Nama workflow wajib diisi.',
    MODULE_INVALID: 'Modul bisnis tidak valid.',
    NODE_KEY_REQUIRED: 'Kunci langkah wajib diisi.',
    NODE_KEY_INVALID: 'Kunci langkah hanya huruf, angka, dan garis bawah.',
    NODE_TYPE_INVALID: 'Jenis langkah tidak valid.',
    LABEL_REQUIRED: 'Nama langkah wajib diisi.',
    RESOLVER_INVALID: 'Jenis penerima tidak valid.',
    ROUTING_INVALID: 'Mode penerusan tidak valid.',
    START_END_REQUIRED: 'Workflow harus punya langkah awal dan langkah akhir.',
    TASK_ASSIGNMENT: 'Langkah persetujuan atau verifikasi wajib punya aturan penerima.',
    PATH_BROKEN: 'Ada langkah yang tidak terhubung dari awal sampai akhir. Lengkapi jalur.',
    DRAFT_ONLY: 'Hanya draf yang dapat diubah. Publikasikan draf, atau buat draf baru dari versi terbit.',
    CANNOT_DELETE_PUBLISHED: 'Workflow yang sudah punya versi terbit tidak dapat dihapus.',
    EDGE_SAME: 'Langkah asal dan tujuan tidak boleh sama.',
    ADHOC_INVALID: 'Tindakan tambahan tidak valid.',
    NO_CATALOG_CREATE:
        'Katalog workflow tidak ditambah lewat layar ini. Kunci proses sudah terikat di modul bisnis; ubah rancangan pada workflow yang sudah ada.',
} as const;

/** Node ringkas untuk validasi graf. */
export type GraphNode = {
    id: string;
    node_key: string;
    node_type: string;
    resolver_type?: string | null;
};

/** Edge ringkas untuk validasi graf. */
export type GraphEdge = {
    from_node_id: string;
    to_node_id: string;
};

/** Payload header definisi. */
export type DefinitionPayload = {
    workflow_key: string;
    name: string;
    module_key: string;
    is_enabled: number;
};

/** Payload langkah + policy. */
export type NodePayload = {
    node_key: string;
    node_type: (typeof NODE_TYPES)[number];
    label: string;
    is_mandatory: number;
    resolver_type: (typeof RESOLVER_TYPES)[number] | null;
    target_config: Record<string, unknown>;
    fallback_policy: string;
    routing_mode: (typeof ROUTING_MODES)[number];
    allow_override: number;
    reason_required: number;
    candidate_scope: Record<string, unknown>;
    adhoc_actions: string[];
    max_nodes: number;
    max_depth: number;
};

/** Payload jalur. */
export type EdgePayload = {
    from_node_id: string;
    to_node_id: string;
    decision_code: string | null;
    priority: number;
    condition: Record<string, unknown> | null;
};

/** Normalisasi kunci proses ke HURUF_BESAR_SNAKE. */
export function normalizeWorkflowKey(raw: unknown): string {
    return String(raw ?? '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}

/** Validasi kunci proses. */
export function requireWorkflowKey(raw: unknown): string {
    const key = normalizeWorkflowKey(raw);
    if (!key) throw errValidate(WF_ADMIN_MSG.KEY_REQUIRED);
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw errValidate(WF_ADMIN_MSG.KEY_INVALID);
    return key;
}

/** Validasi kunci langkah. */
export function requireNodeKey(raw: unknown): string {
    const key = normalizeWorkflowKey(raw);
    if (!key) throw errValidate(WF_ADMIN_MSG.NODE_KEY_REQUIRED);
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw errValidate(WF_ADMIN_MSG.NODE_KEY_INVALID);
    return key;
}

/** Parse header definisi dari payload form. */
export function parseDefinitionPayload(params: Record<string, unknown>): DefinitionPayload {
    const moduleKey = String(params.module_key ?? 'PROCUREMENT').trim().toUpperCase();
    if (!(MODULE_KEYS as readonly string[]).includes(moduleKey)) {
        throw errValidate(WF_ADMIN_MSG.MODULE_INVALID);
    }
    return {
        workflow_key: requireWorkflowKey(params.workflow_key),
        name: requireText(params.name, WF_ADMIN_MSG.NAME_REQUIRED).slice(0, 255),
        module_key: moduleKey,
        is_enabled: parseBoolean(params.is_enabled, true) ? 1 : 0,
    };
}

/** Node yang memerlukan assignment. */
export function isTaskNodeType(nodeType: string): boolean {
    return nodeType === 'APPROVAL' || nodeType === 'VERIFICATION' || nodeType === 'REVIEW' || nodeType === 'ASSIGNMENT';
}

/** Parse langkah + policy dari payload form. */
export function parseNodePayload(params: Record<string, unknown>): NodePayload {
    const nodeType = String(params.node_type ?? '').trim().toUpperCase();
    if (!(NODE_TYPES as readonly string[]).includes(nodeType)) {
        throw errValidate(WF_ADMIN_MSG.NODE_TYPE_INVALID);
    }
    const routingMode = String(params.routing_mode ?? 'AUTO').trim().toUpperCase();
    if (!(ROUTING_MODES as readonly string[]).includes(routingMode)) {
        throw errValidate(WF_ADMIN_MSG.ROUTING_INVALID);
    }

    let resolver: (typeof RESOLVER_TYPES)[number] | null = null;
    if (isTaskNodeType(nodeType)) {
        const raw = String(params.resolver_type ?? '').trim().toUpperCase();
        if (!(RESOLVER_TYPES as readonly string[]).includes(raw)) {
            throw errValidate(WF_ADMIN_MSG.RESOLVER_INVALID);
        }
        resolver = raw as (typeof RESOLVER_TYPES)[number];
    }

    const target =
        params.target_config && typeof params.target_config === 'object' && !Array.isArray(params.target_config)
            ? (params.target_config as Record<string, unknown>)
            : {};
    const scope =
        params.candidate_scope && typeof params.candidate_scope === 'object' && !Array.isArray(params.candidate_scope)
            ? (params.candidate_scope as Record<string, unknown>)
            : {};

    const adhocRaw = Array.isArray(params.adhoc_actions) ? params.adhoc_actions.map(String) : [];
    const adhoc = adhocRaw.filter((a) => (ADHOC_ACTIONS as readonly string[]).includes(a));
    if (adhocRaw.some((a) => !(ADHOC_ACTIONS as readonly string[]).includes(a))) {
        throw errValidate(WF_ADMIN_MSG.ADHOC_INVALID);
    }

    const maxNodes = Number(params.max_nodes ?? 3);
    const maxDepth = Number(params.max_depth ?? 2);

    return {
        node_key: requireNodeKey(params.node_key),
        node_type: nodeType as (typeof NODE_TYPES)[number],
        label: requireText(params.label, WF_ADMIN_MSG.LABEL_REQUIRED).slice(0, 255),
        is_mandatory: parseBoolean(params.is_mandatory, true) ? 1 : 0,
        resolver_type: resolver,
        target_config: target,
        fallback_policy: String(params.fallback_policy ?? 'BLOCK').trim() || 'BLOCK',
        routing_mode: routingMode as (typeof ROUTING_MODES)[number],
        allow_override: parseBoolean(params.allow_override, routingMode === 'HYBRID') ? 1 : 0,
        reason_required: parseBoolean(params.reason_required, false) ? 1 : 0,
        candidate_scope: scope,
        adhoc_actions: adhoc,
        max_nodes: Number.isFinite(maxNodes) && maxNodes > 0 ? Math.floor(maxNodes) : 3,
        max_depth: Number.isFinite(maxDepth) && maxDepth > 0 ? Math.floor(maxDepth) : 2,
    };
}

/** Parse jalur. */
export function parseEdgePayload(params: Record<string, unknown>): EdgePayload {
    const fromId = requireText(params.from_node_id, WF_ADMIN_MSG.PATH_BROKEN);
    const toId = requireText(params.to_node_id, WF_ADMIN_MSG.PATH_BROKEN);
    if (fromId === toId) throw errValidate(WF_ADMIN_MSG.EDGE_SAME);
    const decision = String(params.decision_code ?? '').trim();
    const priority = Number(params.priority ?? 100);
    const condition =
        params.condition && typeof params.condition === 'object' && !Array.isArray(params.condition)
            ? (params.condition as Record<string, unknown>)
            : null;
    return {
        from_node_id: fromId,
        to_node_id: toId,
        decision_code: decision || null,
        priority: Number.isFinite(priority) ? Math.floor(priority) : 100,
        condition: condition && Object.keys(condition).length > 0 ? condition : null,
    };
}

/** Urutan baru setelah drag; id harus sama dengan daftar existing. */
export function planNodeReorder(existingIds: string[], orderedIds: unknown): string[] {
    const next = Array.isArray(orderedIds) ? orderedIds.map((id) => String(id)) : [];
    if (next.length !== existingIds.length) throw errValidate(WF_ADMIN_MSG.PATH_BROKEN);
    const set = new Set(existingIds);
    if (next.some((id) => !set.has(id))) throw errValidate(WF_ADMIN_MSG.PATH_BROKEN);
    if (new Set(next).size !== next.length) throw errValidate(WF_ADMIN_MSG.PATH_BROKEN);
    return next;
}

/** Validasi graf sebelum publish (START/END, assignment, keterhubungan). */
export function validateGraphForPublish(nodes: GraphNode[], edges: GraphEdge[]): string[] {
    const errors: string[] = [];
    const starts = nodes.filter((n) => n.node_type === 'START');
    const ends = nodes.filter((n) => n.node_type === 'END');
    if (starts.length !== 1 || ends.length !== 1) {
        errors.push(WF_ADMIN_MSG.START_END_REQUIRED);
    }
    for (const n of nodes) {
        if (isTaskNodeType(n.node_type) && !n.resolver_type) {
            errors.push(WF_ADMIN_MSG.TASK_ASSIGNMENT);
            break;
        }
    }
    if (starts.length === 1) {
        const outgoing = new Map<string, string[]>();
        for (const e of edges) {
            const list = outgoing.get(e.from_node_id) ?? [];
            list.push(e.to_node_id);
            outgoing.set(e.from_node_id, list);
        }
        const seen = new Set<string>();
        const queue = [starts[0].id];
        while (queue.length) {
            const id = queue.shift() as string;
            if (seen.has(id)) continue;
            seen.add(id);
            for (const next of outgoing.get(id) ?? []) queue.push(next);
        }
        if (seen.size < nodes.length) {
            errors.push(WF_ADMIN_MSG.PATH_BROKEN);
        }
    }
    return [...new Set(errors)];
}

/** Label jenis langkah untuk UI. */
export function labelNodeType(nodeType: string): string {
    switch (nodeType) {
        case 'START':
            return 'Awal';
        case 'END':
            return 'Akhir';
        case 'APPROVAL':
            return 'Persetujuan';
        case 'VERIFICATION':
            return 'Verifikasi';
        case 'REVIEW':
            return 'Review';
        case 'CONDITION':
            return 'Kondisi';
        case 'ASSIGNMENT':
            return 'Penugasan';
        default:
            return nodeType;
    }
}

/** Label mode routing. */
export function labelRoutingMode(mode: string): string {
    switch (mode) {
        case 'AUTO':
            return 'Otomatis';
        case 'MANUAL':
            return 'Manual';
        case 'HYBRID':
            return 'Hibrida';
        case 'CONDITIONAL':
            return 'Bersyarat';
        default:
            return mode;
    }
}

/** Label resolver. */
export function labelResolver(resolver: string | null | undefined): string {
    switch (resolver) {
        case 'ORIGIN_ORG_HEAD':
            return 'Kepala unit asal';
        case 'ANCESTOR_ORG_HEAD':
            return 'Kepala unit induk';
        case 'POSITION':
            return 'Jabatan tertentu';
        case 'USER':
            return 'Pengguna tertentu';
        case 'ORG_UNIT_ROLE':
            return 'Peran pada unit';
        case 'REQUESTER_SUPERVISOR':
            return 'Atasan pemohon';
        case 'ACTOR_MANAGER':
            return 'Atasan pemroses';
        case 'DYNAMIC_FIELD':
            return 'Dari field transaksi';
        default:
            return '—';
    }
}
