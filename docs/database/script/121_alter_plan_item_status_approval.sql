-- =============================================================================
-- 121 — Status paket RUP dengan approval (plan_item_status)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 085 (plan_item_status), 114 (plan_item)
--
-- Status lama : draft | dikirim | final
-- Status baru : draft | menunggu_approval | disetujui | ditolak | dikembalikan | final
-- Migrasi data: dikirim → disetujui (paket yang sudah "dikirim" dianggap disetujui)
--
-- Idempoten: constraint dicek/diganti; UPDATE hanya menyentuh baris 'dikirim'
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/121_alter_plan_item_status_approval.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
    v_migrated int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    v_rel := to_regclass(format('%I.plan_item', v_schema));
    IF v_rel IS NULL THEN
        RAISE EXCEPTION 'Tabel %.plan_item tidak ditemukan (jalankan 114 lebih dulu).', v_schema;
    END IF;

    -- Lepas constraint lama agar nilai baru boleh ditulis.
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_plan_item_status' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.plan_item DROP CONSTRAINT chk_plan_item_status', v_schema);
    END IF;

    EXECUTE format(
        $sql$ UPDATE %I.plan_item SET plan_item_status = 'disetujui' WHERE plan_item_status = 'dikirim' $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_migrated = ROW_COUNT;

    EXECUTE format(
        $sql$
        ALTER TABLE %I.plan_item ADD CONSTRAINT chk_plan_item_status CHECK (
            plan_item_status IN ('draft', 'menunggu_approval', 'disetujui', 'ditolak', 'dikembalikan', 'final')
        )
        $sql$,
        v_schema
    );

    RAISE NOTICE '121: constraint status plan_item diperbarui; % baris dikirim → disetujui (schema %).', v_migrated, v_schema;
END $$;
