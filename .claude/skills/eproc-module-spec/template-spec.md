# SPEC: {module_id}

| Field | Nilai |
|-------|-------|
| Status | Draft / Implementasi / Stabil |
| Plan | `docs/plans/{NN}-{nama}.md` |
| Requirement | FSD-x.x, PRD §x |

## Tujuan Modul

(1–2 paragraf: mengapa modul ini ada, masalah bisnis yang diselesaikan.)

## Flow

1. ...
2. ...

### Status / state

`draft → ... → selesai | ditolak`

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| | |

## Requirement yang Dicakup

- FSD-x.x — ...
- PRD §x — ...

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| | |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| | | |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `{module_id}` lain | baca / tulis tabel bersama | Knex dari handler modul ini — **bukan** panggil handler mereka |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada, atau sebut action read-only |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul | `developer`, … | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| | `fw-notifikasi` / email | |

## Dependensi Helper `_shared`

- …

## Bukan Tanggung Jawab Modul Ini

- …
