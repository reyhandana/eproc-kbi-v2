# Skrip SQL manual — FW-Integra boilerplate

Baseline database boilerplate di-restore dari **dua snapshot plaintext** di folder induk:

| File | Isi |
|------|-----|
| [`../fw26-postgres-structure.sql`](../fw26-postgres-structure.sql) | **Struktur** — DDL (tabel, index, constraint, sequence, fungsi) |
| [`../fw26-postgres-data.sql`](../fw26-postgres-data.sql) | **Data inisialisasi** — seed framework, modul boilerplate, sample |

> **Penting:** Restore **struktur dulu**, lalu **data**. Tanpa keduanya modul / RBAC baseline tidak lengkap.

Folder ini untuk **skrip bootstrap, seed opsional, dan registrasi modul/RBAC baru** — bukan migrasi historis one-off.

## Konvensi

- Header skrip: sebut **`DB_PG_SCHEMA`** (nilai di `apps/api/.env`).
- Rujukan tabel/type: **`schema.pengenal`** (contoh `itgfw_nodejs.fw_modules`).
- Idempoten: `INSERT … ON CONFLICT DO NOTHING` (PostgreSQL).
- Nama file: prefiks nomor urut (`001_…`, `002_…`) + deskripsi `snake_case`.
- Registrasi modul baru: `insert_{module_id}_module.sql` — wajib assign RBAC grup **`developer`** + grup bisnis.

Detail: [`AGENTS.md`](../../../AGENTS.md) § Database, [`.cursor/rules/fw/01-core.mdc`](../../../.cursor/rules/fw/01-core.mdc) §6a–§6b.

**Eksekusi agent:** konfirmasi user sebelum mutasi; baca **`DB_PG_SCHEMA`** dari `apps/api/.env`; SSOT di folder ini — lihat §6b `01-core.mdc` (tidak ada MCP Postgres wajib).

Helper CLI: [`script/run-pg-sql.sh`](../../../script/run-pg-sql.sh) — baca `DB_PG_SCHEMA` dari `apps/api/.env`.

## Urutan inisialisasi (lingkungan baru)

**Disarankan:** `script/init-pg-boilerplate.sh` (Linux/WSL) atau `script/init-pg-boilerplate.ps1` (Windows) — input **host/port PostgreSQL**, database, user, password, schema; remap snapshot `itgfw_nodejs` → schema target; restore **struktur + data** tanpa DROP SCHEMA; **menerapkan skrip bawaan FW `001`–`027`**; buat/update **`apps/api/.env`** (`DB_HOST`, `DB_PORT`, …) dan **`.env`** root.

Urutan wajib (meski restore manual):

1. Struktur + data snapshot `fw26-postgres-*.sql`
2. **Skrip bawaan FW** di folder ini, nomor **`001`–`027`** (urut, idempoten) — lihat `docs/fw/00-FW-INTEGRA-GUIDE.md` §10.4 dan `docs/fw/01-FW-INTEGRA-DB-RBAC.md` §2.1
3. Skrip **domain produk `028+`** (bila ada) — terpisah dari bawaan FW

```bash
# Setelah apps/api/.env berisi DB_* / DB_PG_SCHEMA:
for f in docs/database/script/0{01..27}_*.sql; do
  [ -f "$f" ] || continue
  ./script/run-pg-sql.sh "$f" || echo "WARN: gagal $f (cek PostGIS / modul target)"
done
```

Catatan:

- **`008` / `009`**: butuh ekstensi PostGIS (`CREATE EXTENSION postgis` — biasanya superuser).
- **`007` / `016`**: butuh baris `fw_modules` untuk `dev-user-group-management`; lewati jika modul tidak ada.
- Init boilerplate mencoba `CREATE EXTENSION postgis` sebagai superuser lalu menjalankan `001`–`027` (kegagalan per-file dilaporkan, tidak menggagalkan seluruh init bila memungkinkan).

**Keamanan:** bila schema target sudah ada, skrip **keluar tanpa perubahan** (exit 2) — tidak menghapus data. File struktur memuat `DROP SCHEMA IF EXISTS`; skrip init memfilter baris itu sebelum restore.

**Restore snapshot manual** (**hati-hati:** file struktur memuat `DROP SCHEMA IF EXISTS` — jangan restore ke schema yang sudah berisi data):

```bash
# Disarankan: pakai init-pg-boilerplate.sh yang memfilter DROP SCHEMA
psql -U itgfwnode -d integra_app -f docs/database/fw26-postgres-structure.sql
psql -U itgfwnode -d integra_app -f docs/database/fw26-postgres-data.sql
# Lalu wajib: skrip bawaan FW 001–027 (lihat di atas)
```

Snapshot tidak memuat perintah `OWNER TO` — objek yang dibuat mengikuti **user sesi restore**. Restore sebagai **`DB_USER`** membuat owner langsung benar.

> Catatan: path `docs/init-project-baru.md` mungkin tidak ada di fork ini — acuan init = bagian ini + `docs/fw/` § di atas.

## Skrip di folder ini

| File | Isi |
|------|-----|
| `001_insert_dev-ref-customer_module.sql` | Registrasi modul acuan UI `dev-ref-customer` + RBAC |
| `002_insert_dev-ref-customer_order_update_actions.sql` | Action update order untuk `dev-ref-customer` |
| `003_insert_dev-ref-dashboard-customer_module.sql` | Registrasi modul acuan dashboard `dev-ref-dashboard-customer` + RBAC |
| `004_alter_fw_groups_add_color.sql` | Kolom warna pada `fw_groups` |
| `005_insert_user-group-management_otoritas_actions.sql` | Action otoritas modul `user-group-management` |
| `006_insert_log-user-activity_actions.sql` | Action modul `log-user-activity` |
| `007_insert_dev-user-group-management_password_update.sql` | Action update password (dev user / group management) |
| `008_alter_ex_customers_add_geometry.sql` | Kolom `geom` (Point 4326) lokasi company pada `ex_customers` |

### Tabel auth JWT (`fw_*`)

| Tabel | Fungsi |
|-------|--------|
| `fw_jwt_revoked_jti` | Daftar `jti` access token yang di-revoke saat logout |
| `fw_jwt_refresh_tokens` | Hash refresh token (rotasi); kolom: `token_hash`, `user_id`, `session_id`, `expires_at`, `created_at`, `revoked_at` |
| `fw_sessions` | Sesi login; binding klaim `sid` pada JWT |

Endpoint terkait: `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout` — lihat `docs/init-project-baru.md` §4d dan `docs/deployment-release.md`.

Action RBAC modul **`fw-my-profile`** (spesimen, stempel, notifikasi, dll.) sudah termasuk di snapshot data [`fw26-postgres-data.sql`](../fw26-postgres-data.sql) — tidak perlu skrip terpisah setelah restore.

Skrip migrasi one-off (legacy, rename tabel contoh, migrasi `user_id`, dll.) **tidak** disertakan — baseline sudah tercermin di snapshot struktur + data.

## Regenerate snapshot (maintainer)

Dari database dev yang sudah benar (`DB_PG_SCHEMA=itgfw_nodejs`):

```bash
pg_dump -U itgfwnode -d integra_app --schema=itgfw_nodejs --schema-only \
  --no-owner --no-privileges --clean --if-exists \
  -f docs/database/fw26-postgres-structure.sql

pg_dump -U itgfwnode -d integra_app --schema=itgfw_nodejs --data-only \
  --no-owner --no-privileges \
  -f docs/database/fw26-postgres-data.sql
```
