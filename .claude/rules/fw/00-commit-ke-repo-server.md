<!-- Commit/push perubahan kode ke server repositori dengan perintah tertentu yang bermakna "commit perubahan kode ke server repositori". -->


## TRIGGER COMMIT

Jalankan alur commit HANYA jika user mengetik perintah yang
secara makna berarti "mengirim/menyimpan perubahan kode ke
remote repository/server", contohnya:

  - "commit-ke-server"
  - "push sekarang"
  - "kirim ke git / github"
  - "simpan ke server / repo"
  - "upload kode"
  - "sync ke github"
  - "udah, kirim aja"
  - atau kalimat lain yang bermakna serupa

Jika ragu apakah perintah bermaksud commit/push, tanyakan:
  "Apakah kamu ingin melakukan commit dan push ke server?
   [Y] Ya  [N] Tidak"

Jangan jalankan alur ini untuk perintah coding biasa seperti
"fix bug", "buat fitur", "refactor", dsb.

---

## ALUR COMMIT

### LANGKAH 1 — CEK STATUS LOKAL

Jalankan: `git status`

Tampilkan ringkasan file yang berubah dalam format rapi:

  ┌─────────────────────────────────────────────────────────┐
  │ 📋 PERUBAHAN LOKAL                                      │
  ├─────────────────────────────────────────────────────────┤
  │ 📝 Modified : [nama file] — [deskripsi singkat]         │
  │ ➕ Added    : [nama file] — [deskripsi singkat]         │
  │ 🗑️ Deleted  : [nama file] — [deskripsi singkat]         │
  └─────────────────────────────────────────────────────────┘

Jika tidak ada perubahan:
  Tampilkan "✅ Tidak ada perubahan yang perlu di-commit."
  Lalu BERHENTI, jangan lanjut ke langkah berikutnya.

### LANGKAH 2 — CEK REMOTE (HINDARI KONFLIK)

**Wajib** sebelum commit: pastikan posisi lokal vs remote agar push
tidak ditolak (rejected / non-fast-forward).

1. Jalankan: `git fetch origin` (ambil info terbaru, TANPA merge).
2. Catat **branch aktif**: `git branch --show-current`.
3. Bandingkan dengan remote branch yang sama (jika ada upstream):
   `git rev-list --left-right --count HEAD...origin/[branch aktif]`
   (angka kiri = commit lokal belum di-push; angka kanan = commit
   remote yang belum ada di lokal).

Tampilkan hasil dalam format rapi:

  ┌─────────────────────────────────────────────────────────┐
  │ 🔄 STATUS SINKRONISASI REMOTE                           │
  ├─────────────────────────────────────────────────────────┤
  │ Branch aktif   : [branch aktif]                         │
  │ Lokal ahead    : [N] commit belum di-push               │
  │ Remote ahead   : [M] commit baru di server              │
  │ Status         : ✅ Sinkron / ⚠️ Remote lebih baru      │
  └─────────────────────────────────────────────────────────┘

**Penanganan menurut hasil:**

- **Remote ahead = 0** → aman, lanjut LANGKAH 3.
- **Remote ahead > 0 (ada commit baru di server)** → BERHENTI dulu,
  tampilkan daftar singkat commit remote tersebut
  (`git log HEAD..origin/[branch] --oneline -10`) lalu tanyakan:

    "⚠️ Ada [M] commit baru di server yang belum ada di lokal.
     Jika langsung push, kemungkinan akan DITOLAK / konflik.
     Pilih:
     [S1] Sinkron dulu: `git pull --rebase origin [branch]`
          (commit lokal ditata ulang di atas commit server — disarankan)
     [S2] Sinkron dengan merge: `git pull origin [branch]`
          (membuat merge commit)
     [S3] Lanjut tanpa sinkron (push bisa ditolak — tidak disarankan)
     [S4] Batalkan"

  - Jalankan pilihan user. Jika `pull --rebase` / `pull` menghasilkan
    **KONFLIK**: tampilkan daftar file konflik dengan jelas, JANGAN
    menyelesaikan konflik otomatis tanpa persetujuan — minta user
    memutuskan (selesaikan manual, atau minta agent bantu per file).
  - Setelah sinkron sukses, lanjut LANGKAH 3.

  Catatan: jika ada perubahan lokal yang belum di-commit dan user memilih
  S1/S2, amankan dulu dengan `git stash` → pull → `git stash pop`
  (laporkan bila stash pop konflik).

