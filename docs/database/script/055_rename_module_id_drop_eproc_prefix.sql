-- =============================================================================
-- 055 — Rename module_id: hapus prefiks eproc- (migrasi DB live)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- UPDATE fw_modules.module_id (+ module PascalCase). FK ON UPDATE CASCADE
-- pada fw_actions / fw_group_has_* / fw_user_has_* ikut berubah.
--
-- Idempoten: hanya rename bila lama ada dan baru belum ada.
-- Setelah eksekusi: restart API, login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    r record;
    v_updated int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    FOR r IN
        SELECT *
        FROM (
            VALUES
                ('eproc-master-data', 'master-data', 'MasterData'),
                ('eproc-config-engine', 'config-engine', 'ConfigEngine'),
                ('eproc-vendor', 'vendor', 'Vendor'),
                ('eproc-rencana', 'rencana', 'Rencana'),
                ('eproc-usulan', 'usulan', 'Usulan'),
                ('eproc-paket', 'paket', 'Paket'),
                ('eproc-tender', 'tender', 'Tender'),
                ('eproc-bidding', 'bidding', 'Bidding'),
                ('eproc-evaluasi', 'evaluasi', 'Evaluasi'),
                ('eproc-penetapan', 'penetapan', 'Penetapan'),
                ('eproc-kontrak', 'kontrak', 'Kontrak')
        ) AS t(old_id, new_id, new_module)
    LOOP
        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET module_id = %L,
                module = %L,
                updated_at = NOW()
            WHERE module_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_modules m2 WHERE m2.module_id = %L
              )
            $sql$,
            v_schema, r.new_id, r.new_module, r.old_id, v_schema, r.new_id
        );
        GET DIAGNOSTICS v_updated = ROW_COUNT;
        IF v_updated > 0 THEN
            RAISE NOTICE 'Renamed module_id % → % (% rows)', r.old_id, r.new_id, v_updated;
        ELSE
            RAISE NOTICE 'Skip % (sudah baru atau lama tidak ada)', r.old_id;
        END IF;
    END LOOP;

    RAISE NOTICE '055 rename module_id selesai di schema %.', v_schema;
END $$;
