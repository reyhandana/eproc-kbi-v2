-- =============================================================================
-- 385 — Hapus paket dari PR → reset status PR (tetap ada) → pengusul = tono
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- TIDAK menghapus baris request / anak (lingkup, item, dokumen, vendor, …).
--
-- Langkah:
--   1) Hapus paket yang bersumber dari Purchase Request (paket_item_source /
--      paket_request) — header paket + anak CASCADE
--   2) Bersihkan workflow PURCHASE_REQUEST_* terkait
--   3) Reset SEMUA request:
--        status → draft; clear approved/reviewed; saldo_reserved = false
--        created_by / updated_by / request_pic / organisasi / unit → tono
--
-- Risiko: menghapus paket pengadaan yang sudah dibentuk dari PR.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/385_reset_request_to_tono.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tono text;
    v_tono_nama text;
    v_uj uuid;
    v_org uuid;
    v_org_kode text;
    v_org_nama text;
    v_jabatan_id uuid;
    v_jabatan_nama text;
    n_paket int := 0;
    n_req int := 0;
    n_wf int := 0;
    n_pr_link int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan.', v_schema;
    END IF;

    SELECT u.user_id, u.nama INTO v_tono, v_tono_nama
      FROM fw_users u
     WHERE lower(u.username) = 'tono' AND COALESCE(u.active, 1) <> 0
     LIMIT 1;
    IF v_tono IS NULL THEN
        RAISE EXCEPTION 'User tono tidak ditemukan / tidak aktif.';
    END IF;

    -- Penempatan login tono (primary) → organisasi_* / jabatan_* / user_jabatan_id
    SELECT uj.user_jabatan_id, uj.organisasi_id, uj.organisasi_kode, uj.organisasi_nama,
           uj.jabatan_id, uj.jabatan_nama
      INTO v_uj, v_org, v_org_kode, v_org_nama, v_jabatan_id, v_jabatan_nama
      FROM user_jabatan uj
     WHERE uj.user_id = v_tono AND uj.active = 1 AND uj.is_primary = 1
     LIMIT 1;
    IF v_org IS NULL THEN
        SELECT organisasi_id, organisasi_kode, organisasi_nama
          INTO v_org, v_org_kode, v_org_nama
          FROM organisasi WHERE active = 1 ORDER BY level_sort NULLS LAST LIMIT 1;
    END IF;
    IF v_org_nama IS NULL AND v_org IS NOT NULL THEN
        SELECT organisasi_nama INTO v_org_nama FROM organisasi WHERE organisasi_id = v_org;
    END IF;
    IF v_jabatan_nama IS NULL AND v_jabatan_id IS NOT NULL THEN
        SELECT jabatan_nama INTO v_jabatan_nama FROM jabatan WHERE jabatan_id = v_jabatan_id;
    END IF;
    v_org_kode := COALESCE(NULLIF(trim(v_org_kode), ''), 'UNIT');
    v_tono_nama := COALESCE(NULLIF(trim(v_tono_nama), ''), 'Tono Wibowo');

    -- ══════════════════════════════════════════════════════════════════════
    -- 1) Paket yang terbentuk dari PR
    -- ══════════════════════════════════════════════════════════════════════
    CREATE TEMP TABLE _paket_from_pr (paket_id uuid PRIMARY KEY) ON COMMIT DROP;

    IF to_regclass(format('%I.paket_item_source', v_schema)) IS NOT NULL THEN
        INSERT INTO _paket_from_pr (paket_id)
        SELECT DISTINCT pi.paket_id
          FROM paket_item_source s
          JOIN paket_item pi ON pi.paket_item_id = s.paket_item_id
         WHERE s.request_lingkup_item_id IS NOT NULL
        ON CONFLICT DO NOTHING;
    END IF;

    IF to_regclass(format('%I.paket_request', v_schema)) IS NOT NULL THEN
        INSERT INTO _paket_from_pr (paket_id)
        SELECT DISTINCT pr.paket_id
          FROM paket_request pr
         WHERE pr.request_id IS NOT NULL
        ON CONFLICT DO NOTHING;
    END IF;

    IF EXISTS (SELECT 1 FROM _paket_from_pr) THEN
        UPDATE paket p
           SET paket_parent_id = NULL
          FROM _paket_from_pr x
         WHERE p.paket_id = x.paket_id
            OR p.paket_parent_id IN (SELECT paket_id FROM _paket_from_pr);

        DELETE FROM paket p
         USING _paket_from_pr x
         WHERE p.paket_id = x.paket_id;
        GET DIAGNOSTICS n_paket = ROW_COUNT;
    END IF;
    RAISE NOTICE '385: hapus paket dari PR = %', n_paket;

    IF to_regclass(format('%I.paket_request', v_schema)) IS NOT NULL THEN
        DELETE FROM paket_request;
        GET DIAGNOSTICS n_pr_link = ROW_COUNT;
        RAISE NOTICE '385: hapus sisa paket_request = %', n_pr_link;
    END IF;

    -- ══════════════════════════════════════════════════════════════════════
    -- 2) Workflow Purchase Request
    -- ══════════════════════════════════════════════════════════════════════
    IF to_regclass(format('%I.workflow_instances', v_schema)) IS NOT NULL THEN
        CREATE TEMP TABLE _wf_req (id uuid PRIMARY KEY) ON COMMIT DROP;
        INSERT INTO _wf_req (id)
        SELECT i.id
          FROM workflow_instances i
         WHERE i.workflow_key::text ILIKE '%PURCHASE_REQUEST%'
            OR i.workflow_key::text ILIKE '%REQUEST_APPROVAL%'
            OR i.entity_id IN (SELECT request_id::text FROM request);

        IF EXISTS (SELECT 1 FROM _wf_req) THEN
            IF to_regclass(format('%I.workflow_tasks', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_tasks t USING _wf_req w WHERE t.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_decisions d USING _wf_req w WHERE d.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_execution_tokens', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_execution_tokens x USING _wf_req w WHERE x.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_nodes', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_nodes n USING _wf_req w WHERE n.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_edges', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_edges e USING _wf_req w WHERE e.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_route_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_route_decisions r USING _wf_req w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_outbox_events o USING _wf_req w WHERE o.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_inbox_receipts', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_inbox_receipts r USING _wf_req w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_audit_logs', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_audit_logs a USING _wf_req w WHERE a.instance_id = w.id;
            END IF;
            DELETE FROM workflow_instances i USING _wf_req w WHERE i.id = w.id;
            GET DIAGNOSTICS n_wf = ROW_COUNT;
        END IF;
        RAISE NOTICE '385: hapus workflow request = %', n_wf;
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = v_schema AND c.relname = 'approval_instance' AND c.relkind = 'r'
    ) THEN
        IF to_regclass(format('%I.approval_tautan_publik', v_schema)) IS NOT NULL THEN
            DELETE FROM approval_tautan_publik tp
             WHERE tp.approval_tugas_id IN (
                SELECT t.approval_tugas_id FROM approval_tugas t
                JOIN approval_instance i ON i.approval_instance_id = t.approval_instance_id
                WHERE i.approval_instance_tipe_dokumen = 'request'
             );
        END IF;
        DELETE FROM approval_tugas t
         USING approval_instance i
         WHERE t.approval_instance_id = i.approval_instance_id
           AND i.approval_instance_tipe_dokumen = 'request';
        DELETE FROM approval_instance WHERE approval_instance_tipe_dokumen = 'request';
    END IF;

    -- ══════════════════════════════════════════════════════════════════════
    -- 3) Reset request (baris tetap) + pengusul tono
    -- ══════════════════════════════════════════════════════════════════════
    UPDATE request SET
        request_status = 'draft',
        approved_by = NULL,
        request_reviewed_by = NULL,
        request_reviewed_at = NULL,
        request_saldo_reserved = false,
        created_by = v_tono,
        updated_by = v_tono,
        request_pic = v_tono_nama,
        user_id = v_tono,
        user_jabatan_id = COALESCE(v_uj, user_jabatan_id),
        jabatan_id = COALESCE(v_jabatan_id, jabatan_id),
        jabatan_nama = COALESCE(NULLIF(trim(v_jabatan_nama), ''), jabatan_nama),
        organisasi_id = v_org,
        organisasi_nama = COALESCE(NULLIF(trim(v_org_nama), ''), organisasi_nama),
        unit_id = v_org_kode,
        updated_at = NOW();
    GET DIAGNOSTICS n_req = ROW_COUNT;

    -- Unit Pemohon (skrip 390); sama unit login tono pada seed reset
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request'
           AND column_name = 'pengusul_organisasi_id'
    ) THEN
        UPDATE request SET
            pengusul_organisasi_id = v_org,
            pengusul_organisasi_nama = COALESCE(NULLIF(trim(v_org_nama), ''), pengusul_organisasi_nama);
    END IF;

    RAISE NOTICE '385: reset request = % → draft, login+pengusul tono (%, %); schema %.',
        n_req, v_tono, v_org_kode, v_schema;
END $$;
