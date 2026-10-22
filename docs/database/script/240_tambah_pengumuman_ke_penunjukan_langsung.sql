-- =============================================================================
-- 240 — Tambah tahap Pengumuman ke Penunjukan Langsung (+ backfill paket)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Alasan: undangan digabung ke Pengumuman; metode penunjukan-langsung (dan
--         mitra/kerjasama) sebelumnya mulai dari aanwijzing → Pengumuman "hilang".
--
-- Efek:
--   1) Template md_metode_tahap: sisipkan pengumuman urutan 1; geser tahap lain
--      (offset sementara agar tidak bentrok uk_metode_tahap_metode_urutan)
--   2) paket_tahap: sisipkan baris pengumuman untuk paket yang belum punya
--   3) Rapikan paket_tahap_urutan / metode_tahap_urutan
--
-- Idempoten. Eksekusi setelah konfirmasi (owner tabel bila perlu):
--   psql -h 127.0.0.1 -U saidrr -d integra_app \
--     -c "SET search_path TO eproc; SELECT set_config('app.schema','eproc',false);" \
--     -f docs/database/script/240_tambah_pengumuman_ke_penunjukan_langsung.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_peng uuid;
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'pengumuman' LIMIT 1 $sql$,
        v_schema
    ) INTO v_peng;
    IF v_peng IS NULL THEN
        RAISE EXCEPTION 'md_tahap pengumuman tidak ditemukan.';
    END IF;

    -- 1a) Offset sementara urutan template (hindari bentrok unique saat sisip).
    EXECUTE format($sql$
        UPDATE %1$I.md_metode_tahap mmt
        SET metode_tahap_urutan = mmt.metode_tahap_urutan + 1000
        FROM %1$I.md_metode m
        WHERE m.metode_id = mmt.metode_id
          AND m.metode_kode IN (
              'penunjukan-langsung',
              'penunjukan-langsung-mitra-bisnis',
              'kerjasama-langsung'
          )
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.md_metode_tahap x
              WHERE x.metode_id = mmt.metode_id AND x.tahap_id = %2$L
          )
    $sql$, v_schema, v_peng);

    -- 1b) Insert pengumuman urutan 1 bila belum ada.
    EXECUTE format($sql$
        INSERT INTO %1$I.md_metode_tahap (
            tenant_id, metode_id, tahap_id, metode_tahap_urutan,
            metode_tahap_wajib, metode_tahap_tampil_vendor, metode_tahap_default
        )
        SELECT m.tenant_id, m.metode_id, %2$L, 1, true, false, true
        FROM %1$I.md_metode m
        WHERE m.metode_kode IN (
            'penunjukan-langsung',
            'penunjukan-langsung-mitra-bisnis',
            'kerjasama-langsung'
        )
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.md_metode_tahap x
              WHERE x.metode_id = m.metode_id AND x.tahap_id = %2$L
          )
    $sql$, v_schema, v_peng);

    -- 1c) Rapikan urutan template via offset 2-langkah (hindari unique collision).
    EXECUTE format($sql$
        WITH ordered AS (
            SELECT
                mmt.metode_tahap_id,
                ROW_NUMBER() OVER (
                    PARTITION BY mmt.metode_id
                    ORDER BY
                        CASE WHEN mt.tahap_kode = 'pengumuman' THEN 0 ELSE 1 END,
                        mmt.metode_tahap_urutan NULLS LAST,
                        mmt.metode_tahap_id
                ) AS new_urut
            FROM %1$I.md_metode_tahap mmt
            JOIN %1$I.md_metode m ON m.metode_id = mmt.metode_id
            LEFT JOIN %1$I.md_tahap mt ON mt.tahap_id = mmt.tahap_id
            WHERE m.metode_kode IN (
                'penunjukan-langsung',
                'penunjukan-langsung-mitra-bisnis',
                'kerjasama-langsung'
            )
        )
        UPDATE %1$I.md_metode_tahap mmt
        SET metode_tahap_urutan = o.new_urut + 2000
        FROM ordered o
        WHERE mmt.metode_tahap_id = o.metode_tahap_id
    $sql$, v_schema);

    EXECUTE format($sql$
        WITH ordered AS (
            SELECT
                mmt.metode_tahap_id,
                ROW_NUMBER() OVER (
                    PARTITION BY mmt.metode_id
                    ORDER BY
                        CASE WHEN mt.tahap_kode = 'pengumuman' THEN 0 ELSE 1 END,
                        mmt.metode_tahap_urutan NULLS LAST,
                        mmt.metode_tahap_id
                ) AS new_urut
            FROM %1$I.md_metode_tahap mmt
            JOIN %1$I.md_metode m ON m.metode_id = mmt.metode_id
            LEFT JOIN %1$I.md_tahap mt ON mt.tahap_id = mmt.tahap_id
            WHERE m.metode_kode IN (
                'penunjukan-langsung',
                'penunjukan-langsung-mitra-bisnis',
                'kerjasama-langsung'
            )
        )
        UPDATE %1$I.md_metode_tahap mmt
        SET metode_tahap_urutan = o.new_urut
        FROM ordered o
        WHERE mmt.metode_tahap_id = o.metode_tahap_id
    $sql$, v_schema);

    -- 2a) Offset urutan paket PL yang belum punya pengumuman (hindari unique urutan).
    EXECUTE format($sql$
        UPDATE %1$I.paket_tahap pt
        SET paket_tahap_urutan = pt.paket_tahap_urutan + 1000
        FROM %1$I.paket p
        JOIN %1$I.md_metode m ON m.metode_id = p.metode_id
        WHERE pt.paket_id = p.paket_id
          AND m.metode_kode IN (
              'penunjukan-langsung',
              'penunjukan-langsung-mitra-bisnis',
              'kerjasama-langsung'
          )
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.paket_tahap x
              WHERE x.paket_id = p.paket_id AND x.tahap_id = %2$L
          )
    $sql$, v_schema, v_peng);

    -- 2b) Sisip pengumuman urutan 1 (chk: urutan > 0).
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_tahap (
            paket_tahap_id, tenant_id, paket_id, tahap_id,
            paket_tahap_urutan, paket_tahap_status, paket_tahap_wajib,
            created_at, updated_at
        )
        SELECT
            gen_random_uuid(),
            p.tenant_id,
            p.paket_id,
            %2$L,
            1,
            'pending',
            true,
            NOW(), NOW()
        FROM %1$I.paket p
        JOIN %1$I.md_metode m ON m.metode_id = p.metode_id
        WHERE m.metode_kode IN (
            'penunjukan-langsung',
            'penunjukan-langsung-mitra-bisnis',
            'kerjasama-langsung'
        )
          AND NOT EXISTS (
              SELECT 1
              FROM %1$I.paket_tahap pt
              WHERE pt.paket_id = p.paket_id AND pt.tahap_id = %2$L
          )
    $sql$, v_schema, v_peng);
    GET DIAGNOSTICS v_n = ROW_COUNT;

    -- 3) Rapikan urutan paket_tahap (2 langkah).
    EXECUTE format($sql$
        WITH ordered AS (
            SELECT
                pt.paket_tahap_id,
                ROW_NUMBER() OVER (
                    PARTITION BY pt.paket_id
                    ORDER BY
                        CASE WHEN mt.tahap_kode = 'pengumuman' THEN 0 ELSE 1 END,
                        pt.paket_tahap_urutan NULLS LAST,
                        pt.paket_tahap_id
                ) AS new_urut
            FROM %1$I.paket_tahap pt
            LEFT JOIN %1$I.md_tahap mt ON mt.tahap_id = pt.tahap_id
        )
        UPDATE %1$I.paket_tahap pt
        SET paket_tahap_urutan = o.new_urut + 5000
        FROM ordered o
        WHERE pt.paket_tahap_id = o.paket_tahap_id
    $sql$, v_schema);

    EXECUTE format($sql$
        WITH ordered AS (
            SELECT
                pt.paket_tahap_id,
                ROW_NUMBER() OVER (
                    PARTITION BY pt.paket_id
                    ORDER BY
                        CASE WHEN mt.tahap_kode = 'pengumuman' THEN 0 ELSE 1 END,
                        pt.paket_tahap_urutan NULLS LAST,
                        pt.paket_tahap_id
                ) AS new_urut
            FROM %1$I.paket_tahap pt
            LEFT JOIN %1$I.md_tahap mt ON mt.tahap_id = pt.tahap_id
        )
        UPDATE %1$I.paket_tahap pt
        SET paket_tahap_urutan = o.new_urut,
            updated_at = NOW()
        FROM ordered o
        WHERE pt.paket_tahap_id = o.paket_tahap_id
    $sql$, v_schema);

    RAISE NOTICE '240: pengumuman ditambahkan ke template PL; backfill % paket_tahap.', v_n;
END $$;
