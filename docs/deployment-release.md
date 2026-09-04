# Deployment & release — FW-Integra

Dokumen operasional deploy (dirujuk CI Gitea, `script/build.sh`, `AGENTS.md`). Untuk keamanan HTTP/API lihat juga `docs/security-ci-workflows.md` dan `docs/security-review-2026-07-05.html`.

## Build artefak

```bash
script/build.sh
# Output: dist/server, dist/public, dist/mod, …
```

Jalankan API produksi: `cd dist/server && NODE_ENV=production node index.js` (atau PM2 — lihat workflow `.gitea/workflows/deploy-prod.yml`).

## Health check

- **`GET /health`** — HTTP **200** bila DB up, **503** bila DB down.
- Produksi: set `FW_HEALTH_PUBLIC=false` dan batasi lewat `FW_HEALTH_TOKEN` / `FW_HEALTH_ALLOW_IPS` (`apps/api/.env.production.example`).
- Bila `FW_REALTIME_ENABLED=true`, respons health (setelah akses diizinkan) menyertakan **`realtime_connections`** — jumlah koneksi SSE/WS aktif di proses API tersebut.

Contoh (development, health publik):

```bash
curl -s http://127.0.0.1:3050/health | jq '.result'
# { "status": "ready", "db": "up", "version": "...", "realtime": true, "realtime_connections": 2 }
```

## Checklist kesiapan realtime ~10.000 koneksi (single instance)

Asumsi: **satu proses Node** per server (vertical scaling), tanpa Redis/multi-instance. Modul notifikasi, inbox message, dan chat memakai hub SSE/WS yang sama (`FW_REALTIME_*`).

### Infrastruktur OS

- [ ] **`ulimit -n`** cukup besar (disarankan **65536** atau lebih). Setiap koneksi SSE/WS ≈ satu file descriptor, ditambah pool DB dan log.
- [ ] RAM server: alokasikan headroom untuk ~10.000 socket idle + heap Node (perkiraan kasar: beberapa ratus MB–1 GB untuk koneksi saja, sesuaikan dengan load API lain).
- [ ] Reverse proxy (Nginx/Caddy): nonaktifkan buffering untuk SSE (`proxy_buffering off`, `X-Accel-Buffering: no` sudah di-set API).

### PostgreSQL & pool koneksi

- [ ] Naikkan **`DB_POOL_MAX`** di `apps/api/.env` (contoh **30–50** untuk beban tinggi; default contoh repo masih 10).
- [ ] Pastikan **`max_connections`** Postgres ≥ `(DB_POOL_MAX × jumlah proses API)` + margin admin/backup/replikasi.
- [ ] Monitor antrean pool (log error acquire timeout / `DB_POOL_ACQUIRE_TIMEOUT_MS`).

### Env realtime & keamanan (sudah diimplementasi di codebase)

- [ ] `FW_REALTIME_ENABLED=true`, `FW_REALTIME_SSE_ENABLED` / `FW_REALTIME_WS_ENABLED` sesuai kebutuhan klien.
- [ ] `FW_REALTIME_MAX_CONNECTIONS_PER_USER` (default 5) — cegah satu user membuka terlalu banyak tab/device.
- [ ] `FW_RATE_LIMIT_REALTIME_MAX` / `FW_RATE_LIMIT_REALTIME_WINDOW_MS` — handshake `/rt/sse` dan `/rt/ws` **tidak** bypass rate limit; longgarkan bila banyak user di belakang NAT/CGNAT (429 palsu).
- [ ] `FW_JWT_REVOKED_PRUNE_INTERVAL_MS` (default 300000) — housekeeping denylist JWT tidak tiap request auth.
- [ ] Ticket SSE/WS tidak muncul plaintext di log akses (redaksi `ticket` di Pino).

### Monitoring

- [ ] Pantau **`realtime_connections`** lewat `/health` (dengan token/IP yang diizinkan).
- [ ] Alert bila mendekati target (mis. > 8000 pada kapasitas 10.000) atau lonjakan error 401/429 di `/rt/*`.

### Load test sebelum go-live

- [ ] Simulasikan N klien (mis. k6, Artillery, atau skrip Node) yang:
  1. Login / dapat JWT
  2. `POST /api/rt/ticket`
  3. `GET /api/rt/sse?ticket=...` (atau WebSocket `/api/rt/ws`)
  4. Terima heartbeat (`: ping` / event kosong) dan event domain (`notifikasi`, `inbox`, `chat`)
- [ ] Ukur: latensi `POST /api/rt/ticket`, error rate, CPU/RAM, `realtime_connections`, waktu respons API biasa (pastikan pool DB tidak habis).

### Batasan arsitektur (single instance)

- Hub pub/sub dan ticket store **in-memory per proses** — tidak cocok untuk **beberapa instance** API di belakang load balancer tanpa Redis (ticket diterbitkan di instance A tidak valid di B; event tidak cross-process).
- Untuk HA horizontal scale, rencanakan backend bersama (mis. Redis pub/sub + ticket store) sebagai fase berikutnya.

## Variabel env terkait (ringkas)

| Variabel | Peran |
|----------|--------|
| `FW_REALTIME_ENABLED` | Master switch realtime |
| `FW_REALTIME_MAX_CONNECTIONS_PER_USER` | Batas koneksi simultan per user |
| `FW_REALTIME_TICKET_TTL_SEC` | TTL ticket handshake |
| `FW_RATE_LIMIT_REALTIME_MAX` | Rate limit dedicated `/rt/sse`, `/rt/ws` |
| `DB_POOL_MAX` | Pool Knex — kritikal di skala tinggi |
| `FW_JWT_REVOKED_PRUNE_INTERVAL_MS` | Interval prune denylist JWT |
| `FW_HEALTH_TOKEN` / `FW_HEALTH_ALLOW_IPS` | Akses terbatas `/health` + metrik realtime |
