-- =============================================================================
-- 284 — Addendum kontrak (contract_amendment) + action modul contract
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Prasyarat: 280_insert_contract_module.sql (modul contract)
--            277_contract_execution_ddl.sql (kolom initial_value, current_value)
--
-- Tabel contract_amendment (nama logis requirement §15):
--   tenant_id, contract_id, amendment_number, reason, effective_date,
--   value_delta, status, document_url, plus jadwal terdampak dan audit
--
-- Baseline tetap di contract.initial_value. Persetujuan hanya menggeser
-- contract.current_value lewat aplikasi — skrip ini tidak menimpa nilai itu.
--
-- Action pada modul contract:
--   amendment_list, amendment_submit, amendment_approve
--
-- Assign (hanya bila grup ada):
--   developer, tim-pengadaan → ketiga action
--   contract-owner           → list + submit
--   vendor, executive, keu   → list
--
-- Idempoten: CREATE IF NOT EXISTS, constraint hanya bila belum ada,
-- ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/284_contract_amendment.sql
-- Setelah sukses: login ulang agar izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.contract', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.contract tidak ditemukan. Jalankan skrip kontrak terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_actions tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.contract_amendment (
            contract_amendment_id         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                     UUID NOT NULL,
            contract_id                   UUID NOT NULL,
            contract_amendment_nomor      VARCHAR(64) NOT NULL,
            contract_amendment_alasan     TEXT NOT NULL,
            contract_amendment_efektif    DATE NOT NULL,
            contract_amendment_delta      NUMERIC(18, 2) NOT NULL,
            contract_amendment_status     VARCHAR(32) NOT NULL DEFAULT 'submitted',
            contract_amendment_url        TEXT NULL,
            contract_amendment_jadwal     JSONB NULL,
            contract_amendment_nilai_awal NUMERIC(18, 2) NULL,
            contract_amendment_nilai_saat NUMERIC(18, 2) NULL,
            contract_amendment_dampak     JSONB NULL,
            decided_by                    VARCHAR(50) NULL,
            decided_at                    TIMESTAMPTZ NULL,
            created_by                    VARCHAR(50) NULL,
            updated_by                    VARCHAR(50) NULL,
            created_at                    TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                    TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    v_rel := to_regclass(format('%I.contract_amendment', v_schema));

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_contract_amendment' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT pk_contract_amendment PRIMARY KEY (contract_amendment_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_amendment_contract' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT fk_contract_amendment_contract FOREIGN KEY (contract_id) REFERENCES %I.contract (contract_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_amendment_decided_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT fk_contract_amendment_decided_by FOREIGN KEY (decided_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_amendment_created_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT fk_contract_amendment_created_by FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_amendment_updated_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT fk_contract_amendment_updated_by FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_contract_amendment_nomor' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT uq_contract_amendment_nomor UNIQUE (tenant_id, contract_id, contract_amendment_nomor)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_amendment_status' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT chk_contract_amendment_status CHECK (contract_amendment_status IN (''draft'', ''submitted'', ''approved'', ''rejected''))',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_amendment_nomor' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_amendment ADD CONSTRAINT chk_contract_amendment_nomor CHECK (length(btrim(contract_amendment_nomor)) > 0)',
            v_schema
        );
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_contract_amendment_contract ON %I.contract_amendment (contract_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_contract_amendment_status ON %I.contract_amendment (contract_amendment_status)',
        v_schema
    );

    EXECUTE format(
        'COMMENT ON TABLE %I.contract_amendment IS %L',
        v_schema,
        'Addendum kontrak. initial_value pada contract adalah baseline; current_value berubah saat status approved.'
    );
    EXECUTE format('COMMENT ON COLUMN %I.contract_amendment.contract_amendment_nomor IS %L', v_schema, 'amendment_number');
    EXECUTE format('COMMENT ON COLUMN %I.contract_amendment.contract_amendment_alasan IS %L', v_schema, 'reason');
    EXECUTE format('COMMENT ON COLUMN %I.contract_amendment.contract_amendment_efektif IS %L', v_schema, 'effective_date');
    EXECUTE format('COMMENT ON COLUMN %I.contract_amendment.contract_amendment_delta IS %L', v_schema, 'value_delta');
    EXECUTE format('COMMENT ON COLUMN %I.contract_amendment.contract_amendment_status IS %L', v_schema, 'status');
    EXECUTE format('COMMENT ON COLUMN %I.contract_amendment.contract_amendment_url IS %L', v_schema, 'document_url');
    EXECUTE format(
        'COMMENT ON COLUMN %I.contract_amendment.contract_amendment_jadwal IS %L',
        v_schema,
        'Tanggal selesai serta jatuh tempo milestone/termin yang diterapkan saat disetujui. Tidak menghapus histori.'
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('contract', 'amendment_list', 'amendment', 'list', 'Daftar addendum kontrak', 0, NOW(), NOW()),
            ('contract', 'amendment_submit', 'amendment', 'submit', 'Ajukan addendum kontrak', 1, NOW(), NOW()),
            ('contract', 'amendment_approve', 'amendment', 'approve', 'Setujui atau tolak addendum kontrak', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract'
              AND a.action_id IN ('amendment_list', 'amendment_submit', 'amendment_approve')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'contract-owner', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract'
          AND a.action_id IN ('amendment_list', 'amendment_submit')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'contract-owner')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['vendor', 'executive', 'keu']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract'
              AND a.action_id = 'amendment_list'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '284: contract_amendment + action addendum modul contract dicatat di schema % (grup yang belum ada dilewati). SQL ini tidak mengubah initial_value.', v_schema;
END $$;
