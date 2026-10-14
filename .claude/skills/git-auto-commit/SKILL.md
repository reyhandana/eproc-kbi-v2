---
name: git-auto-commit
description: Commit hanya file yang sudah di-stage di repo eproc (FW-Integra), pesan Conventional Commits tanpa icon, scope = module_id/area. Aktif saat user minta "git commit", "commit staged", "simpan ke git". Push tetap lewat alur rule 00-commit-ke-repo-server.
---

# Git Auto Commit (eproc)

Mengotomasi **git commit** untuk **file di Staged Changes saja**. Gaya pesan mengikuti riwayat repo ini (Conventional Commits, tanpa icon), mis.:

```text
refactor(pre-procurement): plan/request N:M + plan-only
feat(master-jenis-kontrak): katalog jenis kontrak + picklist
feat(master): rename master-data-* ke master-* + KBLI/JD
```

## Hubungan dengan rule commit repo

- Rule `.claude/rules/fw/00-commit-ke-repo-server.md` (frozen) = alur **commit + push ke server** (`git add .`, cek remote, branch target default `development`, konfirmasi Y/E/N). Dipakai bila user minta **kirim/push/sync ke server**.
- Skill ini = alur **commit lokal staged-only**. Dipakai bila user minta "commit", "commit staged", "simpan ke git".
- Bila user minta commit **dan** push → jalankan skill ini untuk commit, lalu ikuti **LANGKAH 2 & 5 rule 00** untuk push. Jangan menyalin `git add .` dari rule 00 ke skill ini.
- Jika ragu maksud user (commit lokal vs kirim ke server) → tanya.

## Prasyarat

- Repo Git aktif; CLI `git` tersedia.
- User **sudah stage** file (`git add <path>` / tombol **+** di Source Control). File **unstaged** tidak ikut commit.

## Aturan utama: staged only

| Boleh | Dilarang |
|-------|----------|
| `git commit -m "…"` (semua yang staged ikut) | `git add -A` / `git add .` di dalam skill ini |
| `git diff --staged` untuk inspeksi | `git diff` (unstaged) untuk menentukan isi commit |
| Biarkan unstaged tetap di working tree | `git add` otomatis pada file yang belum di-stage user |

Tidak ada staged changes → **STOP**, minta user stage dulu. **Jangan** fallback ke commit semua perubahan.

## Protokol keamanan

- **Hanya commit bila user meminta.** Tampilkan draft pesan dan tunggu konfirmasi eksplisit (selaras rule 00: tidak ada commit tanpa persetujuan), kecuali user sudah memberi pesan/menyuruh langsung commit.
- **Jangan** commit file rahasia/lokal: `.env`, `apps/api/.env`, `*.env.*` (kecuali `*.example`), `FW_JWT_SECRET` / `FW_ENCRYPT_KEY` / kredensial, dump database produksi, `*.fossil`, `node_modules/`, `artifact/`. Ada di staged → **STOP** dan peringatkan.
- **Jangan** `git push` kecuali diminta eksplisit; push mengikuti rule 00 (fetch dulu, jangan `--force`, default branch `development`).
- **Jangan** `--no-verify`, `git reset --hard`, `git clean -f`, atau operasi destruktif tanpa permintaan eksplisit.
- **Jangan** `--amend`; selalu commit baru. Hook gagal → investigasi, perbaiki, commit ulang.
- **Jangan** menambah trailer `Co-authored-by` / `Co-Authored-By` apa pun (larangan rule 00; berlaku juga untuk trailer bawaan tool). Pesan = subject + body dari draft yang disetujui.
- Satu commit = satu tujuan. Staged campur topik tidak terkait → sarankan unstage + commit terpisah.
- Skrip SQL di `docs/database/script/` hanya **dicatat** di commit; mengeksekusinya tunduk pada rule 23 (konfirmasi user), bukan bagian skill ini.

## Alur kerja (wajib urut)

### 1. Cek staged

```bash
git status
git diff --staged --stat
```

Identifikasi `Changes to be committed` vs unstaged/untracked. Cek nama file sensitif (lihat protokol).

### 2. Inspeksi isi

```bash
git diff --staged
git log --oneline -5
```

Baca diff staged saja untuk menentukan type, scope, deskripsi; selaraskan gaya dengan log terbaru.

### 3. Draft pesan

Format:

```text
<type>(<scope>): <deskripsi singkat>

- <file/area>: apa yang berubah dan mengapa   (body opsional, satu bullet per file/area penting)
```

| Aturan | Detail |
|--------|--------|
| `type` | huruf kecil, tanpa icon/emoji |
| `scope` | `module_id` (kebab-case) atau area (tabel di bawah) |
| deskripsi | imperative Inggris (`add`, `fix`, `rename`, `remove`); istilah domain boleh tetap Indonesia (`jenis kontrak`, `paket`); tanpa titik akhir; ≤ ~72 karakter |
| hindari | `update`, `fix bug`, `misc changes`, `wip` |

