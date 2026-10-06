-- =============================================================================
-- 157 — Penilaian teknis dinamis per paket (acuan eproc-pid EvaluasiTeknisTender)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 049 (evaluasi_hasil), 153 (modul paket-detail)
-- Perubahan:
--   evaluasi_penilaian        tabel baru — 1 baris per paket (status draf/final, catatan, finalisasi)
--   evaluasi_penilaian_head   tabel baru — parameter penilaian berbobot %
--   evaluasi_penilaian_sub    tabel baru — sub-penilaian + nilai referensi
--   evaluasi_penilaian_nilai  tabel baru — nilai (0–100) per sub × penyedia + score
--   fw_actions / hak          aksi penilaian_* di paket-detail
--                             (developer + tim-pengadaan penuh; executive baca; penyedia tanpa hak)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/157_create_evaluasi_penilaian_teknis.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── evaluasi_penilaian ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.evaluasi_penilaian (
            evaluasi_penilaian_id uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             uuid NOT NULL,
            paket_id              uuid NOT NULL,
            penilaian_status      varchar(10) NOT NULL DEFAULT 'draf',
            penilaian_catatan     text NULL,
            difinalkan_oleh       varchar(50) NULL,
            difinalkan_pada       timestamptz NULL,
            created_by            varchar(50) NULL,
            updated_by            varchar(50) NULL,
            created_at            timestamptz NULL DEFAULT now(),
            updated_at            timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_evaluasi_penilaian PRIMARY KEY (evaluasi_penilaian_id),
            CONSTRAINT uq_evaluasi_penilaian_paket UNIQUE (paket_id),
            CONSTRAINT fk_evaluasi_penilaian_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON DELETE CASCADE,
            CONSTRAINT chk_evaluasi_penilaian_status CHECK (penilaian_status IN ('draf', 'final'))
        )
    $sql$, v_schema);

    -- ── evaluasi_penilaian_head ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.evaluasi_penilaian_head (
            evaluasi_penilaian_head_id uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  uuid NOT NULL,
            paket_id                   uuid NOT NULL,
            penilaian_text             varchar(255) NOT NULL,
            bobot_pct                  numeric(6,2) NOT NULL DEFAULT 0,
            urutan                     integer NOT NULL DEFAULT 1,
            created_by                 varchar(50) NULL,
            created_at                 timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_evaluasi_penilaian_head PRIMARY KEY (evaluasi_penilaian_head_id),
            CONSTRAINT fk_evaluasi_penilaian_head_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON DELETE CASCADE,
            CONSTRAINT chk_evaluasi_penilaian_head_bobot CHECK (bobot_pct >= 0 AND bobot_pct <= 100)
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_evaluasi_penilaian_head_paket ON %1$I.evaluasi_penilaian_head (paket_id)', v_schema);

    -- ── evaluasi_penilaian_sub ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.evaluasi_penilaian_sub (
            evaluasi_penilaian_sub_id  uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  uuid NOT NULL,
            evaluasi_penilaian_head_id uuid NOT NULL,
            penilaian_text             varchar(255) NOT NULL,
            nilai_ref                  numeric(12,2) NULL,
            urutan                     integer NOT NULL DEFAULT 1,
            created_by                 varchar(50) NULL,
            created_at                 timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_evaluasi_penilaian_sub PRIMARY KEY (evaluasi_penilaian_sub_id),
            CONSTRAINT fk_evaluasi_penilaian_sub_head FOREIGN KEY (evaluasi_penilaian_head_id)
                REFERENCES %1$I.evaluasi_penilaian_head (evaluasi_penilaian_head_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_evaluasi_penilaian_sub_head ON %1$I.evaluasi_penilaian_sub (evaluasi_penilaian_head_id)', v_schema);

    -- ── evaluasi_penilaian_nilai ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.evaluasi_penilaian_nilai (
            evaluasi_penilaian_nilai_id uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   uuid NOT NULL,
            evaluasi_penilaian_sub_id   uuid NOT NULL,
            vendor_id                   uuid NOT NULL,
            nilai                       numeric(6,2) NULL,
            score                       numeric(8,2) NULL,
            created_by                  varchar(50) NULL,
            updated_by                  varchar(50) NULL,
            created_at                  timestamptz NULL DEFAULT now(),
            updated_at                  timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_evaluasi_penilaian_nilai PRIMARY KEY (evaluasi_penilaian_nilai_id),
            CONSTRAINT uq_evaluasi_penilaian_nilai UNIQUE (evaluasi_penilaian_sub_id, vendor_id),
            CONSTRAINT fk_evaluasi_penilaian_nilai_sub FOREIGN KEY (evaluasi_penilaian_sub_id)
                REFERENCES %1$I.evaluasi_penilaian_sub (evaluasi_penilaian_sub_id) ON DELETE CASCADE,
            CONSTRAINT fk_evaluasi_penilaian_nilai_vendor FOREIGN KEY (vendor_id)
                REFERENCES %1$I.vendor (vendor_id) ON DELETE CASCADE,
            CONSTRAINT chk_evaluasi_penilaian_nilai_range CHECK (nilai IS NULL OR (nilai >= 0 AND nilai <= 100))
        )
    $sql$, v_schema);

    -- ── Aksi panel di paket-detail ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'penilaian_get', 'penilaian', 'get', 'Detail penilaian teknis', 0, NOW(), NOW()),
            ('paket-detail', 'penilaian_simpan', 'penilaian', 'simpan', 'Simpan matriks penilaian teknis', 1, NOW(), NOW()),
            ('paket-detail', 'penilaian_final', 'penilaian', 'final', 'Finalisasi penilaian teknis', 1, NOW(), NOW()),
            ('paket-detail', 'penilaian_buka', 'penilaian', 'buka', 'Buka kembali penilaian teknis', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- developer + tim-pengadaan: semua aksi baru.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-detail' AND a.action_id LIKE 'penilaian\_%%'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- executive: baca saja.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', 'paket-detail', 'penilaian_get', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '157: penilaian teknis dinamis + aksi paket-detail terdaftar (schema %).', v_schema;
END $$;
