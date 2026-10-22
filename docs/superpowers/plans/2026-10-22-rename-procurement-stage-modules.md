# Rename Procurement Stage Modules → `stage-*` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename 10 `module_id` di section Procurement Stage menjadi `stage-*` (folder, file, DB, referensi kode) tanpa mengubah label menu atau `action_id`.

**Architecture:** Cutover batch: skrip SQL idempoten (pola `055`) meng-update `fw_modules` (FK `ON UPDATE CASCADE` ke `fw_actions` / `fw_group_has_*` / `fw_user_has_*` / `md_tahap_module`); filesystem `git mv` folder+file; ganti string `MODULE_ID` / `moduleId` notifikasi / peta deep-link. Tabel domain dan `tahap_kode` tidak diganti.

**Tech Stack:** FW-Integra (Fastify + Knex + PostgreSQL), Vue 3, skrip `docs/database/script/`.

**Spec:** `docs/superpowers/specs/2026-10-22-rename-procurement-stage-modules-design.md`

## Global Constraints

- Prefiks baru: `stage-` + id lama (contoh `aanwijzing` → `stage-aanwijzing`).
- `fw_modules.name` dan path menu `011;Procurement Stage;…` **tetap**.
- `fw_modules.module` PascalCase → `StageAanwijzing`, `StageBeautyContest`, … (lihat tabel mapping).
- `action_id` **tidak** diganti.
- Jangan rename tabel SQL / `tahap_kode` / literal domain yang kebetulan sama string dengan id lama.
- Modul yang sudah `stage-*` (`stage-pengumuman`, `stage-aanwijzing-edit`, `stage-aanwijzing-process`, …) **di luar scope**.
- SQL mutasi: tulis file SSOT; **jangan eksekusi** tanpa konfirmasi user (rule `17` / `23`).
- Commit hanya jika user meminta di sesi eksekusi; langkah “Commit” = siapkan staging + message, jangan push otomatis.

### Mapping (salin ke semua task)

| lama | baru | PascalCase |
|------|------|------------|
| `aanwijzing` | `stage-aanwijzing` | `StageAanwijzing` |
| `beauty-contest` | `stage-beauty-contest` | `StageBeautyContest` |
| `pemasukan-penawaran` | `stage-pemasukan-penawaran` | `StagePemasukanPenawaran` |
| `prakualifikasi` | `stage-prakualifikasi` | `StagePrakualifikasi` |
| `pascakualifikasi` | `stage-pascakualifikasi` | `StagePascakualifikasi` |
| `evaluasi-teknis` | `stage-evaluasi-teknis` | `StageEvaluasiTeknis` |
| `negosiasi` | `stage-negosiasi` | `StageNegosiasi` |
| `masa-sanggah` | `stage-masa-sanggah` | `StageMasaSanggah` |
| `reverse-auction` | `stage-reverse-auction` | `StageReverseAuction` |
| `bidding` | `stage-bidding` | `StageBidding` |

---

## File map

| Path | Peran |
|------|--------|
| `docs/database/script/242_rename_procurement_stage_module_ids.sql` | Migrasi live `fw_modules` (+ cascade RBAC / `md_tahap_module`) |
| `apps/mod/{lama}/` → `apps/mod/{baru}/` | Folder modul + `{baru}.ts/.vue/.css` |
| `docs/modules/{lama}/` → `docs/modules/{baru}/` | SPEC + CHANGELOG |
| `apps/mod/paket/proses-service.ts` | Fallback `MODULE_LINKS.module_id` |
| `apps/mod/procurement-process/components/stages/AanwijzingStage.vue` | Deep-link `module_id` |
| `apps/mod/bidding/bidding.ts` | String `module_id: 'bidding'` (audit/notify) |
| `apps/mod/_shared/eprocAanwijzingService.ts` | `moduleId: 'aanwijzing'` → `stage-aanwijzing` |
| `apps/mod/_shared/eprocBeautyContestService.ts` | `moduleId` notify |
| `apps/mod/_shared/eprocPenawaranService.ts` | `moduleId` notify |
| `apps/mod/_shared/eprocSanggahService.ts` | `moduleId` notify |
| `apps/mod/_shared/eprocKualifikasiService.ts` | `moduleId: kode` → `stage-${kode}` (kode tetap tahap) |

---

### Task 1: Skrip SQL rename `module_id`

