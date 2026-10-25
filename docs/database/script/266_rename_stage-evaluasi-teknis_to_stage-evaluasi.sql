-- =============================================================================
-- 266 — Rename tahap/modul Evaluasi Teknis → Evaluasi (stage-evaluasi)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 176/242 (modul stage-evaluasi-teknis), md_tahap.evaluasi_teknis
--
-- Perubahan:
--   1) fw_modules: stage-evaluasi-teknis → stage-evaluasi (module StageEvaluasi, name Evaluasi)
--   2) fw_actions / fw_group_has_actions: evaluasi_teknis_* → evaluasi_*
--   3) md_tahap: tahap_kode evaluasi_teknis → evaluasi; tahap_nama → Evaluasi
--   4) Jejak notifikasi / log / first_load_module + md_tahap_module
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/266_rename_stage-evaluasi-teknis_to_stage-evaluasi.sql
-- Setelah sukses: restart API, login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
    v_old uuid;
    v_exist uuid;
    r record;
    v_new text;
    v_cnt int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── 1) Jejak modul lama → stage-evaluasi ──
    IF to_regclass(format('%I.fw_notifikasi', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_notifikasi SET module_id = 'stage-evaluasi'
                  WHERE module_id IN ('stage-evaluasi-teknis', 'evaluasi-teknis') $sql$,
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.fw_log_activity', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_log_activity SET module = 'stage-evaluasi'
                  WHERE module IN ('stage-evaluasi-teknis', 'evaluasi-teknis') $sql$,
            v_schema
        );
    END IF;
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET meta = jsonb_set(COALESCE(meta, '{}'::jsonb), '{first_load_module}', '"stage-evaluasi"'),
            updated_at = NOW()
        WHERE meta->>'first_load_module' IN ('stage-evaluasi-teknis', 'evaluasi-teknis')
        $sql$,
        v_schema
    );

    -- ── 2) Rename module_id ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET module_id = 'stage-evaluasi',
            module = 'StageEvaluasi',
            name = 'Evaluasi',
            updated_at = NOW()
        WHERE module_id IN ('stage-evaluasi-teknis', 'evaluasi-teknis')
          AND NOT EXISTS (SELECT 1 FROM %I.fw_modules m2 WHERE m2.module_id = 'stage-evaluasi')
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '266: modul → stage-evaluasi: % baris.', v_n;

    EXECUTE format(
        $sql$ UPDATE %I.fw_modules
              SET name = 'Evaluasi', module = 'StageEvaluasi', updated_at = NOW()
              WHERE module_id = 'stage-evaluasi'
                AND (name IS DISTINCT FROM 'Evaluasi' OR module IS DISTINCT FROM 'StageEvaluasi') $sql$,
        v_schema
    );

    -- ── 3) Rename action_id evaluasi_teknis_* → evaluasi_*
    --     fw_group_has_actions ikut via ON UPDATE CASCADE pada (module_id, action_id).
    FOR r IN
        EXECUTE format(
            $sql$ SELECT action_id FROM %I.fw_actions
                  WHERE module_id = 'stage-evaluasi'
                    AND action_id LIKE 'evaluasi_teknis_%%' $sql$,
            v_schema
        )
    LOOP
        v_new := regexp_replace(r.action_id, '^evaluasi_teknis_', 'evaluasi_');
        EXECUTE format(
            $sql$
            UPDATE %I.fw_actions
            SET action_id = %L, option = 'evaluasi', updated_at = NOW()
            WHERE module_id = 'stage-evaluasi' AND action_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_actions a2
                  WHERE a2.module_id = 'stage-evaluasi' AND a2.action_id = %L
              )
            $sql$,
            v_schema, v_new, r.action_id, v_schema, v_new
        );
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_cnt := v_cnt + v_n;
        -- Jika target sudah ada: buang baris lama (RBAC lama ikut CASCADE DELETE)
        IF v_n = 0 THEN
            EXECUTE format(
                $sql$ DELETE FROM %I.fw_actions
                      WHERE module_id = 'stage-evaluasi' AND action_id = %L $sql$,
                v_schema, r.action_id
            );
        END IF;
    END LOOP;
    RAISE NOTICE '266: action evaluasi_teknis_* → evaluasi_*: % baris.', v_cnt;

    EXECUTE format(
        $sql$ UPDATE %I.fw_actions SET description = 'Buka Evaluasi', updated_at = NOW()
              WHERE module_id = 'stage-evaluasi' AND action_id = 'data_list'
                AND description IS DISTINCT FROM 'Buka Evaluasi' $sql$,
        v_schema
    );

    -- ── 4) Tahap katalog: kode + nama ──
    EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'evaluasi_teknis' $sql$, v_schema)
        INTO v_old;
    EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'evaluasi' $sql$, v_schema)
        INTO v_exist;

    IF v_old IS NOT NULL AND v_exist IS NOT NULL AND v_exist IS DISTINCT FROM v_old THEN
        IF to_regclass(format('%I.paket_tahap', v_schema)) IS NOT NULL THEN
            EXECUTE format(
                $sql$ UPDATE %I.paket_tahap SET tahap_id = %L WHERE tahap_id = %L $sql$,
                v_schema, v_exist, v_old
            );
        END IF;
        IF to_regclass(format('%I.md_metode_tahap', v_schema)) IS NOT NULL THEN
            EXECUTE format(
                $sql$ DELETE FROM %I.md_metode_tahap a
                      USING %I.md_metode_tahap b
                      WHERE a.tahap_id = %L AND b.tahap_id = %L AND a.metode_id = b.metode_id $sql$,
                v_schema, v_schema, v_old, v_exist
            );
            EXECUTE format(
                $sql$ UPDATE %I.md_metode_tahap SET tahap_id = %L WHERE tahap_id = %L $sql$,
                v_schema, v_exist, v_old
            );
        END IF;
        IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
            EXECUTE format($sql$ DELETE FROM %I.md_tahap_module WHERE tahap_id = %L $sql$, v_schema, v_old);
        END IF;
        EXECUTE format($sql$ DELETE FROM %I.md_tahap WHERE tahap_id = %L $sql$, v_schema, v_old);
    ELSIF v_old IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.md_tahap
                  SET tahap_kode = 'evaluasi', tahap_nama = 'Evaluasi'
                  WHERE tahap_id = %L $sql$,
            v_schema, v_old
        );
    END IF;

    EXECUTE format(
        $sql$ UPDATE %I.md_tahap SET tahap_nama = 'Evaluasi'
              WHERE tahap_kode = 'evaluasi' AND tahap_nama IS DISTINCT FROM 'Evaluasi' $sql$,
        v_schema
    );

    -- ── 5) Tautkan md_tahap_module ke stage-evaluasi ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'evaluasi' $sql$, v_schema)
            INTO v_exist;
        IF v_exist IS NOT NULL THEN
            EXECUTE format(
                $sql$ UPDATE %I.md_tahap_module SET module_id = 'stage-evaluasi'
                      WHERE tahap_id = %L AND module_id IN ('stage-evaluasi-teknis', 'evaluasi-teknis') $sql$,
                v_schema, v_exist
            );
            EXECUTE format(
                $sql$
                INSERT INTO %I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
                SELECT %L, 'stage-evaluasi', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'stage-evaluasi')
                  AND NOT EXISTS (
                      SELECT 1 FROM %I.md_tahap_module x
                      WHERE x.tahap_id = %L AND x.module_id = 'stage-evaluasi'
                  )
                $sql$,
                v_schema, v_exist, v_schema, v_schema, v_exist
            );
        END IF;
    END IF;

    RAISE NOTICE '266: Evaluasi (stage-evaluasi) siap (schema %).', v_schema;
END $$;
