-- =============================================================================
-- 347 — Bersihkan fw_groups: sisakan hanya grup eProcurement yang sah
--
-- RISIKO: menghapus grup legacy (eOffice, sample FW, dll.) beserta
-- membership, grant modul/action, dan menormalisasi fw_sessions.group_id.
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- KEEP (16):
--   developer
--   + 029 eproc: admin-sistem, admin-master-data, unit-pemohon, approver,
--     tim-pengadaan, keu, kepatuhan, tim-pemeriksa, legal, pemeriksa-bast,
--     vendor, executive
--   + 278 CM: contract-owner, pengawas-teknis, penilai-vendor
--
-- DELETE: semua group_id di luar daftar KEEP (legacy eo-*, grp-*, admin,
--   admin-gudang, direksi, sekretaris, dll.)
--
-- Urutan: sessions → has_users → has_actions → has_modules → fw_groups
--
--   ./script/run-pg-sql.sh docs/database/script/347_cleanup_fw_groups_keep_eproc_only.sql
-- Setelah sukses: login ulang / refresh boot.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_deleted int := 0;
    v_users int := 0;
    v_actions int := 0;
    v_modules int := 0;
    v_sessions int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    -- ── Session: ganti group_id legacy → '*' (semua grup yang tersisa) ──
    EXECUTE format(
        $sql$
        WITH junk AS (
            SELECT g.group_id
            FROM %1$I.fw_groups g
            WHERE g.group_id NOT IN (
                'developer',
                'admin-sistem', 'admin-master-data',
                'unit-pemohon', 'approver', 'tim-pengadaan',
                'keu', 'kepatuhan', 'tim-pemeriksa',
                'legal', 'pemeriksa-bast', 'vendor', 'executive',
                'contract-owner', 'pengawas-teknis', 'penilai-vendor'
            )
        )
        UPDATE %1$I.fw_sessions s
        SET group_id = '*', updated_at = COALESCE(s.updated_at, NOW())
        FROM junk j
        WHERE s.group_id = j.group_id
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_sessions = ROW_COUNT;

    -- ── Membership ──
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_users ghu
        WHERE ghu.group_id NOT IN (
            'developer',
            'admin-sistem', 'admin-master-data',
            'unit-pemohon', 'approver', 'tim-pengadaan',
            'keu', 'kepatuhan', 'tim-pemeriksa',
            'legal', 'pemeriksa-bast', 'vendor', 'executive',
            'contract-owner', 'pengawas-teknis', 'penilai-vendor'
        )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_users = ROW_COUNT;

    -- ── Grant actions ──
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_actions gha
        WHERE gha.group_id NOT IN (
            'developer',
            'admin-sistem', 'admin-master-data',
            'unit-pemohon', 'approver', 'tim-pengadaan',
            'keu', 'kepatuhan', 'tim-pemeriksa',
            'legal', 'pemeriksa-bast', 'vendor', 'executive',
            'contract-owner', 'pengawas-teknis', 'penilai-vendor'
        )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_actions = ROW_COUNT;

    -- ── Grant modules ──
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_modules ghm
        WHERE ghm.group_id NOT IN (
            'developer',
            'admin-sistem', 'admin-master-data',
            'unit-pemohon', 'approver', 'tim-pengadaan',
            'keu', 'kepatuhan', 'tim-pemeriksa',
            'legal', 'pemeriksa-bast', 'vendor', 'executive',
            'contract-owner', 'pengawas-teknis', 'penilai-vendor'
        )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_modules = ROW_COUNT;

    -- ── Hapus grup ──
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_groups g
        WHERE g.group_id NOT IN (
            'developer',
            'admin-sistem', 'admin-master-data',
            'unit-pemohon', 'approver', 'tim-pengadaan',
            'keu', 'kepatuhan', 'tim-pemeriksa',
            'legal', 'pemeriksa-bast', 'vendor', 'executive',
            'contract-owner', 'pengawas-teknis', 'penilai-vendor'
        )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RAISE NOTICE '347: schema % — hapus % grup; membership %; actions %; modules %; session dinormalisasi %.',
        v_schema, v_deleted, v_users, v_actions, v_modules, v_sessions;
END $$;
