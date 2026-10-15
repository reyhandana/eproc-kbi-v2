-- =============================================================================
-- 187 — FK item master pada baris PR / ProcReq
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
-- Prasyarat: 186 (md_item), tabel request_lingkup_item & proc_req_item
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.request_lingkup_item', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'ALTER TABLE %I.request_lingkup_item ADD COLUMN IF NOT EXISTS item_id UUID NULL',
            v_schema
        );
        EXECUTE format(
            'ALTER TABLE %I.request_lingkup_item ADD COLUMN IF NOT EXISTS request_lingkup_item_spesifikasi TEXT NULL',
            v_schema
        );

        v_rel := to_regclass(format('%I.request_lingkup_item', v_schema));
        IF v_rel IS NOT NULL AND to_regclass(format('%I.md_item', v_schema)) IS NOT NULL
           AND NOT EXISTS (
               SELECT 1 FROM pg_constraint WHERE conname = 'fk_request_lingkup_item_item' AND conrelid = v_rel
           )
        THEN
            EXECUTE format(
                'ALTER TABLE %I.request_lingkup_item ADD CONSTRAINT fk_request_lingkup_item_item
                 FOREIGN KEY (item_id) REFERENCES %I.md_item (item_id) ON DELETE SET NULL',
                v_schema, v_schema
            );
        END IF;
    END IF;

    IF to_regclass(format('%I.proc_req_item', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'ALTER TABLE %I.proc_req_item ADD COLUMN IF NOT EXISTS item_id UUID NULL',
            v_schema
        );

        v_rel := to_regclass(format('%I.proc_req_item', v_schema));
        IF v_rel IS NOT NULL AND to_regclass(format('%I.md_item', v_schema)) IS NOT NULL
           AND NOT EXISTS (
               SELECT 1 FROM pg_constraint WHERE conname = 'fk_proc_req_item_item' AND conrelid = v_rel
           )
        THEN
            EXECUTE format(
                'ALTER TABLE %I.proc_req_item ADD CONSTRAINT fk_proc_req_item_item
                 FOREIGN KEY (item_id) REFERENCES %I.md_item (item_id) ON DELETE SET NULL',
                v_schema, v_schema
            );
        END IF;
    END IF;

    RAISE NOTICE '187: kolom item_id / spesifikasi PR ditambahkan (schema %).', v_schema;
END $$;
