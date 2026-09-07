-- =============================================================================
-- 074 — Fase 3: stage reverse_auction + TTE + blast vendor
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- 1) paket: stage_reverse_auction_{open,submit,close,summary}
-- 2) kontrak: kontrak_tte_sign + tabel tte_dokumen
-- 3) vendor: vendor_blast_send + tabel vendor_blast
--
-- Prasyarat: 043/044 (paket), 054 (kontrak), 035 (vendor)
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_act text;
    v_log int;
    v_desc text;
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── stage reverse_auction ──
    FOREACH v_act IN ARRAY ARRAY['open', 'submit', 'close', 'summary']
    LOOP
        v_log := CASE WHEN v_act = 'close' THEN 1 ELSE 0 END;
        v_desc := CASE v_act
            WHEN 'open' THEN 'Buka tahap reverse_auction'
            WHEN 'submit' THEN 'Submit data tahap reverse_auction'
            WHEN 'close' THEN 'Tutup tahap reverse_auction'
            ELSE 'Ringkasan tahap reverse_auction'
        END;
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES ('paket', %L, 'stage', %L, %L, %s, NOW(), NOW())
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
            $sql$,
            v_schema,
            'stage_reverse_auction_' || v_act,
            v_act,
            v_desc,
            v_log
        );
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'paket'
              AND a.action_id LIKE 'stage_reverse_auction_%%'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── tte_dokumen ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.tte_dokumen (
            tte_dokumen_id   UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            tte_entitas      VARCHAR(32) NOT NULL,
            tte_entitas_id   UUID NOT NULL,
            tte_status       VARCHAR(16) NOT NULL DEFAULT 'signed',
            tte_provider     VARCHAR(32) NOT NULL DEFAULT 'internal',
            tte_catatan      TEXT NULL,
            created_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_tte_dokumen PRIMARY KEY (tte_dokumen_id),
            CONSTRAINT ck_tte_entitas CHECK (tte_entitas IN ('kontrak', 'agreement', 'bast')),
            CONSTRAINT ck_tte_status CHECK (tte_status IN ('pending', 'signed', 'failed'))
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES ('kontrak', 'kontrak_tte_sign', 'kontrak_tte', 'sign', 'Catat tanda tangan elektronik dokumen kontrak', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET description = EXCLUDED.description, updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'legal']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, 'kontrak', 'kontrak_tte_sign', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── vendor_blast ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_blast (
            vendor_blast_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            vendor_blast_judul  VARCHAR(255) NOT NULL,
            vendor_blast_pesan  TEXT NOT NULL,
            vendor_blast_jumlah INTEGER NOT NULL DEFAULT 0,
            created_by          VARCHAR(50) NULL,
            created_at          TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_vendor_blast PRIMARY KEY (vendor_blast_id)
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES ('vendor', 'vendor_blast_send', 'vendor_blast', 'send', 'Kirim pemberitahuan massal ke vendor', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET description = EXCLUDED.description, updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, 'vendor', 'vendor_blast_send', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Fase 3 lelang/TTE/blast terdaftar di schema %.', v_schema;
END $$;
