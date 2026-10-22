-- =============================================================================
-- 251 — Aanwijzing: Berita Acara (modul stage-aanwijzing-ba; dokumen .docx dibuat otomatis)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 045 (aanwijzing), 154 (aanwijzing_berkas), modul procurement-process
-- Perubahan:
--   • Tabel aanwijzing_ba — satu berita acara per aanwijzing (nomor, tempat, pembahasan, kesimpulan,
--     butir tanya-jawab & peserta sebagai cuplikan JSON saat dibuat, rujukan berkas .docx)
--   • Registrasi modul stage-aanwijzing-ba (onmenu=0, dibuka sebagai dialog dari ruang E-Aanwijzing
--     dan kertas kerja Proses Pengadaan)
--   • Action: data_list, ba_get (baca/siapkan dialog), ba_simpan (simpan + hasilkan .docx)
--   • Hak: developer + tim-pengadaan (penuh)
--
-- CATATAN KEPEMILIKAN: jalankan dengan role PEMILIK tabel agar hak role aplikasi otomatis terbawa
-- (default privileges); bila superuser, beri GRANT manual ke role aplikasi.
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   psql -v ON_ERROR_STOP=1 -c "SELECT set_config('app.schema','eproc',false);" -f docs/database/script/251_aanwijzing_berita_acara.sql
-- Setelah sukses: restart API / login ulang bila RBAC belum terbaca.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'stage-aanwijzing-ba';
    v_gid text;
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Berita acara per aanwijzing; pelaku = fw_users.user_id (FK logis).
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.aanwijzing_ba (
            aanwijzing_ba_id           uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  uuid NOT NULL,
            aanwijzing_id              uuid NOT NULL,
            aanwijzing_ba_nomor        varchar(100) NOT NULL,
            aanwijzing_ba_tempat       varchar(500) NULL,
            aanwijzing_ba_pembahasan   text NULL,
            aanwijzing_ba_kesimpulan   text NULL,
            aanwijzing_ba_butir        jsonb NOT NULL DEFAULT '[]'::jsonb,
            aanwijzing_ba_peserta      jsonb NOT NULL DEFAULT '[]'::jsonb,
            aanwijzing_berkas_id       uuid NULL,
            created_by                 varchar(50) NULL,
            updated_by                 varchar(50) NULL,
            created_at                 timestamptz NULL DEFAULT now(),
            updated_at                 timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_aanwijzing_ba PRIMARY KEY (aanwijzing_ba_id),
            CONSTRAINT uq_aanwijzing_ba_aanwijzing UNIQUE (aanwijzing_id),
            CONSTRAINT fk_aanwijzing_ba_aanwijzing FOREIGN KEY (aanwijzing_id)
                REFERENCES %1$I.aanwijzing (aanwijzing_id) ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        COMMENT ON TABLE %1$I.aanwijzing_ba IS
            'Berita acara aanwijzing (cuplikan butir tanya-jawab + peserta; berkas .docx di aanwijzing_berkas).'
    $sql$, v_schema);

    -- Menu mengikuti induk (procurement-process).
    EXECUTE format(
        $sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'procurement-process' $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(v_menu, '011;Pre Procurement;ti ti-clipboard/');

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'stage-aanwijzing-ba',
            'StageAanwijzingBa',
            'Berita Acara Aanwijzing',
            'Penyusunan berita acara aanwijzing — dibuka sebagai dialog dari ruang E-Aanwijzing / Proses Pengadaan.',
            %L,
            'ti ti-file-text',
            1, 0, 'panel', 142,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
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
    $sql$, v_schema, v_menu);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('stage-aanwijzing-ba', 'data_list', 'data', 'list', 'Buka penyusunan berita acara', 0, NOW(), NOW()),
            ('stage-aanwijzing-ba', 'ba_get', 'ba', 'get', 'Baca bahan berita acara aanwijzing', 0, NOW(), NOW()),
            ('stage-aanwijzing-ba', 'ba_simpan', 'ba', 'simpan', 'Simpan berita acara aanwijzing dan hasilkan dokumen', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- developer (wajib) + tim-pengadaan: modul + semua action.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, %3$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    RAISE NOTICE '251: berita acara aanwijzing siap (schema %).', v_schema;
END $$;
