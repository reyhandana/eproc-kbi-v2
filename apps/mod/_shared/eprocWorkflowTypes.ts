/** Konstanta dan tipe inti Workflow Management Engine. */

/** Status instance workflow. */
export type WorkflowInstanceStatus =
    | 'CREATED'
    | 'RUNNING'
    | 'WAITING_REVISION'
    | 'SUSPENDED'
    | 'COMPLETED'
    | 'REJECTED'
    | 'CANCELLED'
    | 'FAILED';

/** Outcome terminal instance. */
export type WorkflowOutcome = 'APPROVED' | 'REJECTED' | 'VERIFIED' | 'CANCELLED' | null;

/** Keputusan task. */
export type WorkflowDecisionCode =
    | 'APPROVE'
    | 'REJECT'
    | 'RETURN_FOR_REVISION'
    | 'VERIFY'
    | 'REQUEST_REVIEW'
    | 'FORWARD';

/** Mode routing per node. */
export type WorkflowRoutingMode = 'AUTO' | 'MANUAL' | 'HYBRID' | 'CONDITIONAL';

/** Jenis resolver assignment. */
export type WorkflowResolverType =
    | 'ORIGIN_ORG_HEAD'
    | 'ANCESTOR_ORG_HEAD'
    | 'POSITION'
    | 'USER'
    | 'ORG_UNIT_ROLE'
    | 'REQUESTER_SUPERVISOR';

/** Referensi bisnis modul asal. */
export type WorkflowBusinessRef = {
    module_key: string;
    entity_type: string;
    entity_id: string;
    display_number?: string;
    detail_url?: string;
};

/** Parameter preview entry. */
export type WorkflowPreviewParams = {
    workflow_key: string;
    business_ref: WorkflowBusinessRef;
    actor_id: string;
    context: Record<string, unknown>;
    /** Penempatan jabatan actor — tenant WME di-resolve dari sini. */
    user_jabatan_id?: string | null;
};

/** Parameter start instance. */
export type WorkflowStartParams = {
    workflow_key: string;
    business_ref: WorkflowBusinessRef;
    context: Record<string, unknown>;
    actor_id: string;
    entry_routing?: { selected_option_id?: string | null };
    idempotency_key?: string;
    correlation_id?: string;
    source_revision?: number;
    /** Penempatan jabatan actor — tenant WME di-resolve dari sini bila `instansi_id` kosong. */
    user_jabatan_id?: string | null;
    /**
     * Instansi instance yang sudah pasti (mis. `vendor.instansi_id`).
     * Bila diisi, WME tidak menuntut penempatan jabatan actor.
     */
    instansi_id?: string | null;
};

/** Parameter complete task. */
export type WorkflowCompleteParams = {
    task_id: string;
    decision: WorkflowDecisionCode;
    comment?: string | null;
    actor_id: string;
    next_routing?: { selected_option_id?: string | null };
    expected_task_version?: number;
    idempotency_key?: string;
    /** Penempatan jabatan actor — tenant WME di-resolve dari sini. */
    user_jabatan_id?: string | null;
};

/** Parameter ad-hoc. */
export type WorkflowAdhocParams = {
    task_id: string;
    action: 'REQUEST_REVIEW' | 'RETURN_FOR_REVISION';
    actor_id: string;
    targets?: Array<{ user_id?: string; option_id?: string; label?: string }>;
    reason?: string | null;
    blocking?: boolean;
    /** Penempatan jabatan actor — tenant WME di-resolve dari sini. */
    user_jabatan_id?: string | null;
};

/** Pesan pengguna WME. */
export const WF_MSG = {
    NO_DEFINITION: 'Alur kerja untuk jenis proses ini belum dikonfigurasi. Hubungi administrator.',
    NO_PUBLISHED: 'Alur kerja belum dipublikasikan. Hubungi administrator.',
    ACTIVE_EXISTS: 'Proses persetujuan untuk dokumen ini masih berjalan.',
    TASK_NOT_FOUND: 'Tugas tidak ditemukan.',
    TASK_NOT_OWNER: 'Anda tidak berwenang memproses tugas ini.',
    TASK_NOT_OPEN: 'Tugas sudah diproses atau tidak aktif.',
    VERSION_CONFLICT: 'Tugas sudah diubah oleh pengguna lain. Muat ulang lalu coba lagi.',
    ROUTE_REQUIRED: 'Pilih tujuan penerusan terlebih dahulu.',
    ROUTE_INVALID: 'Tujuan yang dipilih tidak diizinkan.',
    ASSIGNEE_MISSING: 'Penerima tugas pada langkah alur tidak ditemukan. Hubungi administrator.',
    MANDATORY_PENDING: 'Masih ada langkah wajib yang belum selesai.',
    ADHOC_NOT_ALLOWED: 'Tindakan tambahan tidak diizinkan pada langkah ini.',
    LOOP_DEPTH: 'Batas permintaan review tambahan tercapai.',
} as const;

/** Nama tabel WME. */
export const WF_TABLE = {
    definitions: 'workflow_definitions',
    versions: 'workflow_versions',
    nodes: 'workflow_nodes',
    edges: 'workflow_edges',
    assignment: 'workflow_assignment_policies',
    routing: 'workflow_routing_policies',
    routingOptions: 'workflow_routing_options',
    adhoc: 'workflow_adhoc_policies',
    contextSchemas: 'workflow_context_schemas',
    instances: 'workflow_instances',
    instanceNodes: 'workflow_instance_nodes',
    instanceEdges: 'workflow_instance_edges',
    tokens: 'workflow_execution_tokens',
    tasks: 'workflow_tasks',
    decisions: 'workflow_decisions',
    routeDecisions: 'workflow_route_decisions',
    adhocRequests: 'workflow_adhoc_requests',
    delegations: 'workflow_delegations',
    audit: 'workflow_audit_logs',
    outbox: 'workflow_outbox_events',
    receipts: 'workflow_inbox_receipts',
} as const;
