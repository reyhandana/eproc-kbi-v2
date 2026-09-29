-- =============================================================================
-- 127 — Grup akses untuk pemegang jabatan (agar menu Plan / Approval Plan muncul)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 029 (grup unit-pemohon, approver), 090 (user_jabatan)
--
-- Untuk SETIAP akun dengan penempatan jabatan aktif (user_jabatan.active = 1):
--   - grup `unit-pemohon`  → mengajukan paket RUP / request
--   - grup `approver`      → hanya bila memegang jabatan kepala (jabatan.status_kepala = 1)
-- Tidak menghapus grup yang sudah ada. Idempoten (dicek NOT EXISTS).
-- Setelah dijalankan: login ulang, lalu pilih "Grup Aktif" yang sesuai (mis. Approver).
--
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/127_assign_group_pemegang_jabatan.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_pemohon int;
    v_approver int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'unit-pemohon', h.user_id, NOW(), NOW()
        FROM (SELECT DISTINCT uj.user_id FROM %1$I.user_jabatan uj WHERE uj.active = 1) h
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'unit-pemohon')
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.fw_group_has_users g WHERE g.group_id = 'unit-pemohon' AND g.user_id = h.user_id
          )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_pemohon = ROW_COUNT;

    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'approver', h.user_id, NOW(), NOW()
        FROM (
            SELECT DISTINCT uj.user_id
            FROM %1$I.user_jabatan uj
            JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
            WHERE uj.active = 1 AND j.active = 1 AND j.status_kepala = 1
        ) h
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'approver')
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.fw_group_has_users g WHERE g.group_id = 'approver' AND g.user_id = h.user_id
          )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_approver = ROW_COUNT;

    RAISE NOTICE '127: unit-pemohon baru % akun, approver baru % akun (schema %).', v_pemohon, v_approver, v_schema;
END $$;