**Files:**
- Create: `docs/database/script/242_rename_procurement_stage_module_ids.sql`

**Interfaces:**
- Consumes: pola `055_rename_module_id_drop_eproc_prefix.sql`
- Produces: skrip idempoten siap dijalankan setelah konfirmasi user

- [ ] **Step 1: Buat file skrip**

Isi minimal (header + loop VALUES 10 baris mapping; `v_schema` dari `app.schema` / default `eproc`):

```sql
-- =============================================================================
-- 242 — Rename module_id Procurement Stage → stage-*
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
-- UPDATE fw_modules.module_id + module PascalCase.
-- FK ON UPDATE CASCADE: fw_actions, fw_group_has_*, fw_user_has_*, md_tahap_module.
-- name / menu tidak diubah. action_id tidak diubah.
-- Setelah eksekusi: restart API, login ulang.
--   ./script/run-pg-sql.sh docs/database/script/242_rename_procurement_stage_module_ids.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    r record;
    v_updated int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    FOR r IN
        SELECT * FROM (
            VALUES
                ('aanwijzing', 'stage-aanwijzing', 'StageAanwijzing'),
                ('beauty-contest', 'stage-beauty-contest', 'StageBeautyContest'),
                ('pemasukan-penawaran', 'stage-pemasukan-penawaran', 'StagePemasukanPenawaran'),
                ('prakualifikasi', 'stage-prakualifikasi', 'StagePrakualifikasi'),
                ('pascakualifikasi', 'stage-pascakualifikasi', 'StagePascakualifikasi'),
                ('evaluasi-teknis', 'stage-evaluasi-teknis', 'StageEvaluasiTeknis'),
                ('negosiasi', 'stage-negosiasi', 'StageNegosiasi'),
                ('masa-sanggah', 'stage-masa-sanggah', 'StageMasaSanggah'),
                ('reverse-auction', 'stage-reverse-auction', 'StageReverseAuction'),
                ('bidding', 'stage-bidding', 'StageBidding')
        ) AS t(old_id, new_id, new_module)
    LOOP
        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET module_id = %L,
                module = %L,
                updated_at = NOW()
            WHERE module_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_modules m2 WHERE m2.module_id = %L
              )
            $sql$,
            v_schema, r.new_id, r.new_module, r.old_id, v_schema, r.new_id
        );
        GET DIAGNOSTICS v_updated = ROW_COUNT;
        IF v_updated > 0 THEN
            RAISE NOTICE 'Renamed % → %', r.old_id, r.new_id;
        ELSE
            RAISE NOTICE 'Skip % (sudah baru atau lama tidak ada)', r.old_id;
        END IF;
    END LOOP;

    RAISE NOTICE '242 rename Procurement Stage module_id selesai (schema %).', v_schema;
END $$;
```

Catatan: `md_tahap_module.module_id` ikut cascade (`fk_md_tahap_module_fw_modules` … `ON UPDATE CASCADE` di skrip `078`). Tidak perlu UPDATE terpisah kecuali inspeksi DB membuktikan constraint hilang.

- [ ] **Step 2: Jangan eksekusi skrip di task ini**

Hanya pastikan file ada di repo. Eksekusi = Task 6 setelah konfirmasi user.

- [ ] **Step 3: Commit (jika user minta commit di sesi ini)**

```bash
git add docs/database/script/242_rename_procurement_stage_module_ids.sql
git commit -m "$(cat <<'EOF'
chore(db): skrip rename module_id Procurement Stage ke stage-*

EOF
)"
```

---

### Task 2: `git mv` folder + file utama 10 modul

**Files:**
- Rename: `apps/mod/{lama}/` → `apps/mod/{baru}/` untuk setiap baris mapping
- Rename file di dalam folder: `{lama}.ts|.vue|.css` → `{baru}.ts|.vue|.css`
- Rename: `docs/modules/{lama}/` → `docs/modules/{baru}/`

**Interfaces:**
- Produces: path filesystem = `module_id` baru (syarat loader FW-Integra)

- [ ] **Step 1: Pindahkan folder modul + rename file utama**

Jalankan dari root repo (satu shell; sesuaikan jika folder sudah `stage-*`):