- **Branch belum punya upstream / remote** → catat sebagai branch baru,
  lanjut LANGKAH 3 (push nanti pakai `-u origin [branch]`).

### LANGKAH 3 — ANALISIS PERUBAHAN

Jalankan: `git diff`

Analisis semua perubahan secara mendalam, lalu tampilkan
draft commit message dalam format berikut:

  ┌─────────────────────────────────────────────────────────┐
  │ ✏️ DRAFT COMMIT MESSAGE                                 │
  ├─────────────────────────────────────────────────────────┤
  │ type(scope): judul singkat perubahan                    │
  │                                                         │
  │ - [file 1]: apa yang berubah dan mengapa                │
  │ - [file 2]: apa yang berubah dan mengapa                │
  │ - [file 3]: apa yang berubah dan mengapa                │
  └─────────────────────────────────────────────────────────┘

  Format type yang digunakan:
  - feat     : fitur baru
  - fix      : perbaikan bug
  - refactor : perubahan struktur kode
  - docs     : perubahan dokumentasi
  - style    : perubahan formatting/style
  - chore    : perubahan konfigurasi/build

### LANGKAH 4 — BRANCH TARGET & KONFIRMASI

Gunakan **branch aktif** dari LANGKAH 2 (tidak perlu cek ulang).

Tampilkan ringkasan lalu BERHENTI, tunggu jawaban user:

  ┌─────────────────────────────────────────────────────────┐
  │ 🎯 BRANCH TARGET (push ke remote)                       │
  ├─────────────────────────────────────────────────────────┤
  │ Default        : development                            │
  │ Branch aktif   : [branch aktif]                         │
  │ Status remote  : [hasil LANGKAH 2, mis. ✅ Sinkron]     │
  └─────────────────────────────────────────────────────────┘

  Ketik nama branch jika bukan default (mis. main, feature/xyz),
  atau kosongkan / ketik "development" untuk memakai default.

  "Apakah commit message di atas sudah sesuai?
   Branch push: [development atau nama yang user ketik — default development bila tidak disebut]
   [Y] Lanjut commit + push
   [E] Edit commit message dulu
   [B] Ubah branch target saja (tunggu input branch baru, lalu ulangi pertanyaan ini)
   [N] Batalkan"

**Penentuan branch target (`TARGET_BRANCH`):**
- User **tidak** menyebut branch di jawaban konfirmasi → **`development`**
- User menyebut branch eksplisit (di jawaban Y/E atau baris terpisah sebelum Y) → pakai nama itu (tanpa `origin/`)

Jika `TARGET_BRANCH` ≠ branch aktif, ulangi pemeriksaan LANGKAH 2
terhadap `origin/TARGET_BRANCH` sebelum eksekusi (pastikan tidak akan
konflik di branch tujuan).

### LANGKAH 5 — EKSEKUSI

Jika user menjawab Y (dengan `TARGET_BRANCH` sudah ditetapkan di Langkah 4):

1. **Commit** (selalu di branch aktif saat ini, kecuali user sudah checkout manual di luar alur):
   - Jalankan: `git add .`
   - Commit **hanya** teks message yang user setujui — lihat bagian *Commit message tanpa Co-authored-by* di bawah.

