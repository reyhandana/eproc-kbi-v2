-- =============================================================================
-- 441 — plan_item_status: hanya draft | dikirim (label UI: Draft, Dikirim)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Migrasi dari skema approval (121): status proses/terminal → dikirim; ditolak/dikembalikan → draft
--
--   bash script/run-pg-sql.sh docs/database/script/441_plan_item_status_draft_dikirim.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
    v_to_dikirim int := 0;
    v_to_draft int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    v_rel := to_regclass(format('%I.plan_item', v_schema));
    IF v_rel IS NULL THEN
        RAISE EXCEPTION 'Tabel plan_item tidak ditemukan.';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_plan_item_status' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.plan_item DROP CONSTRAINT chk_plan_item_status', v_schema);
    END IF;

    EXECUTE format(
        $sql$ UPDATE %I.plan_item SET plan_item_status = 'dikirim'
           WHERE plan_item_status IN ('menunggu_approval', 'disetujui', 'final', 'dikirim') $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_to_dikirim = ROW_COUNT;

    EXECUTE format(
        $sql$ UPDATE %I.plan_item SET plan_item_status = 'draft'
           WHERE plan_item_status IN ('ditolak', 'dikembalikan') $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_to_draft = ROW_COUNT;

    EXECUTE format(
        $sql$
        ALTER TABLE %I.plan_item ADD CONSTRAINT chk_plan_item_status CHECK (
            plan_item_status IN ('draft', 'dikirim')
        )
        $sql$,
        v_schema
    );

    RAISE NOTICE '441: plan_item → dikirim % baris, → draft % baris; constraint draft|dikirim (schema %).',
        v_to_dikirim, v_to_draft, v_schema;
END $$;