```bash
set -e
for pair in \
  "aanwijzing:stage-aanwijzing" \
  "beauty-contest:stage-beauty-contest" \
  "pemasukan-penawaran:stage-pemasukan-penawaran" \
  "prakualifikasi:stage-prakualifikasi" \
  "pascakualifikasi:stage-pascakualifikasi" \
  "evaluasi-teknis:stage-evaluasi-teknis" \
  "negosiasi:stage-negosiasi" \
  "masa-sanggah:stage-masa-sanggah" \
  "reverse-auction:stage-reverse-auction" \
  "bidding:stage-bidding"
do
  OLD="${pair%%:*}"
  NEW="${pair##*:}"
  git mv "apps/mod/$OLD" "apps/mod/$NEW"
  for ext in ts vue css; do
    if [ -f "apps/mod/$NEW/$OLD.$ext" ]; then
      git mv "apps/mod/$NEW/$OLD.$ext" "apps/mod/$NEW/$NEW.$ext"
    fi
  done
  if [ -d "docs/modules/$OLD" ]; then
    git mv "docs/modules/$OLD" "docs/modules/$NEW"
  fi
done
```

- [ ] **Step 2: Verifikasi folder**

```bash
ls -d apps/mod/stage-{aanwijzing,beauty-contest,pemasukan-penawaran,prakualifikasi,pascakualifikasi,evaluasi-teknis,negosiasi,masa-sanggah,reverse-auction,bidding}
```

Expected: 10 path, tidak ada `apps/mod/aanwijzing` (folder lama).

- [ ] **Step 3: Commit (jika diminta)**

```bash
git add -A apps/mod/stage-* docs/modules/stage-*
git commit -m "$(cat <<'EOF'
refactor: git mv modul Procurement Stage ke stage-*

EOF
)"
```

---

### Task 3: Update `MODULE_ID`, root class, CSS selector di tiap modul

**Files:**
- Modify: setiap `apps/mod/stage-*/stage-*.vue` — `const MODULE_ID` dan `class="module-…"`
- Modify: setiap `apps/mod/stage-*/stage-*.css` — selector `.module-{lama}` → `.module-{baru}`
- Modify: handler `stage-*.ts` hanya jika mengandung literal `module_id: '{lama}'` (contoh bidding)

**Interfaces:**
- Produces: `MODULE_ID === folder === URL dispatcher`

- [ ] **Step 1: Ganti MODULE_ID + class root di Vue**

Untuk setiap pasangan `OLD`/`NEW`, di `apps/mod/$NEW/$NEW.vue`:

```js
const MODULE_ID = 'stage-aanwijzing'; // contoh — ganti sesuai NEW
```

Dan template root:

```html
<div class="module-stage-aanwijzing">
```

(Ulangi untuk 10 modul; nilai = `NEW`.)

- [ ] **Step 2: Ganti selector CSS**

Di setiap `stage-*.css`, replace global `.module-$OLD` → `.module-$NEW` (termasuk `html.p-dark .module-…`).

Contoh perintah aman per modul:

```bash
# contoh satu modul — ulangi untuk semua pasangan
perl -pi -e 's/\.module-aanwijzing/.module-stage-aanwijzing/g' apps/mod/stage-aanwijzing/stage-aanwijzing.css
perl -pi -e "s/const MODULE_ID = 'aanwijzing'/const MODULE_ID = 'stage-aanwijzing'/" apps/mod/stage-aanwijzing/stage-aanwijzing.vue
perl -pi -e 's/module-aanwijzing/module-stage-aanwijzing/g' apps/mod/stage-aanwijzing/stage-aanwijzing.vue
```

- [ ] **Step 3: Perbaiki literal di `bidding.ts`**

Di `apps/mod/stage-bidding/stage-bidding.ts` ganti:

```ts
module_id: 'stage-bidding',
```

(bukan `'bidding'`).

- [ ] **Step 4: Smoke grep di folder modul**

```bash
rg -n "MODULE_ID = '(aanwijzing|beauty-contest|pemasukan-penawaran|prakualifikasi|pascakualifikasi|evaluasi-teknis|negosiasi|masa-sanggah|reverse-auction|bidding)'" apps/mod/stage-*
```

Expected: **no matches**.

- [ ] **Step 5: Commit (jika diminta)**

```bash
git commit -am "$(cat <<'EOF'
refactor(stage-*): samakan MODULE_ID dan class CSS

EOF
)"
```

---

### Task 4: Update referensi lintas-modul + notify `_shared`

