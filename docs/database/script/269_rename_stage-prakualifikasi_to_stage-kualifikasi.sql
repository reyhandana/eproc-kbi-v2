-- =============================================================================
-- 269 — Modul kualifikasi tunggal: stage-prakualifikasi → stage-kualifikasi
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 242 (modul pra/pasca), 268 (katalog tahap_kode = kualifikasi)
--
-- Perubahan:
--   1) Hapus modul stage-pascakualifikasi (digabung) — lepas md_tahap_module dulu
--   2) Rename stage-prakualifikasi → stage-kualifikasi (StageKualifikasi, name Kualifikasi)
--   3) fw_actions: prakualifikasi_* → kualifikasi_* (option = kualifikasi)
--   4) Jejak notifikasi / log / first_load_module
--   5) md_tahap_module: tahap kualifikasi → stage-kualifikasi
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/269_rename_stage-prakualifikasi_to_stage-kualifikasi.sql
-- Setelah sukses: restart API, login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
    v_cnt int := 0;
    r record;
    v_new text;
    v_tahap uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── 1) Hapus stage-pascakualifikasi (satu modul kualifikasi) ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ DELETE FROM %I.md_tahap_module WHERE module_id IN ('stage-pascakualifikasi', 'pascakualifikasi') $sql$,
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.fw_notifikasi', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_notifikasi SET module_id = 'stage-kualifikasi'
                  WHERE module_id IN ('stage-pascakualifikasi', 'pascakualifikasi') $sql$,
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.fw_log_activity', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_log_activity SET module = 'stage-kualifikasi'
                  WHERE module IN ('stage-pascakualifikasi', 'pascakualifikasi') $sql$,
            v_schema
        );
    END IF;
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET meta = jsonb_set(COALESCE(meta, '{}'::jsonb), '{first_load_module}', '"stage-kualifikasi"'),
            updated_at = NOW()
        WHERE meta->>'first_load_module' IN ('stage-pascakualifikasi', 'pascakualifikasi')
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ DELETE FROM %I.fw_modules WHERE module_id IN ('stage-pascakualifikasi', 'pascakualifikasi') $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '269: hapus modul pascakualifikasi: % baris.', v_n;

    -- ── 2) Jejak modul pra → stage-kualifikasi ──
    IF to_regclass(format('%I.fw_notifikasi', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_notifikasi SET module_id = 'stage-kualifikasi'
                  WHERE module_id IN ('stage-prakualifikasi', 'prakualifikasi') $sql$,
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.fw_log_activity', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_log_activity SET module = 'stage-kualifikasi'
                  WHERE module IN ('stage-prakualifikasi', 'prakualifikasi') $sql$,
            v_schema
        );
    END IF;
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET meta = jsonb_set(COALESCE(meta, '{}'::jsonb), '{first_load_module}', '"stage-kualifikasi"'),
            updated_at = NOW()
        WHERE meta->>'first_load_module' IN ('stage-prakualifikasi', 'prakualifikasi')
        $sql$,
        v_schema
    );

    -- ── 3) Rename module_id ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET module_id = 'stage-kualifikasi',
            module = 'StageKualifikasi',
            name = 'Kualifikasi',
            updated_at = NOW()
        WHERE module_id IN ('stage-prakualifikasi', 'prakualifikasi')
          AND NOT EXISTS (SELECT 1 FROM %I.fw_modules m2 WHERE m2.module_id = 'stage-kualifikasi')
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '269: modul → stage-kualifikasi: % baris.', v_n;

    EXECUTE format(
        $sql$ UPDATE %I.fw_modules
              SET name = 'Kualifikasi', module = 'StageKualifikasi', updated_at = NOW()
              WHERE module_id = 'stage-kualifikasi'
                AND (name IS DISTINCT FROM 'Kualifikasi' OR module IS DISTINCT FROM 'StageKualifikasi') $sql$,
        v_schema
    );

    -- Bila stage-kualifikasi sudah ada dan pra masih tersisa: pindahkan RBAC lalu hapus pra
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.md_tahap_module SET module_id = 'stage-kualifikasi'
                  WHERE module_id IN ('stage-prakualifikasi', 'prakualifikasi') $sql$,
            v_schema
        );
    END IF;
    EXECUTE format(
        $sql$ DELETE FROM %I.fw_modules
              WHERE module_id IN ('stage-prakualifikasi', 'prakualifikasi')
                AND EXISTS (SELECT 1 FROM %I.fw_modules m WHERE m.module_id = 'stage-kualifikasi') $sql$,
        v_schema, v_schema
    );

    -- ── 4) Rename action_id prakualifikasi_* → kualifikasi_*
    FOR r IN
        EXECUTE format(
            $sql$ SELECT action_id FROM %I.fw_actions
                  WHERE module_id = 'stage-kualifikasi'
                    AND action_id LIKE 'prakualifikasi_%%' $sql$,
            v_schema
        )
    LOOP
        v_new := regexp_replace(r.action_id, '^prakualifikasi_', 'kualifikasi_');
        EXECUTE format(
            $sql$
            UPDATE %I.fw_actions
            SET action_id = %L, option = 'kualifikasi', updated_at = NOW()
            WHERE module_id = 'stage-kualifikasi' AND action_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_actions a2
                  WHERE a2.module_id = 'stage-kualifikasi' AND a2.action_id = %L
              )
            $sql$,
            v_schema, v_new, r.action_id, v_schema, v_new
        );
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_cnt := v_cnt + v_n;
        IF v_n = 0 THEN
            EXECUTE format(
                $sql$ DELETE FROM %I.fw_actions
                      WHERE module_id = 'stage-kualifikasi' AND action_id = %L $sql$,
                v_schema, r.action_id
            );
        END IF;
    END LOOP;
    RAISE NOTICE '269: action prakualifikasi_* → kualifikasi_*: % baris.', v_cnt;

    EXECUTE format(
        $sql$ UPDATE %I.fw_actions SET description = 'Buka Kualifikasi', updated_at = NOW()
              WHERE module_id = 'stage-kualifikasi' AND action_id = 'data_list'
                AND description IS DISTINCT FROM 'Buka Kualifikasi' $sql$,
        v_schema
    );

    -- ── 5) Tautkan md_tahap_module ke stage-kualifikasi ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'kualifikasi' $sql$, v_schema)
            INTO v_tahap;
        IF v_tahap IS NOT NULL THEN
            EXECUTE format(
                $sql$ UPDATE %I.md_tahap_module SET module_id = 'stage-kualifikasi'
                      WHERE tahap_id = %L
                        AND module_id IN ('stage-prakualifikasi', 'prakualifikasi', 'stage-pascakualifikasi', 'pascakualifikasi') $sql$,
                v_schema, v_tahap
            );
            EXECUTE format(
                $sql$
                INSERT INTO %I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
                SELECT %L, 'stage-kualifikasi', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'stage-kualifikasi')
                  AND NOT EXISTS (
                      SELECT 1 FROM %I.md_tahap_module x
                      WHERE x.tahap_id = %L AND x.module_id = 'stage-kualifikasi'
                  )
                $sql$,
                v_schema, v_tahap, v_schema, v_schema, v_tahap
            );
        END IF;
    END IF;

    RAISE NOTICE '269: Kualifikasi (stage-kualifikasi) siap (schema %).', v_schema;
END $$;
