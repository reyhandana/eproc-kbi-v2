-- DB_PG_SCHEMA=eproc (sesuaikan apps/api/.env)
-- pi pi-gavel tidak ada di PrimeIcons → ikon menu kosong. Selaras bidding (skrip 113): ti ti-hammer.

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET icon = 'ti ti-hammer', updated_at = NOW()
        WHERE module_id = 'reverse-auction'
          AND icon IN ('pi pi-gavel', 'pi-gavel', 'ti ti-gavel')
        $sql$,
        v_schema
    );
END $$;