2. **Push** menurut relasi branch aktif vs `TARGET_BRANCH`:

   **A) Branch aktif = `TARGET_BRANCH`**
   - `git push origin TARGET_BRANCH` (branch baru: tambahkan `-u`)
   - Tampilkan: "✅ Berhasil push ke branch TARGET_BRANCH"

   **B) Branch aktif ≠ `TARGET_BRANCH`**
   - JANGAN otomatis merge/rebase ke `main` atau branch lain.
   - Tampilkan peringatan dan minta konfirmasi **kedua** (setelah commit lokal sudah ada):

     "Commit ada di branch [branch aktif], target push: TARGET_BRANCH.
      Pilih:
      [P1] Push commit ini ke origin/TARGET_BRANCH dari branch aktif
           (`git push origin HEAD:TARGET_BRANCH`) — menimpa remote hanya jika fast-forward; jelaskan risiko jika ditolak
      [P2] Checkout TARGET_BRANCH dulu (fetch/pull bila perlu), cherry-pick commit terakhir, lalu push
           — hanya jika user mengiyakan; butuh commit sudah dibuat di branch aktif
      [P3] Batalkan push (commit lokal tetap ada di [branch aktif])"

   - Jalankan opsi yang user pilih dengan [Y] eksplisit pada konfirmasi kedua.
   - Setelah sukses: "✅ Berhasil push ke branch TARGET_BRANCH (dari [branch aktif])"

3. **Jika push DITOLAK (rejected / non-fast-forward)** — remote berubah
   setelah LANGKAH 2:
   - JANGAN `git push --force`.
   - Ulangi prosedur sinkronisasi LANGKAH 2 (fetch → tawarkan
     `pull --rebase` / merge), lalu tawarkan push ulang.

Jika user menjawab E:
  - Minta user mengetik revisi commit message
  - Tampilkan ulang draft yang sudah direvisi
  - Kembali ke Langkah 4

Jika user menjawab N:
  - Tampilkan: "❌ Commit dibatalkan. Tidak ada yang dikirim."
  - Hentikan semua aksi, jangan jalankan git apapun

---

## Commit message tanpa Co-authored-by

Saat `git commit`, **dilarang** menambahkan trailer atau baris tambahan apa pun di luar draft yang user setujui, khususnya:

- **Jangan** tambahkan `Co-authored-by: Cursor <cursoragent@cursor.com>`
- **Jangan** tambahkan `Co-authored-by:` lain (Cursor, agent, AI, dll.)

Commit message = **hanya** subject + body (jika ada) dari draft Langkah 3/4 — tidak ada footer Co-authored-by.

Gunakan HEREDOC agar isi commit persis sama dengan yang disetujui:

```bash
git commit -m "$(cat <<'EOF'
type(scope): judul singkat

- bullet sesuai draft
EOF
)"
```

Jangan memakai `-m` berulang untuk menyisipkan Co-authored-by. Jangan memakai `--trailer`, `git interpret-trailers`, atau mengedit message setelah commit untuk menambah Co-authored-by.

Setelah commit, bila perlu verifikasi: `git log -1 --format=%B` — jika masih ada baris Co-authored-by, **amend tidak otomatis**; laporkan ke user (kemungkinan hook/IDE di luar agent).

---

## ATURAN PENTING

1. JANGAN pernah menjalankan git commit atau git push
   tanpa konfirmasi eksplisit [Y] dari user

2. JANGAN jalankan alur ini secara otomatis setiap ada
   perubahan kode

3. SELALU tampilkan preview lengkap sebelum eksekusi

4. **WAJIB** cek remote dulu (LANGKAH 2: `git fetch` + bandingkan
   ahead/behind) sebelum commit/push — jangan push "buta" tanpa tahu
   posisi server. `git fetch` aman dijalankan tanpa konfirmasi
   (read-only); `git pull` / rebase / merge butuh pilihan user (S1/S2).

5. **JANGAN** menambahkan `Co-authored-by: Cursor <cursoragent@cursor.com>`
   (atau Co-authored-by lain) pada commit message — lihat bagian
   *Commit message tanpa Co-authored-by* di atas.

6. Jika terjadi error saat push (misal konflik/rejected),
   tampilkan pesan error dengan jelas, ulangi sinkronisasi
   LANGKAH 2, dan JANGAN menyelesaikan konflik otomatis tanpa
   persetujuan user

7. **Branch target** default **`development`** bila user tidak menyebut nama lain;
   selalu tampilkan **branch aktif** vs **TARGET_BRANCH** sebelum push.
   Jangan `git push --force` ke `main`/`master` kecuali user meminta secara eksplisit.
