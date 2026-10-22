-- =============================================================================
-- 221 — Gabung ProcReq → Paket (satu entitas)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- RISIKO: menghapus SELURUH data paket* (dan anak CASCADE: tahap, kontrak,
--         evaluasi, undangan, dll. yang FK ke paket). Lalu mengisi ulang dari
--         proc_req* (1 proc_req → 1 paket, paket_id = proc_req_id).
--
-- Langkah:
--   1) Wipe data paket*
--   2) Perluas DDL paket (status merge, pola, prioritas, catatan, …)
--   3) Buat paket_item_source
--   4) Migrasi proc_req* → paket*
--   5) Remap approval_instance dokumen ProcReq → paket (tipe tetap, id sama)
--
-- Idempoten parsial: ulang wipe+migrate menimpa isi paket dari proc_req lagi.
-- Jangan jalankan di produksi tanpa backup. Eksekusi setelah konfirmasi.
--
-- Catatan hak akses: ALTER TABLE membutuhkan owner tabel (sering user OS/DB
-- pemilik DDL, mis. saidrr). Bila `./script/run-pg-sql.sh` (DB_USER app) gagal
-- ALTER, jalankan sebagai owner, contoh:
--   psql -U saidrr -d <DB_NAME> -c "SELECT set_config('app.schema','eproc',false);" \
--        -f docs/database/script/221_merge_proc_req_into_paket.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
    v_metode uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.proc_req', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.proc_req tidak ditemukan.', v_schema;
    END IF;

    -- ═══════════════════════════════════════════════════════════════════════
    -- 1) WIPE paket* (header dulu — anak CASCADE; bersihkan juga tabel lain
    --    yang punya paket_id bila belum CASCADE dari DELETE paket)
    -- ═══════════════════════════════════════════════════════════════════════
    -- Lepas parent self-FK agar delete massal aman
    EXECUTE format('UPDATE %I.paket SET paket_parent_id = NULL WHERE paket_parent_id IS NOT NULL', v_schema);

    EXECUTE format('DELETE FROM %I.paket', v_schema);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '221: wipe % baris paket (anak CASCADE).', v_n;

    -- ═══════════════════════════════════════════════════════════════════════
    -- 2) DDL: status merge + kolom ProcReq pada paket
    -- ═══════════════════════════════════════════════════════════════════════
    EXECUTE format('ALTER TABLE %I.paket DROP CONSTRAINT IF EXISTS chk_paket_status', v_schema);
    EXECUTE format($sql$
        ALTER TABLE %1$I.paket ADD CONSTRAINT chk_paket_status CHECK (paket_status IN (
            'draft', 'pending', 'dikembalikan', 'disetujui', 'ditolak',
            'published', 'berjalan', 'evaluasi', 'selesai', 'dibatalkan', 'tender_ulang'
        ))
    $sql$, v_schema);

    -- metode boleh kosong saat draft pembentukan dari PR
    EXECUTE format('ALTER TABLE %I.paket ALTER COLUMN metode_id DROP NOT NULL', v_schema);

    EXECUTE format($sql$
        ALTER TABLE %1$I.paket
            ADD COLUMN IF NOT EXISTS paket_pola VARCHAR(16) NULL,
            ADD COLUMN IF NOT EXISTS paket_prioritas VARCHAR(16) NULL,
            ADD COLUMN IF NOT EXISTS paket_catatan TEXT NULL,
            ADD COLUMN IF NOT EXISTS paket_hps_keterangan TEXT NULL,
            ADD COLUMN IF NOT EXISTS klasifikasi_usaha VARCHAR(64)[] NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_batas TIMESTAMPTZ NULL
    $sql$, v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_paket_pola' AND conrelid = format('%I.paket', v_schema)::regclass
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.paket ADD CONSTRAINT chk_paket_pola CHECK (
                paket_pola IS NULL OR paket_pola IN ('rup_langsung', 'pr_langsung', 'konsolidasi', 'pemecahan')
            )
        $sql$, v_schema);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_paket_prioritas' AND conrelid = format('%I.paket', v_schema)::regclass
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.paket ADD CONSTRAINT chk_paket_prioritas CHECK (
                paket_prioritas IS NULL OR paket_prioritas IN ('Rendah', 'Sedang', 'Tinggi')
            )
        $sql$, v_schema);
    END IF;

    -- paket_item: item_id master + updated_*
    EXECUTE format($sql$
        ALTER TABLE %1$I.paket_item
            ADD COLUMN IF NOT EXISTS item_id UUID NULL,
            ADD COLUMN IF NOT EXISTS updated_by VARCHAR(50) NULL,
            ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NULL DEFAULT now()
    $sql$, v_schema);

    -- paket_dokumen: akses (dari proc_req_dokumen)
    EXECUTE format($sql$
        ALTER TABLE %1$I.paket_dokumen
            ADD COLUMN IF NOT EXISTS paket_dokumen_akses VARCHAR(16) NULL
    $sql$, v_schema);

    -- ═══════════════════════════════════════════════════════════════════════
    -- 3) paket_item_source (alokasi PR / RUP → item paket)
    -- ═══════════════════════════════════════════════════════════════════════
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_item_source (
            paket_item_source_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            paket_item_id           UUID NOT NULL,
            request_lingkup_item_id UUID NULL,
            plan_item_id            UUID NULL,
            qty_alokasi             NUMERIC(18,4) NOT NULL,
            nilai_alokasi           NUMERIC(18,2) NOT NULL DEFAULT 0,
            created_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_item_source PRIMARY KEY (paket_item_source_id),
            CONSTRAINT chk_paket_item_source_ref CHECK (
                (request_lingkup_item_id IS NOT NULL) <> (plan_item_id IS NOT NULL)
            ),
            CONSTRAINT chk_paket_item_source_qty CHECK (qty_alokasi > 0),
            CONSTRAINT fk_paket_item_source_item FOREIGN KEY (paket_item_id)
                REFERENCES %1$I.paket_item (paket_item_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_paket_item_source_pr FOREIGN KEY (request_lingkup_item_id)
                REFERENCES %1$I.request_lingkup_item (request_lingkup_item_id) ON UPDATE CASCADE ON DELETE RESTRICT,
            CONSTRAINT fk_paket_item_source_rup FOREIGN KEY (plan_item_id)
                REFERENCES %1$I.plan_item (plan_item_id) ON UPDATE CASCADE ON DELETE RESTRICT
        )
    $sql$, v_schema);
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_item_source_pr ON %I.paket_item_source (request_lingkup_item_id) WHERE request_lingkup_item_id IS NOT NULL',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_item_source_rup ON %I.paket_item_source (plan_item_id) WHERE plan_item_id IS NOT NULL',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_item_source_item ON %I.paket_item_source (tenant_id, paket_item_id)',
        v_schema
    );

    -- Fallback metode jika ProcReq tanpa metode_id
    EXECUTE format(
        'SELECT metode_id FROM %I.md_metode ORDER BY metode_nama NULLS LAST LIMIT 1',
        v_schema
    ) INTO v_metode;

    -- ═══════════════════════════════════════════════════════════════════════
    -- 4) Migrasi header proc_req → paket (paket_id = proc_req_id)
    -- ═══════════════════════════════════════════════════════════════════════
    EXECUTE format($sql$
        INSERT INTO %1$I.paket (
            paket_id, tenant_id, metode_id, evaluasi_metode_id, paket_pic_user_id,
            paket_judul, paket_hps, paket_tkdn, paket_status,
            created_by, updated_by, approved_by, created_at, updated_at,
            plan_item_id, paket_kode, paket_deskripsi, organisasi_id, unit_id,
            tahun_anggaran, jenis_pengadaan_id, kategori, jenis_kontrak, lokasi,
            sumber_anggaran, kode_anggaran, paket_pagu, paket_tender_ke,
            paket_pola, paket_prioritas, paket_catatan, paket_hps_keterangan,
            klasifikasi_usaha, aanwijzing_batas
        )
        SELECT
            p.proc_req_id,
            p.tenant_id,
            COALESCE(p.metode_id, %2$L::uuid),
            NULL,
            NULL,
            p.proc_req_judul,
            p.hps,
            p.tkdn,
            CASE p.proc_req_status
                WHEN 'menjadi_paket' THEN 'disetujui'
                ELSE p.proc_req_status
            END,
            p.created_by, p.updated_by, p.approved_by, p.created_at, p.updated_at,
            NULL,
            p.proc_req_nomor,
            p.proc_req_deskripsi,
            p.organisasi_id, p.unit_id, p.tahun_anggaran, p.jenis_pengadaan_id,
            p.kategori, p.jenis_kontrak, p.lokasi, p.sumber_anggaran, p.kode_anggaran,
            p.pagu, 1,
            CASE WHEN p.proc_req_pola = 'rup_langsung' THEN 'rup_langsung'
                 WHEN p.proc_req_pola = 'pr_langsung' THEN 'pr_langsung'
                 ELSE p.proc_req_pola END,
            p.proc_req_prioritas,
            p.proc_req_catatan,
            p.hps_keterangan,
            p.klasifikasi_usaha,
            p.aanwijzing_batas
        FROM %1$I.proc_req p
        ON CONFLICT (paket_id) DO NOTHING
    $sql$, v_schema, v_metode);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '221: migrasi % header paket dari proc_req.', v_n;

    -- Detail tanggal + kbli
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_detail (
            paket_id, tenant_id, paket_tanggal_mulai, paket_tanggal_publish, paket_tanggal_selesai,
            paket_kbli, created_by, updated_by, created_at, updated_at
        )
        SELECT
            p.proc_req_id, p.tenant_id,
            p.tgl_mulai::timestamptz, p.tgl_publish::timestamptz, p.tgl_selesai::timestamptz,
            p.kbli, p.created_by, p.updated_by, p.created_at, p.updated_at
        FROM %1$I.proc_req p
        ON CONFLICT (paket_id) DO NOTHING
    $sql$, v_schema);

    -- Item (paket_item_id = proc_req_item_id)
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_item (
            paket_item_id, tenant_id, paket_id, proc_req_item_id, item_id,
            nama, spesifikasi, qty, satuan, harga_satuan, subtotal, urutan,
            created_by, created_at, updated_by, updated_at
        )
        SELECT
            i.proc_req_item_id, i.tenant_id, i.proc_req_id, i.proc_req_item_id, i.item_id,
            i.nama, i.spesifikasi, i.qty, i.satuan, i.harga_satuan, i.subtotal, i.urutan,
            i.created_by, i.created_at, i.updated_by, i.updated_at
        FROM %1$I.proc_req_item i
        ON CONFLICT (paket_item_id) DO NOTHING
    $sql$, v_schema);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '221: migrasi % paket_item.', v_n;

    -- Source alokasi
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_item_source (
            paket_item_source_id, tenant_id, paket_item_id,
            request_lingkup_item_id, plan_item_id, qty_alokasi, nilai_alokasi,
            created_by, created_at
        )
        SELECT
            s.proc_req_item_source_id, s.tenant_id, s.proc_req_item_id,
            s.request_lingkup_item_id, s.plan_item_id, s.qty_alokasi, s.nilai_alokasi,
            s.created_by, s.created_at
        FROM %1$I.proc_req_item_source s
        ON CONFLICT (paket_item_source_id) DO NOTHING
    $sql$, v_schema);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '221: migrasi % paket_item_source.', v_n;

    -- Tahap
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_tahap (
            paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan,
            paket_tahap_status, paket_tahap_mulai, paket_tahap_selesai,
            paket_tahap_keterangan, paket_tahap_wajib, created_by, created_at
        )
        SELECT
            t.proc_req_tahap_id, t.tenant_id, t.proc_req_id, t.tahap_id, t.urutan,
            'pending', t.mulai, t.selesai, t.keterangan, t.wajib, t.created_by, t.created_at
        FROM %1$I.proc_req_tahap t
        ON CONFLICT (paket_tahap_id) DO NOTHING
    $sql$, v_schema);

    -- Persyaratan
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_persyaratan (
            paket_persyaratan_id, tenant_id, paket_id, nama, wajib, dipilih, keterangan, urutan,
            created_by, created_at
        )
        SELECT
            r.proc_req_persyaratan_id, r.tenant_id, r.proc_req_id, r.nama, r.wajib, r.dipilih,
            r.keterangan, r.urutan, r.created_by, r.created_at
        FROM %1$I.proc_req_persyaratan r
        ON CONFLICT (paket_persyaratan_id) DO NOTHING
    $sql$, v_schema);

    -- Dokumen (akses opsional bila kolom ada di sumber)
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = v_schema AND table_name = 'proc_req_dokumen' AND column_name = 'akses'
    ) THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.paket_dokumen (
                paket_dokumen_id, tenant_id, paket_id,
                paket_dokumen_jenis, paket_dokumen_versi, paket_dokumen_url, paket_dokumen_nama,
                paket_dokumen_rahasia, paket_dokumen_nomor, paket_dokumen_tanggal,
                paket_dokumen_publik, paket_dokumen_label, paket_dokumen_akses,
                created_by, created_at
            )
            SELECT
                d.proc_req_dokumen_id, d.tenant_id, d.proc_req_id,
                'lainnya', 1, NULLIF(trim(d.url), ''), d.nama,
                false, d.nomor, d.tanggal,
                COALESCE(d.publik, false), d.jenis, d.akses,
                d.created_by, d.created_at
            FROM %1$I.proc_req_dokumen d
            ON CONFLICT (paket_dokumen_id) DO NOTHING
        $sql$, v_schema);
    ELSE
        EXECUTE format($sql$
            INSERT INTO %1$I.paket_dokumen (
                paket_dokumen_id, tenant_id, paket_id,
                paket_dokumen_jenis, paket_dokumen_versi, paket_dokumen_url, paket_dokumen_nama,
                paket_dokumen_rahasia, paket_dokumen_nomor, paket_dokumen_tanggal,
                paket_dokumen_publik, paket_dokumen_label,
                created_by, created_at
            )
            SELECT
                d.proc_req_dokumen_id, d.tenant_id, d.proc_req_id,
                'lainnya', 1, NULLIF(trim(d.url), ''), d.nama,
                false, d.nomor, d.tanggal,
                COALESCE(d.publik, false), d.jenis,
                d.created_by, d.created_at
            FROM %1$I.proc_req_dokumen d
            ON CONFLICT (paket_dokumen_id) DO NOTHING
        $sql$, v_schema);
    END IF;

    -- Tim
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_tim (
            paket_tim_id, tenant_id, paket_id, user_id, peran, created_by, created_at
        )
        SELECT t.proc_req_tim_id, t.tenant_id, t.proc_req_id, t.user_id, t.peran, t.created_by, t.created_at
        FROM %1$I.proc_req_tim t
        ON CONFLICT (paket_tim_id) DO NOTHING
    $sql$, v_schema);

    -- Vendor
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_vendor (
            paket_vendor_id, tenant_id, paket_id, vendor_id, created_by, created_at
        )
        SELECT v.proc_req_vendor_id, v.tenant_id, v.proc_req_id, v.vendor_id, v.created_by, v.created_at
        FROM %1$I.proc_req_vendor v
        ON CONFLICT (paket_vendor_id) DO NOTHING
    $sql$, v_schema);

    -- Riwayat status (map menjadi_paket → disetujui)
    EXECUTE format($sql$
        INSERT INTO %1$I.paket_status_history (
            paket_status_history_id, tenant_id, paket_id, status_dari, status_ke, user_id, catatan, created_at
        )
        SELECT
            h.proc_req_status_history_id, h.tenant_id, h.proc_req_id,
            CASE WHEN h.status_dari = 'menjadi_paket' THEN 'disetujui' ELSE h.status_dari END,
            CASE WHEN h.status_ke = 'menjadi_paket' THEN 'disetujui' ELSE h.status_ke END,
            h.user_id, h.catatan, h.created_at
        FROM %1$I.proc_req_status_history h
        ON CONFLICT (paket_status_history_id) DO NOTHING
    $sql$, v_schema);

    -- ═══════════════════════════════════════════════════════════════════════
    -- 5) Approval: dokumen_id sudah = proc_req_id (= paket_id); catat di notice
    --    Tipe dokumen tetap 'procurement_request' agar modul approval lama jalan;
    --    kode akan membaca paket by id yang sama.
    -- ═══════════════════════════════════════════════════════════════════════
    IF to_regclass(format('%I.approval_instance', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            SELECT COUNT(*) FROM %1$I.approval_instance
            WHERE approval_instance_tipe_dokumen IN ('procurement_request', 'paket')
        $sql$, v_schema) INTO v_n;
        RAISE NOTICE '221: approval_instance terkait ProcReq/paket: % (dokumen_id = paket_id).', v_n;
    END IF;

    RAISE NOTICE '221: selesai merge ProcReq → Paket (schema %). Tabel proc_req* masih ada; drop di skrip belakangan.', v_schema;
END $$;
