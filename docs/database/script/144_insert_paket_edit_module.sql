-- =============================================================================
-- 144 — Registrasi modul paket-edit (form paket tab penuh) + action baru modul paket
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 043/044 (modul paket + stage), 143 (tabel paket dari ProcReq)
-- Modul   : paket-edit (onmenu=0, onview=panel; dibuka dari modul paket)
-- Action baru di paket: paket_proc_req_picklist, paket_update, paket_cancel, paket_retender
-- Perbaikan: action stage_masa_sanggah_* (kode tahap terdaftar di registry tetapi RBAC belum ada)
-- Grup    : developer + tim-pengadaan (semua); pemeriksa-bast tidak diubah
--
-- Idempoten: INSERT ... ON CONFLICT
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/144_insert_paket_edit_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
    v_mod text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Modul paket-edit: menu mengikuti modul paket.
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'paket-edit', 'PaketEdit', 'Bentuk / Ubah Paket Pengadaan',
               'Form paket pengadaan dari Procurement Request — dibuka sebagai tab dari daftar paket.',
               m.menu, 'ti ti-pencil', 1, 0, 'panel', COALESCE(m.sort_order, 14) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'paket'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket', 'paket_proc_req_picklist', 'paket', 'proc_req_picklist', 'Picklist Procurement Request disetujui', 0, NOW(), NOW()),
            ('paket', 'paket_update', 'paket', 'update', 'Ubah paket draft', 1, NOW(), NOW()),
            ('paket', 'paket_cancel', 'paket', 'cancel', 'Batalkan paket', 1, NOW(), NOW()),
            ('paket', 'paket_retender', 'paket', 'retender', 'Tender ulang paket', 1, NOW(), NOW()),
            ('paket', 'stage_masa_sanggah_open', 'stage', 'masa_sanggah_open', 'Tahap masa sanggah: open', 0, NOW(), NOW()),
            ('paket', 'stage_masa_sanggah_submit', 'stage', 'masa_sanggah_submit', 'Tahap masa sanggah: submit', 0, NOW(), NOW()),
            ('paket', 'stage_masa_sanggah_close', 'stage', 'masa_sanggah_close', 'Tahap masa sanggah: close', 1, NOW(), NOW()),
            ('paket', 'stage_masa_sanggah_summary', 'stage', 'masa_sanggah_summary', 'Tahap masa sanggah: summary', 0, NOW(), NOW()),
            ('paket-edit', 'data_list', 'data', 'list', 'Buka form paket', 0, NOW(), NOW()),
            ('paket-edit', 'paket_get', 'paket', 'get', 'Muat paket untuk form', 0, NOW(), NOW()),
            ('paket-edit', 'paket_insert', 'paket', 'insert', 'Bentuk paket dari Procurement Request', 1, NOW(), NOW()),
            ('paket-edit', 'paket_update', 'paket', 'update', 'Ubah paket draft', 1, NOW(), NOW()),
            ('paket-edit', 'paket_proc_req_picklist', 'paket', 'proc_req_picklist', 'Picklist Procurement Request disetujui', 0, NOW(), NOW()),
            ('paket-edit', 'paket_metode_picklist', 'paket', 'metode_picklist', 'Picklist metode', 0, NOW(), NOW()),
            ('paket-edit', 'paket_evaluasi_metode_picklist', 'paket', 'evaluasi_metode_picklist', 'Picklist profil evaluasi', 0, NOW(), NOW()),
            ('paket-edit', 'paket_jenis_pengadaan_picklist', 'paket', 'jenis_pengadaan_picklist', 'Picklist jenis pengadaan', 0, NOW(), NOW()),
            ('paket-edit', 'paket_jenis_kontrak_picklist', 'paket', 'jenis_kontrak_picklist', 'Picklist jenis kontrak', 0, NOW(), NOW()),
            ('paket-edit', 'paket_kbli_picklist', 'paket', 'kbli_picklist', 'Picklist KBLI', 0, NOW(), NOW()),
            ('paket-edit', 'paket_vendor_picklist', 'paket', 'vendor_picklist', 'Picklist penyedia aktif', 0, NOW(), NOW()),
            ('paket-edit', 'paket_user_picklist', 'paket', 'user_picklist', 'Picklist anggota tim', 0, NOW(), NOW()),
            ('paket-edit', 'paket_organisasi_picklist', 'paket', 'organisasi_picklist', 'Picklist unit kerja', 0, NOW(), NOW()),
            ('paket-edit', 'paket_tahap_default', 'paket', 'tahap_default', 'Tahapan default dari metode', 0, NOW(), NOW()),
            ('paket-edit', 'paket_persyaratan_default', 'paket', 'persyaratan_default', 'Persyaratan default dari metode', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        -- Akses modul paket-edit.
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'paket-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'paket-edit')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        -- Semua action paket-edit + action baru/perbaikan di modul paket.
        FOREACH v_mod IN ARRAY ARRAY['paket-edit', 'paket']
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L
                  AND (%3$L = 'paket-edit' OR a.action_id IN
                       ('paket_proc_req_picklist', 'paket_update', 'paket_cancel', 'paket_retender',
                        'stage_masa_sanggah_open', 'stage_masa_sanggah_submit', 'stage_masa_sanggah_close', 'stage_masa_sanggah_summary'))
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mod);
        END LOOP;
    END LOOP;

    -- executive: baca daftar/detail saja (paket sudah punya; tidak ada tambahan).
    RAISE NOTICE '144: paket-edit + action baru paket terdaftar (schema %).', v_schema;
END $$;
