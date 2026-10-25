-- =============================================================================
-- 280 — Kolom struktur ruang lingkup paket (satu | multi)
--
-- Satu pengadaan dapat memilih multi ruang lingkup; UI form menyimpan pilihan.
-- Perilaku multi-scope penuh (jadwal/persyaratan/vendor per lingkup) menyusul.
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Idempoten:
--   ./script/run-pg-sql.sh docs/database/script/280_paket_struktur_lingkup.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        ALTER TABLE %I.paket
            ADD COLUMN IF NOT EXISTS paket_struktur_lingkup VARCHAR(16) NOT NULL DEFAULT 'satu'
    $sql$, v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_paket_struktur_lingkup'
          AND conrelid = format('%I.paket', v_schema)::regclass
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %I.paket
                ADD CONSTRAINT chk_paket_struktur_lingkup
                CHECK (paket_struktur_lingkup IN ('satu', 'multi'))
        $sql$, v_schema);
    END IF;

    EXECUTE format($sql$
        COMMENT ON COLUMN %I.paket.paket_struktur_lingkup IS
            'Struktur pengadaan: satu = satu ruang lingkup; multi = beberapa ruang lingkup.'
    $sql$, v_schema);

    RAISE NOTICE '280: paket_struktur_lingkup di schema %.', v_schema;
END $$;
