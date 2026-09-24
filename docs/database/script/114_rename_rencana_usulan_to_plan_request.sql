-- =============================================================================
-- 114 — Rename domain: rencana* → plan*, usulan* → request*
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Forward-only. Prasyarat: 036, 040, 082 (+ alters). Tidak menulis ulang skrip lama.
-- Idempoten: skip bila tabel baru sudah ada / kolom sudah diganti.
-- Eksekusi manual user.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── helpers (temp) ──
    CREATE OR REPLACE FUNCTION pg_temp.rename_table_if(p_schema text, p_old text, p_new text)
    RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
        IF to_regclass(format('%I.%I', p_schema, p_new)) IS NOT NULL THEN
            RETURN;
        END IF;
        IF to_regclass(format('%I.%I', p_schema, p_old)) IS NULL THEN
            RAISE EXCEPTION 'Tabel %.% tidak ditemukan untuk rename ke %.', p_schema, p_old, p_new;
        END IF;
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', p_schema, p_old, p_new);
    END;
    $fn$;

    CREATE OR REPLACE FUNCTION pg_temp.rename_col_if(p_schema text, p_table text, p_old text, p_new text)
    RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
        IF to_regclass(format('%I.%I', p_schema, p_table)) IS NULL THEN
            RETURN;
        END IF;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = p_schema AND table_name = p_table AND column_name = p_new
        ) THEN
            RETURN;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = p_schema AND table_name = p_table AND column_name = p_old
        ) THEN
            RETURN;
        END IF;
        EXECUTE format('ALTER TABLE %I.%I RENAME COLUMN %I TO %I', p_schema, p_table, p_old, p_new);
    END;
    $fn$;

    CREATE OR REPLACE FUNCTION pg_temp.rename_constraint_if(p_schema text, p_table text, p_old text, p_new text)
    RETURNS void LANGUAGE plpgsql AS $fn$
    DECLARE
        v_oid oid;
    BEGIN
        v_oid := to_regclass(format('%I.%I', p_schema, p_table));
        IF v_oid IS NULL THEN
            RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = p_new AND conrelid = v_oid) THEN
            RETURN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = p_old AND conrelid = v_oid) THEN
            RETURN;
        END IF;
        EXECUTE format('ALTER TABLE %I.%I RENAME CONSTRAINT %I TO %I', p_schema, p_table, p_old, p_new);
    END;
    $fn$;

    -- ── 1) rencana → plan (tabel dulu; FK anak masih rencana_id) ──
    PERFORM pg_temp.rename_table_if(v_schema, 'rencana', 'plan');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan', 'rencana_id', 'plan_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan', 'rencana_tipe', 'plan_tipe');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan', 'rencana_tahun', 'plan_tahun');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan', 'rencana_status', 'plan_status');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan', 'pk_rencana', 'pk_plan');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan', 'chk_rencana_tipe', 'chk_plan_tipe');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan', 'chk_rencana_status', 'chk_plan_status');

    -- ── 2) rencana_item → plan_item ──
    PERFORM pg_temp.rename_table_if(v_schema, 'rencana_item', 'plan_item');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_id', 'plan_item_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_id', 'plan_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_nama', 'plan_item_nama');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_pagu', 'plan_item_pagu');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_saldo', 'plan_item_saldo');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_kategori', 'plan_item_kategori');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_status', 'plan_item_status');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_unit', 'plan_item_unit');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_lokasi', 'plan_item_lokasi');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_uraian', 'plan_item_uraian');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_latar_belakang', 'plan_item_latar_belakang');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_tujuan', 'plan_item_tujuan');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_ruang_lingkup', 'plan_item_ruang_lingkup');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_volume', 'plan_item_volume');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_satuan', 'plan_item_satuan');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_sumber_anggaran', 'plan_item_sumber_anggaran');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_kode_anggaran', 'plan_item_kode_anggaran');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_jenis_kontrak', 'plan_item_jenis_kontrak');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_tgl_mulai_pengadaan', 'plan_item_tgl_mulai_pengadaan');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_tgl_target_kontrak', 'plan_item_tgl_target_kontrak');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_tgl_mulai_pelaksanaan', 'plan_item_tgl_mulai_pelaksanaan');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_tgl_selesai', 'plan_item_tgl_selesai');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_pic', 'plan_item_pic');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_unit_kerja', 'plan_item_unit_kerja');
    PERFORM pg_temp.rename_col_if(v_schema, 'plan_item', 'rencana_item_catatan', 'plan_item_catatan');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan_item', 'pk_rencana_item', 'pk_plan_item');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan_item', 'fk_rencana_item_rencana', 'fk_plan_item_plan');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan_item', 'chk_rencana_item_status', 'chk_plan_item_status');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan_item', 'chk_rencana_item_volume', 'chk_plan_item_volume');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan_item', 'fk_rencana_item_jenis_pengadaan', 'fk_plan_item_jenis_pengadaan');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'plan_item', 'fk_rencana_item_metode', 'fk_plan_item_metode');

    -- ── 3) usulan → request (+ anak) — rename tabel dulu ──
    PERFORM pg_temp.rename_table_if(v_schema, 'usulan', 'request');
    PERFORM pg_temp.rename_table_if(v_schema, 'usulan_detail', 'request_detail');
    PERFORM pg_temp.rename_table_if(v_schema, 'usulan_dokumen', 'request_dokumen');
    PERFORM pg_temp.rename_table_if(v_schema, 'usulan_tim', 'request_tim');
    PERFORM pg_temp.rename_table_if(v_schema, 'usulan_vendor', 'request_vendor');
    PERFORM pg_temp.rename_table_if(v_schema, 'usulan_lingkup', 'request_lingkup');
    PERFORM pg_temp.rename_table_if(v_schema, 'usulan_lingkup_item', 'request_lingkup_item');

    -- request header
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_id', 'request_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'rencana_item_id', 'plan_item_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_judul', 'request_judul');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_deskripsi', 'request_deskripsi');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_hps', 'request_hps');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_status', 'request_status');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_saldo_reserved', 'request_saldo_reserved');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_nomor', 'request_nomor');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_tanggal', 'request_tanggal');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_pic', 'request_pic');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_kategori', 'request_kategori');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_lokasi', 'request_lokasi');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_sumber_anggaran', 'request_sumber_anggaran');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_kode_anggaran', 'request_kode_anggaran');
    PERFORM pg_temp.rename_col_if(v_schema, 'request', 'usulan_pagu', 'request_pagu');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'pk_usulan', 'pk_request');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'fk_usulan_rencana_item', 'fk_request_plan_item');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'fk_usulan_metode', 'fk_request_metode');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'fk_usulan_prinsip', 'fk_request_prinsip');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'fk_usulan_anggaran', 'fk_request_anggaran');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'fk_usulan_organisasi', 'fk_request_organisasi');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'fk_usulan_jenis_pengadaan', 'fk_request_jenis_pengadaan');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request', 'chk_usulan_status', 'chk_request_status');

    -- request_detail
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_id', 'request_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_ruang_lingkup', 'request_ruang_lingkup');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_justifikasi', 'request_justifikasi');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_penunjukan_ke', 'request_penunjukan_ke');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_potensi_kenaikan_harga', 'request_potensi_kenaikan_harga');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_target_pelaksanaan', 'request_target_pelaksanaan');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_jangka_waktu', 'request_jangka_waktu');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_jenis_kontrak', 'request_jenis_kontrak');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_cara_pembayaran', 'request_cara_pembayaran');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_tkdn', 'request_tkdn');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_detail', 'usulan_pic_teknis', 'request_pic_teknis');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_detail', 'pk_usulan_detail', 'pk_request_detail');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_detail', 'fk_usulan_detail_usulan', 'fk_request_detail_request');

    -- request_dokumen
    PERFORM pg_temp.rename_col_if(v_schema, 'request_dokumen', 'usulan_dokumen_id', 'request_dokumen_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_dokumen', 'usulan_id', 'request_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_dokumen', 'usulan_dokumen_jenis', 'request_dokumen_jenis');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_dokumen', 'usulan_dokumen_url', 'request_dokumen_url');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_dokumen', 'usulan_dokumen_nama', 'request_dokumen_nama');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_dokumen', 'pk_usulan_dokumen', 'pk_request_dokumen');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_dokumen', 'fk_usulan_dokumen_usulan', 'fk_request_dokumen_request');

    -- request_tim
    PERFORM pg_temp.rename_col_if(v_schema, 'request_tim', 'usulan_tim_id', 'request_tim_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_tim', 'usulan_id', 'request_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_tim', 'usulan_tim_peran', 'request_tim_peran');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_tim', 'usulan_tim_otomatis', 'request_tim_otomatis');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_tim', 'pk_usulan_tim', 'pk_request_tim');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_tim', 'fk_usulan_tim_usulan', 'fk_request_tim_request');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_tim', 'uq_usulan_tim_usulan_user', 'uq_request_tim_request_user');

    -- request_vendor
    PERFORM pg_temp.rename_col_if(v_schema, 'request_vendor', 'usulan_vendor_id', 'request_vendor_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_vendor', 'usulan_id', 'request_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_vendor', 'usulan_vendor_diundang_pada', 'request_vendor_diundang_pada');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_vendor', 'pk_usulan_vendor', 'pk_request_vendor');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_vendor', 'fk_usulan_vendor_usulan', 'fk_request_vendor_request');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_vendor', 'uq_usulan_vendor_usulan_vendor', 'uq_request_vendor_request_vendor');

    -- request_lingkup
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup', 'usulan_lingkup_id', 'request_lingkup_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup', 'usulan_id', 'request_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup', 'usulan_lingkup_nama', 'request_lingkup_nama');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup', 'usulan_lingkup_uraian', 'request_lingkup_uraian');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup', 'usulan_lingkup_urutan', 'request_lingkup_urutan');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_lingkup', 'pk_usulan_lingkup', 'pk_request_lingkup');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_lingkup', 'fk_usulan_lingkup_usulan', 'fk_request_lingkup_request');

    -- request_lingkup_item
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_item_id', 'request_lingkup_item_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_id', 'request_lingkup_id');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_item_nama', 'request_lingkup_item_nama');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_item_qty', 'request_lingkup_item_qty');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_item_satuan', 'request_lingkup_item_satuan');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_item_harga_satuan', 'request_lingkup_item_harga_satuan');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_item_subtotal', 'request_lingkup_item_subtotal');
    PERFORM pg_temp.rename_col_if(v_schema, 'request_lingkup_item', 'usulan_lingkup_item_urutan', 'request_lingkup_item_urutan');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_lingkup_item', 'pk_usulan_lingkup_item', 'pk_request_lingkup_item');
    PERFORM pg_temp.rename_constraint_if(v_schema, 'request_lingkup_item', 'fk_usulan_lingkup_item_lingkup', 'fk_request_lingkup_item_lingkup');

    -- paket.usulan_id tetap sampai skrip 115 (backfill junction)
    RAISE NOTICE '114 OK: plan/plan_item/request* renamed in schema %', v_schema;
END;
$$;
