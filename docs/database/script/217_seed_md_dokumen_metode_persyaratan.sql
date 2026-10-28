-- =============================================================================
-- 217 — Seed contoh persyaratan (md_dokumen_metode) per metode pengadaan
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Dipakai action proc_req_persyaratan_default / paket_persyaratan_default.
--
-- Mapping (contoh):
--   Tender              — NIB, NPWP, Akta, Surat Penawaran, Dokumen Teknis,
--                         Jaminan Penawaran, Pakta Integritas (+ opsional TKDN, dukungan bank)
--   Tender Terbatas     — NIB, NPWP, Akta, Surat Penawaran, Dokumen Teknis,
--                         Pakta Integritas, Bukti Undangan (+ opsional jaminan)
--   Penunjukan Langsung — NIB, NPWP, Surat Penawaran, Dokumen Teknis,
--                         Justifikasi PL, Pakta Integritas, Surat Kesanggupan
--
-- Idempoten: ON CONFLICT (metode_id, dokumen_metode_nama) DO NOTHING
--   (indeks unik uk_dokumen_metode_metode_nama).
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/217_seed_md_dokumen_metode_persyaratan.sql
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
    v_tender uuid;
    v_terbatas uuid;
    v_pl uuid;
    n_ins int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    IF to_regclass(format('%I.md_dokumen_metode', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_dokumen_metode tidak ditemukan.', v_schema;
    END IF;

    SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    IF v_instansi IS NULL THEN
        SELECT tenant_id INTO v_instansi FROM md_metode LIMIT 1;
    END IF;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Tidak ada tenant untuk seed dokumen metode.';
    END IF;

    SELECT user_id INTO v_actor FROM fw_users WHERE username = 'said' LIMIT 1;
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor
          FROM fw_users
         ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
         LIMIT 1;
    END IF;
    v_actor := COALESCE(v_actor, 'seed-217');

    SELECT metode_id INTO v_tender FROM md_metode WHERE metode_nama = 'Tender' LIMIT 1;
    SELECT metode_id INTO v_terbatas FROM md_metode WHERE metode_nama = 'Tender Terbatas' LIMIT 1;
    SELECT metode_id INTO v_pl FROM md_metode WHERE metode_nama = 'Penunjukan Langsung' LIMIT 1;

    IF v_tender IS NULL AND v_terbatas IS NULL AND v_pl IS NULL THEN
        RAISE EXCEPTION 'Tidak ada metode Tender / Tender Terbatas / Penunjukan Langsung.';
    END IF;

    CREATE TEMP TABLE _syarat (
        metode_id uuid NOT NULL,
        nama text NOT NULL,
        wajib boolean NOT NULL
    ) ON COMMIT DROP;

    -- ── Tender ──
    IF v_tender IS NOT NULL THEN
        INSERT INTO _syarat (metode_id, nama, wajib) VALUES
            (v_tender, 'NIB (Nomor Induk Berusaha)', true),
            (v_tender, 'NPWP', true),
            (v_tender, 'Akta Pendirian / Perubahan', true),
            (v_tender, 'Surat Penawaran', true),
            (v_tender, 'Dokumen Teknis / Spesifikasi', true),
            (v_tender, 'Jaminan Penawaran', true),
            (v_tender, 'Pakta Integritas', true),
            (v_tender, 'Sertifikat TKDN', false),
            (v_tender, 'Surat Dukungan Bank', false);
    END IF;

    -- ── Tender Terbatas ──
    IF v_terbatas IS NOT NULL THEN
        INSERT INTO _syarat (metode_id, nama, wajib) VALUES
            (v_terbatas, 'NIB (Nomor Induk Berusaha)', true),
            (v_terbatas, 'NPWP', true),
            (v_terbatas, 'Akta Pendirian / Perubahan', true),
            (v_terbatas, 'Surat Penawaran', true),
            (v_terbatas, 'Dokumen Teknis / Spesifikasi', true),
            (v_terbatas, 'Pakta Integritas', true),
            (v_terbatas, 'Bukti Undangan / Konfirmasi Keikutsertaan', true),
            (v_terbatas, 'Jaminan Penawaran', false);
    END IF;

    -- ── Penunjukan Langsung ──
    IF v_pl IS NOT NULL THEN
        INSERT INTO _syarat (metode_id, nama, wajib) VALUES
            (v_pl, 'NIB (Nomor Induk Berusaha)', true),
            (v_pl, 'NPWP', true),
            (v_pl, 'Surat Penawaran', true),
            (v_pl, 'Dokumen Teknis / Spesifikasi', true),
            (v_pl, 'Justifikasi Penunjukan Langsung', true),
            (v_pl, 'Pakta Integritas', true),
            (v_pl, 'Surat Pernyataan Kesanggupan', true);
    END IF;

    INSERT INTO md_dokumen_metode (dokumen_metode_id, instansi_id, metode_id,
        dokumen_metode_nama, dokumen_metode_wajib,
        created_by, updated_by, created_at, updated_at
    )
    SELECT gen_random_uuid(), v_instansi, s.metode_id,
           s.nama, s.wajib,
           v_actor, v_actor, now(), now()
      FROM _syarat s
    ON CONFLICT (metode_id, dokumen_metode_nama) DO NOTHING;

    GET DIAGNOSTICS n_ins = ROW_COUNT;
    RAISE NOTICE '217: insert % baris md_dokumen_metode (schema %, tenant %).', n_ins, v_schema, v_instansi;
END $$;
