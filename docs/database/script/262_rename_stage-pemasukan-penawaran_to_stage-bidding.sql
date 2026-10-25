-- =============================================================================
-- 262 — Satu modul Bidding: hapus mesin ronde lama, pemasukan → stage-bidding
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 173/242 (modul pemasukan), 048/242 (modul e-Bidding lama)
--
-- Satu module_id: stage-bidding (tahap penawaran_harga).
--   1) Hapus fw_modules lama `stage-bidding` / `bidding` (mesin ronde e_bidding)
--      agar nama bebas — RBAC/action ikut CASCADE.
--   2) Rename stage-pemasukan-penawaran (atau pemasukan-penawaran) → stage-bidding
--   3) Tautkan tahap e_bidding ke modul yang sama (bila masih ada di katalog)
--   4) Nama tahap penawaran_harga → Bidding (bila skrip 261 belum jalan)
-- Data pakai: fw_modules, md_tahap_module, fw_notifikasi, fw_log_activity,
--             fw_groups.meta.first_load_module.
--
-- Tidak ALTER TABLE: DB_USER app sering bukan owner fw_* (live: itgfwnode vs saidrr).
-- FK live sudah ON UPDATE CASCADE; md_tahap_module ON DELETE RESTRICT
--   → tautan modul lama dilepas dulu sebelum DELETE.
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/262_rename_stage-pemasukan-penawaran_to_stage-bidding.sql
-- Setelah sukses: restart API, login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
    v_ebidding uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── 1) Hapus modul mesin ronde lama (stage-bidding / bidding / stage-e-bidding) ──
    --    Hanya jika modul pemasukan masih ada, supaya tidak menghapus modul Bidding baru.
    --    Lepas tautan md_tahap_module dulu (ON DELETE RESTRICT).
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            DELETE FROM %I.md_tahap_module
            WHERE module_id IN ('stage-bidding', 'bidding', 'stage-e-bidding')
              AND EXISTS (
                  SELECT 1 FROM %I.fw_modules m
                  WHERE m.module_id IN ('stage-pemasukan-penawaran', 'pemasukan-penawaran')
              )
            $sql$,
            v_schema, v_schema
        );
    END IF;
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_modules
        WHERE module_id IN ('stage-bidding', 'bidding', 'stage-e-bidding')
          AND EXISTS (
              SELECT 1 FROM %I.fw_modules m
              WHERE m.module_id IN ('stage-pemasukan-penawaran', 'pemasukan-penawaran')
          )
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '262: hapus modul e-Bidding lama: % baris.', v_n;

    -- ── 2) Jejak + first-load pemasukan, lalu rename jadi stage-bidding ──
    IF to_regclass(format('%I.fw_notifikasi', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_notifikasi SET module_id = 'stage-bidding'
                  WHERE module_id IN ('stage-pemasukan-penawaran', 'pemasukan-penawaran', 'stage-e-bidding', 'bidding') $sql$,
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.fw_log_activity', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.fw_log_activity SET module = 'stage-bidding'
                  WHERE module IN ('stage-pemasukan-penawaran', 'pemasukan-penawaran', 'stage-e-bidding', 'bidding') $sql$,
            v_schema
        );
    END IF;
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET meta = jsonb_set(COALESCE(meta, '{}'::jsonb), '{first_load_module}', '"stage-bidding"'),
            updated_at = NOW()
        WHERE meta->>'first_load_module' IN (
            'stage-pemasukan-penawaran', 'pemasukan-penawaran', 'stage-e-bidding', 'bidding'
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET module_id = 'stage-bidding',
            module = 'StageBidding',
            name = 'Bidding',
            updated_at = NOW()
        WHERE module_id IN ('stage-pemasukan-penawaran', 'pemasukan-penawaran')
          AND NOT EXISTS (SELECT 1 FROM %I.fw_modules m2 WHERE m2.module_id = 'stage-bidding')
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '262: pemasukan-penawaran → stage-bidding: % baris.', v_n;

    EXECUTE format(
        $sql$ UPDATE %I.fw_modules SET name = 'Bidding', updated_at = NOW()
              WHERE module_id = 'stage-bidding' AND name IS DISTINCT FROM 'Bidding' $sql$,
        v_schema
    );

    -- ── 3) Tahap e_bidding (katalog lama) mengarah ke modul yang sama ──
    EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'e_bidding' $sql$, v_schema)
        INTO v_ebidding;
    IF v_ebidding IS NOT NULL AND to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT %L, 'stage-bidding', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'stage-bidding')
              AND NOT EXISTS (
                  SELECT 1 FROM %I.md_tahap_module x
                  WHERE x.tahap_id = %L AND x.module_id = 'stage-bidding'
              )
            $sql$,
            v_schema, v_ebidding, v_schema, v_schema, v_ebidding
        );
    END IF;

    -- ── 4) Nama tahap katalog + label ronde (skrip 261) ──
    EXECUTE format(
        $sql$ UPDATE %I.md_tahap SET tahap_nama = 'Bidding'
              WHERE tahap_kode = 'penawaran_harga' AND tahap_nama IS DISTINCT FROM 'Bidding' $sql$,
        v_schema
    );
    IF to_regclass(format('%I.bidding_ronde', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.bidding_ronde SET bidding_ronde_label = 'Bidding', updated_at = NOW()
                  WHERE bidding_ronde_label = 'Pemasukan SPH' $sql$,
            v_schema
        );
    END IF;

    RAISE NOTICE '262: satu modul Bidding siap (schema %).', v_schema;
END $$;
