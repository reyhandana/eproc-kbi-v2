-- =============================================================================
-- 233 — Hapus tahap "undangan" (digabung ke Pengumuman)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Alasan: undangan vendor adalah bagian tahap Pengumuman (UI kertas kerja),
--         bukan tahap mandiri di timeline.
--
-- Efek:
--   1) Hapus baris paket_tahap yang mengacu md_tahap.tahap_kode = 'undangan'
--   2) Hapus tautan md_metode_tahap ke tahap undangan (template tender-terbatas)
--   3) Rapikan urutan paket_tahap_urutan / metode_tahap_urutan
--   4) Master md_tahap 'undangan' DIBIARKAN (tidak dihapus) agar jejak historis aman;
--      tidak lagi dipakai template/paket baru.
--
-- Tidak menyentuh tender_undangan / paket_vendor (data undangan penyedia tetap).
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/233_hapus_tahap_undangan_gabung_pengumuman.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tahap_undangan uuid;
    n_pkt int := 0;
    n_tpl int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = 'undangan' LIMIT 1 $sql$,
        v_schema
    ) INTO v_tahap_undangan;

    IF v_tahap_undangan IS NULL THEN
        RAISE NOTICE '233: tahap_kode undangan tidak ada di md_tahap — tidak ada yang diubah.';
        RETURN;
    END IF;

    -- 1) Hapus instance tahap undangan pada paket
    EXECUTE format(
        $sql$ DELETE FROM %I.paket_tahap WHERE tahap_id = %L $sql$,
        v_schema, v_tahap_undangan
    );
    GET DIAGNOSTICS n_pkt = ROW_COUNT;

    -- 2) Hapus dari template metode
    EXECUTE format(
        $sql$ DELETE FROM %I.md_metode_tahap WHERE tahap_id = %L $sql$,
        v_schema, v_tahap_undangan
    );
    GET DIAGNOSTICS n_tpl = ROW_COUNT;

    -- 3a) Rapikan urutan paket_tahap per paket (semua paket — aman & idempoten)
    EXECUTE format($sql$
        WITH ordered AS (
            SELECT paket_tahap_id,
                   ROW_NUMBER() OVER (
                       PARTITION BY paket_id
                       ORDER BY paket_tahap_urutan NULLS LAST, paket_tahap_id
                   ) AS new_urut
            FROM %1$I.paket_tahap
        )
        UPDATE %1$I.paket_tahap pt
        SET paket_tahap_urutan = o.new_urut
        FROM ordered o
        WHERE pt.paket_tahap_id = o.paket_tahap_id
          AND pt.paket_tahap_urutan IS DISTINCT FROM o.new_urut
    $sql$, v_schema);

    -- 3b) Rapikan urutan template metode
    EXECUTE format($sql$
        WITH ordered AS (
            SELECT metode_tahap_id,
                   ROW_NUMBER() OVER (
                       PARTITION BY metode_id
                       ORDER BY metode_tahap_urutan NULLS LAST, metode_tahap_id
                   ) AS new_urut
            FROM %1$I.md_metode_tahap
        )
        UPDATE %1$I.md_metode_tahap mt
        SET metode_tahap_urutan = o.new_urut
        FROM ordered o
        WHERE mt.metode_tahap_id = o.metode_tahap_id
          AND mt.metode_tahap_urutan IS DISTINCT FROM o.new_urut
    $sql$, v_schema);

    RAISE NOTICE '233: undangan digabung ke pengumuman — hapus paket_tahap: %, hapus md_metode_tahap: % (schema %).',
        n_pkt, n_tpl, v_schema;
END $$;
