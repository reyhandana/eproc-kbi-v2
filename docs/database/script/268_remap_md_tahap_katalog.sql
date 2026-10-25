-- =============================================================================
-- 268 — Remap katalog md_tahap (+ paket_tahap / md_metode_tahap berjalan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 266 (evaluasi), 267 (tahap_urutan)
--
-- Gabung:
--   undangan            → pengumuman
--   prakualifikasi      → kualifikasi (rename kode) + serap pascakualifikasi
--   penawaran_harga     → bidding (rename kode) + serap e_bidding
-- Hapus katalog: koreksi_aritmatik, assign_pic, po_spk, agreement, kick_off,
--                bast, fppmkl, mpv (+ sisa undangan/e_bidding/pascakualifikasi)
-- Modul kualifikasi: stage-kualifikasi (lihat juga skrip 269 rename dari prakualifikasi)
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/268_remap_md_tahap_katalog.sql
-- Setelah sukses: restart API.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_src uuid;
    v_dst uuid;
    v_cnt int;
    r record;
    m record;
    v_best text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_tahap tidak ditemukan.', v_schema;
    END IF;

    -- ── Helper lokal: pindahkan anak paket_tahap lalu hapus sumber ──────────
    -- Dipakai inline di loop di bawah (tanpa CREATE FUNCTION agar skrip mandiri).

    -- =====================================================================
    -- 1) Pastikan target pengumuman / kontrak ada; rename kode di tempat
    -- =====================================================================
    EXECUTE format(
        $sql$
        INSERT INTO %I.md_tahap (tahap_kode, tahap_nama, tahap_kategori, default_day, tahap_urutan)
        VALUES
            ('pengumuman', 'Pengumuman', 'Konfigurabel', 5, 10),
            ('kontrak', 'Kontrak', 'Konfigurabel', 5, 110)
        ON CONFLICT (tahap_kode) DO NOTHING
        $sql$,
        v_schema
    );

    -- penawaran_harga → bidding (jika bidding belum ada)
    EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'bidding' $sql$, v_schema)
        INTO v_dst;
    EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'penawaran_harga' $sql$, v_schema)
        INTO v_src;
    IF v_src IS NOT NULL AND v_dst IS NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.md_tahap
                  SET tahap_kode = 'bidding', tahap_nama = 'Bidding', tahap_urutan = 50, updated_at = NOW()
                  WHERE tahap_id = %L $sql$,
            v_schema, v_src
        );
        RAISE NOTICE '268: rename penawaran_harga → bidding.';
    ELSIF v_src IS NOT NULL AND v_dst IS NOT NULL AND v_src IS DISTINCT FROM v_dst THEN
        RAISE NOTICE '268: bidding sudah ada; penawaran_harga akan digabung.';
    END IF;

    -- prakualifikasi → kualifikasi
    EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'kualifikasi' $sql$, v_schema)
        INTO v_dst;
    EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'prakualifikasi' $sql$, v_schema)
        INTO v_src;
    IF v_src IS NOT NULL AND v_dst IS NULL THEN
        EXECUTE format(
            $sql$ UPDATE %I.md_tahap
                  SET tahap_kode = 'kualifikasi', tahap_nama = 'Kualifikasi',
                      tahap_kategori = 'Pluggable', tahap_urutan = 20, updated_at = NOW()
                  WHERE tahap_id = %L $sql$,
            v_schema, v_src
        );
        RAISE NOTICE '268: rename prakualifikasi → kualifikasi.';
    END IF;

    -- Pastikan baris bidding / kualifikasi ada (bila rename tidak jalan)
    EXECUTE format(
        $sql$
        INSERT INTO %I.md_tahap (tahap_kode, tahap_nama, tahap_kategori, default_day, tahap_urutan)
        VALUES
            ('bidding', 'Bidding', 'Konfigurabel', 5, 50),
            ('kualifikasi', 'Kualifikasi', 'Pluggable', NULL, 20)
        ON CONFLICT (tahap_kode) DO UPDATE
        SET tahap_nama = EXCLUDED.tahap_nama,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- =====================================================================
    -- 2) Fungsi merge: serap tahap_kode sumber → target pada paket_tahap
    -- =====================================================================
    -- Loop pasangan (sumber, target)
    FOR r IN
        SELECT * FROM (VALUES
            ('undangan', 'pengumuman'),
            ('pascakualifikasi', 'kualifikasi'),
            ('prakualifikasi', 'kualifikasi'),
            ('penawaran_harga', 'bidding'),
            ('e_bidding', 'bidding')
        ) AS x(src, dst)
    LOOP
        EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$, v_schema, r.src)
            INTO v_src;
        EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$, v_schema, r.dst)
            INTO v_dst;
        IF v_src IS NULL OR v_dst IS NULL OR v_src = v_dst THEN
            CONTINUE;
        END IF;

        -- a) Paket yang hanya punya sumber: ganti tahap_id
        EXECUTE format(
            $sql$
            UPDATE %I.paket_tahap pt
            SET tahap_id = %L, updated_at = NOW()
            WHERE pt.tahap_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.paket_tahap x
                  WHERE x.paket_id = pt.paket_id AND x.tahap_id = %L
              )
            $sql$,
            v_schema, v_dst, v_src, v_schema, v_dst
        );
        GET DIAGNOSTICS v_cnt = ROW_COUNT;
        IF v_cnt > 0 THEN
            RAISE NOTICE '268: paket_tahap % → % (rename tahap_id): % baris.', r.src, r.dst, v_cnt;
        END IF;

        -- b) Paket yang punya keduanya: pindahkan anak + gabung status + hapus sumber
        FOR m IN
            EXECUTE format(
                $sql$
                SELECT s.paket_tahap_id AS src_ptid, d.paket_tahap_id AS dst_ptid,
                       s.paket_tahap_status AS src_st, d.paket_tahap_status AS dst_st
                FROM %I.paket_tahap s
                JOIN %I.paket_tahap d ON d.paket_id = s.paket_id AND d.tahap_id = %L
                WHERE s.tahap_id = %L
                $sql$,
                v_schema, v_schema, v_dst, v_src
            )
        LOOP
            -- Anak domain: pindahkan dulu agar data aman sebelum hapus sumber
            IF to_regclass(format('%I.aanwijzing', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.aanwijzing SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.beauty_contest', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.beauty_contest SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.beauty_contest_sesi', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.beauty_contest_sesi SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.bidding_ronde', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.bidding_ronde SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.bidding_pengaturan', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.bidding_pengaturan SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.penawaran_pemeriksaan', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.penawaran_pemeriksaan SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.kualifikasi', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.kualifikasi SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.lelang', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.lelang SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;
            IF to_regclass(format('%I.paket_pengumuman', v_schema)) IS NOT NULL THEN
                EXECUTE format($sql$ UPDATE %I.paket_pengumuman SET paket_tahap_id = %L WHERE paket_tahap_id = %L $sql$, v_schema, m.dst_ptid, m.src_ptid);
            END IF;

            -- Status: ongoing > closed > skipped > pending
            v_best := m.dst_st;
            IF m.src_st = 'ongoing' THEN
                v_best := 'ongoing';
            ELSIF m.src_st = 'closed' AND COALESCE(m.dst_st, '') <> 'ongoing' THEN
                v_best := 'closed';
            ELSIF m.src_st = 'skipped' AND COALESCE(m.dst_st, '') = 'pending' THEN
                v_best := 'skipped';
            END IF;
            EXECUTE format(
                $sql$ UPDATE %I.paket_tahap SET paket_tahap_status = %L, updated_at = NOW() WHERE paket_tahap_id = %L $sql$,
                v_schema, v_best, m.dst_ptid
            );
            EXECUTE format($sql$ DELETE FROM %I.paket_tahap WHERE paket_tahap_id = %L $sql$, v_schema, m.src_ptid);
        END LOOP;
    END LOOP;

    -- =====================================================================
    -- 3) Hapus paket_tahap untuk tahap yang dihilangkan (tanpa merge)
    -- =====================================================================
    EXECUTE format(
        $sql$
        DELETE FROM %I.paket_tahap pt
        USING %I.md_tahap t
        WHERE pt.tahap_id = t.tahap_id
          AND t.tahap_kode IN (
              'koreksi_aritmatik','assign_pic','po_spk','agreement','kick_off',
              'bast','fppmkl','mpv'
          )
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
    RAISE NOTICE '268: hapus paket_tahap tahap dihilangkan: % baris.', v_cnt;

    -- =====================================================================
    -- 4) md_metode_tahap: relokasi lalu bersihkan
    -- =====================================================================
    FOR r IN
        SELECT * FROM (VALUES
            ('undangan', 'pengumuman'),
            ('pascakualifikasi', 'kualifikasi'),
            ('prakualifikasi', 'kualifikasi'),
            ('penawaran_harga', 'bidding'),
            ('e_bidding', 'bidding')
        ) AS x(src, dst)
    LOOP
        EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$, v_schema, r.src)
            INTO v_src;
        EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$, v_schema, r.dst)
            INTO v_dst;
        IF v_src IS NULL OR v_dst IS NULL OR v_src = v_dst THEN
            CONTINUE;
        END IF;

        EXECUTE format(
            $sql$
            UPDATE %I.md_metode_tahap mt
            SET tahap_id = %L, updated_at = NOW()
            WHERE mt.tahap_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.md_metode_tahap x
                  WHERE x.metode_id = mt.metode_id AND x.tahap_id = %L
              )
            $sql$,
            v_schema, v_dst, v_src, v_schema, v_dst
        );
        EXECUTE format(
            $sql$ DELETE FROM %I.md_metode_tahap WHERE tahap_id = %L $sql$,
            v_schema, v_src
        );
    END LOOP;

    EXECUTE format(
        $sql$
        DELETE FROM %I.md_metode_tahap mt
        USING %I.md_tahap t
        WHERE mt.tahap_id = t.tahap_id
          AND t.tahap_kode IN (
              'koreksi_aritmatik','assign_pic','po_spk','agreement','kick_off',
              'bast','fppmkl','mpv','undangan','e_bidding','pascakualifikasi','prakualifikasi','penawaran_harga'
          )
        $sql$,
        v_schema, v_schema
    );

    -- Renumber urutan metode–tahap per metode (rapat 1..n menurut urutan katalog)
    EXECUTE format(
        $sql$
        WITH ordered AS (
            SELECT mt.metode_tahap_id,
                   ROW_NUMBER() OVER (
                       PARTITION BY mt.metode_id
                       ORDER BY t.tahap_urutan, t.tahap_nama, mt.metode_tahap_urutan
                   )::int AS new_urut
            FROM %I.md_metode_tahap mt
            JOIN %I.md_tahap t ON t.tahap_id = mt.tahap_id
        )
        UPDATE %I.md_metode_tahap mt
        SET metode_tahap_urutan = ordered.new_urut + 1000
        FROM ordered
        WHERE mt.metode_tahap_id = ordered.metode_tahap_id
        $sql$,
        v_schema, v_schema, v_schema
    );
    EXECUTE format(
        $sql$
        WITH ordered AS (
            SELECT mt.metode_tahap_id,
                   ROW_NUMBER() OVER (
                       PARTITION BY mt.metode_id
                       ORDER BY t.tahap_urutan, t.tahap_nama
                   )::int AS new_urut
            FROM %I.md_metode_tahap mt
            JOIN %I.md_tahap t ON t.tahap_id = mt.tahap_id
        )
        UPDATE %I.md_metode_tahap mt
        SET metode_tahap_urutan = ordered.new_urut
        FROM ordered
        WHERE mt.metode_tahap_id = ordered.metode_tahap_id
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- =====================================================================
    -- 4b) md_kriteria_evaluasi: pindah ke tahap target sebelum hapus katalog
    -- =====================================================================
    IF to_regclass(format('%I.md_kriteria_evaluasi', v_schema)) IS NOT NULL THEN
        FOR r IN
            SELECT * FROM (VALUES
                ('pascakualifikasi', 'kualifikasi'),
                ('prakualifikasi', 'kualifikasi'),
                ('penawaran_harga', 'bidding'),
                ('e_bidding', 'bidding'),
                ('undangan', 'pengumuman')
            ) AS x(src, dst)
        LOOP
            EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$, v_schema, r.src)
                INTO v_src;
            EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$, v_schema, r.dst)
                INTO v_dst;
            IF v_src IS NULL OR v_dst IS NULL OR v_src = v_dst THEN
                CONTINUE;
            END IF;
            EXECUTE format(
                $sql$ UPDATE %I.md_kriteria_evaluasi SET tahap_id = %L, updated_at = NOW() WHERE tahap_id = %L $sql$,
                v_schema, v_dst, v_src
            );
        END LOOP;
        EXECUTE format(
            $sql$
            DELETE FROM %I.md_kriteria_evaluasi ke
            USING %I.md_tahap t
            WHERE ke.tahap_id = t.tahap_id
              AND t.tahap_kode IN (
                  'koreksi_aritmatik','assign_pic','po_spk','agreement','kick_off',
                  'bast','fppmkl','mpv'
              )
            $sql$,
            v_schema, v_schema
        );
    END IF;

    -- =====================================================================
    -- 5) md_tahap_module
    -- =====================================================================
    EXECUTE format(
        $sql$
        UPDATE %I.md_tahap_module tm
        SET module_id = 'stage-pengumuman'
        FROM %I.md_tahap t
        WHERE tm.tahap_id = t.tahap_id AND t.tahap_kode = 'pengumuman'
          AND tm.module_id IN ('tender', 'stage-pengumuman')
        $sql$,
        v_schema, v_schema
    );
    -- Pastikan tautan
    EXECUTE format(
        $sql$
        INSERT INTO %I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
        SELECT t.tahap_id, v.module_id, NOW(), NOW()
        FROM %I.md_tahap t
        JOIN (VALUES
            ('pengumuman', 'stage-pengumuman'),
            ('kualifikasi', 'stage-kualifikasi'),
            ('aanwijzing', 'stage-aanwijzing'),
            ('beauty_contest', 'stage-beauty-contest'),
            ('bidding', 'stage-bidding'),
            ('evaluasi', 'stage-evaluasi'),
            ('klarifikasi_negosiasi', 'stage-negosiasi'),
            ('reverse_auction', 'stage-reverse-auction'),
            ('penetapan_pemenang', 'penetapan'),
            ('masa_sanggah', 'stage-masa-sanggah'),
            ('kontrak', 'kontrak')
        ) AS v(kode, module_id) ON v.kode = t.tahap_kode
        WHERE EXISTS (SELECT 1 FROM %I.fw_modules m WHERE m.module_id = v.module_id)
          AND NOT EXISTS (
              SELECT 1 FROM %I.md_tahap_module x
              WHERE x.tahap_id = t.tahap_id AND x.module_id = v.module_id
          )
        $sql$,
        v_schema, v_schema, v_schema, v_schema
    );

    -- =====================================================================
    -- 6) Hapus tahap katalog yang sudah tidak dipakai
    -- =====================================================================
    EXECUTE format(
        $sql$
        DELETE FROM %I.md_tahap_module tm
        USING %I.md_tahap t
        WHERE tm.tahap_id = t.tahap_id
          AND t.tahap_kode IN (
              'undangan','prakualifikasi','pascakualifikasi','penawaran_harga','e_bidding',
              'koreksi_aritmatik','assign_pic','po_spk','agreement','kick_off','bast','fppmkl','mpv'
          )
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.md_tahap
        WHERE tahap_kode IN (
            'undangan','prakualifikasi','pascakualifikasi','penawaran_harga','e_bidding',
            'koreksi_aritmatik','assign_pic','po_spk','agreement','kick_off','bast','fppmkl','mpv'
        )
          AND NOT EXISTS (SELECT 1 FROM %I.paket_tahap pt WHERE pt.tahap_id = md_tahap.tahap_id)
          AND NOT EXISTS (SELECT 1 FROM %I.md_metode_tahap mt WHERE mt.tahap_id = md_tahap.tahap_id)
          AND NOT EXISTS (SELECT 1 FROM %I.md_kriteria_evaluasi ke WHERE ke.tahap_id = md_tahap.tahap_id)
        $sql$,
        v_schema, v_schema, v_schema, v_schema
    );
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
    RAISE NOTICE '268: hapus md_tahap sisa: % baris.', v_cnt;

    -- =====================================================================
    -- 7) Urutan katalog final + renumber paket_tahap_urutan
    -- =====================================================================
    EXECUTE format(
        $sql$
        UPDATE %I.md_tahap t
        SET tahap_urutan = v.urut, updated_at = NOW()
        FROM (VALUES
            ('pengumuman', 10),
            ('kualifikasi', 20),
            ('aanwijzing', 30),
            ('beauty_contest', 40),
            ('bidding', 50),
            ('evaluasi', 60),
            ('klarifikasi_negosiasi', 70),
            ('reverse_auction', 80),
            ('penetapan_pemenang', 90),
            ('masa_sanggah', 100),
            ('kontrak', 110)
        ) AS v(kode, urut)
        WHERE t.tahap_kode = v.kode
        $sql$,
        v_schema
    );

    -- Renumber urutan per paket (hindari bentrok UNIQUE: geser +1000 dulu)
    EXECUTE format(
        $sql$
        WITH ordered AS (
            SELECT pt.paket_tahap_id,
                   ROW_NUMBER() OVER (
                       PARTITION BY pt.paket_id
                       ORDER BY t.tahap_urutan, t.tahap_nama, pt.paket_tahap_urutan
                   )::int AS new_urut
            FROM %I.paket_tahap pt
            JOIN %I.md_tahap t ON t.tahap_id = pt.tahap_id
        )
        UPDATE %I.paket_tahap pt
        SET paket_tahap_urutan = ordered.new_urut + 1000
        FROM ordered
        WHERE pt.paket_tahap_id = ordered.paket_tahap_id
        $sql$,
        v_schema, v_schema, v_schema
    );
    EXECUTE format(
        $sql$
        WITH ordered AS (
            SELECT pt.paket_tahap_id,
                   ROW_NUMBER() OVER (
                       PARTITION BY pt.paket_id
                       ORDER BY t.tahap_urutan, t.tahap_nama
                   )::int AS new_urut
            FROM %I.paket_tahap pt
            JOIN %I.md_tahap t ON t.tahap_id = pt.tahap_id
        )
        UPDATE %I.paket_tahap pt
        SET paket_tahap_urutan = ordered.new_urut
        FROM ordered
        WHERE pt.paket_tahap_id = ordered.paket_tahap_id
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '268: remap katalog tahap selesai (schema %).', v_schema;
END $$;
