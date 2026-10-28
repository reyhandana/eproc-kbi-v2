-- =============================================================================
-- 440 — Seed 10 paket RUP (draft/dis setujui) — konseptor tono, scope organisasi_id
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Header plan: instansi_id + organisasi_id/nama dari penempatan jabatan primary tono
-- (selaras filter list plan: applyWorkVisibility pada alias plan `r`.)
--
-- Idempoten: hapus baris prefiks UUID a4400000-0000-4000-8000-0000000000*.
-- Prasyarat: user tono + user_jabatan primary; md_metode + md_jenis_pengadaan.
--
--   bash script/run-pg-sql.sh docs/database/script/440_seed_10_plan_rup_tono.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tahun int := EXTRACT(YEAR FROM CURRENT_DATE)::int;

    v_tono text;
    v_tono_nama text;
    v_tono_uj uuid;
    v_org uuid;
    v_org_kode text;
    v_org_nama text;
    v_instansi uuid;
    v_config_tenant uuid;

    v_plan_id uuid := 'a4400000-0000-4000-8000-000000000001';
    v_jenis uuid;
    v_metode uuid;

    v_n int := 0;
    v_vis int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.plan', v_schema)) IS NULL
        OR to_regclass(format('%I.plan_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel plan / plan_item belum ada.';
    END IF;

    SELECT u.user_id, u.nama INTO v_tono, v_tono_nama
      FROM fw_users u
     WHERE lower(u.username) = 'tono' AND COALESCE(u.active, 1) <> 0
     LIMIT 1;
    IF v_tono IS NULL THEN
        RAISE EXCEPTION 'User tono tidak ditemukan / tidak aktif.';
    END IF;

    SELECT uj.user_jabatan_id, uj.organisasi_id, uj.organisasi_kode, uj.organisasi_nama,
           uj.instansi_id
      INTO v_tono_uj, v_org, v_org_kode, v_org_nama, v_instansi
      FROM user_jabatan uj
     WHERE uj.user_id = v_tono AND uj.active = 1 AND uj.is_primary = 1
     LIMIT 1;
    IF v_tono_uj IS NULL OR v_org IS NULL OR v_instansi IS NULL THEN
        RAISE EXCEPTION 'Penempatan jabatan primary tono tidak lengkap (organisasi/instansi).';
    END IF;
    v_tono_nama := COALESCE(NULLIF(trim(v_tono_nama), ''), 'Tono Wibowo');
    IF v_org_nama IS NULL OR trim(v_org_nama) = '' THEN
        SELECT organisasi_nama INTO v_org_nama FROM organisasi WHERE organisasi_id = v_org;
    END IF;
    v_org_kode := COALESCE(NULLIF(trim(v_org_kode), ''), '1.01.01.01');
    v_org_nama := COALESCE(NULLIF(trim(v_org_nama), ''), 'Unit Pengembangan Backend dan Integrasi');

    SELECT tenant_id INTO v_config_tenant FROM instansi WHERE instansi_id = v_instansi LIMIT 1;
    IF v_config_tenant IS NULL THEN
        SELECT tenant_id INTO v_config_tenant FROM md_metode ORDER BY created_at LIMIT 1;
    END IF;
    IF v_config_tenant IS NULL THEN
        RAISE EXCEPTION 'Tenant konfigurasi (MD) belum ada.';
    END IF;

    SELECT jenis_pengadaan_id INTO v_jenis
      FROM md_jenis_pengadaan WHERE instansi_id = v_config_tenant ORDER BY created_at LIMIT 1;
    SELECT metode_id INTO v_metode
      FROM md_metode WHERE instansi_id = v_config_tenant ORDER BY metode_nama LIMIT 1;
    IF v_jenis IS NULL OR v_metode IS NULL THEN
        RAISE EXCEPTION 'Master jenis/metode pengadaan belum ada.';
    END IF;

    -- ── Idempoten: seed a440 ──
    DELETE FROM plan_item WHERE plan_item_id::text LIKE 'a4400000-0000-4000-8000-%';
    DELETE FROM plan WHERE plan_id = v_plan_id;

    INSERT INTO plan (
        plan_id, instansi_id, plan_tipe, plan_tahun, plan_status,
        organisasi_id, organisasi_kode, organisasi_nama,
        created_by, updated_by, approved_by, created_at, updated_at
    ) VALUES (
        v_plan_id, v_instansi, 'rup', v_tahun, 'aktif',
        v_org, v_org_kode, v_org_nama,
        v_tono, v_tono, v_tono, NOW(), NOW()
    );

    CREATE TEMP TABLE _seed440 (
        n int PRIMARY KEY,
        item_id uuid NOT NULL,
        nama text NOT NULL,
        status text NOT NULL,
        pagu numeric NOT NULL,
        uraian text NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _seed440 (n, item_id, nama, status, pagu, uraian) VALUES
        (1, 'a4400000-0000-4000-8000-000000000010', 'Pengadaan Laptop Dev', 'draft',
         480000000, 'Laptop pengembang; seed 440 tono.'),
        (2, 'a4400000-0000-4000-8000-000000000011', 'Lisensi IDE & Tools', 'draft',
         95000000, 'Lisensi tahunan tim backend.'),
        (3, 'a4400000-0000-4000-8000-000000000012', 'Server Staging', 'draft',
         620000000, 'Infrastruktur staging integrasi.'),
        (4, 'a4400000-0000-4000-8000-000000000013', 'Jasa Penetration Test', 'draft',
         175000000, 'Security assessment aplikasi eProc.'),
        (5, 'a4400000-0000-4000-8000-000000000014', 'ATK Unit Backend', 'draft',
         45000000, 'ATK semester berjalan.'),
        (6, 'a4400000-0000-4000-8000-000000000015', 'Cloud Subscription', 'draft',
         320000000, 'Langganan cloud non-prod.'),
        (7, 'a4400000-0000-4000-8000-000000000016', 'Pelatihan Vue/Node', 'dikirim',
         88000000, 'Contoh paket sudah dikirim (picklist PR).'),
        (8, 'a4400000-0000-4000-8000-000000000017', 'Monitoring APM', 'dikirim',
         210000000, 'Contoh paket sudah dikirim.'),
        (9, 'a4400000-0000-4000-8000-000000000018', 'Perangkat Jaringan Kantor', 'draft',
         540000000, 'Switch & access point.'),
        (10, 'a4400000-0000-4000-8000-000000000019', 'Jasa Integrasi API', 'draft',
         390000000, 'Integrasi sistem legacy.');

    INSERT INTO plan_item (
        plan_item_id, plan_id, instansi_id,
        plan_item_nama, plan_item_pagu, plan_item_saldo, plan_item_status,
        plan_item_kode, plan_item_unit,
        jenis_pengadaan_id, metode_id,
        plan_item_volume, plan_item_satuan,
        plan_item_sumber_anggaran, plan_item_uraian,
        plan_item_tgl_mulai_pengadaan, plan_item_tgl_target_kontrak,
        plan_item_pic,
        created_by, updated_by, approved_by,
        created_at, updated_at
    )
    SELECT
        s.item_id,
        v_plan_id,
        v_instansi,
        s.nama,
        s.pagu,
        s.pagu,
        s.status,
        'RUP-' || v_tahun::text || '-044' || lpad(s.n::text, 2, '0'),
        v_org_nama,
        v_jenis,
        v_metode,
        1,
        'paket',
        'RKAP ' || v_tahun::text,
        s.uraian,
        (DATE_TRUNC('year', CURRENT_DATE) + ((s.n + 1) || ' months')::interval)::date,
        (DATE_TRUNC('year', CURRENT_DATE) + ((s.n + 3) || ' months')::interval)::date,
        v_tono_nama,
        v_tono,
        v_tono,
        CASE WHEN s.status = 'dikirim' THEN v_tono ELSE NULL END,
        NOW(),
        NOW()
    FROM _seed440 s;
    GET DIAGNOSTICS v_n = ROW_COUNT;

    -- Verifikasi: baris terlihat bila filter plan.organisasi_id = tono (selaras applyWorkVisibility).
    SELECT COUNT(*)::int INTO v_vis
      FROM plan_item ri
      JOIN plan r ON r.plan_id = ri.plan_id
     WHERE r.organisasi_id = v_org;

    RAISE NOTICE '440: insert plan_item=%; header organisasi_id=% (%) kode %; terfilter organisasi_id=% baris.',
        v_n, v_org, v_org_nama, v_org_kode, v_vis;

    IF v_vis <> v_n THEN
        RAISE EXCEPTION '440: verifikasi organisasi_id gagal (vis=% expect=%).', v_vis, v_n;
    END IF;
END $$;
