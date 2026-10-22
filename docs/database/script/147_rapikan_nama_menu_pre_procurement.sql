-- =============================================================================
-- 147 — Rapikan nama + urutan menu Pre Procurement (sidebar) dan menu Paket
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Nama dipendekkan agar muat satu baris di sidebar; judul halaman/breadcrumb mengikuti fw_modules.name.
-- Urutan dikelompokkan per dokumen: RUP → Approval RUP → PR → Approval PR → ProcReq → Approval ProcReq.
-- Idempoten (UPDATE berdasarkan module_id). Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/147_rapikan_nama_menu_pre_procurement.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    EXECUTE format($q$
        UPDATE %1$I.fw_modules m SET name = v.nama, sort_order = v.urut, updated_at = NOW()
        FROM (VALUES
            ('plan',                         'RUP',                    12),
            ('plan-approval',                'Approval RUP',          129),
            ('request',                      'Purchase Request',      130),
            ('request-approval',             'Approval PR',           131),
            ('procurement-request',          'Procurement Request',   134),
            ('procurement-request-approval', 'Approval Proc. Request',135),
            ('paket',                        'Semua Pengadaan',        14)
        ) AS v(module_id, nama, urut)
        WHERE m.module_id = v.module_id
    $q$, v_schema);
    RAISE NOTICE '147: nama + urutan menu Pre Procurement dirapikan (schema %).', v_schema;
END $$;
