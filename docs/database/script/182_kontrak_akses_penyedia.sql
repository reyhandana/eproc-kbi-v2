-- =============================================================================
-- 182 — Akses penyedia ke kontrak/SPK miliknya (modul kontrak, hanya baca)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 053 (modul kontrak), grup vendor
-- Perubahan:
--   fw_actions        kontrak_saya_list, kontrak_saya_get (hanya kontrak milik penyedia yang login; ditegakkan di handler)
--   fw_group_has_*    vendor: modul kontrak + 2 aksi di atas (TANPA data_list / kontrak_list / kontrak_get — jalur staf membaca semua kontrak)
--                     developer: 2 aksi baru (wajib untuk setiap action modul)
-- Tidak ada tabel baru. Idempoten.
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/182_kontrak_akses_penyedia.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_cnt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'kontrak') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul kontrak belum terdaftar. Jalankan skrip 053 terlebih dahulu.';
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('kontrak', 'kontrak_saya_list', 'kontrak', 'saya_list', 'Daftar kontrak/SPK milik penyedia', 0, NOW(), NOW()),
            ('kontrak', 'kontrak_saya_get', 'kontrak', 'saya_get', 'Detail kontrak/SPK milik penyedia', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── vendor: modul + dua aksi baca milik sendiri ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'vendor', 'kontrak', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    -- ── vendor dan developer: aksi baru ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        JOIN %1$I.fw_groups g ON g.group_id IN ('vendor', 'developer')
        WHERE a.module_id = 'kontrak' AND a.action_id IN ('kontrak_saya_list', 'kontrak_saya_get')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '182: akses penyedia ke kontrak terdaftar (schema %).', v_schema;
END $$;
