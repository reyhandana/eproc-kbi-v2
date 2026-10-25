-- =============================================================================
-- 267 — md_tahap.tahap_urutan: urutan tampilan katalog master tahap
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 076/030 (md_tahap), 145 (seed tahap)
--
-- Perubahan:
--   • Kolom tahap_urutan INTEGER NOT NULL DEFAULT 0
--   • Index untuk ORDER BY
--   • Backfill urutan alur pengadaan tipikal (kelipatan 10); sisanya di akhir
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/267_alter_md_tahap_urutan.sql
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
    IF to_regclass(format('%I.md_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_tahap tidak ditemukan.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = v_schema AND table_name = 'md_tahap' AND column_name = 'tahap_urutan'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_tahap ADD COLUMN tahap_urutan INTEGER NOT NULL DEFAULT 0',
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.md_tahap.tahap_urutan IS
            'Urutan tampilan katalog tahap (master-tahap / picklist); lebih kecil = lebih dulu' $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_tahap_urutan ON %I.md_tahap (tahap_urutan, tahap_nama) $sql$,
        v_schema
    );

    -- Backfill hanya baris yang masih 0 (jangan timpa urutan yang sudah diatur admin).
    EXECUTE format(
        $sql$
        UPDATE %I.md_tahap t
        SET tahap_urutan = v.urut
        FROM (VALUES
            ('pengumuman', 10),
            ('undangan', 20),
            ('prakualifikasi', 30),
            ('aanwijzing', 40),
            ('beauty_contest', 50),
            ('penawaran_harga', 60),
            ('e_bidding', 70),
            ('evaluasi', 80),
            ('evaluasi_teknis', 80),
            ('koreksi_aritmatik', 90),
            ('klarifikasi_negosiasi', 100),
            ('reverse_auction', 110),
            ('penetapan_pemenang', 120),
            ('masa_sanggah', 130),
            ('pascakualifikasi', 140),
            ('assign_pic', 150),
            ('po_spk', 160),
            ('agreement', 170),
            ('kontrak', 180),
            ('kick_off', 190),
            ('bast', 200),
            ('fppmkl', 210),
            ('mpv', 220)
        ) AS v(kode, urut)
        WHERE t.tahap_kode = v.kode
          AND t.tahap_urutan = 0
        $sql$,
        v_schema
    );

    -- Sisa tanpa mapping: taruh setelah 900 menurut nama.
    EXECUTE format(
        $sql$
        WITH ranked AS (
            SELECT tahap_id,
                   900 + (ROW_NUMBER() OVER (ORDER BY tahap_nama, tahap_kode))::int AS urut
            FROM %I.md_tahap
            WHERE tahap_urutan = 0
        )
        UPDATE %I.md_tahap t
        SET tahap_urutan = ranked.urut
        FROM ranked
        WHERE t.tahap_id = ranked.tahap_id
        $sql$,
        v_schema, v_schema
    );

    RAISE NOTICE '267: md_tahap.tahap_urutan siap di schema %.', v_schema;
END $$;
