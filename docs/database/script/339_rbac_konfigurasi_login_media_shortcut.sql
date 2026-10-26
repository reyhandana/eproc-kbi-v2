-- =============================================================================
-- 339 — RBAC latar login, shortcut beranda, dan picklist modul
--        pada konfigurasi-tampilan
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Grant: developer + setiap grup yang sudah punya data_save modul ini
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/339_rbac_konfigurasi_login_media_shortcut.sql
-- Setelah sukses: login ulang agar izin termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('konfigurasi-tampilan', 'login_media_list', 'login_media', 'list', 'Daftar media latar login', 0, NOW(), NOW()),
            ('konfigurasi-tampilan', 'login_media_upload', 'login_media', 'upload', 'Unggah media latar login', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'login_media_delete', 'login_media', 'delete', 'Hapus media latar login', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'shortcut_list', 'shortcut', 'list', 'Daftar shortcut beranda', 0, NOW(), NOW()),
            ('konfigurasi-tampilan', 'shortcut_insert', 'shortcut', 'insert', 'Tambah shortcut beranda', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'shortcut_update', 'shortcut', 'update', 'Ubah shortcut beranda', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'shortcut_delete', 'shortcut', 'delete', 'Hapus shortcut beranda', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'picklist_modules', 'picklist', 'modules', 'Picklist modul untuk shortcut dan modul pembuka', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        JOIN (
            SELECT 'developer'::varchar AS group_id
            UNION
            SELECT group_id
            FROM %1$I.fw_group_has_actions
            WHERE module_id = 'konfigurasi-tampilan'
              AND action_id = 'data_save'
        ) g ON TRUE
        WHERE a.module_id = 'konfigurasi-tampilan'
          AND a.action_id IN (
            'login_media_list', 'login_media_upload', 'login_media_delete',
            'shortcut_list', 'shortcut_insert', 'shortcut_update', 'shortcut_delete',
            'picklist_modules'
          )
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups x WHERE x.group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);
END $$;
