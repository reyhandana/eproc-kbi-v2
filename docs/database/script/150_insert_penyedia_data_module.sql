-- =============================================================================
-- 150 — Modul Data Penyedia (penyedia memperbarui datanya sendiri) + penggantian menu grup vendor
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul vendor + vendor-edit (136/137), registrasi vendor mandiri (grup vendor)
-- Isi:
--   1) modul penyedia-data ("Data Penyedia", menu Vendor Management) + aksi data_list/penyedia_get/penyedia_submit/
--      penyedia_tiket_create
--   2) hak penyedia-data → HANYA grup vendor (grup lain, termasuk developer, tidak diberi; hak lama dicabut)
--   3) CABUT modul "Manajemen Vendor" (vendor) dari grup vendor (staf tetap) — grup vendor memakai Data Penyedia
--      (vendor-edit tetap diberikan sebagai editor yang dibuka dari Data Penyedia)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/150_insert_penyedia_data_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'penyedia-data', 'PenyediaData', 'Data Penyedia',
               'Kelola profil perusahaan Anda: identitas, alamat, legalitas, dokumen, dan ajukan verifikasi.',
               m.menu, 'ti ti-briefcase', 1, 1, 'panel', COALESCE(m.sort_order, 15) - 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'vendor'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('penyedia-data', 'data_list', 'data', 'list', 'Buka Data Penyedia', 0, NOW(), NOW()),
            ('penyedia-data', 'penyedia_get', 'penyedia', 'get', 'Profil penyedia milik akun', 0, NOW(), NOW()),
            ('penyedia-data', 'penyedia_submit', 'penyedia', 'submit', 'Ajukan verifikasi / ajukan kembali', 1, NOW(), NOW()),
            ('penyedia-data', 'penyedia_tiket_create', 'penyedia', 'tiket_create', 'Buat tiket helpdesk', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'penyedia-data', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'penyedia-data' AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- penyedia-data khusus grup vendor: cabut hak grup lain (mis. developer dari eksekusi sebelumnya).
    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_actions WHERE module_id = 'penyedia-data' AND group_id <> 'vendor' $sql$, v_schema);
    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_modules WHERE module_id = 'penyedia-data' AND group_id <> 'vendor' $sql$, v_schema);

    -- Cabut Manajemen Vendor dari grup vendor saja.
    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_actions WHERE group_id = 'vendor' AND module_id = 'vendor' $sql$, v_schema);
    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_modules WHERE group_id = 'vendor' AND module_id = 'vendor' $sql$, v_schema);

    RAISE NOTICE '150: penyedia-data terdaftar; Manajemen Vendor dicabut dari grup vendor (schema %).', v_schema;
END $$;
