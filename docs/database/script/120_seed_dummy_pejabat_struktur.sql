-- =============================================================================
-- 120 — Seed dummy pejabat struktur organisasi (untuk uji alur approval)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (struktur organisasi + jabatan terisi), fw_users (akun `akun.demo`),
--            fw_groups `unit-pemohon` / `approver` (029)
--
-- Untuk SETIAP jabatan aktif yang belum punya pemegang aktif (user_jabatan.active = 1):
--   1) buat akun dummy   username `dummy.<jabatan_kode huruf kecil>` (mis. dummy.kasub-rup)
--      - password = salinan hash `akun.demo` (login dengan password akun.demo)
--      - fw_users.meta.tenant_id = tenant jabatan
--   2) tempatkan sebagai pemegang utama jabatan (user_jabatan, is_primary = 1)
--   3) daftarkan ke instansi jabatan (user_instansi)
--   4) grup: `unit-pemohon` untuk semua; `approver` tambahan untuk kepala unit (status_kepala = 1)
--
-- Jabatan yang sudah punya pemegang (mis. admin, agung, bayu, arif, akun.demo) TIDAK disentuh.
-- Rantai contoh (pemohon Staf RUP): Kasub RUP → Kabag Perencanaan → Direktur Pengadaan → Dirut.
--
-- Idempoten: akun dicek per username, penempatan/grup/instansi dicek NOT EXISTS.
-- Cabut data dummy (manual, hati-hati; jalankan hanya bila perlu):
--   DELETE FROM <schema>.fw_group_has_users WHERE user_id IN (SELECT user_id FROM <schema>.fw_users WHERE username LIKE 'dummy.%');
--   DELETE FROM <schema>.user_instansi     WHERE user_id IN (SELECT user_id FROM <schema>.fw_users WHERE username LIKE 'dummy.%');
--   DELETE FROM <schema>.user_jabatan      WHERE user_id IN (SELECT user_id FROM <schema>.fw_users WHERE username LIKE 'dummy.%');
--   DELETE FROM <schema>.fw_users          WHERE username LIKE 'dummy.%';
--
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/120_seed_dummy_pejabat_struktur.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_actor text;
    v_hash text;
    v_vacant int;
    v_users int;
    v_assign int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.jabatan', v_schema)) IS NULL
       OR to_regclass(format('%I.user_jabatan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Struktur organisasi (090) belum ada di schema %.', v_schema;
    END IF;

    -- Hash password acuan: akun.demo (password dummy = password akun tersebut).
    EXECUTE format($sql$ SELECT password FROM %I.fw_users WHERE username = 'akun.demo' $sql$, v_schema) INTO v_hash;
    IF v_hash IS NULL OR v_hash = '' THEN
        RAISE EXCEPTION 'Akun acuan akun.demo tidak ditemukan / tanpa password di schema %.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;

    -- Jabatan aktif tanpa pemegang aktif → kandidat akun dummy.
    EXECUTE format(
        $sql$
        CREATE TEMP TABLE _dummy_vacant ON COMMIT DROP AS
        SELECT j.jabatan_id, j.tenant_id, j.instansi_id, j.organisasi_id, j.jabatan_kode, j.jabatan_nama,
               j.status_kepala, o.organisasi_kode, o.organisasi_nama,
               'dummy.' || lower(j.jabatan_kode) AS username
        FROM %1$I.jabatan j
        JOIN %1$I.organisasi o ON o.organisasi_id = j.organisasi_id
        WHERE j.active = 1
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.user_jabatan uj WHERE uj.jabatan_id = j.jabatan_id AND uj.active = 1
          )
        $sql$,
        v_schema
    );
    SELECT count(*) INTO v_vacant FROM _dummy_vacant;

    -- Akun dummy (user_id 40 karakter deterministik dari username → idempoten).
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_users (user_id, username, password, nama, active, isadmin, meta, created_at, updated_at)
        SELECT substr(md5('dummy-a:' || v.username) || md5('dummy-b:' || v.username), 1, 40),
               v.username, %2$L, 'Dummy ' || v.jabatan_nama, 1, 0,
               json_build_object('tenant_id', v.tenant_id::text), NOW(), NOW()
        FROM _dummy_vacant v
        WHERE NOT EXISTS (SELECT 1 FROM %1$I.fw_users u WHERE u.username = v.username)
        $sql$,
        v_schema, v_hash
    );
    GET DIAGNOSTICS v_users = ROW_COUNT;

    -- Penempatan sebagai pemegang utama jabatan.
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.user_jabatan (
            tenant_id, user_id, instansi_id, organisasi_id, jabatan_id, active, is_primary,
            jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode, created_by, updated_by
        )
        SELECT v.tenant_id, u.user_id, v.instansi_id, v.organisasi_id, v.jabatan_id, 1, 1,
               v.jabatan_nama, v.jabatan_kode, v.organisasi_nama, v.organisasi_kode, %2$L, %2$L
        FROM _dummy_vacant v
        JOIN %1$I.fw_users u ON u.username = v.username
        WHERE NOT EXISTS (
            SELECT 1 FROM %1$I.user_jabatan x WHERE x.user_id = u.user_id AND x.jabatan_id = v.jabatan_id
        )
        $sql$,
        v_schema, v_actor
    );
    GET DIAGNOSTICS v_assign = ROW_COUNT;

    -- Instansi pengguna.
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.user_instansi (user_id, instansi_id, tenant_id)
        SELECT u.user_id, v.instansi_id, v.tenant_id
        FROM _dummy_vacant v
        JOIN %1$I.fw_users u ON u.username = v.username
        WHERE v.instansi_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.user_instansi x WHERE x.user_id = u.user_id AND x.instansi_id = v.instansi_id
          )
        $sql$,
        v_schema
    );

    -- Grup: unit-pemohon untuk semua dummy; approver untuk kepala unit.
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'unit-pemohon', u.user_id, NOW(), NOW()
        FROM _dummy_vacant v
        JOIN %1$I.fw_users u ON u.username = v.username
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'unit-pemohon')
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.fw_group_has_users g WHERE g.group_id = 'unit-pemohon' AND g.user_id = u.user_id
          )
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'approver', u.user_id, NOW(), NOW()
        FROM _dummy_vacant v
        JOIN %1$I.fw_users u ON u.username = v.username
        WHERE v.status_kepala = 1
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'approver')
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.fw_group_has_users g WHERE g.group_id = 'approver' AND g.user_id = u.user_id
          )
        $sql$,
        v_schema
    );

    RAISE NOTICE '120: jabatan kosong % → akun dummy baru %, penempatan baru % di schema %.',
        v_vacant, v_users, v_assign, v_schema;
END $$;
