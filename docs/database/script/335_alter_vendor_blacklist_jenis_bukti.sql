-- =============================================================================
-- 335 — vendor_blacklist: jenis sementara/permanen, bukti, dan pencabutan
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 034 (tabel vendor_blacklist)
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/335_alter_vendor_blacklist_jenis_bukti.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel regclass;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    v_rel := to_regclass(format('%I.vendor_blacklist', v_schema));
    IF v_rel IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor_blacklist tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_jenis varchar(16)',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_bukti_nama text',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_bukti_path text',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_bukti_mime varchar(128)',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_bukti_ukuran integer',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_cabut_alasan text',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_cabut_at timestamptz',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ADD COLUMN IF NOT EXISTS vendor_blacklist_cabut_by varchar(50)',
        v_schema
    );

    -- Baris lama: tanpa tanggal akhir = permanen.
    EXECUTE format(
        $sql$
        UPDATE %I.vendor_blacklist
           SET vendor_blacklist_jenis = CASE
                 WHEN vendor_blacklist_selesai IS NULL THEN 'permanen'
                 ELSE 'sementara'
               END
         WHERE vendor_blacklist_jenis IS NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.vendor_blacklist
           SET vendor_blacklist_selesai = vendor_blacklist_mulai
         WHERE vendor_blacklist_jenis = 'sementara'
           AND vendor_blacklist_selesai IS NOT NULL
           AND vendor_blacklist_selesai < vendor_blacklist_mulai
        $sql$,
        v_schema
    );

    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ALTER COLUMN vendor_blacklist_jenis SET DEFAULT %L',
        v_schema, 'sementara'
    );
    EXECUTE format(
        'ALTER TABLE %I.vendor_blacklist ALTER COLUMN vendor_blacklist_jenis SET NOT NULL',
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_vendor_blacklist_jenis' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.vendor_blacklist
              ADD CONSTRAINT chk_vendor_blacklist_jenis
              CHECK (vendor_blacklist_jenis IN ('sementara', 'permanen'))
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_vendor_blacklist_periode' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.vendor_blacklist
              ADD CONSTRAINT chk_vendor_blacklist_periode
              CHECK (
                (vendor_blacklist_jenis = 'permanen' AND vendor_blacklist_selesai IS NULL)
                OR (
                  vendor_blacklist_jenis = 'sementara'
                  AND vendor_blacklist_selesai IS NOT NULL
                  AND vendor_blacklist_selesai >= vendor_blacklist_mulai
                )
              )
            $sql$,
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_vendor_blacklist_tenant_status
          ON %I.vendor_blacklist (tenant_id, vendor_blacklist_status)
        $sql$,
        v_schema
    );

    RAISE NOTICE '335: vendor_blacklist jenis/bukti/cabut siap di schema %.', v_schema;
END $$;
