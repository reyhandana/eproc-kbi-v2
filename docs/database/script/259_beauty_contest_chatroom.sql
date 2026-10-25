-- =============================================================================
-- 259 — E-Beauty Contest: chatroom ruang kerja sesi (panitia <-> penyedia pemilik sesi)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 256 (sesi per penyedia), 257 (modul stage-beauty-contest-process)
-- Perubahan:
--   • Tabel beauty_contest_pesan (pertanyaan penyedia, jawaban/pesan bebas panitia)
--   • Action stage-beauty-contest-process: chat_tanya, chat_jawab, chat_pesan, presence_ping
--   • Hak:
--       developer + tim-pengadaan : semua action baru
--       vendor                    : modul + data_list, beauty_contest_get, chat_tanya, presence_ping
--                                   (server membatasi: hanya sesi miliknya, metode E-Beauty Contest, status berlangsung)
-- Status online peserta disimpan in-memory di proses API (tanpa tabel).
--
-- CATATAN KEPEMILIKAN: tabel domain di schema ini dimiliki role pemilik (default privileges memberi
-- hak ke role aplikasi). Jalankan skrip ini dengan role PEMILIK tabel agar hak otomatis terbawa;
-- bila dijalankan sebagai superuser, beri GRANT manual ke role aplikasi.
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   bash ./script/run-pg-sql.sh docs/database/script/259_beauty_contest_chatroom.sql
-- Setelah sukses: restart API; penyedia & panitia login ulang agar hak baru terbaca.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'stage-beauty-contest-process';
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Pesan chat satu sesi; jenis: tanya (penyedia), jawab (panitia, membalas tanya), pesan (panitia bebas).
    -- Pembuat = fw_users.user_id (FK logis).
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.beauty_contest_pesan (
            beauty_contest_pesan_id uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               uuid NOT NULL,
            beauty_contest_sesi_id  uuid NOT NULL,
            pesan_jenis             varchar(10) NOT NULL DEFAULT 'pesan',
            pesan_teks              text NOT NULL,
            pesan_balas_ke          uuid NULL,
            created_by              varchar(50) NULL,
            created_at              timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_beauty_contest_pesan PRIMARY KEY (beauty_contest_pesan_id),
            CONSTRAINT ck_beauty_contest_pesan_jenis CHECK (pesan_jenis IN ('pesan', 'tanya', 'jawab'))
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE INDEX IF NOT EXISTS idx_beauty_contest_pesan_sesi
            ON %1$I.beauty_contest_pesan (beauty_contest_sesi_id, created_at)
    $sql$, v_schema);

    -- Registrasi action chat + presence.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%2$L, 'chat_tanya', 'chat', 'tanya', 'Ajukan pertanyaan di chat E-Beauty Contest (penyedia)', 1, NOW(), NOW()),
            (%2$L, 'chat_jawab', 'chat', 'jawab', 'Jawab pertanyaan penyedia di chat E-Beauty Contest (panitia)', 1, NOW(), NOW()),
            (%2$L, 'chat_pesan', 'chat', 'pesan', 'Kirim pesan bebas panitia di chat E-Beauty Contest', 1, NOW(), NOW()),
            (%2$L, 'presence_ping', 'presence', 'ping', 'Heartbeat kehadiran online di ruang E-Beauty Contest', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema, v_mid);

    -- Panitia (developer wajib + tim-pengadaan): semua action chat/presence.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id IN ('chat_tanya', 'chat_jawab', 'chat_pesan', 'presence_ping')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    -- Penyedia: modul + baca ruang, bertanya, ping online (tanpa mulai/selesai, verifikasi, penilaian, berkas).
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'vendor', %2$L, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema, v_mid);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = %2$L
          AND a.action_id IN ('data_list', 'beauty_contest_get', 'chat_tanya', 'presence_ping')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema, v_mid);

    RAISE NOTICE '259: chatroom E-Beauty Contest siap (schema %).', v_schema;
END $$;
