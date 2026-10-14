<!-- Baseline rules FW frozen — aturan baru hanya file NN_addon_*.md; dilarang mengubah file frozen tanpa izin user. -->


# Rules FW — immutability & addon

## Kebijakan (wajib)

1. **Baseline frozen:** file di daftar **Frozen** di bawah **tidak boleh diubah** (edit/hapus/rename) oleh agent, kecuali user **secara eksplisit** mengizinkan perubahan pada file itu.
2. **Aturan baru:** buat **file baru** di `.claude/rules/fw/` dengan format nama:

   ```text
   {NN}_addon_{deskripsi-kebab}.md
   ```

   - **`{NN}`** — nomor urut **2 digit** (atau lebih bila perlu), **belum terpakai** di folder yang sama. Disarankan mulai dari **`20`** lalu `21`, `22`, … agar terpisah dari baseline `00`–`16`.
   - **`addon_`** — prefiks wajib (huruf kecil + underscore).
   - **`{deskripsi-kebab}`** — singkat, kebab-case (contoh: `validasi-export-csv`).

   Contoh: `20_addon_validasi-export-csv.md`, `21_addon_integrasi-webhook.md`.

3. **Isi addon:** boleh memperketat/menambah panduan untuk kasus produk. Jika bentrok dengan baseline, tulis eksplisit: *“Untuk kasus X, rule ini mengalahkan / melengkapi `01-core` §…”* — jangan menduplikasi seluruh isi baseline.
4. **Jangan** “memperbaiki” baseline dengan menyunting `01-core.md` dll. Jika baseline kurang: **addon baru** atau minta izin user untuk thaw file frozen.
5. File kebijakan ini (`00-rules-immutability.md`) termasuk **frozen** setelah dibuat.

## Frozen (baseline — jangan diubah tanpa izin eksplisit)

| File |
|------|
| `00-commit-ke-repo-server.md` |
| `00-rules-immutability.md` |
| `01-core.md` |
| `02-rbac-users.md` |
| `03-ui-primevue.md` |
| `04-vue-standards.md` |
| `05-primevue-imports.md` |
| `06-framework-docs.md` |
| `07-fw-itg26-schema.md` |
| `08-domain-product-template.md` |
| `09-formatters-utils.md` |
| `10-table-search-highlight.md` |
| `11-module-api-response.md` |
| `13-dashboard-data-source.md` |
| `15-fw-icons.md` |
| `16-user-facing-errors.md` |

Path: `.claude/rules/fw/` + nama di atas.

## Skills (`.claude/skills/`)

Skill baseline yang sudah ada: **jangan diubah** tanpa izin eksplisit user. Kebutuhan baru: **folder skill baru** (nama kebab-case), bukan rewrite skill lama. (Skills tidak memakai prefiks `addon_`; hanya **rules** `.md` yang wajib `NN_addon_`.)

## Checklist sebelum menambah rule

- [ ] Kebutuhan tidak bisa dipenuhi dengan merujuk baseline saja
- [ ] Nama file = `{NN}_addon_{deskripsi}.md`, `NN` belum dipakai
- [ ] Tidak menyentuh file di tabel Frozen
- [ ] Frontmatter `description` (+ `globs` / `alwaysApply` sesuai kebutuhan)
