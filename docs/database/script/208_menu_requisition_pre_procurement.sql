-- =============================================================================
-- 208 — Menu: Requisition + Pre Procurement (isi baru)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Perubahan:
--   1) Semua modul di section Pre Procurement (lama) → section REQUISITION
--      (plan-approval, request, request-approval)
--   2) Request Masuk, Summary Kebutuhan, Procurement Request (+ edit/approval)
--      → section PRE PROCUREMENT
--   3) Section Procurement (paket, dll.) naik nomor path 010 → 011 agar urutan:
--        008 Planning → 009 Requisition → 010 Pre Procurement → 011 Procurement
--      Procurement Stage ikut 011 (tetap di bawah Procurement karena urutan nama).
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/208_menu_requisition_pre_procurement.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_req text := '009;Requisition;ti ti-clipboard/';
    v_pre text := '010;Pre Procurement;ti ti-inbox/';
    v_proc text := '011;Procurement;ti ti-building/';
    v_stage text := '011;Procurement Stage;ti ti-route/';
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── 1) Pre Procurement lama → Requisition ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE menu LIKE '009;Pre Procurement%%'
           OR menu = %L
        $sql$,
        v_schema,
        v_req,
        v_req
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '208: % modul → Requisition.', v_n;

    -- ── 2) Procurement (lama 010) → 011, kecuali yang dipindah ke Pre Procurement ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE (menu LIKE '010;Procurement;%%' OR menu = '010;Procurement;ti ti-building/')
          AND module_id NOT IN (
              'request-inbox',
              'request-summary',
              'procurement-request',
              'procurement-request-edit',
              'procurement-request-approval'
          )
        $sql$,
        v_schema,
        v_proc
    );

    -- Procurement Stage 010 → 011
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE menu LIKE '010;Procurement Stage%%'
           OR menu = '010;Procurement Stage;ti ti-route/'
        $sql$,
        v_schema,
        v_stage
    );

    -- ── 3) Request Masuk / Summary / ProcReq → Pre Procurement ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            sort_order = CASE module_id
                WHEN 'request-inbox' THEN 11
                WHEN 'request-summary' THEN 12
                WHEN 'procurement-request' THEN 13
                WHEN 'procurement-request-approval' THEN 135
                WHEN 'procurement-request-edit' THEN 136
                ELSE sort_order
            END,
            updated_at = NOW()
        WHERE module_id IN (
            'request-inbox',
            'request-summary',
            'procurement-request',
            'procurement-request-edit',
            'procurement-request-approval'
        )
        $sql$,
        v_schema,
        v_pre
    );

    RAISE NOTICE '208: Requisition / Pre Procurement / Procurement (011) siap (schema %).', v_schema;
END $$;
