-- =============================================================================
-- 242 — Rename module_id Procurement Stage → stage-*
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
-- UPDATE fw_modules.module_id + module PascalCase.
-- FK ON UPDATE CASCADE: fw_actions, fw_group_has_*, fw_user_has_*, md_tahap_module.
-- name / menu tidak diubah. action_id tidak diubah.
-- Setelah eksekusi: restart API, login ulang.
--   ./script/run-pg-sql.sh docs/database/script/242_rename_procurement_stage_module_ids.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    r record;
    v_updated int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    FOR r IN
        SELECT * FROM (
            VALUES
                ('aanwijzing', 'stage-aanwijzing', 'StageAanwijzing'),
                ('beauty-contest', 'stage-beauty-contest', 'StageBeautyContest'),
                ('pemasukan-penawaran', 'stage-pemasukan-penawaran', 'StagePemasukanPenawaran'),
                ('prakualifikasi', 'stage-prakualifikasi', 'StagePrakualifikasi'),
                ('pascakualifikasi', 'stage-pascakualifikasi', 'StagePascakualifikasi'),
                ('evaluasi-teknis', 'stage-evaluasi-teknis', 'StageEvaluasiTeknis'),
                ('negosiasi', 'stage-negosiasi', 'StageNegosiasi'),
                ('masa-sanggah', 'stage-masa-sanggah', 'StageMasaSanggah'),
                ('reverse-auction', 'stage-reverse-auction', 'StageReverseAuction'),
                ('bidding', 'stage-bidding', 'StageBidding')
        ) AS t(old_id, new_id, new_module)
    LOOP
        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET module_id = %L,
                module = %L,
                updated_at = NOW()
            WHERE module_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_modules m2 WHERE m2.module_id = %L
              )
            $sql$,
            v_schema, r.new_id, r.new_module, r.old_id, v_schema, r.new_id
        );
        GET DIAGNOSTICS v_updated = ROW_COUNT;
        IF v_updated > 0 THEN
            RAISE NOTICE 'Renamed % → %', r.old_id, r.new_id;
        ELSE
            RAISE NOTICE 'Skip % (sudah baru atau lama tidak ada)', r.old_id;
        END IF;
    END LOOP;

    RAISE NOTICE '242 rename Procurement Stage module_id selesai (schema %).', v_schema;
END $$;
