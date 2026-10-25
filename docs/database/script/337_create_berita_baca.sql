-- =============================================================================
-- 337 — Jejak baca kotak masuk berita (per pengguna)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 331 (tabel berita)
-- Idempoten: CREATE IF NOT EXISTS.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/337_create_berita_baca.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.berita_baca (
            berita_baca_id  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            berita_id       UUID NOT NULL,
            user_id         VARCHAR(50) NOT NULL,
            dibaca_pada     TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_berita_baca PRIMARY KEY (berita_baca_id),
            CONSTRAINT uq_berita_baca_user UNIQUE (tenant_id, berita_id, user_id)
        )
    $sql$, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_berita_baca_user ON %I.berita_baca (tenant_id, user_id, dibaca_pada DESC)',
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_berita_baca_berita'
          AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.berita_baca ADD CONSTRAINT fk_berita_baca_berita FOREIGN KEY (berita_id) REFERENCES %1$I.berita (berita_id) ON UPDATE CASCADE ON DELETE CASCADE',
            v_schema
        );
    END IF;
END $$;
