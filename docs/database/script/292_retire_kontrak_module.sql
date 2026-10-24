-- =============================================================================
-- 292 — Cabut modul `kontrak`; tautan tahap penutupan → contract-closure
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Prasyarat: 291 (modul contract-closure sudah terdaftar).
--
-- 1) md_tahap_module: baris module_id = 'kontrak' pada tahap
--    po_spk / agreement / kontrak / kick_off dipindah ke contract-closure.
--    Bila pasangan (tahap_id, contract-closure) sudah ada, baris kontrak dihapus
--    (unik tahap+modul). Tahap bast TIDAK diubah (tetap contract-bast).
-- 2) Hapus registrasi RBAC modul kontrak (idempoten, aman bila sudah tidak ada):
--    fw_group_has_actions, fw_group_has_modules, fw_user_has_actions,
--    fw_user_has_modules, fw_actions, fw_modules.
--    Override user ikut dihapus agar DELETE fw_modules tidak tertahan FK.
--
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/292_retire_kontrak_module.sql
-- Setelah sukses: restart API bila perlu, login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_moved int := 0;
    v_dropped int := 0;
    v_left int := 0;
    v_bast int := 0;
    v_closure int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L',
        v_schema, 'contract-closure'
    ) INTO v_closure;
    IF v_closure = 0 THEN
        RAISE EXCEPTION 'Modul contract-closure belum terdaftar di schema %. Jalankan 291 terlebih dahulu.', v_schema;
    END IF;

    -- ── relink tahap penutupan (bukan bast) ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL
       AND to_regclass(format('%I.md_tahap', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            UPDATE %1$I.md_tahap_module AS x
            SET module_id = 'contract-closure', updated_at = NOW()
            FROM %1$I.md_tahap AS t
            WHERE x.tahap_id = t.tahap_id
              AND x.module_id = 'kontrak'
              AND lower(t.tahap_kode) IN ('po_spk', 'agreement', 'kontrak', 'kick_off')
              AND NOT EXISTS (
                  SELECT 1
                  FROM %1$I.md_tahap_module AS y
                  WHERE y.tahap_id = x.tahap_id
                    AND y.module_id = 'contract-closure'
              )
            $sql$,
            v_schema
        );
        GET DIAGNOSTICS v_moved = ROW_COUNT;

        EXECUTE format(
            $sql$
            DELETE FROM %1$I.md_tahap_module AS x
            USING %1$I.md_tahap AS t
            WHERE x.tahap_id = t.tahap_id
              AND x.module_id = 'kontrak'
              AND lower(t.tahap_kode) IN ('po_spk', 'agreement', 'kontrak', 'kick_off')
              AND EXISTS (
                  SELECT 1
                  FROM %1$I.md_tahap_module AS y
                  WHERE y.tahap_id = x.tahap_id
                    AND y.module_id = 'contract-closure'
              )
            $sql$,
            v_schema
        );
        GET DIAGNOSTICS v_dropped = ROW_COUNT;

        EXECUTE format(
            $sql$
            SELECT COUNT(*)::int
            FROM %1$I.md_tahap_module AS x
            JOIN %1$I.md_tahap AS t ON t.tahap_id = x.tahap_id
            WHERE x.module_id = 'kontrak'
              AND lower(t.tahap_kode) = 'bast'
            $sql$,
            v_schema
        ) INTO v_bast;

        IF v_bast > 0 THEN
            RAISE EXCEPTION
                'Tahap bast masih tertaut ke modul kontrak (% baris). Biarkan di contract-bast (skrip 279); jangan pindahkan ke contract-closure.',
                v_bast;
        END IF;

        EXECUTE format(
            'SELECT COUNT(*)::int FROM %I.md_tahap_module WHERE module_id = %L',
            v_schema, 'kontrak'
        ) INTO v_left;

        IF v_left > 0 THEN
            RAISE EXCEPTION
                'Masih ada % tautan md_tahap_module ke modul kontrak di luar po_spk/agreement/kontrak/kick_off. Lepas dulu sebelum mencabut fw_modules (ON DELETE RESTRICT).',
                v_left;
        END IF;
    END IF;

    -- ── cabut RBAC + registrasi modul kontrak ──
    IF to_regclass(format('%I.fw_group_has_actions', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'DELETE FROM %I.fw_group_has_actions WHERE module_id = %L',
            v_schema, 'kontrak'
        );
    END IF;

    IF to_regclass(format('%I.fw_group_has_modules', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'DELETE FROM %I.fw_group_has_modules WHERE module_id = %L',
            v_schema, 'kontrak'
        );
    END IF;

    IF to_regclass(format('%I.fw_user_has_actions', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'DELETE FROM %I.fw_user_has_actions WHERE module_id = %L',
            v_schema, 'kontrak'
        );
    END IF;

    IF to_regclass(format('%I.fw_user_has_modules', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'DELETE FROM %I.fw_user_has_modules WHERE module_id = %L',
            v_schema, 'kontrak'
        );
    END IF;

    IF to_regclass(format('%I.fw_actions', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'DELETE FROM %I.fw_actions WHERE module_id = %L',
            v_schema, 'kontrak'
        );
    END IF;

    EXECUTE format(
        'DELETE FROM %I.fw_modules WHERE module_id = %L',
        v_schema, 'kontrak'
    );

    RAISE NOTICE '292: schema % — tautan tahap dipindah % , duplikat dihapus % . Modul kontrak dicabut.', v_schema, v_moved, v_dropped;
END $$;
