-- =============================================================================
-- 131 — Purchase Request: action request_delete + nomor request otomatis (data lama)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul request & request-view terdaftar; tabel request (114)
--
-- Action     : request_delete di modul request dan request-view
--              (developer + unit-pemohon; log = 1 karena mutasi)
-- Nomor lama : request tanpa nomor diberi PR-{tahun}-{urut 4 digit}, urut per tenant + tahun
--              menurut created_at, melanjutkan angka tertinggi yang sudah ada.
--              Request baru: nomor diisi otomatis oleh handler saat insert.
--
-- Idempoten: action ON CONFLICT; hanya baris tanpa nomor yang diisi.
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/131_request_delete_and_nomor.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_mod text;
    v_gid text;
    v_filled int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan.', v_schema;
    END IF;

    -- Registrasi action hanya untuk modul yang sudah terdaftar.
    FOREACH v_mod IN ARRAY ARRAY['request', 'request-view']
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid = to_regclass(format('%I.fw_modules', v_schema))
        ) THEN
            RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
        END IF;

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            SELECT m.module_id, 'request_delete', 'request', 'delete', 'Hapus request', 1, NOW(), NOW()
            FROM %I.fw_modules m WHERE m.module_id = %L
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
            $sql$,
            v_schema, v_schema, v_mod
        );

        FOREACH v_gid IN ARRAY ARRAY['developer', 'unit-pemohon']
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, %L, 'request_delete', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                  AND EXISTS (SELECT 1 FROM %I.fw_actions WHERE module_id = %L AND action_id = 'request_delete')
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_mod, v_schema, v_gid, v_schema, v_mod
            );
        END LOOP;
    END LOOP;

    -- Isi nomor request lama (bila kolom nomor ada).
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'request_nomor'
    ) THEN
        EXECUTE format(
            $sql$
            WITH src AS (
                SELECT r.request_id, r.tenant_id, r.request_nomor, r.created_at,
                       EXTRACT(YEAR FROM COALESCE(r.request_tanggal, r.created_at))::int AS tahun
                FROM %1$I.request r
            ),
            base AS (
                SELECT tenant_id, tahun,
                       COALESCE(MAX(NULLIF(substring(request_nomor FROM '(\d+)$'), '')::int)
                                FILTER (WHERE request_nomor LIKE 'PR-' || tahun || '-%%'), 0) AS max_urut
                FROM src GROUP BY tenant_id, tahun
            ),
            todo AS (
                SELECT request_id, tenant_id, tahun,
                       row_number() OVER (PARTITION BY tenant_id, tahun ORDER BY created_at, request_id) AS rn
                FROM src WHERE request_nomor IS NULL OR btrim(request_nomor) = ''
            )
            UPDATE %1$I.request p
            SET request_nomor = 'PR-' || t.tahun || '-' || lpad((b.max_urut + t.rn)::text, 4, '0')
            FROM todo t
            JOIN base b ON b.tenant_id = t.tenant_id AND b.tahun = t.tahun
            WHERE p.request_id = t.request_id
            $sql$,
            v_schema
        );
        GET DIAGNOSTICS v_filled = ROW_COUNT;
    END IF;

    RAISE NOTICE '131: request_delete terdaftar; % nomor request lama diisi (schema %).', v_filled, v_schema;
END $$;