**Files:**
- Modify: `apps/mod/paket/proses-service.ts` — `MODULE_LINKS` (hanya nilai `module_id` stage; key `tahap_kode` tetap)
- Modify: `apps/mod/procurement-process/components/stages/AanwijzingStage.vue` — objek `{ module_id: 'stage-aanwijzing', … }`
- Modify: `apps/mod/_shared/eprocAanwijzingService.ts` — `moduleId: 'stage-aanwijzing'`
- Modify: `apps/mod/_shared/eprocBeautyContestService.ts` — `moduleId: 'stage-beauty-contest'`
- Modify: `apps/mod/_shared/eprocPenawaranService.ts` — kedua pemanggilan → `'stage-pemasukan-penawaran'`
- Modify: `apps/mod/_shared/eprocSanggahService.ts` — kedua pemanggilan → `'stage-masa-sanggah'`
- Modify: `apps/mod/_shared/eprocKualifikasiService.ts` — map kode tahap → module_id UI

**Interfaces:**
- Consumes: mapping Global Constraints
- Produces: notifikasi / deep-link membuka `module_id` baru

- [ ] **Step 1: Update `MODULE_LINKS` di proses-service**

Ganti hanya field `module_id` (key object = `tahap_kode`, jangan diubah):

```ts
aanwijzing: { module_id: 'stage-aanwijzing', label: 'Aanwijzing' },
beauty_contest: { module_id: 'stage-beauty-contest', label: 'Beauty Contest' },
prakualifikasi: { module_id: 'stage-prakualifikasi', label: 'Prakualifikasi' },
pascakualifikasi: { module_id: 'stage-pascakualifikasi', label: 'Pascakualifikasi' },
penawaran_harga: { module_id: 'stage-pemasukan-penawaran', label: 'Pemasukan Penawaran' },
e_bidding: { module_id: 'stage-bidding', label: 'e-Bidding & Lelang' },
reverse_auction: { module_id: 'stage-reverse-auction', label: 'Reverse Auction' },
evaluasi_teknis: { module_id: 'stage-evaluasi-teknis', label: 'Evaluasi Teknis' },
klarifikasi_negosiasi: { module_id: 'stage-negosiasi', label: 'Negosiasi' },
masa_sanggah: { module_id: 'stage-masa-sanggah', label: 'Masa Sanggah' },
```

- [ ] **Step 2: AanwijzingStage deep-link**

```ts
{ module_id: 'stage-aanwijzing', name: 'Aanwijzing', icon: 'pi pi-comments' },
```

- [ ] **Step 3: Notify services (string literal)**

Ganti `moduleId: '…'` sesuai mapping di empat file service di atas.

- [ ] **Step 4: Kualifikasi — jangan samakan dengan `tahap_kode`**

Di `eprocKualifikasiService.ts`, tambahkan helper di dekat notify:

```ts
/** module_id UI daftar kualifikasi (bukan tahap_kode). */
function kualifikasiModuleId(kode: KualifikasiKode): string {
    return `stage-${kode}`;
}
```

Pakai di kedua tempat yang sekarang `moduleId: kode`:

```ts
await notifyVendorUser(knex, { vendorId, moduleId: kualifikasiModuleId(kode), entityType: 'kualifikasi', entityId, judul, pesan });
// dan
await notifyPaketPic(knex, { …, moduleId: kualifikasiModuleId(kode), … });
```

`where … tahap_kode: kode` **tetap** memakai `prakualifikasi` / `pascakualifikasi` tanpa prefiks.

- [ ] **Step 5: Grep sisa module_id lama (konteks modul)**

```bash
rg -n "moduleId: '(aanwijzing|beauty-contest|pemasukan-penawaran|prakualifikasi|pascakualifikasi|evaluasi-teknis|negosiasi|masa-sanggah|reverse-auction|bidding)'|module_id: '(aanwijzing|beauty-contest|pemasukan-penawaran|prakualifikasi|pascakualifikasi|evaluasi-teknis|negosiasi|masa-sanggah|reverse-auction|bidding)'" apps/mod
```

Expected: **no matches** (kecuali komentar historis — hapus/update jika muncul).

- [ ] **Step 6: Commit (jika diminta)**

```bash
git commit -am "$(cat <<'EOF'
fix(stage-*): update deep-link dan moduleId notifikasi

EOF
)"
```