#### Type

| Type | Kapan |
|------|-------|
| `feat` | fitur/modul/action baru |
| `fix` | perbaikan bug |
| `refactor` | rapikan/ubah struktur, perilaku sama |
| `db` | skrip DDL/seed/registrasi RBAC di `docs/database/script/` (tanpa kode modul) |
| `docs` | dokumentasi (`docs/`, `SPEC.md`, `CHANGELOG.md`, README) |
| `style` | UI/CSS tanpa ubah logic |
| `test` | tes |
| `perf` | performa |
| `security` | keamanan (auth, RBAC, sanitasi) |
| `chore` | config, dependency, tooling, `.claude/` |

Modul baru lengkap (kode + SQL + SPEC) = satu `feat(<module_id>)`; SQL yang ikut di dalamnya tidak perlu commit `db` terpisah.

#### Scope

| Path staged | Scope |
|-------------|-------|
| `apps/mod/{module_id}/…` | `{module_id}` (mis. `master-alur-sistem`) |
| `apps/mod/_shared/…` | `shared` |
| `apps/api/src/…` | `api` (atau subarea: `auth`, `dispatcher`) |
| `apps/web/…` | `web` (atau `ui`) |
| `docs/database/script/NNN_*…{module_id}…` | `{module_id}` bila jelas, jika tidak `db` |
| `docs/modules/{module_id}/…` | `{module_id}` |
| `docs/plans/…`, `docs/*.md` | `docs` |
| `.claude/…`, `AGENTS.md` | `claude` |
| root config (`package.json`, `eslint`, dll.) | `deps` / `config` |

Beberapa modul tidak terkait dalam satu stage → sarankan split. Boleh satu scope gabungan bila memang satu perubahan (mis. `master` untuk rename massal `master-*`).

### 4. Konfirmasi

Tampilkan draft, lalu minta persetujuan: **[Y]** commit · **[E]** edit pesan · **[N]** batal. Lewati hanya bila user sudah memberi pesan final atau menyuruh commit langsung.

### 5. Validasi sebelum commit

- [ ] Ada staged changes.
- [ ] Tidak ada file sensitif/artefak build di staged.
- [ ] `type(scope): deskripsi` sesuai tabel, tanpa emoji, tanpa titik akhir.
- [ ] Diff staged satu tujuan.
- [ ] Tidak ada trailer `Co-authored-by`.

### 6. Commit

```bash
git commit -m "$(cat <<'EOF'
feat(master-alur-sistem): add master alur sistem module

- master-alur-sistem.ts: CRUD alur, langkah, urutan, salin, default jenis dokumen
- 117/118 SQL: tabel md_alur* + registrasi modul + RBAC
- docs/modules/master-alur-sistem: SPEC + CHANGELOG
EOF
)"
```

HEREDOC agar karakter khusus tidak ter-escape. Hook gagal → perbaiki, commit **baru**.

### 7. Verifikasi

```bash
git status
git log --oneline -3
```

Laporkan hash + subject, dan file yang **masih** unstaged/untracked (sengaja tidak ikut). Tawarkan push hanya sebagai pertanyaan (alur rule 00); jangan push otomatis.

## Decision tree type

```
Diff staged?
├─ Modul/fitur/action baru ───────────────► feat
├─ Bug / regresi ─────────────────────────► fix
├─ Hanya skrip SQL DDL/seed/RBAC ─────────► db
├─ Hanya dokumen ─────────────────────────► docs
├─ Hanya CSS/tampilan ────────────────────► style
├─ Hanya tes ─────────────────────────────► test
├─ Auth/RBAC/sanitasi ────────────────────► security
├─ Rapikan struktur, perilaku sama ───────► refactor
├─ Config/dependency/.claude ─────────────► chore
└─ Campur tak terkait ────────────────────► unstage + split
```

## Troubleshooting

| Masalah | Tindakan |
|---------|----------|
| Tidak ada staged | STOP; minta user `git add <path>` |
| File baru `Untracked` | minta user `git add` bila memang ingin ikut |
| File di bawah `.claude/` tidak terlihat | `.gitignore` memuat `.*` — perlu `git add -f` (tanya user) |
| `not a git repository` | pastikan di root repo |
| Hook gagal | investigasi, perbaiki, commit baru; jangan `--no-verify` |
| Mau push | ikuti rule `00-commit-ke-repo-server.md` (LANGKAH 2, 4, 5) |

## Checklist singkat agent

```
- [ ] git status → ada Changes to be committed
- [ ] git diff --staged + git log --oneline -5
- [ ] Cek file sensitif / artefak
- [ ] Draft type(scope): deskripsi (dari diff staged saja), tanpa emoji
- [ ] Konfirmasi user [Y/E/N]
- [ ] git commit via HEREDOC, tanpa Co-authored-by
- [ ] git log --oneline -3 → laporkan hash + sisa unstaged
```
