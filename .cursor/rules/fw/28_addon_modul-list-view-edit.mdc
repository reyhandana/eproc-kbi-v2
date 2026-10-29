---
description: Pola modul transaksi list / *-view / *-edit / dialog; preview dokumen; melengkapi rule 25–26.
alwaysApply: true
---

# Modul list · view · edit · dialog

**Untuk modul transaksi/domain baru atau yang disentuh besar, rule ini melengkapi `25_addon_ui-standar-list-detail-form.mdc` dan `26_addon_form-tab-modul-transaksi.mdc`.** Bila bentrok soal *di mana* detail/form hidup: **rule ini mengalahkan** orkestrator list+detail satu file di rule 25 §1 untuk kasus transaksi yang memakai pola `request` / `request-view` / `request-edit`. Dashboard tetap rule 13. Dialog input baris: `.claude/rules/fw/27_addon_dialog-input-standar.md` + skill `fw-form-dialog-standard`.

Modul lama tidak wajib direfaktor sampai disentuh besar atau diminta eksplisit.

---

## 1. Pemetaan layar → `module_id`

| Kebutuhan | `module_id` | Menu | Acuan visual |
|-----------|-------------|------|--------------|
| Daftar / filter / tabel | `{id}` | `onmenu=1` (bila menu) | List rule 25 / `apps/mod/request/` |
| Detail kompleks (hero, tab, timeline, dokumen) | `{id}-view` | `onmenu=0`, `onview=panel` | `apps/mod/request-view/` |
| Form tambah/ubah kompleks | `{id}-edit` | `onmenu=0`, `onview=panel` | Rule **26** + `apps/mod/request-edit/` |
| Form sederhana, aksi status, sub-baris | Dialog di list atau view | — | `AppFormDialog` / `AppModalDialog` |

**Satu modul daftar tidak memuat form panjang atau detail penuh di `currentView`** bila domain memakai pola view/edit terpisah. Klik judul / ikon mata → `use{X}View()` → `openModule('{id}-view', …, payload, true)`. Pensil / Buat → `use{X}Edit()`.

## 2. Kapan `-edit` vs dialog

Pakai **`{id}-edit`** (atau `{id}-*-edit` untuk sub-domain) jika **salah satu** benar:

- ≥ 2 kartu bagian form, atau
- lebih dari ~8 field bisnis, atau
- butuh panel Ringkasan + Kelengkapan (persen/checklist), atau
- wizard / multi-langkah / skor berbobot panjang.

Selain itu: **dialog** di modul list atau view (simpan → tutup → refresh list/detail).

## 3. `{id}-view`

1. Folder `apps/mod/{id}-view/` + `{id}-view.ts` / `.vue` / `.css`; SPEC + CHANGELOG.
2. Registrasi SQL: `fw_modules` `onmenu=0`; actions baca + aksi status yang memang milik layar detail; grant `developer` + grup bisnis.
3. Composable web `use{X}View(fromModuleId)` — payload minimal: PK, judul tab, `from_module_id`.
4. Layout: breadcrumb → hero (status, aksi Kembali / Ubah / Proses Lanjutan) → grid / tab seperti `request-view` dan §4 rule 25.
5. Isolasi: Vue hanya `module('{id}-view', …)`. Data domain via handler sendiri + Knex / service `_shared` (bukan `module('{id}')` dari Vue).

## 4. Preview dokumen (wajib bila ada lampiran)

Daftar berkas dan pratinjau langsung mengikuti **`35_addon_pratinjau-berkas-daftar.mdc`**: daftar di kiri, `AppFilePreview` di kanan. Jangan hanya tautan atau ikon yang membuka tab baru.

## 5. Backend & RBAC

- Logika bisnis di `apps/mod/_shared` bila ≥2 konsumen; handler tiap `module_id` tipis + `authorize`.
- `module_id` tanpa prefiks `eproc-` (rule 24).
- Setiap modul baru: SPEC + CHANGELOG (rule 22); SQL di `docs/database/script/`; group **`developer`** penuh.

## 6. Checklist modul transaksi baru

1. [ ] List `{id}` tanpa detail/form panjang inline (atau catat pengecualian di SPEC).
2. [ ] Detail kompleks → `{id}-view` + composable buka tab.
3. [ ] Form kompleks → `{id}-edit` (rule 26) + `form-rules.ts` + tes.
4. [ ] Sub-isian sederhana → dialog standar.
5. [ ] Lampiran → daftar kiri + `AppFilePreview` kanan (rule 35).
6. [ ] Visual selaras `request*` / rule 25–26 (bukan layout ad-hoc).
7. [ ] SPEC menyebut batas vs modul list/view/edit tetangga.

## 7. Contoh penerapan (Contract Management)

| Domain | Pola |
|--------|------|
| Penutupan pengadaan | `contract-closure` (menggantikan modul lama `kontrak`) |
| Pelaksanaan list | `contract` |
| Pelaksanaan detail + preview dokumen | `contract-view` |
| Meta/setup kontrak | `contract-edit` |
| Progres / termin-tagihan / klaim garansi | list + dialog |
| Detail BAST / handover | `contract-bast-view` + dialog aksi |
| Evaluasi kinerja berbobot | `contract-vendor-eval-edit` |
| Dashboard | `contract-dashboard` (bukan list/edit) |

Rinci: `docs/superpowers/specs/2026-10-24-contract-list-view-edit-design.md`.
