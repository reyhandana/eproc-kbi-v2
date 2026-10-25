-- =============================================================================
-- 261 — Nama tahap penawaran_harga: Pemasukan SPH → Bidding
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 145 (md_tahap.penawaran_harga), 173/242 (modul stage-pemasukan-penawaran)
-- Perubahan:
--   • md_tahap.tahap_nama untuk tahap_kode = penawaran_harga → 'Bidding'
--   • fw_modules.name modul stage-pemasukan-penawaran → 'Bidding' (menu + judul halaman)
--   • bidding_ronde.bidding_ronde_label yang masih 'Pemasukan SPH' → 'Bidding'
-- Kode tahap (penawaran_harga) dan module_id tidak berubah.
--
-- Idempoten (UPDATE deterministik). Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/261_rename_tahap_pemasukan_sph_to_bidding.sql
-- Setelah sukses: login ulang agar menu/judul modul terbaca ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tahap int;
    v_mod int;
    v_ronde int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.md_tahap
        SET tahap_nama = 'Bidding'
        WHERE tahap_kode = 'penawaran_harga'
          AND tahap_nama IS DISTINCT FROM 'Bidding'
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_tahap = ROW_COUNT;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Bidding',
            updated_at = NOW()
        WHERE module_id = 'stage-pemasukan-penawaran'
          AND name IS DISTINCT FROM 'Bidding'
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_mod = ROW_COUNT;

    IF to_regclass(format('%I.bidding_ronde', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            UPDATE %I.bidding_ronde
            SET bidding_ronde_label = 'Bidding',
                updated_at = NOW()
            WHERE bidding_ronde_label = 'Pemasukan SPH'
            $sql$,
            v_schema
        );
        GET DIAGNOSTICS v_ronde = ROW_COUNT;
    ELSE
        v_ronde := 0;
    END IF;

    RAISE NOTICE '261: tahap Bidding siap (schema %; md_tahap %, modul %, ronde %).',
        v_schema, v_tahap, v_mod, v_ronde;
END $$;
