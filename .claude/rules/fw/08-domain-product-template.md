<!-- DDL/skrip bisnis & modul domain di atas fw_* — acuan skill domain-product-template. Bukan mengganti 01-core §6a–§6b. -->


# Domain produk (template)

Saat menyentuh **skema atau skrip tabel bisnis** (bukan hanya `fw_*`), **registrasi modul/aksi/menu produk**, **dokumen proses/RBAC produk**, atau **handler/UI modul yang meng-query tabel domain**, baca dan ikuti:

- **`.claude/skills/domain-product-template/SKILL.md`** — konfigurasi per repo, alur **«Dari dokumen proses & schema → produk»**, checklist modul, **«Proses fork»**

Framework (`fw_*`, JWT, dispatcher) tetap mengacu **`01-core.md`**, **`07-fw-itg26-schema.md`**, dan skill **`fw-fwintegra26-schema`**. Skrip `docs/database/script/`: header **`DB_PG_SCHEMA`**, rujukan tabel/type **`schema.pengenal`** (selaras §6a **`01-core.md`**).

Aturan repo ini (penting):

- **PostgreSQL:** schema aplikasi = **`DB_PG_SCHEMA`**; tabel **`fw_*`** dan tabel domain (prefiks dari skill) berada di schema yang sama. Rujukan **`{DB_PG_SCHEMA}.pengenal`** — baca dari **`apps/api/.env`**; jangan hardcode nama schema.
- **DDL bisnis** path-nya dari tabel konfigurasi skill — **terpisah** dari snapshot framework `fw26-postgres-*.sql`. Boilerplate: path DDL bisnis boleh masih `(belum)` sampai produk menambah domain.
- **Prefiks tabel** vs **`module_id`:** menyelaraskan nama disarankan; **`module_id`** mengikuti perintah/fitur (`01-core` §6), bukan syarat sama dengan prefiks tabel.
- **Multi-organisasi / cabang:** bukan aturan skill/rule ini. Ikuti **dokumen proses bisnis + DDL domain** jika produk mendefinisikannya.
