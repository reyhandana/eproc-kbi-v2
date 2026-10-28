-- =============================================================================
-- 374 — Drop legacy approval_matrix/level, md_alur*, approval_instance/tugas fisik;
--       ganti approval_instance/tugas dengan VIEW ke workflow_*.
-- Gate: nol instance approval fisik aktif (jika tabel masih ada).
--   ./script/run-pg-sql.sh docs/database/script/374_drop_legacy_approval_alur.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_n int := 0;
BEGIN
    IF to_regclass(format('%I.workflow_instances', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Jalankan 371–373 dulu.';
    END IF;

    IF to_regclass(format('%I.approval_instance', v_schema)) IS NOT NULL
       AND EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = v_schema AND table_name = 'approval_instance' AND table_type = 'BASE TABLE'
       )
    THEN
        EXECUTE format(
            $sql$ SELECT count(*) FROM %I.approval_instance
                  WHERE approval_instance_status NOT IN ('disetujui', 'ditolak', 'dikembalikan', 'dibatalkan') $sql$,
            v_schema
        ) INTO v_n;
        IF v_n > 0 THEN
            RAISE EXCEPTION 'Masih ada % approval_instance aktif. Selesaikan/batalkan dulu.', v_n;
        END IF;
    END IF;

    -- View dulu (bila cutover sebelumnya sudah mengganti tabel jadi view).
    EXECUTE format('DROP VIEW IF EXISTS %I.approval_tugas CASCADE', v_schema);
    EXECUTE format('DROP VIEW IF EXISTS %I.approval_instance CASCADE', v_schema);

    EXECUTE format('DROP TABLE IF EXISTS %I.approval_level CASCADE', v_schema);
    EXECUTE format('DROP TABLE IF EXISTS %I.approval_matrix CASCADE', v_schema);
    EXECUTE format('DROP TABLE IF EXISTS %I.approval_tautan_publik CASCADE', v_schema);
    EXECUTE format('DROP TABLE IF EXISTS %I.approval_delegasi CASCADE', v_schema);
    EXECUTE format('DROP TABLE IF EXISTS %I.approval_tugas CASCADE', v_schema);
    EXECUTE format('DROP TABLE IF EXISTS %I.approval_instance CASCADE', v_schema);
    -- Editor native memakai workflow_*; md_alur* tidak lagi ditulis UI.
    EXECUTE format('DROP TABLE IF EXISTS %I.md_alur_jenis_dokumen CASCADE', v_schema);
    EXECUTE format('DROP TABLE IF EXISTS %I.md_alur_level CASCADE', v_schema);
    EXECUTE format('DROP TABLE IF EXISTS %I.md_alur CASCADE', v_schema);

    EXECUTE format($sql$
        CREATE VIEW %I.approval_instance AS
        SELECT
            i.id AS approval_instance_id,
            i.tenant_id,
            CASE i.workflow_key
                WHEN 'PURCHASE_REQUEST_APPROVAL' THEN 'request'
                WHEN 'PLAN_ITEM_APPROVAL' THEN 'plan'
                WHEN 'PROCUREMENT_REQUEST_APPROVAL' THEN 'procurement_request'
                WHEN 'VENDOR_ONBOARDING_VERIFICATION' THEN 'vendor_onboarding'
                ELSE lower(replace(i.workflow_key, '_APPROVAL', ''))
            END AS approval_instance_tipe_dokumen,
            i.entity_id AS approval_instance_dokumen_id,
            i.context_snapshot_json AS approval_instance_snapshot,
            CASE
                WHEN i.status = 'COMPLETED' AND coalesce(i.outcome, 'APPROVED') IN ('APPROVED', 'VERIFIED') THEN 'disetujui'
                WHEN i.status = 'REJECTED' OR i.outcome = 'REJECTED' THEN 'ditolak'
                WHEN i.status = 'WAITING_REVISION' THEN 'dikembalikan'
                WHEN i.status = 'CANCELLED' THEN 'dibatalkan'
                ELSE 'menunggu'
            END AS approval_instance_status,
            i.started_by AS created_by,
            i.started_by AS updated_by,
            NULL::varchar AS approved_by,
            i.started_at AS created_at,
            i.updated_at
        FROM %I.workflow_instances i
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE VIEW %I.approval_tugas AS
        SELECT
            t.id AS approval_tugas_id,
            t.tenant_id,
            t.instance_id AS approval_instance_id,
            t.urutan AS approval_tugas_urutan,
            t.assigned_user_id AS approval_tugas_user_id,
            CASE t.status
                WHEN 'OPEN' THEN 'menunggu'
                WHEN 'CLAIMED' THEN 'menunggu'
                WHEN 'PENDING' THEN 'tertunda'
                WHEN 'COMPLETED' THEN 'disetujui'
                WHEN 'SKIPPED' THEN 'dilewati'
                WHEN 'PAUSED' THEN 'paused'
                WHEN 'CANCELLED' THEN 'dibatalkan'
                ELSE lower(t.status)
            END AS approval_tugas_status,
            t.comment AS approval_tugas_catatan,
            'in_app'::varchar AS approval_tugas_kanal,
            t.assigned_user_id AS created_by,
            t.assigned_user_id AS updated_by,
            NULL::varchar AS approved_by,
            t.created_at,
            t.updated_at
        FROM %I.workflow_tasks t
    $sql$, v_schema, v_schema);

    RAISE NOTICE '374: legacy matrix/md_alur/approval fisik di-drop; view approval_* → workflow_*.';
END $$;
