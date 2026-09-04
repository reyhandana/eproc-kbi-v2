# Authentication & Session Security Checklist

> **Proyek ini:** Node.js + Fastify + Vue 3 — utamakan pola **JWT HS256** (`apps/api/src/auth/jwt.ts`), sesi **`fw_sessions`**, denylist **`fw_jwt_revoked_jti`**. Cuplikan di bawah generik tapi sudah diselaraskan ke stack itu.

## Session / JWT (Node + Fastify)

Auth aplikasi memakai **Bearer JWT**, bukan PHP `$_SESSION`. Klaim penting: `sub` = `fw_users.user_id`, `sid` = `fw_sessions.session_id`, `jti` untuk revoke.

```ts
// ✅ Ringkas — lihat implementasi penuh di apps/api/src/auth/jwt.ts
import { createHmac, timingSafeEqual } from 'node:crypto';

// Secret dari env (FW_JWT_SECRET ≥ 32 karakter) — jangan hardcode
const secret = process.env.FW_JWT_SECRET!;

// Saat logout: masukkan jti ke fw_jwt_revoked_jti sampai expires_at
// await revokeJwtByJti(knex, payload.jti, expiresAt);

// Header X-Session-Id kosong ATAU sama dengan klaim sid
```

Check for:
- [ ] JWT tanpa `exp` / secret lemah (`FW_JWT_SECRET` pendek atau di-commit)
- [ ] Logout tanpa revoke `jti` (token masih valid sampai kedaluwarsa)
- [ ] `X-Session-Id` tidak divalidasi terhadap klaim `sid`
- [ ] Refresh token tidak di-hash / tidak di-revoke per sesi (`fw_jwt_refresh_tokens`)

### Logout
```ts
// ✅ Pola FW: revoke jti + tutup fw_sessions + revoke refresh token sesi
await revokeJwtByJti(knex, jti, expiresAt);
await revokeRefreshTokensForSession(knex, userId, sessionId);
// Update fw_sessions.time_logout / status sesi sesuai handler auth
```

---

## JWT (checklist)

```ts
// ❌ VULNERABLE
// - alg: "none" diterima
// - secret lemah / sama di semua environment
// - tanpa exp; tanpa cek denylist jti

// ✅ SECURE — verifikasi eksplisit algoritma HS256 + cek revoke
const payload = await verifyAccessToken(env, knex, token);
// verifyAccessToken menolak jti yang ada di fw_jwt_revoked_jti
```

Check for:
- [ ] `alg` tidak divalidasi (algorithm confusion)
- [ ] Weak JWT secret (< 256 bits / < 32 karakter)
- [ ] No `exp` claim
- [ ] Token sensitif hanya di `localStorage` tanpa mitigasi XSS (pertimbangkan cookie HttpOnly bila desain mengizinkan)
- [ ] No token revocation on logout

---

## Authorization (Access Control)

```ts
// ✅ RBAC per action di handler modul — wajib
await ctx.authorize(ctx.moduleId, `${option}_${action}`);
// Implementasi: apps/api/src/services/rbac.ts + middleware fwRbac
```

Check for:
- [ ] Authorization check missing on any `POST /api/m/...` action
- [ ] Client-side-only role checks (Vue router/`can()` tanpa verifikasi backend)
- [ ] IDOR — resource diakses tanpa scope ke `user_id` / hak grup
- [ ] Privilege escalation via mass assignment pada body `data`

### IDOR Example
```ts
// ❌ VULNERABLE — user bisa lihat order orang lain
const order = await knex('ex_orders').where({ id: data.order_id }).first();

// ✅ SECURE — batasi ke pemilik / hak yang sah
const order = await knex('ex_orders')
  .where({ id: data.order_id, created_by: ctx.userId })
  .first();
if (!order) {
  throw errValidate('Data tidak ditemukan.');
}
```

---

## Rate Limiting & Brute Force Protection

```ts
// ✅ @fastify/rate-limit pada scope /api — apps/api/src/plugins/registerSecurityPlugins.ts
await scope.register(rateLimit, {
  global: true,
  max: env.rateLimit.apiMax,
  timeWindow: env.rateLimit.apiWindowMs,
  hook: 'preHandler',
});
// Login biasanya punya limit lebih ketat lewat config.rateLimit di route
```

Check for:
- [ ] No rate limiting on `/login`, forgot-password, `/api/auth`
- [ ] No account lockout / backoff after repeated failures
- [ ] Timing attacks (non-constant-time comparison)

```ts
// ✅ Constant-time comparison
import { timingSafeEqual } from 'node:crypto';
if (a.length !== b.length || !timingSafeEqual(a, b)) {
  // reject
}
```

---

## Password Reset Flow

Check for:
- [ ] Reset token leaked in logs/URL without expiry
- [ ] Reset token predictable
- [ ] Old token not invalidated after use

```ts
// ✅ Token acak + simpan hash saja
import { randomBytes, createHash } from 'node:crypto';
const token = randomBytes(32).toString('hex');
const tokenHash = createHash('sha256').update(token).digest('hex');
const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
// Simpan tokenHash + expiresAt; kirim raw token hanya lewat saluran aman (email)
```

---

## Multi-Factor Authentication (Recommendation)

For sensitive applications:
- [ ] TOTP for admin accounts
- [ ] MFA bypass paths (backup codes) properly rate-limited
- [ ] Prefer mature Node libraries (e.g. `otplib`) over ad-hoc TOTP
