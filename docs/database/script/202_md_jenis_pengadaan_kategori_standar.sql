-- =============================================================================
-- 202 — md_jenis_pengadaan: ganti "Barang MVP" → kategori standar (sama form request)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- - Rename "Barang MVP" → "Barang"
-- - Pastikan ada: Barang, Jasa Lainnya, Pekerjaan Konstruksi, Jasa Konsultansi
-- - Samakan request.jenis_pengadaan_id dengan request_kategori (nama)
--
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/202_md_jenis_pengadaan_kategori_standar.sql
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
    v_eval uuid;
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    IF to_regclass(format('%I.md_jenis_pengadaan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_jenis_pengadaan tidak ditemukan.', v_schema;
    END IF;

    SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    IF v_instansi IS NULL THEN
        SELECT tenant_id INTO v_instansi FROM md_jenis_pengadaan LIMIT 1;
    END IF;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Tenant tidak ditemukan.';
    END IF;

    SELECT user_id INTO v_actor
      FROM fw_users
     ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
     LIMIT 1;
    v_actor := COALESCE(v_actor, 'seed-202');

    SELECT evaluasi_metode_id INTO v_eval
      FROM md_jenis_pengadaan
     WHERE instansi_id = v_instansi AND evaluasi_metode_id IS NOT NULL
     LIMIT 1;
    IF v_eval IS NULL AND to_regclass(format('%I.md_evaluasi_metode', v_schema)) IS NOT NULL THEN
        SELECT evaluasi_metode_id INTO v_eval FROM md_evaluasi_metode WHERE instansi_id = v_instansi LIMIT 1;
    END IF;

    -- Rename seed MVP
    UPDATE md_jenis_pengadaan
       SET jenis_pengadaan_nama = 'Barang',
           updated_by = v_actor,
           updated_at = NOW()
     WHERE instansi_id = v_instansi
       AND jenis_pengadaan_nama = 'Barang MVP';
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '202: rename Barang MVP → Barang = %', v_n;

    -- Pastikan empat kategori standar ada
    INSERT INTO md_jenis_pengadaan (
        jenis_pengadaan_id, instansi_id, jenis_pengadaan_nama, evaluasi_metode_id,
        created_by, updated_by, created_at, updated_at
    )
    SELECT gen_random_uuid(), v_instansi, x.nama, v_eval, v_actor, v_actor, NOW(), NOW()
      FROM (VALUES
            ('Barang'),
            ('Jasa Lainnya'),
            ('Pekerjaan Konstruksi'),
            ('Jasa Konsultansi')
           ) AS x(nama)
     WHERE NOT EXISTS (
        SELECT 1 FROM md_jenis_pengadaan j
         WHERE j.tenant_id = v_instansi AND j.jenis_pengadaan_nama = x.nama
     );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '202: jenis baru ditambah = %', v_n;

    -- Samakan FK request → jenis menurut request_kategori
    UPDATE request r
       SET jenis_pengadaan_id = j.jenis_pengadaan_id,
           updated_by = v_actor,
           updated_at = NOW()
      FROM md_jenis_pengadaan j
     WHERE r.tenant_id = v_instansi
       AND j.tenant_id = v_instansi
       AND NULLIF(trim(r.request_kategori), '') IS NOT NULL
       AND j.jenis_pengadaan_nama = trim(r.request_kategori)
       AND r.jenis_pengadaan_id IS DISTINCT FROM j.jenis_pengadaan_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '202: request.jenis diselaraskan kategori = %', v_n;
END $$;
