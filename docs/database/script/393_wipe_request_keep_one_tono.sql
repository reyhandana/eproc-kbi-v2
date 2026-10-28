-- =============================================================================
-- 393 — Bersihkan data Purchase Request: sisakan 1 PR milik user tono
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (contoh: eproc)
--
-- PR yang dipertahankan: milik tono (user_id), paling baru menurut updated_at
-- lalu created_at (satu baris).
--
-- Hapus PR lain (+ anak), paket dari PR yang dihapus, workflow & approval terkait,
-- tautan paket_request / proc_req_item_source. PR tersisa di-reset ke draft +
-- konteks pengusul tono (selaras 385).
--
-- Risiko: menghapus permanen PR, paket pengadaan dari PR, riwayat workflow/approval.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/393_wipe_request_keep_one_tono.sql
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
    v_keep uuid;
    n_paket int := 0;
    n_del int := 0;
    n_wf int := 0;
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

    CREATE TEMP TABLE _req_drop (request_id uuid PRIMARY KEY) ON COMMIT DROP;
    CREATE TEMP TABLE _req_keep (request_id uuid PRIMARY KEY) ON COMMIT DROP;

    SELECT r.request_id INTO v_keep
      FROM request r
     WHERE r.user_id = v_tono OR r.created_by = v_tono
     ORDER BY r.updated_at DESC NULLS LAST, r.created_at DESC NULLS LAST, r.request_id
     LIMIT 1;

    IF v_keep IS NULL THEN
        SELECT r.request_id INTO v_keep
          FROM request r
         ORDER BY r.updated_at DESC NULLS LAST, r.created_at DESC NULLS LAST, r.request_id
         LIMIT 1;
    END IF;

    IF v_keep IS NULL THEN
        RAISE NOTICE '393: tidak ada baris request — tidak ada yang dihapus.';
        RETURN;
    END IF;

    INSERT INTO _req_keep (request_id) VALUES (v_keep);
    INSERT INTO _req_drop (request_id)
    SELECT r.request_id FROM request r
     WHERE r.request_id <> v_keep;

    RAISE NOTICE '393: pertahankan request_id %; hapus % baris lain.',
        v_keep, (SELECT count(*) FROM _req_drop);

    -- Paket yang bersumber dari PR yang akan dihapus
    CREATE TEMP TABLE _paket_drop (paket_id uuid PRIMARY KEY) ON COMMIT DROP;

    IF to_regclass(format('%I.paket_item_source', v_schema)) IS NOT NULL THEN
        INSERT INTO _paket_drop (paket_id)
        SELECT DISTINCT pi.paket_id
          FROM paket_item_source s
          JOIN paket_item pi ON pi.paket_item_id = s.paket_item_id
          JOIN request_lingkup_item li ON li.request_lingkup_item_id = s.request_lingkup_item_id
          JOIN request_lingkup l ON l.request_lingkup_id = li.request_lingkup_id
         WHERE l.request_id IN (SELECT request_id FROM _req_drop)
        ON CONFLICT DO NOTHING;
    END IF;

    IF to_regclass(format('%I.paket_request', v_schema)) IS NOT NULL THEN
        INSERT INTO _paket_drop (paket_id)
        SELECT DISTINCT pr.paket_id
          FROM paket_request pr
         WHERE pr.request_id IN (SELECT request_id FROM _req_drop)
        ON CONFLICT DO NOTHING;
    END IF;

    IF EXISTS (SELECT 1 FROM _paket_drop) THEN
        UPDATE paket p
           SET paket_parent_id = NULL
          FROM _paket_drop x
         WHERE p.paket_id = x.paket_id
            OR p.paket_parent_id IN (SELECT paket_id FROM _paket_drop);

        DELETE FROM paket p USING _paket_drop x WHERE p.paket_id = x.paket_id;
        GET DIAGNOSTICS n_paket = ROW_COUNT;
    END IF;
    RAISE NOTICE '393: hapus paket dari PR yang di-drop = %', n_paket;

    IF to_regclass(format('%I.paket_request', v_schema)) IS NOT NULL THEN
        DELETE FROM paket_request WHERE request_id IN (SELECT request_id FROM _req_drop);
    END IF;

    IF to_regclass(format('%I.proc_req_item_source', v_schema)) IS NOT NULL THEN
        DELETE FROM proc_req_item_source
         WHERE request_lingkup_item_id IN (
            SELECT li.request_lingkup_item_id
              FROM request_lingkup_item li
              JOIN request_lingkup l ON l.request_lingkup_id = li.request_lingkup_id
             WHERE l.request_id IN (SELECT request_id FROM _req_drop)
         );
    END IF;

    -- Workflow (instance entity = request yang dihapus)
    IF to_regclass(format('%I.workflow_instances', v_schema)) IS NOT NULL THEN
        CREATE TEMP TABLE _wf_drop (id uuid PRIMARY KEY) ON COMMIT DROP;
        INSERT INTO _wf_drop (id)
        SELECT i.id
          FROM workflow_instances i
         WHERE i.entity_id IN (SELECT request_id::text FROM _req_drop)
            OR (
                (i.workflow_key::text ILIKE '%PURCHASE_REQUEST%'
                 OR i.workflow_key::text ILIKE '%REQUEST_APPROVAL%')
                AND i.entity_id IN (SELECT request_id::text FROM request WHERE request_id IN (SELECT request_id FROM _req_drop))
            );

        IF EXISTS (SELECT 1 FROM _wf_drop) THEN
            IF to_regclass(format('%I.workflow_tasks', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_tasks t USING _wf_drop w WHERE t.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_execution_tokens', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_execution_tokens x USING _wf_drop w WHERE x.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_nodes', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_nodes n USING _wf_drop w WHERE n.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_edges', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_edges e USING _wf_drop w WHERE e.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_route_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_route_decisions r USING _wf_drop w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_inbox_receipts', v_schema)) IS NOT NULL
               AND to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_inbox_receipts r
                 WHERE r.event_id IN (
                    SELECT o.id FROM workflow_outbox_events o
                    JOIN _wf_drop w ON o.aggregate_id = w.id
                 );
            END IF;
            IF to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_outbox_events o USING _wf_drop w WHERE o.aggregate_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_audit_logs', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_audit_logs a USING _wf_drop w WHERE a.instance_id = w.id;
            END IF;
            DELETE FROM workflow_instances i USING _wf_drop w WHERE i.id = w.id;
            GET DIAGNOSTICS n_wf = ROW_COUNT;
        END IF;
        RAISE NOTICE '393: hapus workflow PR di-drop = %', n_wf;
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
                  AND i.approval_instance_dokumen_id IN (SELECT request_id FROM _req_drop)
             );
        END IF;
        DELETE FROM approval_tugas t
         USING approval_instance i
         WHERE t.approval_instance_id = i.approval_instance_id
           AND i.approval_instance_tipe_dokumen = 'request'
           AND i.approval_instance_dokumen_id IN (SELECT request_id FROM _req_drop);
        DELETE FROM approval_instance i
         WHERE i.approval_instance_tipe_dokumen = 'request'
           AND i.approval_instance_dokumen_id IN (SELECT request_id FROM _req_drop);
    END IF;

    DELETE FROM request_vendor WHERE request_id IN (SELECT request_id FROM _req_drop);
    DELETE FROM request_tim WHERE request_id IN (SELECT request_id FROM _req_drop);
    DELETE FROM request_dokumen WHERE request_id IN (SELECT request_id FROM _req_drop);
    DELETE FROM request_detail WHERE request_id IN (SELECT request_id FROM _req_drop);
    DELETE FROM request_lingkup_item
     WHERE request_lingkup_id IN (
        SELECT request_lingkup_id FROM request_lingkup
         WHERE request_id IN (SELECT request_id FROM _req_drop)
     );
    DELETE FROM request_lingkup WHERE request_id IN (SELECT request_id FROM _req_drop);
    DELETE FROM request WHERE request_id IN (SELECT request_id FROM _req_drop);
    GET DIAGNOSTICS n_del = ROW_COUNT;
    RAISE NOTICE '393: hapus request = %', n_del;

    -- Reset PR tersisa (draft + konteks tono)
    UPDATE request SET
        request_status = 'draft',
        approved_by = NULL,
        request_reviewed_by = NULL,
        request_reviewed_at = NULL,
        request_saldo_reserved = false,
        workflow_instance_id = NULL,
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
        updated_at = NOW()
     WHERE request_id = v_keep;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request'
           AND column_name = 'pengusul_organisasi_id'
    ) THEN
        UPDATE request SET
            pengusul_organisasi_id = v_org,
            pengusul_organisasi_nama = COALESCE(NULLIF(trim(v_org_nama), ''), pengusul_organisasi_nama)
         WHERE request_id = v_keep;
    END IF;

    -- Workflow instance PR tersisa (mulai bersih)
    IF to_regclass(format('%I.workflow_instances', v_schema)) IS NOT NULL THEN
        CREATE TEMP TABLE _wf_keep_drop (id uuid PRIMARY KEY) ON COMMIT DROP;
        INSERT INTO _wf_keep_drop (id)
        SELECT i.id FROM workflow_instances i WHERE i.entity_id = v_keep::text;

        IF EXISTS (SELECT 1 FROM _wf_keep_drop) THEN
            IF to_regclass(format('%I.workflow_tasks', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_tasks t USING _wf_keep_drop w WHERE t.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_execution_tokens', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_execution_tokens x USING _wf_keep_drop w WHERE x.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_nodes', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_nodes n USING _wf_keep_drop w WHERE n.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_edges', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_edges e USING _wf_keep_drop w WHERE e.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_route_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_route_decisions r USING _wf_keep_drop w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_inbox_receipts', v_schema)) IS NOT NULL
               AND to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_inbox_receipts r
                 WHERE r.event_id IN (
                    SELECT o.id FROM workflow_outbox_events o
                    JOIN _wf_keep_drop w ON o.aggregate_id = w.id
                 );
            END IF;
            IF to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_outbox_events o USING _wf_keep_drop w WHERE o.aggregate_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_audit_logs', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_audit_logs a USING _wf_keep_drop w WHERE a.instance_id = w.id;
            END IF;
            DELETE FROM workflow_instances i USING _wf_keep_drop w WHERE i.id = w.id;
        END IF;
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
                  AND i.approval_instance_dokumen_id = v_keep
             );
        END IF;
        DELETE FROM approval_tugas t
         USING approval_instance i
         WHERE t.approval_instance_id = i.approval_instance_id
           AND i.approval_instance_tipe_dokumen = 'request'
           AND i.approval_instance_dokumen_id = v_keep;
        DELETE FROM approval_instance
         WHERE approval_instance_tipe_dokumen = 'request'
           AND approval_instance_dokumen_id = v_keep;
    END IF;

    RAISE NOTICE '393: selesai — 1 PR tersisa (request_id %), pengusul tono, status draft; schema %.',
        v_keep, v_schema;
END $$;
