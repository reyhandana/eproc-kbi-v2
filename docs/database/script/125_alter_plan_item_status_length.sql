-- =============================================================================
-- 125 — Perlebar kolom plan_item.plan_item_status (VARCHAR(16) → VARCHAR(32))
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 121 (status approval)
--
-- Alasan: status baru `menunggu_approval` (17 karakter) tidak muat di VARCHAR(16)
--         → "value too long for type character varying(16)" saat kirim approval.
--
-- Idempoten: hanya melebarkan bila panjang saat ini < 32. Constraint chk_plan_item_status tetap.
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/125_alter_plan_item_status_length.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_len int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    SELECT character_maximum_length INTO v_len
    FROM information_schema.columns
    WHERE table_schema = v_schema AND table_name = 'plan_item' AND column_name = 'plan_item_status';
    IF v_len IS NULL THEN
        RAISE EXCEPTION 'Kolom %.plan_item.plan_item_status tidak ditemukan.', v_schema;
    END IF;

    IF v_len < 32 THEN
        EXECUTE format('ALTER TABLE %I.plan_item ALTER COLUMN plan_item_status TYPE VARCHAR(32)', v_schema);
        RAISE NOTICE '125: plan_item_status dilebarkan % → 32 (schema %).', v_len, v_schema;
    ELSE
        RAISE NOTICE '125: plan_item_status sudah VARCHAR(%) — tidak ada perubahan.', v_len;
    END IF;
END $$;
