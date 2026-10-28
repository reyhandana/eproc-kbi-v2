-- =============================================================================
-- 446 — Instansi PT Cyratech Indonesia + akses user `said` (dev/sample)
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (default: eproc)
-- Idempoten: INSERT … ON CONFLICT DO NOTHING / skip bila kode sudah ada
--
-- Eksekusi (setelah konfirmasi):
--   ./script/run-pg-sql.sh docs/database/script/446_seed_instansi_cyratech_user_said.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tenant_id uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_level_id uuid := '0b58d5da-6925-4109-8fd4-422524893d09';
    v_instansi_id uuid := 'a19e0300-0000-4000-8000-000000000002';
    v_user_id text := 'oWkSs9OModB4638dV3RMXGShHRUHLc7yG9GRo0hw';
    v_now timestamptz := now();
BEGIN
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF NOT EXISTS (SELECT 1 FROM instansi WHERE instansi_kode = '2' AND tenant_id = v_tenant_id) THEN
        INSERT INTO instansi (
            instansi_id,
            tenant_id,
            instansi_kode,
            instansi_nama,
            instansi_singkat,
            level_instansi_id,
            created_by,
            updated_by,
            created_at,
            updated_at
        ) VALUES (
            v_instansi_id,
            v_tenant_id,
            '2',
            'PT Cyratech Indonesia',
            'Cyratech',
            v_level_id,
            v_user_id,
            v_user_id,
            v_now,
            v_now
        );
    ELSE
        SELECT instansi_id INTO v_instansi_id
          FROM instansi
         WHERE instansi_kode = '2' AND tenant_id = v_tenant_id
         LIMIT 1;
    END IF;

    INSERT INTO user_instansi (user_id, instansi_id, created_at, updated_at)
    VALUES (v_user_id, v_instansi_id, v_now, v_now)
    ON CONFLICT (user_id, instansi_id) DO NOTHING;
END $$;
