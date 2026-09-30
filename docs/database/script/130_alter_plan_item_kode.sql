-- =============================================================================
-- 130 — Kode paket RUP (plan_item.plan_item_kode) + pengisian paket lama
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 114 (plan_item)
--
-- Format kode : RUP-{plan_tahun}-{urut 4 digit}, urut per tenant + tahun (mis. RUP-2026-0018)
-- Paket lama  : diberi kode berurutan menurut created_at (lalu plan_item_id)
-- Paket baru  : kode diisi otomatis oleh handler plan saat insert
--
-- Idempoten: kolom/indeks IF NOT EXISTS; hanya baris tanpa kode yang diisi
--            (urutan melanjutkan angka tertinggi yang sudah ada per tenant + tahun).
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/130_alter_plan_item_kode.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_filled int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.plan_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.plan_item tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format('ALTER TABLE %I.plan_item ADD COLUMN IF NOT EXISTS plan_item_kode VARCHAR(32) NULL', v_schema);

    -- Isi paket lama: urut per tenant + tahun, melanjutkan angka tertinggi yang sudah ada.
    EXECUTE format(
        $sql$
        WITH base AS (
            SELECT ri.tenant_id, r.plan_tahun,
                   COALESCE(MAX(NULLIF(substring(ri.plan_item_kode FROM '(\d+)$'), '')::int), 0) AS max_urut
            FROM %1$I.plan_item ri
            JOIN %1$I.plan r ON r.plan_id = ri.plan_id
            GROUP BY ri.tenant_id, r.plan_tahun
        ),
        todo AS (
            SELECT ri.plan_item_id, ri.tenant_id, r.plan_tahun,
                   row_number() OVER (
                       PARTITION BY ri.tenant_id, r.plan_tahun ORDER BY ri.created_at, ri.plan_item_id
                   ) AS rn
            FROM %1$I.plan_item ri
            JOIN %1$I.plan r ON r.plan_id = ri.plan_id
            WHERE ri.plan_item_kode IS NULL
        )
        UPDATE %1$I.plan_item p
        SET plan_item_kode = 'RUP-' || t.plan_tahun || '-' || lpad((b.max_urut + t.rn)::text, 4, '0')
        FROM todo t
        JOIN base b ON b.tenant_id = t.tenant_id AND b.plan_tahun = t.plan_tahun
        WHERE p.plan_item_id = t.plan_item_id
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_filled = ROW_COUNT;

    EXECUTE format(
        $sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uk_plan_item_kode
            ON %I.plan_item (tenant_id, plan_item_kode) WHERE plan_item_kode IS NOT NULL
        $sql$,
        v_schema
    );

    RAISE NOTICE '130: kolom plan_item_kode siap; % paket lama diberi kode (schema %).', v_filled, v_schema;
END $$;
