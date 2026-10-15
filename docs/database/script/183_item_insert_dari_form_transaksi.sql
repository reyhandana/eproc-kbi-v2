-- =============================================================================
-- 183 — Tambah master item langsung dari form transaksi (request-edit, procurement-request-edit)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul request-edit dan procurement-request-edit terdaftar; tabel md_item
-- Perubahan:
--   fw_actions        data_item_insert di kedua modul (dialog "Tambah item baru" pada pilihan master item)
--   fw_group_has_*    aksi baru diberikan ke grup yang SUDAH punya data_item_picklist pada modul yang sama
--                     (request-edit: developer, tim-pengadaan, unit-pemohon; procurement-request-edit: developer, tim-pengadaan)
-- Tidak ada tabel baru. Idempoten.
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/183_item_insert_dari_form_transaksi.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_mod text;
    v_cnt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    FOREACH v_mod IN ARRAY ARRAY['request-edit', 'procurement-request-edit']
    LOOP
        EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, v_mod) INTO v_cnt;
        IF v_cnt = 0 THEN
            RAISE EXCEPTION 'Modul % belum terdaftar.', v_mod;
        END IF;

        EXECUTE format($sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES (%L, 'data_item_insert', 'data', 'item_insert', 'Tambah master item dari form', 1, NOW(), NOW())
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$, v_schema, v_mod);

        -- Grup yang boleh memilih master item pada modul ini juga boleh menambahkannya.
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT p.group_id, %2$L, 'data_item_insert', NOW(), NOW()
            FROM %1$I.fw_group_has_actions p
            WHERE p.module_id = %2$L AND p.action_id = 'data_item_picklist'
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_mod);
        -- developer wajib punya semua aksi modul.
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'developer', %2$L, 'data_item_insert', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_mod);
    END LOOP;
    RAISE NOTICE '183: aksi data_item_insert terdaftar (schema %).', v_schema;
END $$;
