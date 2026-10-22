-- =============================================================================
-- 248 — E-Aanwijzing: pesan bebas panitia di chat (di luar tanya-jawab)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 045 (aanwijzing), 238 (modul stage-aanwijzing-process), 247 (sesi buka/tutup)
-- Perubahan:
--   • Tabel aanwijzing_pesan (pesan teks panitia; tidak terikat penyedia/pertanyaan)
--   • Action stage-aanwijzing-process: pesan_kirim (developer + tim-pengadaan; vendor TIDAK)
-- Aturan (di kode): pesan hanya dapat dikirim saat sesi dibuka; semua peserta dapat membacanya.
--
-- CATATAN KEPEMILIKAN: tabel domain di schema ini dimiliki role pemilik (default privileges memberi
-- hak ke role aplikasi). Jalankan skrip ini dengan role PEMILIK tabel agar hak otomatis terbawa;
-- bila dijalankan sebagai superuser, beri GRANT manual ke role aplikasi.
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   psql -v ON_ERROR_STOP=1 -c "SELECT set_config('app.schema','eproc',false);" -f docs/database/script/248_aanwijzing_pesan_panitia.sql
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

    -- Pesan bebas panitia; pembuat = fw_users.user_id (FK logis).
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.aanwijzing_pesan (
            aanwijzing_pesan_id    uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id              uuid NOT NULL,
            aanwijzing_id          uuid NOT NULL,
            aanwijzing_pesan_teks  text NOT NULL,
            created_by             varchar(50) NULL,
            created_at             timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_aanwijzing_pesan PRIMARY KEY (aanwijzing_pesan_id)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE INDEX IF NOT EXISTS idx_aanwijzing_pesan_aanwijzing
            ON %1$I.aanwijzing_pesan (aanwijzing_id, created_at)
    $sql$, v_schema);

    -- Registrasi action pesan.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES (%2$L, 'pesan_kirim', 'pesan', 'kirim', 'Kirim pesan bebas panitia di chat E-Aanwijzing', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema, v_mid);

    -- Panitia (developer wajib + tim-pengadaan): hak penuh atas action pesan.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id = 'pesan_kirim'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    RAISE NOTICE '248: pesan panitia E-Aanwijzing siap (schema %).', v_schema;
END $$;
