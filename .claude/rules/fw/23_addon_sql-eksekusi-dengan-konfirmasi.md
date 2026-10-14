<!-- Agent boleh eksekusi skrip SQL setelah konfirmasi eksplisit user (target + nama skrip). -->


# SQL — eksekusi agent dengan konfirmasi

**Untuk kasus eksekusi skrip / mutasi DB setelah konfirmasi user, rule ini mengalahkan `17_sql-eksekusi-manual.md` dan melengkapi `01-core` §6b.**

## Kebijakan

1. **Agent boleh** menulis/menyunting file `.sql` di `docs/database/script/` (SSOT).
2. **Agent boleh** mengeksekusi skrip SQL (DDL/DML/seed/RBAC) **hanya setelah** user mengonfirmasi secara eksplisit dalam chat, dengan menyebut atau menyetujui:
   - **target** (host / database / schema dari `apps/api/.env`, atau ringkasan yang sama), dan
   - **nama skrip** (path di `docs/database/script/…`) atau daftar skrip berurutan.
3. Konfirmasi yang sah: “ya”, “jalanin”, “apply”, “eksekusi”, atau kalimat setara **setelah** agent menampilkan target + daftar skrip. “jalankan sql” tanpa daftar skrip → agent **wajib** tampilkan dulu target + skrip, lalu tunggu konfirmasi kedua.
4. **Baca-only** (`SELECT`, introspeksi) tetap boleh tanpa konfirmasi.
5. **Tetap dilarang tanpa konfirmasi:** `DROP`/`TRUNCATE` massal, `pg_restore` menimpa, wipe DB — selalu minta konfirmasi terpisah yang menyebut risiko.

## Cara eksekusi (disarankan)

- `./script/run-pg-sql.sh docs/database/script/NNN_….sql` (membaca `DB_*` / `DB_PG_SCHEMA` dari `apps/api/.env`), atau
- MCP/`psql` setara dengan schema yang sama.

Setelah sukses: laporkan skrip yang jalan + ringkas hasil; ingatkan restart API / login ulang bila RBAC berubah.

## Yang tidak berubah

- SSOT skrip tetap di `docs/database/script/` — eksekusi bukan pengganti pencatatan file.
- Jangan commit secret `.env`.
