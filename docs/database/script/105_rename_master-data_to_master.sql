-- =============================================================================
-- 105 — Rename module_id: master-data-* → master-*
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 077 (modul split sudah terdaftar)
--
-- UPDATE fw_modules.module_id (+ module PascalCase). FK ON UPDATE CASCADE
-- pada fw_actions / fw_group_has_* / fw_user_has_* ikut berubah.
--
-- Mapping:
--   master-data-metode            → master-metode
--   master-data-tahap             → master-tahap
--   master-data-pemetaan          → master-pemetaan
--   master-data-jenis-pengadaan   → master-jenis-pengadaan
--   master-data-kbli              → master-kbli
--   master-data-profil-evaluasi   → master-profil-evaluasi
--
-- Idempoten: hanya rename bila lama ada dan baru belum ada.
-- Setelah eksekusi: restart API, login ulang.
-- Eksekusi manual user — jangan dijalankan oleh agent kecuali konfirmasi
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

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    FOR r IN
        SELECT *
        FROM (
            VALUES
                ('master-data-metode', 'master-metode', 'MasterMetode'),
                ('master-data-tahap', 'master-tahap', 'MasterTahap'),
                ('master-data-pemetaan', 'master-pemetaan', 'MasterPemetaan'),
                ('master-data-jenis-pengadaan', 'master-jenis-pengadaan', 'MasterJenisPengadaan'),
                ('master-data-kbli', 'master-kbli', 'MasterKbli'),
                ('master-data-profil-evaluasi', 'master-profil-evaluasi', 'MasterProfilEvaluasi')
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
            RAISE NOTICE 'Renamed module_id % → % (% rows)', r.old_id, r.new_id, v_updated;
        ELSE
            RAISE NOTICE 'Skip % (sudah baru atau lama tidak ada)', r.old_id;
        END IF;
    END LOOP;

    RAISE NOTICE '105 rename master-data-* → master-* selesai di schema %.', v_schema;
END $$;