---

### Task 5: Dokumentasi modul (SPEC/CHANGELOG) + verifikasi otomatis

**Files:**
- Modify: `docs/modules/stage-*/SPEC.md` — ganti mention `module_id` lama → baru di judul/tabel action bila ada
- Modify: `docs/modules/stage-*/CHANGELOG.md` — entri Changed tanggal hari ini

**Interfaces:**
- Produces: dokumentasi selaras `22_addon_eproc-module-spec`

- [ ] **Step 1: CHANGELOG tiap modul**

Tambah di puncak (format existing):

```md
## YYYY-MM-DD

### Changed
- `module_id` diganti menjadi `stage-{…}` (label menu tidak berubah).
```

- [ ] **Step 2: SPEC — cari-ganti `module_id`**

```bash
rg -n "module_id.*\b(aanwijzing|beauty-contest|pemasukan-penawaran|prakualifikasi|pascakualifikasi|evaluasi-teknis|negosiasi|masa-sanggah|reverse-auction|bidding)\b" docs/modules/stage-*
```

Update baris yang merujuk id modul (bukan nama tahap bisnis jika dibedakan di SPEC).

- [ ] **Step 3: Isolasi modul**

```bash
npm run verify:module-isolation
```

Expected: exit 0.

- [ ] **Step 4: Commit (jika diminta)**

```bash
git add docs/modules/stage-*
git commit -m "$(cat <<'EOF'
docs(stage-*): catat rename module_id di SPEC/CHANGELOG

EOF
)"
```

---

### Task 6: Terapkan SQL (setelah konfirmasi) + smoke UI

**Files:**
- Execute only: `docs/database/script/242_rename_procurement_stage_module_ids.sql`

- [ ] **Step 1: Tampilkan target ke user (wajib)**

Baca `DB_HOST` / `DB_NAME` / `DB_PG_SCHEMA` dari `apps/api/.env` (jangan print password). Minta konfirmasi eksplisit sebelum jalan.

- [ ] **Step 2: Setelah user setuju — eksekusi**

```bash
./script/run-pg-sql.sh docs/database/script/242_rename_procurement_stage_module_ids.sql
```

Expected notice: `Renamed X → stage-X` untuk modul yang ada di DB.

- [ ] **Step 3: Verifikasi DB (read-only)**

```sql
SELECT module_id, module, name, menu
FROM {DB_PG_SCHEMA}.fw_modules
WHERE module_id LIKE 'stage-%'
  AND menu LIKE '%Procurement Stage%'
ORDER BY module_id;
```

Expected: 10 baris rename (+ modul stage lain yang sudah ada, mis. `stage-pengumuman`).

```sql
SELECT module_id FROM {DB_PG_SCHEMA}.md_tahap_module
WHERE module_id LIKE 'stage-%'
ORDER BY module_id;
```

Expected: tautan memakai id baru (cascade).

- [ ] **Step 4: Restart API + login ulang**

Instruksikan user: restart `npm run server:dev` / `dev:all`, logout/login.

- [ ] **Step 5: Smoke checklist UI**

- [ ] Sidebar **Procurement Stage** menampilkan label lama (Aanwijzing, …)
- [ ] Klik tiap dari 10 modul → tab/modul load tanpa 404 handler
- [ ] Dari paket / procurement-process, “buka modul” aanwijzing & tahap lain yang di-map tetap jalan
- [ ] (Opsional) notifikasi link buka modul `stage-*`

---

## Self-review (penulis plan)

| Spec requirement | Task |
|------------------|------|
| Mapping 10 modul + PascalCase | Global + Task 1–3 |
| name/menu tetap; action_id tetap | Task 1 (hanya `module_id`+`module`) |
| Batch SQL seperti 055 | Task 1, 6 |
| `md_tahap_module` ikut | Cascade `078` + verify Task 6 |
| Folder/file/MODULE_ID/CSS | Task 2–3 |
| Referensi `_shared` + proses | Task 4 (termasuk kualifikasi `stage-${kode}`) |
| docs/modules + CHANGELOG | Task 5 |
| Tidak eksekusi SQL tanpa konfirmasi | Task 1 Step 2, Task 6 Step 1 |
| Di luar scope stage-* yang sudah ada | Global Constraints |

Tidak ada placeholder TBD di langkah di atas.
