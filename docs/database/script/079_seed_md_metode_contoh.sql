-- =============================================================================
-- 079 — Seed contoh metode pengadaan (Tender, Tender Terbatas, Penunjukan Langsung)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Prasyarat: 076 (md_metode)
-- Idempoten: ON CONFLICT (tenant_id, metode_kode) DO UPDATE
-- Tenant: tenant_id yang sudah ada di md_metode / meta user; fallback UUID demo Plan 19
-- Eksekusi:
--   ./script/run-pg-sql.sh docs/database/script/079_seed_md_metode_contoh.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_tenant uuid;
    v_actor text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.md_metode', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_metode tidak ditemukan. Jalankan 076 terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;

    EXECUTE format(
        $sql$
        SELECT COALESCE(
            (SELECT tenant_id FROM %I.md_metode ORDER BY created_at NULLS LAST LIMIT 1),
            (
                SELECT NULLIF(trim(u.meta::jsonb->>'tenant_id'), '')::uuid
                FROM %I.fw_users u
                WHERE u.meta IS NOT NULL
                  AND NULLIF(trim(u.meta::jsonb->>'tenant_id'), '') IS NOT NULL
                ORDER BY CASE WHEN COALESCE(u.isadmin, 0) <> 0 THEN 0 ELSE 1 END, u.user_id
                LIMIT 1
            ),
            'a19e0000-0000-4000-8000-000000000001'::uuid
        )
        $sql$,
        v_schema, v_schema
    ) INTO v_tenant;

    EXECUTE format(
        $sql$
        INSERT INTO %I.md_metode (
            tenant_id, metode_kode, metode_nama, metode_deskripsi,
            metode_urutan, created_by, updated_by, created_at, updated_at
        )
        VALUES
            (%L, 'tender', 'Tender', 'Pengadaan terbuka melalui pengumuman umum.', 10, %L, %L, NOW(), NOW()),
            (%L, 'tender-terbatas', 'Tender Terbatas', 'Pengadaan terbatas kepada peserta yang diundang.', 20, %L, %L, NOW(), NOW()),
            (%L, 'penunjukan-langsung', 'Penunjukan Langsung', 'Pengadaan dengan menunjuk satu penyedia secara langsung.', 30, %L, %L, NOW(), NOW())
        ON CONFLICT (tenant_id, metode_kode) DO UPDATE
        SET
            metode_nama = EXCLUDED.metode_nama,
            metode_deskripsi = EXCLUDED.metode_deskripsi,
            metode_urutan = EXCLUDED.metode_urutan,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema,
        v_tenant, v_actor, v_actor,
        v_tenant, v_actor, v_actor,
        v_tenant, v_actor, v_actor
    );

    RAISE NOTICE '079: 3 contoh metode siap di schema % (tenant %).', v_schema, v_tenant;
END $$;
