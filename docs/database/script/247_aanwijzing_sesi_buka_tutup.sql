-- =============================================================================
-- 247 — E-Aanwijzing: buka / tutup sesi (waktu & pelaku tercatat)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 154 (kolom aanwijzing), 236 (riwayat), 238 (modul stage-aanwijzing-process)
-- Perubahan:
--   • aanwijzing + aanwijzing_sesi_dibuka_pada / _dibuka_oleh / _ditutup_pada / _ditutup_oleh
--   • Action stage-aanwijzing-process: sesi_buka, sesi_tutup (developer + tim-pengadaan; vendor TIDAK)
-- Aturan (di kode): forum (tanya & jawab) hanya aktif saat sesi dibuka; setelah ditutup tidak ada yang bisa chat.
-- Status aanwijzing tetap dikelola seperti biasa (buka sesi → berlangsung); tutup sesi hanya mengisi jejak
-- waktu agar meeting tetap "aktif" bagi kertas kerja (tutup tahap, berita acara).
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/247_aanwijzing_sesi_buka_tutup.sql
-- Setelah sukses: restart API / login ulang bila RBAC belum terbaca.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'stage-aanwijzing-process';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Jejak sesi: kapan dibuka/ditutup dan oleh siapa (FK logis ke fw_users.user_id).
    EXECUTE format($sql$
        ALTER TABLE %1$I.aanwijzing
            ADD COLUMN IF NOT EXISTS aanwijzing_sesi_dibuka_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_sesi_dibuka_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_sesi_ditutup_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_sesi_ditutup_oleh varchar(50) NULL
    $sql$, v_schema);

    -- Registrasi action sesi.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%2$L, 'sesi_buka', 'sesi', 'buka', 'Buka sesi E-Aanwijzing (forum aktif)', 1, NOW(), NOW()),
            (%2$L, 'sesi_tutup', 'sesi', 'tutup', 'Tutup sesi E-Aanwijzing (forum terkunci)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema, v_mid);

    -- Panitia (developer wajib + tim-pengadaan): hak penuh atas action sesi.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id IN ('sesi_buka', 'sesi_tutup')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    RAISE NOTICE '247: sesi E-Aanwijzing buka/tutup siap (schema %).', v_schema;
END $$;
