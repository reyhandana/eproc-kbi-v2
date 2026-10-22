-- =============================================================================
-- 250 — E-Aanwijzing: riwayat sesi (buka → tutup → buka lagi → tutup lagi)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 045 (aanwijzing), 247 (kolom jejak sesi di aanwijzing)
-- Perubahan:
--   • Tabel aanwijzing_sesi — satu baris per periode sesi (dibuka_pada/oleh, ditutup_pada/oleh)
--   • Indeks unik parsial: maksimal satu sesi terbuka (ditutup_pada IS NULL) per aanwijzing
--   • Backfill dari kolom aanwijzing_sesi_* (sesi yang sudah tercatat di skrip 247)
-- Kolom aanwijzing_sesi_* di tabel aanwijzing tetap dipakai sebagai penunjuk SESI TERAKHIR
-- (dibuka → ditutup_pada kosong; buka ulang → ditutup_pada dikosongkan lagi).
--
-- CATATAN KEPEMILIKAN: jalankan dengan role PEMILIK tabel agar hak role aplikasi otomatis terbawa
-- (default privileges); bila superuser, beri GRANT manual ke role aplikasi.
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   psql -v ON_ERROR_STOP=1 -c "SELECT set_config('app.schema','eproc',false);" -f docs/database/script/250_aanwijzing_sesi_riwayat.sql
-- Setelah sukses: restart API.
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

    -- Riwayat periode sesi; pelaku = fw_users.user_id (FK logis).
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.aanwijzing_sesi (
            aanwijzing_sesi_id          uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   uuid NOT NULL,
            aanwijzing_id               uuid NOT NULL,
            aanwijzing_sesi_dibuka_pada timestamptz NOT NULL DEFAULT now(),
            aanwijzing_sesi_dibuka_oleh varchar(50) NULL,
            aanwijzing_sesi_ditutup_pada timestamptz NULL,
            aanwijzing_sesi_ditutup_oleh varchar(50) NULL,
            created_at                  timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_aanwijzing_sesi PRIMARY KEY (aanwijzing_sesi_id)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE INDEX IF NOT EXISTS idx_aanwijzing_sesi_aanwijzing
            ON %1$I.aanwijzing_sesi (aanwijzing_id, aanwijzing_sesi_dibuka_pada)
    $sql$, v_schema);

    -- Satu sesi terbuka per aanwijzing.
    EXECUTE format($sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uk_aanwijzing_sesi_terbuka
            ON %1$I.aanwijzing_sesi (aanwijzing_id) WHERE aanwijzing_sesi_ditutup_pada IS NULL
    $sql$, v_schema);

    -- Backfill: sesi dari skrip 247 yang belum punya baris riwayat.
    EXECUTE format($sql$
        INSERT INTO %1$I.aanwijzing_sesi
            (tenant_id, aanwijzing_id, aanwijzing_sesi_dibuka_pada, aanwijzing_sesi_dibuka_oleh,
             aanwijzing_sesi_ditutup_pada, aanwijzing_sesi_ditutup_oleh)
        SELECT a.tenant_id, a.aanwijzing_id, a.aanwijzing_sesi_dibuka_pada, a.aanwijzing_sesi_dibuka_oleh,
               a.aanwijzing_sesi_ditutup_pada, a.aanwijzing_sesi_ditutup_oleh
        FROM %1$I.aanwijzing a
        WHERE a.aanwijzing_sesi_dibuka_pada IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM %1$I.aanwijzing_sesi s WHERE s.aanwijzing_id = a.aanwijzing_id)
    $sql$, v_schema);

    RAISE NOTICE '250: riwayat sesi E-Aanwijzing siap (schema %).', v_schema;
END $$;
