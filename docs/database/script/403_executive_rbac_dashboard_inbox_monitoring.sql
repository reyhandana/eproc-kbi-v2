-- =============================================================================
-- 403 — Batasi grup executive: dashboard*, inbox, Monitoring PR
--
-- Menghapus grant modul/action executive di luar daftar, lalu memastikan
-- semua action modul yang diizinkan terdaftar (idempoten).
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Grup: executive (tidak menyentuh developer / grup lain)
--
-- Modul izin:
--   home-executive, dashboard-eksekutif, dashboard-procurement, dashboard-harga,
--   dashboard-permintaan, dashboard-kinerja-vendor, dashboard-vendor,
--   contract-dashboard, inbox, request-monitoring, berita-view (panel inbox)
--
-- Catatan: Beranda Pengadaan (`dashboard`) dicabut dari executive oleh skrip 436.
--   Jangan menambah `dashboard` lagi ke v_mods. `home-executive` wajib di daftar
--   agar re-run skrip ini tidak mencabut beranda pimpinan.
--
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/403_executive_rbac_dashboard_inbox_monitoring.sql
-- Setelah sukses: login ulang / refresh boot.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text := 'executive';
    v_mod text;
    v_mods text[] := ARRAY[
        'home-executive',
        'dashboard-eksekutif',
        'dashboard-procurement',
        'dashboard-harga',
        'dashboard-permintaan',
        'dashboard-kinerja-vendor',
        'dashboard-vendor',
        'contract-dashboard',
        'inbox',
        'request-monitoring',
        'berita-view'
    ];
    v_act_del int := 0;
    v_mod_del int := 0;
    v_act_ins int := 0;
    v_mod_ins int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                   WHERE n.nspname = v_schema AND c.relname = 'fw_groups') THEN
        RAISE EXCEPTION 'Tabel fw_groups tidak ditemukan di schema %.', v_schema;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                   WHERE n.nspname = v_schema AND c.relname = 'fw_group_has_modules') THEN
        RAISE EXCEPTION 'Tabel fw_group_has_modules tidak ditemukan di schema %.', v_schema;
    END IF;

    PERFORM set_config('search_path', v_schema || ',public', true);

    IF NOT EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid) THEN
        RAISE NOTICE '403: grup % tidak ada — lewati.', v_gid;
        RETURN;
    END IF;

    DELETE FROM fw_group_has_actions a
     WHERE a.group_id = v_gid
       AND NOT (a.module_id = ANY (v_mods));

    GET DIAGNOSTICS v_act_del = ROW_COUNT;

    DELETE FROM fw_group_has_modules m
     WHERE m.group_id = v_gid
       AND NOT (m.module_id = ANY (v_mods));

    GET DIAGNOSTICS v_mod_del = ROW_COUNT;

    FOREACH v_mod IN ARRAY v_mods LOOP
        IF NOT EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mod) THEN
            RAISE NOTICE '403: lewati modul % (belum terdaftar).', v_mod;
            CONTINUE;
        END IF;

        INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
        VALUES (v_gid, v_mod, NOW(), NOW())
        ON CONFLICT (group_id, module_id) DO NOTHING;

        INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v_gid, a.module_id, a.action_id, NOW(), NOW()
          FROM fw_actions a
         WHERE a.module_id = v_mod
           AND NOT EXISTS (
                SELECT 1 FROM fw_group_has_actions x
                 WHERE x.group_id = v_gid
                   AND x.module_id = a.module_id
                   AND x.action_id = a.action_id
            );
    END LOOP;

    GET DIAGNOSTICS v_mod_ins = ROW_COUNT;

    RAISE NOTICE '403: executive — action hapus %, modul hapus %, action tambah (batch terakhir) %.',
        v_act_del, v_mod_del, v_act_ins;
END $$;
