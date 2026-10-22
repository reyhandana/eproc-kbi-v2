-- =============================================================================
-- 213 — Ikon menu modul paket scoped (subset Tabler fw)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- ti-gavel / ti-users-group / ti-user-check tidak ada di tabler-icons-fw.css
-- (ikon menu kosong). Selaras bidding/reverse-auction: pakai ikon yang ada.
--
--   paket-tender            → ti ti-hammer      (lelang terbuka)
--   paket-tender-terbatas   → ti ti-users       (undangan terbatas)
--   paket-penunjukan        → ti ti-certificate (penunjukan langsung)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/213_fix_paket_scoped_module_icons.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules SET icon = v.icon, updated_at = NOW()
        FROM (VALUES
            ('paket-tender', 'ti ti-hammer'),
            ('paket-tender-terbatas', 'ti ti-users'),
            ('paket-penunjukan', 'ti ti-certificate')
        ) AS v(module_id, icon)
        WHERE %I.fw_modules.module_id = v.module_id
        $sql$,
        v_schema, v_schema
    );

    RAISE NOTICE '213: ikon paket-tender / tender-terbatas / penunjukan diperbarui.';
END $$;
