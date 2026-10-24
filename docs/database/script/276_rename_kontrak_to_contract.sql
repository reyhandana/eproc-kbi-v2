-- =============================================================================
-- 276 — Rename tabel kontrak → contract (Contract Management, desain §3)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default / app.schema)
--
-- Prasyarat: 053 (kontrak, kontrak_versi, kontrak_legal, po_spk, agreement,
--            bast, kick_off) dan 161 (kolom kontrak_versi_nama, kontrak_versi_ket).
--
-- Perubahan:
--   • kontrak            → contract;        kolom kontrak_*       → contract_*
--   • kontrak_versi      → contract_version; kontrak_versi_*      → contract_version_*
--                          dan kontrak_id                         → contract_id
--   • kontrak_legal      → contract_legal;   kolom kontrak_*       → contract_*
--   • po_spk, agreement, bast, kick_off: kolom kontrak_id → contract_id
--   • Constraint, index, dan sequence milik tabel di atas yang namanya
--     memuat "kontrak" di-rename (token kontrak_versi dulu, lalu kontrak)
--   • contract_status: berjalan→active, selesai→completed, dibatalkan→cancelled
--     CHECK diganti. Nilai tambahan desain §3 ikut diizinkan:
--     pending_approval, suspended, terminated, expired, closed
--
-- Tidak diubah: module_id kontrak, fw_actions, md_jenis_kontrak,
--   status kontrak_legal / po_spk / bast, nilai tte_entitas 'kontrak'.
-- Kolom kontrak_* lain yang sudah ada di ketiga tabel header (alter setelah 053)
-- ikut di-rename dengan aturan prefiks yang sama.
--
-- Idempoten. Kedua nama (lama dan baru) sekaligus → skrip gagal (rollback).
-- Eksekusi hanya setelah konfirmasi (rule 23) — jangan dijalankan otomatis:
--   ./script/run-pg-sql.sh docs/database/script/276_rename_kontrak_to_contract.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    -- Nilai contract_status yang sah setelah pemetaan (desain §3).
    v_allowed text[] := ARRAY[
        'draft', 'active', 'completed', 'cancelled',
        'pending_approval', 'suspended', 'terminated', 'expired', 'closed'
    ];
    v_tables text[] := ARRAY[
        'contract', 'contract_version', 'contract_legal',
        'po_spk', 'agreement', 'bast', 'kick_off'
    ];
    v_table text;
    v_col text;
    v_old text;
    v_new text;
    v_rel oid;
    v_in text;
    v_bad text;
    v_names text[];
    v_contype "char";
    v_cols int := 0;
    v_cons int := 0;
    v_idx int := 0;
    v_seq int := 0;
    v_status int := 0;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Set app.schema atau samakan v_schema_default dengan DB_PG_SCHEMA.', v_schema;
    END IF;

    -- ── 1. Rename tabel (FK mengikuti OID; nama constraint belum berubah) ──
    FOR r IN
        SELECT old_name, new_name
        FROM (VALUES
            ('kontrak', 'contract'),
            ('kontrak_versi', 'contract_version'),
            ('kontrak_legal', 'contract_legal')
        ) AS pair(old_name, new_name)
    LOOP
        IF to_regclass(format('%I.%I', v_schema, r.old_name)) IS NOT NULL
           AND to_regclass(format('%I.%I', v_schema, r.new_name)) IS NOT NULL THEN
            RAISE EXCEPTION 'Tabel %.% dan %.% sama-sama ada. Rename dibatalkan.',
                v_schema, r.old_name, v_schema, r.new_name;
        ELSIF to_regclass(format('%I.%I', v_schema, r.old_name)) IS NOT NULL THEN
            EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, r.old_name, r.new_name);
        END IF;
    END LOOP;

    IF to_regclass(format('%I.contract', v_schema)) IS NULL
       OR to_regclass(format('%I.contract_version', v_schema)) IS NULL
       OR to_regclass(format('%I.contract_legal', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel contract / contract_version / contract_legal tidak ada di schema %. Jalankan skrip 053 terlebih dahulu.', v_schema;
    END IF;

    FOREACH v_table IN ARRAY ARRAY['po_spk', 'agreement', 'bast', 'kick_off']
    LOOP
        IF to_regclass(format('%I.%I', v_schema, v_table)) IS NULL THEN
            RAISE EXCEPTION 'Tabel %.% tidak ditemukan. Jalankan skrip 053 terlebih dahulu.', v_schema, v_table;
        END IF;
    END LOOP;

    -- ── 2. Kolom header: kontrak_* → contract_* ; versi: kontrak_versi_* → contract_version_* ──
    FOREACH v_table IN ARRAY ARRAY['contract', 'contract_version', 'contract_legal']
    LOOP
        -- Snapshot nama kolom dulu; ALTER di dalam kursor katalog tidak andal.
        SELECT coalesce(array_agg(column_name ORDER BY column_name), ARRAY[]::text[])
        INTO v_names
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = v_table
          AND left(column_name, 8) = 'kontrak_';

        FOREACH v_col IN ARRAY v_names
        LOOP
            IF v_table = 'contract_version' AND v_col = 'kontrak_id' THEN
                v_new := 'contract_id';
            ELSIF v_table = 'contract_version' AND left(v_col, 14) = 'kontrak_versi_' THEN
                v_new := 'contract_version_' || substring(v_col FROM 15);
            ELSIF left(v_col, 8) = 'kontrak_' THEN
                v_new := 'contract_' || substring(v_col FROM 9);
            ELSE
                RAISE EXCEPTION 'Kolom %.%.% tidak punya aturan rename.', v_schema, v_table, v_col;
            END IF;

            IF v_new IS NULL OR v_new = '' OR v_new = v_col THEN
                RAISE EXCEPTION 'Hasil rename kolom %.%.% tidak valid (%).', v_schema, v_table, v_col, v_new;
            END IF;

            IF EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = v_schema
                  AND table_name = v_table
                  AND column_name = v_new
            ) THEN
                RAISE EXCEPTION 'Kolom %.%.% sudah ada; %.% tidak di-rename.', v_schema, v_table, v_new, v_table, v_col;
            END IF;

            EXECUTE format(
                'ALTER TABLE %I.%I RENAME COLUMN %I TO %I',
                v_schema, v_table, v_col, v_new
            );
            v_cols := v_cols + 1;
        END LOOP;
    END LOOP;

    -- ── 3. FK anak: hanya kontrak_id → contract_id ──
    FOREACH v_table IN ARRAY ARRAY['po_spk', 'agreement', 'bast', 'kick_off']
    LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = v_table AND column_name = 'kontrak_id'
        ) AND EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = v_table AND column_name = 'contract_id'
        ) THEN
            RAISE EXCEPTION 'Tabel %.% punya kontrak_id dan contract_id sekaligus.', v_schema, v_table;
        ELSIF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = v_table AND column_name = 'kontrak_id'
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.%I RENAME COLUMN kontrak_id TO contract_id',
                v_schema, v_table
            );
            v_cols := v_cols + 1;
        ELSIF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = v_table AND column_name = 'contract_id'
        ) THEN
            RAISE EXCEPTION 'Tabel %.% tidak punya kontrak_id maupun contract_id.', v_schema, v_table;
        END IF;
    END LOOP;

    -- ── 4. Constraint yang namanya masih memuat kontrak (PK/UNIQUE ikut merename index) ──
    FOREACH v_table IN ARRAY v_tables
    LOOP
        v_rel := to_regclass(format('%I.%I', v_schema, v_table));
        SELECT coalesce(array_agg(conname ORDER BY conname), ARRAY[]::text[])
        INTO v_names
        FROM pg_constraint
        WHERE conrelid = v_rel
          AND conname LIKE '%kontrak%';

        FOREACH v_old IN ARRAY v_names
        LOOP
            SELECT c.contype INTO v_contype
            FROM pg_constraint c
            WHERE c.conrelid = v_rel AND c.conname = v_old;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Constraint % pada %.% hilang sebelum di-rename.', v_old, v_schema, v_table;
            END IF;
            v_new := replace(replace(v_old, 'kontrak_versi', 'contract_version'), 'kontrak', 'contract');
            IF v_new = v_old THEN
                CONTINUE;
            END IF;
            IF EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conrelid = v_rel AND conname = v_new
            ) THEN
                RAISE EXCEPTION 'Constraint % sudah ada pada %.%.', v_new, v_schema, v_table;
            END IF;
            -- PK/UNIQUE/EXCLUDE menempati pg_class; nama baru tidak boleh bentrok.
            IF v_contype::text IN ('p', 'u', 'x')
               AND to_regclass(format('%I.%I', v_schema, v_new)) IS NOT NULL THEN
                RAISE EXCEPTION 'Relasi % sudah ada di schema %; constraint % tidak di-rename.', v_new, v_schema, v_old;
            END IF;
            EXECUTE format(
                'ALTER TABLE %I.%I RENAME CONSTRAINT %I TO %I',
                v_schema, v_table, v_old, v_new
            );
            v_cons := v_cons + 1;
        END LOOP;
    END LOOP;

    -- ── 5. Index non-constraint (idx_*) yang masih memakai nama lama ──
    FOREACH v_table IN ARRAY v_tables
    LOOP
        SELECT coalesce(array_agg(ic.relname ORDER BY ic.relname), ARRAY[]::text[])
        INTO v_names
        FROM pg_index i
        JOIN pg_class tc ON tc.oid = i.indrelid
        JOIN pg_class ic ON ic.oid = i.indexrelid
        JOIN pg_namespace n ON n.oid = tc.relnamespace
        WHERE n.nspname = v_schema
          AND tc.relname = v_table
          AND ic.relname LIKE '%kontrak%'
          -- PK/UNIQUE/EXCLUDE ikut berganti nama lewat RENAME CONSTRAINT.
          AND NOT i.indisprimary
          AND NOT i.indisunique
          AND NOT i.indisexclusion;

        FOREACH v_old IN ARRAY v_names
        LOOP
            v_new := replace(replace(v_old, 'kontrak_versi', 'contract_version'), 'kontrak', 'contract');
            IF v_new = v_old THEN
                CONTINUE;
            END IF;
            IF to_regclass(format('%I.%I', v_schema, v_new)) IS NOT NULL THEN
                RAISE EXCEPTION 'Index % sudah ada di schema %; % tidak di-rename.', v_new, v_schema, v_old;
            END IF;
            EXECUTE format('ALTER INDEX %I.%I RENAME TO %I', v_schema, v_old, v_new);
            v_idx := v_idx + 1;
        END LOOP;
    END LOOP;

    -- ── 6. Sequence milik tabel ini (053 memakai UUID; aman bila tidak ada) ──
    SELECT coalesce(array_agg(seq_name ORDER BY seq_name), ARRAY[]::text[])
    INTO v_names
    FROM (
        SELECT DISTINCT s.relname AS seq_name
        FROM pg_class s
        JOIN pg_namespace ns ON ns.oid = s.relnamespace
        JOIN pg_depend d ON d.objid = s.oid
            AND d.classid = 'pg_class'::regclass
            AND d.refclassid = 'pg_class'::regclass
            AND d.deptype = 'a'
        JOIN pg_class t ON t.oid = d.refobjid
        WHERE s.relkind = 'S'
          AND ns.nspname = v_schema
          AND t.relname = ANY (v_tables)
          AND s.relname LIKE '%kontrak%'
    ) seqs;

    FOREACH v_old IN ARRAY v_names
    LOOP
        v_new := replace(replace(v_old, 'kontrak_versi', 'contract_version'), 'kontrak', 'contract');
        IF v_new = v_old THEN
            CONTINUE;
        END IF;
        IF to_regclass(format('%I.%I', v_schema, v_new)) IS NOT NULL THEN
            RAISE EXCEPTION 'Sequence % sudah ada di schema %; % tidak di-rename.', v_new, v_schema, v_old;
        END IF;
        EXECUTE format('ALTER SEQUENCE %I.%I RENAME TO %I', v_schema, v_old, v_new);
        v_seq := v_seq + 1;
    END LOOP;

    -- ── 7. CHECK status header masih memuat nilai lama → drop, petakan, pasang ulang ──
    -- Dilakukan setelah rename kolom agar ekspresi baru memakai contract_status.
    v_rel := to_regclass(format('%I.contract', v_schema));
    SELECT coalesce(array_agg(con.conname ORDER BY con.conname), ARRAY[]::text[])
    INTO v_names
    FROM pg_constraint con
    WHERE con.conrelid = v_rel
      AND con.contype = 'c'
      AND (
          pg_get_constraintdef(con.oid) LIKE '%berjalan%'
          OR pg_get_constraintdef(con.oid) LIKE '%dibatalkan%'
      );

    FOREACH v_old IN ARRAY v_names
    LOOP
        EXECUTE format('ALTER TABLE %I.contract DROP CONSTRAINT %I', v_schema, v_old);
    END LOOP;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'contract'
          AND column_name = 'contract_status'
    ) THEN
        RAISE EXCEPTION 'Kolom %.contract.contract_status tidak ada setelah rename.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.contract
        SET contract_status = CASE contract_status
            WHEN 'berjalan' THEN 'active'
            WHEN 'selesai' THEN 'completed'
            WHEN 'dibatalkan' THEN 'cancelled'
            ELSE contract_status
        END
        WHERE contract_status IN ('berjalan', 'selesai', 'dibatalkan')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_status = ROW_COUNT;

    EXECUTE format(
        $sql$
        SELECT string_agg(DISTINCT contract_status, ', ' ORDER BY contract_status)
        FROM %I.contract
        WHERE contract_status IS NULL
           OR NOT (contract_status = ANY ($1))
        $sql$,
        v_schema
    ) INTO v_bad USING v_allowed;

    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'contract_status tidak dikenal setelah pemetaan (schema %): %.', v_schema, v_bad;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = v_rel AND conname = 'chk_contract_status'
    ) THEN
        SELECT string_agg(quote_literal(x), ', ' ORDER BY x) INTO v_in
        FROM unnest(v_allowed) AS t(x);
        EXECUTE format(
            'ALTER TABLE %I.contract ADD CONSTRAINT chk_contract_status CHECK (contract_status IN (%s))',
            v_schema,
            v_in
        );
    END IF;

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.contract IS %L $sql$,
        v_schema,
        'Objek kontrak per paket (MVP UNIQUE paket_id). Pola: legal_handoff|po_spk_agreement_bast|simple_spk. Status: draft|active|completed|cancelled|pending_approval|suspended|terminated|expired|closed. Hasil rename kontrak (skrip 276). module_id penutupan tetap kontrak.'
    );

    RAISE NOTICE '276: schema % — kolom %, constraint %, index %, sequence %, status terpetakan % baris.',
        v_schema, v_cols, v_cons, v_idx, v_seq, v_status;
END $$;
