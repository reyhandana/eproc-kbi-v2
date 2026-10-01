-- =============================================================================
-- 139 — Registrasi modul Procurement Request: procurement-request (daftar+detail),
--        procurement-request-edit (form tab penuh), procurement-request-approval (inbox)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 138 (tabel proc_req*), modul request-approval (134) sebagai acuan menu
-- Menu     : '011;Pre Procurement' (mengikuti request-approval), sort 134 / 135 / 136
-- Grup     : developer + tim-pengadaan (kelola); approver + executive (baca daftar/detail);
--            inbox: developer, approver, admin-sistem, direksi (hanya bila grup ada)
--
-- Idempoten: INSERT ... ON CONFLICT
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/139_insert_procurement-request_modules.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
    v_mod text;
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.proc_req', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.proc_req belum ada (jalankan 138).', v_schema;
    END IF;

    -- Menu mengikuti modul request-approval (fallback grup Pre Procurement).
    EXECUTE format($sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'request-approval' $sql$, v_schema) INTO v_menu;
    v_menu := COALESCE(v_menu, '011;Pre Procurement;ti ti-clipboard/');

    -- ── fw_modules ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        VALUES
            ('procurement-request', 'ProcurementRequest', 'Procurement Request',
             'Bentuk dan kelola permintaan pengadaan dari RUP atau Purchase Request yang disetujui.',
             %L, 'ti ti-clipboard-list', 1, 1, 'tabpanel', 134, md5(random()::text || clock_timestamp()::text), NOW(), NOW()),
            ('procurement-request-approval', 'ProcurementRequestApproval', 'Persetujuan Procurement Request',
             'Tinjau dan putuskan Procurement Request yang menunggu persetujuan Anda.',
             %L, 'ti ti-checklist', 1, 1, 'tabpanel', 135, md5(random()::text || clock_timestamp()::text), NOW(), NOW()),
            ('procurement-request-edit', 'ProcurementRequestEdit', 'Tambah / Ubah Procurement Request',
             'Form Procurement Request bertab — dibuka sebagai tab dari daftar Procurement Request.',
             %L, 'ti ti-pencil', 1, 0, 'panel', 136, md5(random()::text || clock_timestamp()::text), NOW(), NOW())
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_menu, v_menu, v_menu);

    -- ── fw_actions ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-request', 'data_list', 'data', 'list', 'Buka modul', 0, NOW(), NOW()),
            ('procurement-request', 'proc_req_list', 'proc_req', 'list', 'Daftar procurement request', 0, NOW(), NOW()),
            ('procurement-request', 'proc_req_get', 'proc_req', 'get', 'Detail procurement request', 0, NOW(), NOW()),
            ('procurement-request', 'proc_req_submit', 'proc_req', 'submit', 'Ajukan persetujuan procurement request', 1, NOW(), NOW()),
            ('procurement-request', 'proc_req_delete', 'proc_req', 'delete', 'Hapus procurement request', 1, NOW(), NOW()),
            ('procurement-request', 'proc_req_cancel', 'proc_req', 'cancel', 'Batalkan procurement request disetujui', 1, NOW(), NOW()),
            ('procurement-request-edit', 'data_list', 'data', 'list', 'Buka form procurement request', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_get', 'proc_req', 'get', 'Muat procurement request untuk form', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_insert', 'proc_req', 'insert', 'Buat draft procurement request', 1, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_update', 'proc_req', 'update', 'Ubah procurement request', 1, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_request_picklist', 'proc_req', 'request_picklist', 'Picklist PR disetujui + sisa qty', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_request_items', 'proc_req', 'request_items', 'Item PR + sisa qty', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_plan_item_picklist', 'proc_req', 'plan_item_picklist', 'Picklist paket RUP siap', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_metode_picklist', 'proc_req', 'metode_picklist', 'Picklist metode', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_jenis_pengadaan_picklist', 'proc_req', 'jenis_pengadaan_picklist', 'Picklist jenis pengadaan', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_jenis_kontrak_picklist', 'proc_req', 'jenis_kontrak_picklist', 'Picklist jenis kontrak', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_kbli_picklist', 'proc_req', 'kbli_picklist', 'Picklist KBLI', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_vendor_picklist', 'proc_req', 'vendor_picklist', 'Picklist penyedia aktif', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_user_picklist', 'proc_req', 'user_picklist', 'Picklist anggota tim', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_organisasi_picklist', 'proc_req', 'organisasi_picklist', 'Picklist unit kerja', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_tahap_default', 'proc_req', 'tahap_default', 'Tahapan default dari metode', 0, NOW(), NOW()),
            ('procurement-request-edit', 'proc_req_persyaratan_default', 'proc_req', 'persyaratan_default', 'Persyaratan default dari metode', 0, NOW(), NOW()),
            ('procurement-request-approval', 'data_list', 'data', 'list', 'Buka inbox approval procurement request', 0, NOW(), NOW()),
            ('procurement-request-approval', 'approval_list', 'approval', 'list', 'Daftar tugas approval procurement request', 0, NOW(), NOW()),
            ('procurement-request-approval', 'approval_get', 'approval', 'get', 'Detail tugas approval procurement request', 0, NOW(), NOW()),
            ('procurement-request-approval', 'approval_decide', 'approval', 'decide', 'Putuskan tugas approval procurement request', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── RBAC ──
    -- Kelola: developer + tim-pengadaan → semua action modul daftar & form.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        FOREACH v_mod IN ARRAY ARRAY['procurement-request', 'procurement-request-edit']
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mod);
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mod);
        END LOOP;
    END LOOP;

    -- Baca: approver + executive → daftar & detail saja.
    FOREACH v_gid IN ARRAY ARRAY['approver', 'executive']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'procurement-request', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, 'procurement-request', a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'procurement-request' AND a.action_id IN ('data_list', 'proc_req_list', 'proc_req_get')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- Inbox approval: developer, approver, admin-sistem, direksi.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'approver', 'admin-sistem', 'direksi']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'procurement-request-approval', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'procurement-request-approval' AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '139: tiga modul procurement request terdaftar (schema %).', v_schema;
END $$;
