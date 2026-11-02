-- Batalkan aktivasi PT Integra (VND-0003) yang lolos saat NIB masih diminta revisi.
-- Target: 127.0.0.1:5432 / integra_app / schema eproc (DB_PG_SCHEMA).
-- Status kembali ke Proses Verifikasi. Jejak aktivasi pukul 12:10 (catatan "oke sip") dihapus.

UPDATE eproc.vendor
SET vendor_status = 'pending',
    approved_by = NULL,
    updated_at = NOW()
WHERE vendor_id = '111ef38e-828f-4637-be2c-783d65775342'
  AND vendor_status = 'active';

DELETE FROM eproc.vendor_verifikasi
WHERE vendor_verifikasi_id = '2486f715-4cb2-46db-a41a-17351c145c6c';

DELETE FROM eproc.vendor_riwayat
WHERE vendor_riwayat_id = 'd017cbcf-af41-4fd4-9a92-d909c9b73d37';
