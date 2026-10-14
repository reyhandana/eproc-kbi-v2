<!-- Skrip SQL hanya dieksekusi manual oleh user — agent dilarang menjalankan DDL/DML/seed/RBAC ke database. -->


# SQL — eksekusi manual oleh user

**Untuk kasus eksekusi skrip / mutasi DB, rule ini mengalahkan / memperketat `01-core` §6b** (yang sebelumnya mengizinkan agent menjalankan skrip setelah konfirmasi).

## Kebijakan

1. **Agent boleh** menulis/menyunting file `.sql` di `docs/database/script/` (SSOT) dan menjelaskan isi + cara menjalankannya.
2. **Agent dilarang** mengeksekusi skrip SQL atau menerapkan mutasi ke database target, termasuk setelah user bilang “jalanin” / “apply” / “eksekusi”. Eksekusi **hanya** dilakukan **manual oleh user**.
3. **Baca-only** (`SELECT`, introspeksi skema lewat tool/query non-mutasi) tetap boleh untuk inspeksi/debug — selaras §6b. Jangan memakai jalur “baca” untuk menyisipkan DDL/DML.

## Yang dilarang (agent)

- Menjalankan `psql -f …`, `script/run-pg-sql.sh`, `npm run db:apply-migrations`, `npm run db:init`, atau perintah setara yang menerapkan `.sql`
- Memanggil MCP / klien DB dengan pernyataan mutasi (INSERT/UPDATE/DELETE/DDL/TRUNCATE/DROP/RESTORE menimpa)
- `pg_restore` / restore snapshot yang mengubah data atau skema

## Setelah skrip siap

Agent cukup:

1. Sebut path file skrip (mis. `docs/database/script/012_….sql`)
2. Ingatkan user membaca **`DB_PG_SCHEMA`** / koneksi di `apps/api/.env`
3. Opsional: contoh perintah untuk **user** jalankan sendiri, mis.  
   `./script/run-pg-sql.sh docs/database/script/012_….sql`  
   — **jangan** menjalankan perintah itu dari agent
