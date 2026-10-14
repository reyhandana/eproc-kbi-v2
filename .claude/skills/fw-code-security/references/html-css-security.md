# HTML & CSS Security Checklist

> **Proyek ini:** Node.js + Fastify + Vue 3 — header keamanan diset lewat **`@fastify/helmet`** (`apps/api/src/plugins/registerSecurityPlugins.ts`). Template UI di Vue; hindari interpolasi mentah / `v-html` dari data pengguna.

## HTTP Security Headers

```ts
// ✅ Fastify + @fastify/helmet (ringkas)
import helmet from '@fastify/helmet';

await app.register(helmet, {
  global: true,
  contentSecurityPolicy: csp.enabled ? { directives: csp.directives } : false,
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: env.securityHeaders.hsts
    ? { maxAge: 31_536_000, includeSubDomains: true }
    : false,
});
```

Check for:
- [ ] Missing `Content-Security-Policy` — highest risk, enables XSS
- [ ] Missing `X-Frame-Options` / frame-ancestors — clickjacking risk
- [ ] Missing `X-Content-Type-Options` — MIME sniffing attacks
- [ ] HTTPS not enforced (no HSTS, no redirect from HTTP)

---

## Form Security (Vue)

```html
<!-- ❌ Sensitive fields with autocomplete on -->
<input type="password" name="password" autocomplete="on" />

<!-- ✅ SECURE -->
<input type="password" v-model="password" autocomplete="current-password" />
<input type="text" v-model="cardNumber" autocomplete="off" />
```

Auth state-changing flows di proyek ini memakai **JWT + anti-replay `_t`** pada dispatcher (bukan CSRF token form klasik). Tetap:
- kirim data sensitif hanya lewat HTTPS
- jangan submit ke domain eksternal yang tidak dipercaya

Check for:
- [ ] `autocomplete="on"` or missing `autocomplete` on password/payment fields
- [ ] Forms submitting sensitive data over HTTP (not HTTPS)
- [ ] `action` / `fetch` ke domain eksternal tanpa alasan jelas

---

## Inline JavaScript / Vue XSS Surface

```html
<!-- ❌ VULNERABLE — data pengguna di event handler / v-html mentah -->
<button :onclick="`doSomething('${userName}')`">Click</button>
<div v-html="userBio"></div>

<!-- ✅ SECURE — binding teks / atribut Vue (auto-escape) -->
<button type="button" @click="doSomething(userName)">Click</button>
<div>{{ userBio }}</div>
<!-- Jika HTML diperlukan: sanitize dulu (allowlist), jangan string mentah dari API -->
```

Check for:
- [ ] `v-html` / `innerHTML` dengan konten pengguna tanpa sanitize
- [ ] URL `javascript:` dari input pengguna di `href` / `src`
- [ ] Event handler string yang menyisipkan data server mentah

---

## Meta Tags & Information Disclosure

```html
<!-- ❌ Leaks framework/CMS version -->
<meta name="generator" content="WordPress 5.9.2" />

<!-- ✅ Remove generator meta tags in production -->

<!-- ❌ Reveals tech stack in comments -->
<!-- TODO: Fix this bug in Vue component UserList.vue line 47 -->

<!-- ✅ Remove internal HTML comments from production build -->
```

Check for:
- [ ] HTML comments containing internal paths, usernames, TODO notes with sensitive info
- [ ] `<meta name="generator">` revealing CMS/framework version
- [ ] Absolute server paths in error messages rendered as HTML

---

## CSS Injection

```html
<!-- ❌ VULNERABLE — user-controlled style -->
<div :style="{ background: userColor }"></div>
<!-- Attacker may inject url(...) / expression-like payloads depending on browser -->

<!-- ✅ SECURE — allowlist -->
<script setup>
const SAFE = new Set(['red', 'blue', 'green', '#ff0000']);
const color = SAFE.has(userColor) ? userColor : '#000000';
</script>
<div :style="{ background: color }"></div>
```

Check for:
- [ ] User-controlled `style` attribute values
- [ ] User-controlled CSS custom properties rendered without allowlist
- [ ] External stylesheet URLs from user input

---

## Subresource Integrity (SRI)

```html
<!-- ❌ No integrity check — if CDN is compromised, attacker can inject JS -->
<script src="https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.prod.js"></script>

<!-- ✅ SECURE with SRI hash (bila memuat skrip CDN di HTML statis) -->
<script
  src="https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.prod.js"
  integrity="sha384-XXXX..."
  crossorigin="anonymous"
></script>
```

Di app Vite production, prefer bundle lokal daripada CDN runtime. Check for:
- [ ] CDN scripts/styles without `integrity` when loaded from HTML
- [ ] Generate SRI hashes at: https://www.srihash.org/

---

## iFrame Security

```html
<!-- ❌ No sandbox — embedded iframe has full privileges -->
<iframe src="https://external.com/widget"></iframe>

<!-- ✅ SECURE — sandbox and restrict permissions -->
<iframe
  src="https://external.com/widget"
  sandbox="allow-scripts allow-same-origin"
  loading="lazy"
  referrerpolicy="no-referrer"
></iframe>
```
