-- =============================================================================
-- 371 — DDL Workflow Management Engine (definition + runtime + outbox)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: fw_users; opsional tabel request untuk kolom workflow_instance_id
-- Idempoten: CREATE IF NOT EXISTS / cek constraint
-- Eksekusi: ./script/run-pg-sql.sh docs/database/script/371_create_workflow_tables.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan.', v_schema;
    END IF;

    -- ── definitions ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_definitions (
            id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            workflow_key    VARCHAR(120) NOT NULL,
            name            VARCHAR(255) NOT NULL,
            module_key      VARCHAR(100) NOT NULL DEFAULT 'PROCUREMENT',
            is_enabled      SMALLINT NOT NULL DEFAULT 1,
            created_by      VARCHAR(50) NULL,
            updated_by      VARCHAR(50) NULL,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_definitions PRIMARY KEY (id),
            CONSTRAINT uq_workflow_definitions_tenant_key UNIQUE (tenant_id, workflow_key),
            CONSTRAINT ck_workflow_definitions_enabled CHECK (is_enabled IN (0, 1))
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_versions (
            id              UUID NOT NULL DEFAULT gen_random_uuid(),
            definition_id   UUID NOT NULL,
            tenant_id       UUID NOT NULL,
            version_no      INT NOT NULL,
            status          VARCHAR(20) NOT NULL DEFAULT 'draft',
            published_at    TIMESTAMPTZ NULL,
            checksum        VARCHAR(64) NULL,
            legacy_alur_id  UUID NULL,
            created_by      VARCHAR(50) NULL,
            updated_by      VARCHAR(50) NULL,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_versions PRIMARY KEY (id),
            CONSTRAINT uq_workflow_versions_def_no UNIQUE (definition_id, version_no),
            CONSTRAINT ck_workflow_versions_status CHECK (status IN ('draft', 'published', 'retired')),
            CONSTRAINT fk_workflow_versions_def FOREIGN KEY (definition_id)
                REFERENCES %I.workflow_definitions (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_nodes (
            id              UUID NOT NULL DEFAULT gen_random_uuid(),
            version_id      UUID NOT NULL,
            tenant_id       UUID NOT NULL,
            node_key        VARCHAR(120) NOT NULL,
            node_type       VARCHAR(40) NOT NULL,
            label           VARCHAR(255) NOT NULL,
            sort_order      INT NOT NULL DEFAULT 1,
            is_mandatory    SMALLINT NOT NULL DEFAULT 1,
            config_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_nodes PRIMARY KEY (id),
            CONSTRAINT uq_workflow_nodes_ver_key UNIQUE (version_id, node_key),
            CONSTRAINT ck_workflow_nodes_mandatory CHECK (is_mandatory IN (0, 1)),
            CONSTRAINT fk_workflow_nodes_ver FOREIGN KEY (version_id)
                REFERENCES %I.workflow_versions (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_edges (
            id              UUID NOT NULL DEFAULT gen_random_uuid(),
            version_id      UUID NOT NULL,
            tenant_id       UUID NOT NULL,
            from_node_id    UUID NOT NULL,
            to_node_id      UUID NOT NULL,
            decision_code   VARCHAR(40) NULL,
            priority        INT NOT NULL DEFAULT 100,
            condition_json  JSONB NULL,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_edges PRIMARY KEY (id),
            CONSTRAINT fk_workflow_edges_ver FOREIGN KEY (version_id)
                REFERENCES %I.workflow_versions (id) ON DELETE CASCADE,
            CONSTRAINT fk_workflow_edges_from FOREIGN KEY (from_node_id)
                REFERENCES %I.workflow_nodes (id) ON DELETE CASCADE,
            CONSTRAINT fk_workflow_edges_to FOREIGN KEY (to_node_id)
                REFERENCES %I.workflow_nodes (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_assignment_policies (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            node_id                 UUID NOT NULL,
            tenant_id               UUID NOT NULL,
            resolver_type           VARCHAR(60) NOT NULL,
            target_config_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
            fallback_policy         VARCHAR(40) NOT NULL DEFAULT 'BLOCK',
            task_assignment_mode    VARCHAR(40) NOT NULL DEFAULT 'DIRECT',
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_assignment_policies PRIMARY KEY (id),
            CONSTRAINT uq_workflow_assignment_node UNIQUE (node_id),
            CONSTRAINT fk_workflow_assignment_node FOREIGN KEY (node_id)
                REFERENCES %I.workflow_nodes (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_routing_policies (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            node_id                 UUID NOT NULL,
            tenant_id               UUID NOT NULL,
            mode                    VARCHAR(20) NOT NULL DEFAULT 'AUTO',
            default_edge_id         UUID NULL,
            candidate_scope_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
            allow_override          SMALLINT NOT NULL DEFAULT 0,
            reason_required         SMALLINT NOT NULL DEFAULT 0,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_routing_policies PRIMARY KEY (id),
            CONSTRAINT uq_workflow_routing_node UNIQUE (node_id),
            CONSTRAINT ck_workflow_routing_mode CHECK (mode IN ('AUTO', 'MANUAL', 'HYBRID', 'CONDITIONAL')),
            CONSTRAINT fk_workflow_routing_node FOREIGN KEY (node_id)
                REFERENCES %I.workflow_nodes (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_routing_options (
            id                  UUID NOT NULL DEFAULT gen_random_uuid(),
            routing_policy_id   UUID NOT NULL,
            tenant_id           UUID NOT NULL,
            to_node_id          UUID NOT NULL,
            option_key          VARCHAR(80) NOT NULL,
            label               VARCHAR(255) NOT NULL,
            condition_json      JSONB NULL,
            sort_order          INT NOT NULL DEFAULT 1,
            created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_routing_options PRIMARY KEY (id),
            CONSTRAINT fk_workflow_routing_options_pol FOREIGN KEY (routing_policy_id)
                REFERENCES %I.workflow_routing_policies (id) ON DELETE CASCADE,
            CONSTRAINT fk_workflow_routing_options_node FOREIGN KEY (to_node_id)
                REFERENCES %I.workflow_nodes (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_adhoc_policies (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            node_id                 UUID NOT NULL,
            tenant_id               UUID NOT NULL,
            allowed_actions_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
            candidate_scope_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
            max_nodes               INT NOT NULL DEFAULT 3,
            max_depth               INT NOT NULL DEFAULT 2,
            resume_policy           VARCHAR(60) NOT NULL DEFAULT 'RETURN_TO_REQUESTING_TASK',
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_adhoc_policies PRIMARY KEY (id),
            CONSTRAINT uq_workflow_adhoc_node UNIQUE (node_id),
            CONSTRAINT fk_workflow_adhoc_node FOREIGN KEY (node_id)
                REFERENCES %I.workflow_nodes (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_context_schemas (
            id              UUID NOT NULL DEFAULT gen_random_uuid(),
            definition_id   UUID NOT NULL,
            tenant_id       UUID NOT NULL,
            schema_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
            schema_version  INT NOT NULL DEFAULT 1,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_context_schemas PRIMARY KEY (id),
            CONSTRAINT uq_workflow_context_def UNIQUE (definition_id),
            CONSTRAINT fk_workflow_context_def FOREIGN KEY (definition_id)
                REFERENCES %I.workflow_definitions (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    -- ── runtime ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_instances (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            definition_id           UUID NOT NULL,
            version_id              UUID NOT NULL,
            workflow_key            VARCHAR(120) NOT NULL,
            module_key              VARCHAR(100) NOT NULL,
            entity_type             VARCHAR(100) NOT NULL,
            entity_id               VARCHAR(80) NOT NULL,
            status                  VARCHAR(40) NOT NULL DEFAULT 'RUNNING',
            outcome                 VARCHAR(40) NULL,
            started_by              VARCHAR(50) NOT NULL,
            started_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            completed_at            TIMESTAMPTZ NULL,
            context_snapshot_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
            lock_version            INT NOT NULL DEFAULT 1,
            idempotency_key         VARCHAR(200) NULL,
            correlation_id          VARCHAR(120) NULL,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_instances PRIMARY KEY (id),
            CONSTRAINT fk_workflow_instances_def FOREIGN KEY (definition_id)
                REFERENCES %I.workflow_definitions (id) ON DELETE RESTRICT,
            CONSTRAINT fk_workflow_instances_ver FOREIGN KEY (version_id)
                REFERENCES %I.workflow_versions (id) ON DELETE RESTRICT,
            CONSTRAINT ck_workflow_instances_status CHECK (status IN (
                'CREATED', 'RUNNING', 'WAITING_REVISION', 'SUSPENDED',
                'COMPLETED', 'REJECTED', 'CANCELLED', 'FAILED'
            ))
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_instances_idem ON %I.workflow_instances (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL',
        v_schema
    );
    EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_instances_active ON %I.workflow_instances (tenant_id, workflow_key, module_key, entity_type, entity_id) WHERE status IN (''CREATED'', ''RUNNING'', ''WAITING_REVISION'', ''SUSPENDED'')',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_workflow_instances_entity ON %I.workflow_instances (tenant_id, module_key, entity_type, entity_id)',
        v_schema
    );

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_instance_nodes (
            id                          UUID NOT NULL DEFAULT gen_random_uuid(),
            instance_id                 UUID NOT NULL,
            tenant_id                   UUID NOT NULL,
            definition_node_id          UUID NULL,
            node_key                    VARCHAR(120) NOT NULL,
            node_type                   VARCHAR(40) NOT NULL,
            label                       VARCHAR(255) NOT NULL,
            source                      VARCHAR(20) NOT NULL DEFAULT 'DEFINITION',
            status                      VARCHAR(40) NOT NULL DEFAULT 'PENDING',
            parent_adhoc_request_id     UUID NULL,
            started_at                  TIMESTAMPTZ NULL,
            ended_at                    TIMESTAMPTZ NULL,
            created_by                  VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_instance_nodes PRIMARY KEY (id),
            CONSTRAINT fk_workflow_instance_nodes_inst FOREIGN KEY (instance_id)
                REFERENCES %I.workflow_instances (id) ON DELETE CASCADE,
            CONSTRAINT ck_workflow_instance_nodes_source CHECK (source IN ('DEFINITION', 'AD_HOC'))
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_instance_edges (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            instance_id             UUID NOT NULL,
            tenant_id               UUID NOT NULL,
            from_instance_node_id   UUID NOT NULL,
            to_instance_node_id     UUID NOT NULL,
            edge_source             VARCHAR(40) NOT NULL DEFAULT 'DEFINITION',
            activated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
            route_decision_id       UUID NULL,
            CONSTRAINT pk_workflow_instance_edges PRIMARY KEY (id),
            CONSTRAINT fk_workflow_instance_edges_inst FOREIGN KEY (instance_id)
                REFERENCES %I.workflow_instances (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_execution_tokens (
            id                  UUID NOT NULL DEFAULT gen_random_uuid(),
            instance_id         UUID NOT NULL,
            tenant_id           UUID NOT NULL,
            instance_node_id    UUID NOT NULL,
            branch_key          VARCHAR(80) NOT NULL DEFAULT 'main',
            status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
            join_group_id       UUID NULL,
            created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_execution_tokens PRIMARY KEY (id),
            CONSTRAINT fk_workflow_tokens_inst FOREIGN KEY (instance_id)
                REFERENCES %I.workflow_instances (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_tasks (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            instance_id             UUID NOT NULL,
            instance_node_id        UUID NOT NULL,
            urutan                  INT NOT NULL DEFAULT 1,
            assigned_user_id        VARCHAR(50) NULL,
            assigned_position_id    UUID NULL,
            assigned_org_unit_id    UUID NULL,
            assigned_role_key       VARCHAR(80) NULL,
            status                  VARCHAR(40) NOT NULL DEFAULT 'OPEN',
            due_at                  TIMESTAMPTZ NULL,
            claimed_by              VARCHAR(50) NULL,
            claimed_at              TIMESTAMPTZ NULL,
            completed_at            TIMESTAMPTZ NULL,
            comment                 TEXT NULL,
            lock_version            INT NOT NULL DEFAULT 1,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_tasks PRIMARY KEY (id),
            CONSTRAINT fk_workflow_tasks_inst FOREIGN KEY (instance_id)
                REFERENCES %I.workflow_instances (id) ON DELETE CASCADE,
            CONSTRAINT fk_workflow_tasks_node FOREIGN KEY (instance_node_id)
                REFERENCES %I.workflow_instance_nodes (id) ON DELETE CASCADE,
            CONSTRAINT ck_workflow_tasks_status CHECK (status IN (
                'OPEN', 'CLAIMED', 'COMPLETED', 'PAUSED', 'REASSIGNED', 'CANCELLED', 'EXPIRED', 'SKIPPED', 'PENDING'
            ))
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_workflow_tasks_assignee ON %I.workflow_tasks (assigned_user_id, status)',
        v_schema
    );

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_decisions (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            task_id                 UUID NOT NULL,
            decision                VARCHAR(40) NOT NULL,
            actor_id                VARCHAR(50) NOT NULL,
            comment                 TEXT NULL,
            decision_payload_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
            decided_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_decisions PRIMARY KEY (id),
            CONSTRAINT fk_workflow_decisions_task FOREIGN KEY (task_id)
                REFERENCES %I.workflow_tasks (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_route_decisions (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            instance_id             UUID NOT NULL,
            from_node_id            UUID NULL,
            default_target_json     JSONB NULL,
            selected_target_json    JSONB NULL,
            decision_source         VARCHAR(40) NOT NULL DEFAULT 'AUTO',
            decided_by              VARCHAR(50) NULL,
            reason                  TEXT NULL,
            decided_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_route_decisions PRIMARY KEY (id),
            CONSTRAINT fk_workflow_route_decisions_inst FOREIGN KEY (instance_id)
                REFERENCES %I.workflow_instances (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_adhoc_requests (
            id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            instance_id             UUID NOT NULL,
            source_task_id          UUID NOT NULL,
            action                  VARCHAR(40) NOT NULL,
            requested_by            VARCHAR(50) NOT NULL,
            target_json             JSONB NOT NULL DEFAULT '[]'::jsonb,
            reason                  TEXT NULL,
            state                   VARCHAR(40) NOT NULL DEFAULT 'OPEN',
            resume_task_id          UUID NULL,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            completed_at            TIMESTAMPTZ NULL,
            CONSTRAINT pk_workflow_adhoc_requests PRIMARY KEY (id),
            CONSTRAINT fk_workflow_adhoc_requests_inst FOREIGN KEY (instance_id)
                REFERENCES %I.workflow_instances (id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_delegations (
            id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            from_user_id    VARCHAR(50) NOT NULL,
            to_user_id      VARCHAR(50) NOT NULL,
            scope_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
            start_at        TIMESTAMPTZ NOT NULL,
            end_at          TIMESTAMPTZ NOT NULL,
            approved_by     VARCHAR(50) NULL,
            status          VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
            created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_delegations PRIMARY KEY (id)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_audit_logs (
            id                  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            instance_id         UUID NULL,
            task_id             UUID NULL,
            actor_id            VARCHAR(50) NULL,
            event_type          VARCHAR(80) NOT NULL,
            before_json         JSONB NULL,
            after_json          JSONB NULL,
            correlation_id      VARCHAR(120) NULL,
            occurred_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_audit_logs PRIMARY KEY (id)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_outbox_events (
            id                  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            event_key           VARCHAR(80) NOT NULL,
            aggregate_id        UUID NOT NULL,
            payload_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
            published_at        TIMESTAMPTZ NULL,
            processed_at        TIMESTAMPTZ NULL,
            retry_count         INT NOT NULL DEFAULT 0,
            created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_workflow_outbox_events PRIMARY KEY (id)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.workflow_inbox_receipts (
            id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            subscriber      VARCHAR(120) NOT NULL,
            event_id        UUID NOT NULL,
            received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
            processed_at    TIMESTAMPTZ NULL,
            CONSTRAINT pk_workflow_inbox_receipts PRIMARY KEY (id),
            CONSTRAINT uq_workflow_inbox_receipts UNIQUE (subscriber, event_id)
        )
    $sql$, v_schema);

    -- Kolom tautan pada request (opsional bila tabel ada)
    IF to_regclass(format('%I.request', v_schema)) IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'workflow_instance_id'
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.request ADD COLUMN workflow_instance_id UUID NULL',
                v_schema
            );
        END IF;
    END IF;

    RAISE NOTICE '371: tabel workflow_* siap di schema %.', v_schema;
END $$;
