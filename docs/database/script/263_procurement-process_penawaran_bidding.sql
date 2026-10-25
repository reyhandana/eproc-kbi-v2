-- =============================================================================
-- 263 — Tahap Bidding di kertas kerja: pengaturan + aksi
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 047 (bidding_ronde), 042 (paket_tahap), 228/235 (procurement-process)
--
-- Tidak ALTER bidding_ronde: DB_USER app (itgfwnode) bukan owner (saidrr).
-- Pengaturan disimpan di tabel baru bidding_pengaturan (1:1 paket_tahap).
-- Aksi: penawaran_ringkas, penawaran_simpan, penawaran_buka
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/263_procurement-process_penawaran_bidding.sql
-- Setelah sukses: restart API, login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'procurement-process';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.bidding_pengaturan (
            bidding_pengaturan_id                 UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                             UUID NOT NULL,
            paket_tahap_id                        UUID NOT NULL,
            bidding_pengaturan_skema              VARCHAR(16) NOT NULL DEFAULT 'satu_file',
            bidding_pengaturan_petunjuk           TEXT NULL,
            bidding_pengaturan_pembukaan_status   VARCHAR(16) NOT NULL DEFAULT 'belum',
            bidding_pengaturan_pembukaan_catatan  TEXT NULL,
            bidding_pengaturan_pembukaan_oleh     VARCHAR(50) NULL,
            bidding_pengaturan_pembukaan_pada     TIMESTAMPTZ NULL,
            created_by                            VARCHAR(50) NULL,
            updated_by                            VARCHAR(50) NULL,
            created_at                            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                            TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_bidding_pengaturan PRIMARY KEY (bidding_pengaturan_id),
            CONSTRAINT uq_bidding_pengaturan_tahap UNIQUE (paket_tahap_id),
            CONSTRAINT chk_bidding_pengaturan_skema
                CHECK (bidding_pengaturan_skema IN ('satu_file', 'dua_file')),
            CONSTRAINT chk_bidding_pengaturan_pembukaan
                CHECK (bidding_pengaturan_pembukaan_status IN ('belum', 'teknis', 'selesai')),
            CONSTRAINT fk_bidding_pengaturan_tahap
                FOREIGN KEY (paket_tahap_id) REFERENCES %I.paket_tahap (paket_tahap_id) ON DELETE CASCADE
        )
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_bidding_pengaturan_tenant ON %I.bidding_pengaturan (tenant_id)',
        v_schema
    );

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-process', 'penawaran_ringkas', 'penawaran', 'ringkas', 'Ringkasan operasional tahap Bidding', 0, NOW(), NOW()),
            ('procurement-process', 'penawaran_simpan', 'penawaran', 'simpan', 'Simpan pengaturan & jadwal Bidding', 1, NOW(), NOW()),
            ('procurement-process', 'penawaran_buka', 'penawaran', 'buka', 'Finalisasi pembukaan penawaran (subproses Bidding)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id IN ('penawaran_ringkas', 'penawaran_simpan', 'penawaran_buka')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;
END $$;
