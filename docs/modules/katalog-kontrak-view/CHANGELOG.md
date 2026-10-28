# Changelog: katalog-kontrak-view

## 2026-10-28 — actor work context

### Changed

- Scope tenant dari jabatan aktif (`user_jabatan_id` + `resolveActorTenantId`), bukan `fw_users.meta.tenant_id`.
- Action `user_jabatan_list` + picker jabatan di UI (bila multi-penempatan).

## 2026-10-26 — Dokumen kontrak

### Added

- Unggah/hapus lampiran (`kontrak_dokumen_upload` / `kontrak_dokumen_delete`) + dropzone di detail.
- Skrip RBAC `361_katalog_kontrak_dokumen_actions.sql`.

## 2026-10-26 — Gelombang C

### Added

- Modul detail + aksi selesaikan/batalkan.
- Registrasi RBAC skrip `358`.
- Composable `useKatalogKontrakView`.
