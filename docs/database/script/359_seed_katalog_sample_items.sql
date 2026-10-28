-- =============================================================================
-- 359 — Seed contoh item e-katalog (3 published + 1 draft)
--
-- Prasyarat: 355 (DDL), vendor aktif ada.
-- Instansi GTN: a19e0300-0000-4000-8000-000000000001
-- Idempoten: ON CONFLICT (instansi_id, vendor_id, katalog_item_kode) DO NOTHING
--   ./script/run-pg-sql.sh docs/database/script/359_seed_katalog_sample_items.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.katalog_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.katalog_item belum ada — jalankan 355 dulu.', v_schema;
    END IF;

    EXECUTE format($sql$
        WITH seed(vendor_id, kode, nama, uraian, satuan, harga, min_order, lead_hari, kategori, status) AS (
            VALUES
                (
                    'a19e0020-0000-4000-8000-000000000003'::uuid,
                    'KLG-SEED-0001',
                    'Laptop Notebook 14"',
                    'Laptop bisnis 14 inci, RAM 16GB, SSD 512GB — contoh seed e-katalog.',
                    'unit', 12500000::numeric, 1::numeric, 14, 'Elektronik', 'published'
                ),
                (
                    'a19e0020-0000-4000-8000-000000000003'::uuid,
                    'KLG-SEED-0002',
                    'Paket Alat Tulis Kantor',
                    'Paket ATK standar (kertas, pena, map) — contoh seed.',
                    'paket', 450000::numeric, 1::numeric, 3, 'ATK', 'published'
                ),
                (
                    'a19e0020-0000-4000-8000-000000000004'::uuid,
                    'KLG-SEED-0003',
                    'Jasa Instalasi Jaringan LAN',
                    'Instalasi dan uji kabel LAN per titik — contoh seed.',
                    'titik', 350000::numeric, 5::numeric, 7, 'Jasa IT', 'published'
                ),
                (
                    'a19e0010-0000-4000-8000-000000000003'::uuid,
                    'KLG-SEED-DRAFT',
                    'Draf — Server Rack 42U',
                    'Item draf tidak muncul di marketplace.',
                    'unit', 18500000::numeric, 1::numeric, 30, 'Infrastruktur', 'draft'
                )
        )
        INSERT INTO %1$I.katalog_item (
            instansi_id, vendor_id,
            katalog_item_kode, katalog_item_nama, katalog_item_uraian,
            katalog_item_satuan, katalog_item_harga, katalog_item_mata_uang,
            katalog_item_min_order, katalog_item_lead_time_hari, katalog_item_kategori,
            katalog_item_status, katalog_item_published_at,
            created_at, updated_at
        )
        SELECT
            %2$L::uuid,
            s.vendor_id,
            s.kode,
            s.nama,
            s.uraian,
            s.satuan,
            s.harga,
            'IDR',
            s.min_order,
            s.lead_hari,
            s.kategori,
            s.status,
            CASE WHEN s.status = 'published' THEN NOW() ELSE NULL END,
            NOW(),
            NOW()
        FROM seed s
        INNER JOIN %1$I.vendor v
            ON v.vendor_id = s.vendor_id
           AND v.instansi_id = %2$L::uuid
           AND v.vendor_status = 'active'
        ON CONFLICT (instansi_id, vendor_id, katalog_item_kode) DO NOTHING
    $sql$, v_schema, v_instansi::text);

    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '359: seed katalog sample — % baris baru di schema %', v_n, v_schema;
END $$;
