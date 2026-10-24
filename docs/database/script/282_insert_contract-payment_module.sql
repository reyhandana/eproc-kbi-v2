-- =============================================================================
-- 282 — Registrasi modul contract-payment (termin, tagihan, sinkron bayar)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-payment
-- module    : ContractPayment
--
-- Action:
--   data_list, term_list, term_upsert, requirement_upsert,
--   invoice_submit, invoice_decide, payment_sync, payment_list
--
-- Assign (hanya bila grup ada):
--   developer       → semua action
--   tim-pengadaan   → susun termin dan syarat + baca pembayaran
--   contract-owner  → susun termin dan syarat pada kontrak PIC + baca
--   keu             → baca + putuskan tagihan + sinkron bayar
--   vendor          → baca + ajukan tagihan milik sendiri (filter di service)
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/282_insert_contract-payment_module.sql
-- Setelah sukses: restart API bila perlu, login ulang agar izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── fw_modules ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'contract-payment',
            'ContractPayment',
            'Termin & Pembayaran',
            'Jadwal termin, syarat pencairan, tagihan, dan sinkronisasi pembayaran.',
            '012;Contract Management;ti ti-wallet/',
            'ti ti-wallet',
            1,
            1,
            'tabpanel',
            23,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_actions ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('contract-payment', 'data_list', 'data', 'list', 'Akses modul termin dan pembayaran', 0, NOW(), NOW()),
            ('contract-payment', 'term_list', 'term', 'list', 'Daftar termin dan ringkasan', 0, NOW(), NOW()),
            ('contract-payment', 'term_upsert', 'term', 'upsert', 'Tambah atau ubah termin', 1, NOW(), NOW()),
            ('contract-payment', 'requirement_upsert', 'requirement', 'upsert', 'Tambah atau ubah syarat pencairan', 1, NOW(), NOW()),
            ('contract-payment', 'invoice_submit', 'invoice', 'submit', 'Ajukan tagihan', 1, NOW(), NOW()),
            ('contract-payment', 'invoice_decide', 'invoice', 'decide', 'Putuskan tagihan', 1, NOW(), NOW()),
            ('contract-payment', 'payment_sync', 'payment', 'sync', 'Sinkronkan pembayaran dari keuangan', 1, NOW(), NOW()),
            ('contract-payment', 'payment_list', 'payment', 'list', 'Daftar transaksi pembayaran', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_group_has_modules ──
    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'tim-pengadaan',
        'contract-owner',
        'keu',
        'vendor'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-payment', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── developer: semua action ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-payment'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan + contract-owner: susun jadwal, bukan putusan bayar ──
    FOREACH v_gid IN ARRAY ARRAY['tim-pengadaan', 'contract-owner']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-payment'
              AND a.action_id IN (
                  'data_list', 'term_list', 'term_upsert', 'requirement_upsert', 'payment_list'
              )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── keu: baca, putuskan tagihan, terima sinkron ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'keu', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-payment'
          AND a.action_id IN (
              'data_list', 'term_list', 'payment_list', 'invoice_decide', 'payment_sync'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'keu')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── vendor: baca + ajukan tagihan milik sendiri ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-payment'
          AND a.action_id IN (
              'data_list', 'term_list', 'payment_list', 'invoice_submit'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '282: modul contract-payment dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
