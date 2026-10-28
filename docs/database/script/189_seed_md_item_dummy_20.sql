-- =============================================================================
-- 189 — Seed 20 item real katalog md_item (tenant dev)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
-- Prasyarat: 186 (tabel md_item)
-- Idempoten: ON CONFLICT (instansi_id, item_kode) DO UPDATE (refresh nama/harga)
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid;
    v_actor text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;

    EXECUTE format(
        $sql$
        SELECT COALESCE(
            (SELECT instansi_id FROM %I.md_metode ORDER BY created_at NULLS LAST LIMIT 1),
            (
                SELECT NULLIF(trim(u.meta::jsonb->>'tenant_id'), '')::uuid
                FROM %I.fw_users u
                WHERE u.meta IS NOT NULL
                  AND NULLIF(trim(u.meta::jsonb->>'tenant_id'), '') IS NOT NULL
                ORDER BY CASE WHEN COALESCE(u.isadmin, 0) <> 0 THEN 0 ELSE 1 END, u.user_id
                LIMIT 1
            ),
            'a19e0300-0000-4000-8000-000000000001'::uuid
        )
        $sql$,
        v_schema, v_schema
    ) INTO v_instansi;

    EXECUTE format(
        $sql$
        INSERT INTO %I.md_item (
            instansi_id, item_kode, item_nama, item_spesifikasi, item_satuan,
            item_harga_satuan, item_aktif, created_by, updated_by, created_at, updated_at
        )
        VALUES
            (%L::uuid, 'ltp-std-15', 'Laptop bisnis 15 inci', 'Intel Core i5 gen 13, RAM 16 GB, SSD 512 GB, Windows 11 Pro', 'unit', 14250000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'ltp-std-14', 'Laptop ultrabook 14 inci', 'Intel Core i7, RAM 16 GB, SSD 512 GB, layar IPS FHD', 'unit', 16800000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'mnt-led-27', 'Monitor LED 27 inci', 'Resolusi 2560×1440, panel IPS, port HDMI/DP', 'unit', 3250000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'mtr-wireless', 'Mouse wireless ergonomis', 'DPI 1600, receiver USB 2.4 GHz', 'unit', 185000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'kbd-mechanical', 'Keyboard mekanik kantor', 'Switch red, layout Indonesia, backlight', 'unit', 890000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'atk-kertas-a4', 'Kertas HVS A4 80 gsm', 'Merk PaperOne/Folio, rim 500 lembar', 'rim', 58000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'atk-kertas-f4', 'Kertas HVS F4/Folio 80 gsm', 'Rim 500 lembar', 'rim', 62000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'atk-pulpen-gel', 'Pulpen gel hitam 0.5 mm', 'Isi 12 pcs per box', 'box', 36000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'atk-map-plastik', 'Map plastik bening', 'Ukuran folio, per 100 lembar', 'pak', 125000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'atk-stapler-jumbo', 'Stapler jumbo + isi staple', 'Kapasitas 100 lembar', 'unit', 95000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'furn-meja-120', 'Meja kerja kayu 120×60 cm', 'Laci 3 susun, finishing HPL', 'unit', 1850000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'furn-kursi-ergo', 'Kursi kantor ergonomis', 'Sandaran adjustable, busa high density', 'unit', 1650000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'furn-lemari-4p', 'Lemari arsip besi 4 pintu', '180×90×40 cm, kunci master', 'unit', 2450000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'jsa-kebersihan', 'Jasa kebersihan gedung', 'Tenaga + alat, area kantor lantai 1', 'bulan', 18500000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'jsa-security', 'Jasa pengamanan gedung', '1 personil per shift, 24 jam', 'bulan', 12500000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'jsa-kons-it', 'Jasa konsultansi TI', 'Analisis kebutuhan sistem, onsite', 'hari', 2750000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'jsa-pelatihan', 'Jasa pelatihan SDM', 'Fasilitator + modul, max 25 peserta', 'sesi', 8500000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'ksn-snack-rapat', 'Konsumsi snack rapat', 'Snack box per orang (roti, jus, buah)', 'orang', 45000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'ksn-makan-siang', 'Konsumsi makan siang box', 'Nasi + lauk + sayur + minum', 'orang', 65000, 1, %L, %L, NOW(), NOW()),
            (%L::uuid, 'sup-toner-hp-410', 'Toner HP CF410A hitam', 'Original atau setara ISO, garansi toko', 'pcs', 1150000, 1, %L, %L, NOW(), NOW())
        ON CONFLICT (instansi_id, item_kode) DO UPDATE SET
            item_nama = EXCLUDED.item_nama,
            item_spesifikasi = EXCLUDED.item_spesifikasi,
            item_satuan = EXCLUDED.item_satuan,
            item_harga_satuan = EXCLUDED.item_harga_satuan,
            item_aktif = EXCLUDED.item_aktif,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor
    );

    RAISE NOTICE '189: 20 item md_item untuk tenant %.', v_instansi;
END $$;
