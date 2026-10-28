-- =============================================================================
-- 288 — Evaluasi kinerja vendor (indikator, penilaian, nilai)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Prasyarat: contract, vendor, fw_users
--
-- Tabel:
--   vendor_performance_criterion  — indikator per organisasi; bobot aktif = 100
--   vendor_performance_review     — penilaian per kontrak (terkunci bila final)
--   vendor_performance_scores     — nilai per indikator (bobot disalin)
--
-- Skor tidak mengubah status penyedia.
--
-- Idempoten: CREATE IF NOT EXISTS, constraint hanya bila belum ada.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/288_vendor_performance.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
    v_seed text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.contract', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.contract tidak ditemukan. Jalankan skrip kontrak terlebih dahulu.', v_schema;
    END IF;
    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_performance_criterion (
            vendor_performance_criterion_id  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                        UUID NOT NULL,
            criterion_kode                   VARCHAR(64) NOT NULL,
            criterion_nama                   VARCHAR(255) NOT NULL,
            criterion_bobot                  NUMERIC(5, 2) NOT NULL,
            criterion_urutan                 INTEGER NOT NULL DEFAULT 1,
            criterion_aktif                  BOOLEAN NOT NULL DEFAULT TRUE,
            created_by                       VARCHAR(50) NULL,
            updated_by                       VARCHAR(50) NULL,
            created_at                       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                       TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    v_rel := to_regclass(format('%I.vendor_performance_criterion', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_vendor_performance_criterion' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion ADD CONSTRAINT pk_vendor_performance_criterion PRIMARY KEY (vendor_performance_criterion_id)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_vendor_perf_criterion_kode' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion ADD CONSTRAINT uq_vendor_perf_criterion_kode UNIQUE (tenant_id, criterion_kode)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_criterion_created' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion ADD CONSTRAINT fk_vendor_perf_criterion_created FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_criterion_updated' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion ADD CONSTRAINT fk_vendor_perf_criterion_updated FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_criterion_bobot' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion ADD CONSTRAINT chk_vendor_perf_criterion_bobot CHECK (criterion_bobot > 0 AND criterion_bobot <= 100)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_criterion_nama' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion ADD CONSTRAINT chk_vendor_perf_criterion_nama CHECK (length(btrim(criterion_nama)) > 0)', v_schema);
    END IF;

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_vendor_perf_criterion_tenant ON %I.vendor_performance_criterion (tenant_id, criterion_aktif, criterion_urutan)', v_schema);
    EXECUTE format('COMMENT ON TABLE %I.vendor_performance_criterion IS %L', v_schema, 'Indikator penilaian kinerja. Bobot yang aktif pada satu organisasi berjumlah 100 persen.');

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_performance_review (
            vendor_performance_review_id  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                     UUID NOT NULL,
            contract_id                   UUID NOT NULL,
            vendor_id                     UUID NOT NULL,
            review_jenis                  VARCHAR(32) NOT NULL,
            review_periode_mulai          DATE NULL,
            review_periode_selesai        DATE NULL,
            reviewer_id                   VARCHAR(50) NULL,
            score_scale                   VARCHAR(8) NOT NULL DEFAULT '0-100',
            nilai_lulus                   NUMERIC(5, 2) NOT NULL DEFAULT 70,
            total_score                   NUMERIC(5, 2) NULL,
            review_status                 VARCHAR(32) NOT NULL DEFAULT 'draft',
            review_catatan                TEXT NULL,
            review_bukti                  TEXT NULL,
            revision_reason               TEXT NULL,
            revision_history              JSONB NOT NULL DEFAULT '[]'::jsonb,
            approved_by                   VARCHAR(50) NULL,
            approved_at                   TIMESTAMPTZ NULL,
            finalized_by                  VARCHAR(50) NULL,
            finalized_at                  TIMESTAMPTZ NULL,
            created_by                    VARCHAR(50) NULL,
            updated_by                    VARCHAR(50) NULL,
            created_at                    TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                    TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    v_rel := to_regclass(format('%I.vendor_performance_review', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_vendor_performance_review' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT pk_vendor_performance_review PRIMARY KEY (vendor_performance_review_id)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_review_contract' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT fk_vendor_perf_review_contract FOREIGN KEY (contract_id) REFERENCES %I.contract (contract_id) ON DELETE CASCADE ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_review_vendor' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT fk_vendor_perf_review_vendor FOREIGN KEY (vendor_id) REFERENCES %I.vendor (vendor_id) ON DELETE RESTRICT ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_review_reviewer' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT fk_vendor_perf_review_reviewer FOREIGN KEY (reviewer_id) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_review_approved' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT fk_vendor_perf_review_approved FOREIGN KEY (approved_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_review_finalized' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT fk_vendor_perf_review_finalized FOREIGN KEY (finalized_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_review_created' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT fk_vendor_perf_review_created FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_review_updated' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT fk_vendor_perf_review_updated FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_review_jenis' AND conrelid = v_rel) THEN
        EXECUTE format($sql$ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT chk_vendor_perf_review_jenis CHECK (review_jenis IN ('milestone', 'periodic', 'final'))$sql$, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_review_status' AND conrelid = v_rel) THEN
        EXECUTE format($sql$ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT chk_vendor_perf_review_status CHECK (review_status IN ('draft', 'submitted', 'under_review', 'approved', 'finalized'))$sql$, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_review_scale' AND conrelid = v_rel) THEN
        EXECUTE format($sql$ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT chk_vendor_perf_review_scale CHECK (score_scale IN ('0-100', '1-5'))$sql$, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_review_lulus' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT chk_vendor_perf_review_lulus CHECK (nilai_lulus >= 0 AND nilai_lulus <= 100 AND (total_score IS NULL OR (total_score >= 0 AND total_score <= 100)))', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_review_periode' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_review ADD CONSTRAINT chk_vendor_perf_review_periode CHECK ((review_periode_mulai IS NULL AND review_periode_selesai IS NULL) OR (review_periode_selesai >= review_periode_mulai))', v_schema);
    END IF;

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_vendor_perf_review_contract ON %I.vendor_performance_review (tenant_id, contract_id)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_vendor_perf_review_vendor ON %I.vendor_performance_review (tenant_id, vendor_id, review_status)', v_schema);
    EXECUTE format('COMMENT ON TABLE %I.vendor_performance_review IS %L', v_schema, 'Penilaian kinerja penyedia pada satu kontrak. Status finalized terkunci. Revisi menyimpan alasan di revision_history. Tidak menonaktifkan penyedia.');
    EXECUTE format('COMMENT ON COLUMN %I.vendor_performance_review.revision_history IS %L', v_schema, 'Jejak revisi setelah final: alasan, nilai sebelumnya, waktu, dan pelaku.');

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_performance_scores (
            vendor_performance_score_id      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                        UUID NOT NULL,
            vendor_performance_review_id     UUID NOT NULL,
            vendor_performance_criterion_id  UUID NOT NULL,
            score_bobot                      NUMERIC(5, 2) NOT NULL,
            score_nilai                      NUMERIC(6, 2) NOT NULL,
            score_catatan                    TEXT NULL,
            created_by                       VARCHAR(50) NULL,
            updated_by                       VARCHAR(50) NULL,
            created_at                       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                       TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    v_rel := to_regclass(format('%I.vendor_performance_scores', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_vendor_performance_scores' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT pk_vendor_performance_scores PRIMARY KEY (vendor_performance_score_id)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_vendor_perf_score_criterion' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT uq_vendor_perf_score_criterion UNIQUE (vendor_performance_review_id, vendor_performance_criterion_id)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_score_review' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT fk_vendor_perf_score_review FOREIGN KEY (vendor_performance_review_id) REFERENCES %I.vendor_performance_review (vendor_performance_review_id) ON DELETE CASCADE ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_score_criterion' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT fk_vendor_perf_score_criterion FOREIGN KEY (vendor_performance_criterion_id) REFERENCES %I.vendor_performance_criterion (vendor_performance_criterion_id) ON DELETE RESTRICT ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_score_created' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT fk_vendor_perf_score_created FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_vendor_perf_score_updated' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT fk_vendor_perf_score_updated FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE', v_schema, v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_score_bobot' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT chk_vendor_perf_score_bobot CHECK (score_bobot > 0 AND score_bobot <= 100)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_perf_score_nilai' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_scores ADD CONSTRAINT chk_vendor_perf_score_nilai CHECK (score_nilai >= 0 AND score_nilai <= 100)', v_schema);
    END IF;

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_vendor_perf_scores_review ON %I.vendor_performance_scores (vendor_performance_review_id)', v_schema);
    EXECUTE format('COMMENT ON TABLE %I.vendor_performance_scores IS %L', v_schema, 'Nilai per indikator. score_bobot menyalin bobot saat disimpan.');

    -- Indikator bawaan untuk organisasi yang sudah punya kontrak atau konfigurasi.
    IF to_regclass(format('%I.tenant_config', v_schema)) IS NOT NULL THEN
        v_seed := format($sql$
            INSERT INTO %1$I.vendor_performance_criterion (
                tenant_id, criterion_kode, criterion_nama, criterion_bobot, criterion_urutan, criterion_aktif
            )
            SELECT t.tenant_id, v.kode, v.nama, v.bobot, v.urutan, TRUE
            FROM (
                SELECT tenant_id FROM %1$I.tenant_config
                UNION
                SELECT tenant_id FROM %1$I.contract
            ) AS t
            CROSS JOIN (VALUES
                ('kualitas', 'Kualitas hasil pekerjaan', 35::numeric, 1),
                ('waktu', 'Ketepatan waktu', 25::numeric, 2),
                ('kepatuhan', 'Kepatuhan kontrak', 20::numeric, 3),
                ('komunikasi', 'Komunikasi dan respons', 10::numeric, 4),
                ('purnajual', 'Layanan purnajual', 10::numeric, 5)
            ) AS v(kode, nama, bobot, urutan)
            ON CONFLICT (tenant_id, criterion_kode) DO NOTHING
        $sql$, v_schema);
    ELSE
        v_seed := format($sql$
            INSERT INTO %1$I.vendor_performance_criterion (
                tenant_id, criterion_kode, criterion_nama, criterion_bobot, criterion_urutan, criterion_aktif
            )
            SELECT t.tenant_id, v.kode, v.nama, v.bobot, v.urutan, TRUE
            FROM (SELECT DISTINCT tenant_id FROM %1$I.contract) AS t
            CROSS JOIN (VALUES
                ('kualitas', 'Kualitas hasil pekerjaan', 35::numeric, 1),
                ('waktu', 'Ketepatan waktu', 25::numeric, 2),
                ('kepatuhan', 'Kepatuhan kontrak', 20::numeric, 3),
                ('komunikasi', 'Komunikasi dan respons', 10::numeric, 4),
                ('purnajual', 'Layanan purnajual', 10::numeric, 5)
            ) AS v(kode, nama, bobot, urutan)
            ON CONFLICT (tenant_id, criterion_kode) DO NOTHING
        $sql$, v_schema);
    END IF;
    EXECUTE v_seed;

    EXECUTE format($sql$
        CREATE OR REPLACE FUNCTION %I.fn_vendor_perf_weight_sum()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $fn$
        DECLARE
            v_tenant uuid;
            v_sum numeric;
        BEGIN
            v_tenant := COALESCE(NEW.instansi_id, OLD.instansi_id);
            SELECT COALESCE(SUM(criterion_bobot), 0) INTO v_sum
            FROM %I.vendor_performance_criterion
            WHERE instansi_id = v_tenant AND criterion_aktif IS TRUE;
            IF v_sum <> 0 AND abs(v_sum - 100) > 0.001 THEN
                RAISE EXCEPTION 'Bobot indikator aktif harus berjumlah 100 persen.';
            END IF;
            RETURN NULL;
        END;
        $fn$
    $sql$, v_schema, v_schema);

    v_rel := to_regclass(format('%I.vendor_performance_criterion', v_schema));
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_vendor_perf_weight_sum' AND tgrelid = v_rel
    ) THEN
        EXECUTE format($sql$
            CREATE CONSTRAINT TRIGGER trg_vendor_perf_weight_sum
            AFTER INSERT OR UPDATE OR DELETE ON %I.vendor_performance_criterion
            DEFERRABLE INITIALLY DEFERRED
            FOR EACH ROW
            EXECUTE FUNCTION %I.fn_vendor_perf_weight_sum()
        $sql$, v_schema, v_schema);
    END IF;

    RAISE NOTICE '288: tabel penilaian kinerja vendor dicatat di schema %.', v_schema;
END $$;
