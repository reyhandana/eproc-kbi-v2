-- =============================================================================
-- 255 — Aksi tahap_kembali di procurement-process (kembali ke tahap sebelumnya)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 228 (modul), 232 (tahap_buka / tahap_tutup), 244 (skip / sisip)
-- Aksi baru: tahap_kembali — hapus data tahap aktif, tahap aktif kembali menunggu,
--            tahap sebelumnya (selesai) dibuka ulang.
-- Grant: developer + tim-pengadaan (sama pola buka/tutup/skip)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/255_procurement-process_tahap_kembali_action.sql
-- Setelah sukses: login ulang / muat ulang agar hak aksi terbaca.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'procurement-process';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-process', 'tahap_kembali', 'tahap', 'kembali', 'Kembali ke tahap sebelumnya (hapus data tahap aktif, buka ulang tahap sebelumnya)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id = 'tahap_kembali'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    RAISE NOTICE '255: aksi tahap_kembali terdaftar (schema %).', v_schema;
END $$;
