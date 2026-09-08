-- =============================================================================
-- 083 — Kolom identitas/anggaran usulan + picklist jenis pengadaan
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- usulan: nomor, tanggal, PIC, jenis pengadaan, kategori, lokasi,
--         sumber/kode/pagu anggaran (snapshot; HPS tetap dihitung dari rincian)
-- usulan_detail: pelaksanaan, kontrak, pembayaran, TKDN, PIC teknis
--
-- Prasyarat: 040_create_usulan_tables.sql; master jenis pengadaan (030 / 076)
-- Idempoten: ADD COLUMN IF NOT EXISTS / ON CONFLICT DO NOTHING
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi target + skrip
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
    v_jp_table text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.usulan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.usulan tidak ditemukan. Jalankan skrip 040 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.usulan_detail', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.usulan_detail tidak ditemukan. Jalankan skrip 040 terlebih dahulu.', v_schema;
    END IF;

    -- ── Header usulan ──
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_nomor VARCHAR(64) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_tanggal DATE NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_pic VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS jenis_pengadaan_id UUID NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_kategori VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_lokasi VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_sumber_anggaran VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_kode_anggaran VARCHAR(64) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS usulan_pagu NUMERIC(18,2) NULL', v_schema);

    -- ── Detail pelaksanaan / kontrak ──
    EXECUTE format('ALTER TABLE %I.usulan_detail ADD COLUMN IF NOT EXISTS usulan_target_pelaksanaan VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan_detail ADD COLUMN IF NOT EXISTS usulan_jangka_waktu VARCHAR(128) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan_detail ADD COLUMN IF NOT EXISTS usulan_jenis_kontrak VARCHAR(64) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan_detail ADD COLUMN IF NOT EXISTS usulan_cara_pembayaran TEXT NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan_detail ADD COLUMN IF NOT EXISTS usulan_tkdn TEXT NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.usulan_detail ADD COLUMN IF NOT EXISTS usulan_pic_teknis VARCHAR(255) NULL', v_schema);

    v_rel := to_regclass(format('%I.usulan', v_schema));

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_usulan_pagu' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.usulan ADD CONSTRAINT chk_usulan_pagu CHECK (usulan_pagu IS NULL OR usulan_pagu >= 0)',
            v_schema
        );
    END IF;

    IF to_regclass(format('%I.md_jenis_pengadaan', v_schema)) IS NOT NULL THEN
        v_jp_table := 'md_jenis_pengadaan';
    ELSIF to_regclass(format('%I.jenis_pengadaan', v_schema)) IS NOT NULL THEN
        v_jp_table := 'jenis_pengadaan';
    ELSE
        v_jp_table := NULL;
    END IF;

    IF v_jp_table IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_usulan_jenis_pengadaan' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.usulan ADD CONSTRAINT fk_usulan_jenis_pengadaan
             FOREIGN KEY (jenis_pengadaan_id) REFERENCES %I.%I (jenis_pengadaan_id)
             ON DELETE RESTRICT ON UPDATE CASCADE',
            v_schema, v_schema, v_jp_table
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_tenant_nomor
            ON %I.usulan (tenant_id, usulan_nomor) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_jenis_pengadaan
            ON %I.usulan (jenis_pengadaan_id) $sql$,
        v_schema
    );

    -- ── RBAC picklist jenis pengadaan (baca lokal, bukan module tetangga) ──
    IF to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE NOTICE 'fw_actions tidak ada — skip registrasi picklist.';
    ELSE
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('usulan', 'usulan_jenis_pengadaan_picklist', 'usulan', 'jenis_pengadaan_picklist',
             'Picklist jenis pengadaan (baca lokal)', 0, NOW(), NOW()),
            ('usulan-edit', 'usulan_jenis_pengadaan_picklist', 'usulan', 'jenis_pengadaan_picklist',
             'Picklist jenis pengadaan', 0, NOW(), NOW())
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.action_id = 'usulan_jenis_pengadaan_picklist'
          AND a.module_id IN ('usulan', 'usulan-edit')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, v.module_id, 'usulan_jenis_pengadaan_picklist', NOW(), NOW()
        FROM (
            VALUES
                ('unit-pemohon', 'usulan'),
                ('approver', 'usulan'),
                ('keu', 'usulan'),
                ('kepatuhan', 'usulan'),
                ('tim-pengadaan', 'usulan'),
                ('unit-pemohon', 'usulan-edit'),
                ('approver', 'usulan-edit'),
                ('keu', 'usulan-edit'),
                ('kepatuhan', 'usulan-edit'),
                ('tim-pengadaan', 'usulan-edit')
        ) AS v(group_id, module_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = v.module_id AND a.action_id = 'usulan_jenis_pengadaan_picklist'
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );
    END IF;

    RAISE NOTICE 'Kolom identitas usulan + picklist jenis pengadaan siap di schema %.', v_schema;
END $$;
