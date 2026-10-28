-- =============================================================================
-- 376 — Seed/perbaiki alasan daftar hitam portal (PT Epsilon Solusi)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 034 (vendor_blacklist), 167 (vendor Epsilon), 335 (jenis)
-- Tujuan: ganti alasan placeholder (asdas…) jadi teks profesional untuk halaman
--         Daftar Hitam portal publik; idempoten.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/376_seed_vendor_blacklist_portal.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_epsilon uuid := 'a19e0010-0000-4000-8000-000000000005';
    v_actor text;
    v_alasan text := 'Melanggar ketentuan pengadaan: tidak memenuhi kewajiban kontrak dan menyampaikan dokumen yang tidak sesuai.';
    v_rel regclass;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    v_rel := to_regclass(format('%I.vendor_blacklist', v_schema));
    IF v_rel IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor_blacklist tidak ditemukan.', v_schema;
    END IF;

    PERFORM set_config('search_path', v_schema, true);

    IF NOT EXISTS (SELECT 1 FROM vendor WHERE vendor_id = v_epsilon AND tenant_id = v_instansi) THEN
        RAISE EXCEPTION 'Vendor Epsilon (seed 167) tidak ditemukan di schema %.', v_schema;
    END IF;

    SELECT user_id INTO v_actor FROM fw_users WHERE username = 'dummy.staf-tdr';
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor FROM fw_users WHERE username = 'integra';
    END IF;

    -- Perbaiki baris aktif yang masih memakai alasan acak / placeholder.
    EXECUTE format(
        $sql$
        UPDATE %I.vendor_blacklist
           SET vendor_blacklist_alasan = %L,
               updated_at = NOW(),
               updated_by = COALESCE(%L, updated_by)
         WHERE tenant_id = %L
           AND vendor_id = %L
           AND vendor_blacklist_status = 'active'
           AND (
                 vendor_blacklist_alasan ~* '^asd+$'
              OR vendor_blacklist_alasan ~* 'asd{3,}'
              OR length(trim(vendor_blacklist_alasan)) < 8
           )
        $sql$,
        v_schema, v_alasan, v_actor, v_instansi, v_epsilon
    );

    -- Pastikan ada minimal satu blacklist aktif untuk demo portal.
    IF NOT EXISTS (
        SELECT 1
          FROM vendor_blacklist
         WHERE instansi_id = v_instansi
           AND vendor_id = v_epsilon
           AND vendor_blacklist_status = 'active'
    ) THEN
        INSERT INTO vendor_blacklist (
            tenant_id,
            vendor_id,
            vendor_blacklist_alasan,
            vendor_blacklist_mulai,
            vendor_blacklist_selesai,
            vendor_blacklist_status,
            vendor_blacklist_jenis,
            created_by,
            updated_by
        ) VALUES (
            v_instansi,
            v_epsilon,
            v_alasan,
            CURRENT_DATE - 1,
            NULL,
            'active',
            'permanen',
            COALESCE(v_actor, 'system'),
            COALESCE(v_actor, 'system')
        );
    ELSE
        -- Samakan alasan aktif Epsilon ke teks seed (termasuk baris yang sudah diperbaiki / sudah baik).
        UPDATE vendor_blacklist
           SET vendor_blacklist_alasan = v_alasan,
               updated_at = NOW(),
               updated_by = COALESCE(v_actor, updated_by)
         WHERE instansi_id = v_instansi
           AND vendor_id = v_epsilon
           AND vendor_blacklist_status = 'active'
           AND vendor_blacklist_alasan IS DISTINCT FROM v_alasan;
    END IF;

    -- Status operasional vendor ikut daftar hitam.
    UPDATE vendor
       SET vendor_status = 'blacklisted',
           updated_at = NOW(),
           updated_by = COALESCE(v_actor, updated_by)
     WHERE vendor_id = v_epsilon
       AND tenant_id = v_instansi
       AND vendor_status IS DISTINCT FROM 'blacklisted';

    RAISE NOTICE '376: alasan blacklist Epsilon diset di schema %.', v_schema;
END $$;
