-- =============================================================================
-- 140 — Seed dummy alur approval Procurement Request / procurement_request (master alur sistem)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (struktur organisasi), 117 + 119 (md_alur*, rentang nilai), 120 (pejabat dummy)
--
-- Flag alur `procurement_request` = tipe dokumen approval Procurement Request. Alur dipilih menurut instansi
-- pemohon + nilai pagu (rentang [min, max)):
--   1) ProcReq Pusat < Rp 500 jt   (Kantor Pusat) : Kepala Bagian → Direktur
--   2) ProcReq Pusat ≥ Rp 500 jt   (Kantor Pusat) : Kepala Bagian → Direktur → Direktur Utama
--   3) ProcReq Cabang Surabaya     (Cabang)       : Kepala Bagian Cabang → Kepala Cabang
-- Langkah bertipe Level (kepala unit di level itu pada rantai induk unit pemohon); pemohon yang
-- sekaligus approver dilewati otomatis. Rantai cabang berhenti di level 1 (KAN-SBY tanpa induk).
--
-- Idempoten: alur dicek per (tenant, alur_nama); langkah dicek per (alur, urutan).
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/140_seed_dummy_alur_procurement_request.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_actor text;
    v_alur int;
    v_level int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_alur', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_alur belum ada (jalankan 117).', v_schema;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = v_schema AND table_name = 'md_alur' AND column_name = 'alur_nilai_min'
    ) THEN
        RAISE EXCEPTION 'Kolom rentang nilai md_alur belum ada (jalankan 119).';
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;

    -- Definisi alur: nama, kode instansi, rentang nilai.
    CREATE TEMP TABLE _seed_alur (
        alur_nama text, instansi_kode text, nilai_min numeric, nilai_max numeric, keterangan text
    ) ON COMMIT DROP;
    INSERT INTO _seed_alur VALUES
        ('ProcReq Pusat < Rp 500 jt', 'KP', 0, 500000000,
         'Persetujuan Procurement Request Kantor Pusat dengan pagu di bawah Rp 500 juta.'),
        ('ProcReq Pusat ≥ Rp 500 jt', 'KP', 500000000, NULL,
         'Persetujuan Procurement Request Kantor Pusat dengan pagu Rp 500 juta atau lebih.'),
        ('ProcReq Cabang Surabaya', 'CAB-SBY', NULL, NULL,
         'Persetujuan Procurement Request Cabang Surabaya (sampai Kepala Cabang).');

    -- Langkah per alur: urutan, deskripsi tugas, level organisasi (nama + level instansi).
    CREATE TEMP TABLE _seed_level (
        alur_nama text, urutan int, deskripsi text, level_nama text, instansi_level text
    ) ON COMMIT DROP;
    INSERT INTO _seed_level VALUES
        ('ProcReq Pusat < Rp 500 jt', 1, 'Persetujuan Kepala Bagian', 'Bagian', 'Pusat'),
        ('ProcReq Pusat < Rp 500 jt', 2, 'Persetujuan Direktur', 'Direktorat', 'Pusat'),
        ('ProcReq Pusat ≥ Rp 500 jt', 1, 'Persetujuan Kepala Bagian', 'Bagian', 'Pusat'),
        ('ProcReq Pusat ≥ Rp 500 jt', 2, 'Persetujuan Direktur', 'Direktorat', 'Pusat'),
        ('ProcReq Pusat ≥ Rp 500 jt', 3, 'Persetujuan Direktur Utama', 'Direksi', 'Pusat'),
        ('ProcReq Cabang Surabaya', 1, 'Persetujuan Kepala Bagian Cabang', 'Bagian', 'Cabang'),
        ('ProcReq Cabang Surabaya', 2, 'Persetujuan Kepala Cabang', 'Kantor Cabang', 'Cabang');

    -- Header alur (tenant dari instansi; lewati bila instansi tidak ada).
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.md_alur (
            tenant_id, instansi_id, alur_nama, alur_keterangan, alur_flag, alur_active, alur_autofill,
            alur_nilai_min, alur_nilai_max, created_by, updated_by
        )
        SELECT i.tenant_id, i.instansi_id, s.alur_nama, s.keterangan, '["procurement_request"]'::jsonb, 1, 0,
               s.nilai_min, s.nilai_max, %2$L, %2$L
        FROM _seed_alur s
        JOIN %1$I.instansi i ON i.instansi_kode = s.instansi_kode
        WHERE NOT EXISTS (
            SELECT 1 FROM %1$I.md_alur a WHERE a.tenant_id = i.tenant_id AND a.alur_nama = s.alur_nama
        )
        $sql$,
        v_schema, v_actor
    );
    GET DIAGNOSTICS v_alur = ROW_COUNT;

    -- Langkah (Level): level organisasi dicari menurut nama + level instansi (Pusat/Cabang).
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.md_alur_level (
            tenant_id, alur_id, alur_level_sort, alur_level_deskripsi, alur_step, organisasi_level_id,
            approval, edit_all, tembusan, sign, alur_aksi, alur_level_active, created_by, updated_by
        )
        SELECT a.tenant_id, a.alur_id, l.urutan, l.deskripsi, 'Level', ol.organisasi_level_id,
               1, 0, 0, 0, 'next', 1, %2$L, %2$L
        FROM _seed_level l
        JOIN %1$I.md_alur a ON a.alur_nama = l.alur_nama
        JOIN %1$I.organisasi_level ol
             ON ol.tenant_id = a.tenant_id AND ol.organisasi_level_nama = l.level_nama
        JOIN %1$I.instansi_level il
             ON il.instansi_level_id = ol.instansi_level_id AND il.instansi_level_nama = l.instansi_level
        WHERE NOT EXISTS (
            SELECT 1 FROM %1$I.md_alur_level x WHERE x.alur_id = a.alur_id AND x.alur_level_sort = l.urutan
        )
        $sql$,
        v_schema, v_actor
    );
    GET DIAGNOSTICS v_level = ROW_COUNT;

    -- Beri grup tim-pengadaan ke akun dummy pengadaan agar bisa membuat Procurement Request.
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'tim-pengadaan', u.user_id, NOW(), NOW()
        FROM %1$I.fw_users u
        WHERE u.username IN ('dummy.staf-tdr', 'dummy.pp', 'dummy.kasub-tdr')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'tim-pengadaan')
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.fw_group_has_users x WHERE x.group_id = 'tim-pengadaan' AND x.user_id = u.user_id
          )
        $sql$,
        v_schema
    );

    RAISE NOTICE '140: alur ProcReq baru %, langkah baru % (schema %).', v_alur, v_level, v_schema;
END $$;
