# Report Template

## Markdown Template

Use this structure for `.md` output. **Default stack (FW-Integra):**
- **Node.js Stack:** Node.js · Fastify · TypeScript · Vue 3 · Vite · Pinia · Knex · PostgreSQL · JWT  

```markdown
# Security Code Review Report
**Project/Module:** [name]  
**Reviewed by:** Claude (AI-assisted review)  
**Date:** [date]  
**Stack:** Node.js · Fastify · TypeScript · Vue 3 · Vite · Pinia · Knex · PostgreSQL · JWT  

---

## Executive Summary

[2–3 paragraphs, non-technical. What was reviewed, overall risk posture, top priorities.
Write in Bahasa Indonesia if the user communicates in Indonesian.]

---

## Findings Overview

| Severity | Count |
|---|---|
| 🔴 Critical | N |
| 🟠 High | N |
| 🟡 Medium | N |
| 🔵 Low | N |
| ⚪ Info | N |
| **Total** | **N** |

---

## Detailed Findings

### [F-001] — [Short Title] · 🔴 Critical

**Category:** OWASP A03:2021 – Injection  
**Location:** `apps/mod/…/….ts` (or `apps/api/src/…`), function `listUsers()`, line ~42  
**OWASP Reference:** A03:2021

**Vulnerability:**  
[Clear description of what the bug is]

**Risk:**  
[Why it is dangerous — impact + exploitability. What could an attacker do?]

**Vulnerable Code (Node.js / Knex example):**
\```typescript
// The problematic code snippet
const rows = await knex.raw(`SELECT * FROM users WHERE id = ${id}`);
\```

**Fix:**  
[Step-by-step remediation]

**Secure Code (Node.js / Knex example):**
\```typescript
// Parameterized query
const rows = await knex('users').where({ id }).select('*');
\```

---
[Repeat for each finding, incrementing F-002, F-003 ...]

---

## Remediation Checklist

Ordered by priority — check off as you fix:

- [ ] 🔴 [F-001] SQL/NoSQL Injection — gunakan prepared statements atau parameterized queries
- [ ] 🔴 [F-002] Command/Template Injection — escape output dan validasi input
- [ ] 🟠 [F-003] CSRF Protection — tambah CSRF token pada POST/PUT/DELETE
- [ ] 🟠 [F-004] Weak Password Hashing — ganti MD5/SHA1 dengan bcrypt/argon2
- [ ] 🟡 [F-005] Session Security — set HttpOnly + Secure flags pada cookies
- [ ] 🟡 [F-006] Input Validation — implementasikan schema validator
- [ ] 🔵 [F-007] Sensitive Data Exposure — remove comments dengan internal info
- [ ] ⚪ Add Security Headers — CSP, X-Frame-Options, X-Content-Type-Options

---

## General Recommendations

1. **Dependency Scanning** — Run `npm audit` atau `snyk test` secara berkala
2. **Error Handling** — Hide stack traces dalam API responses di production (`LOG_LEVEL`, Pino)
3. **Database Security** — Use least-privilege database user; RBAC aplikasi (`fw_*`); RLS PostgreSQL hanya opsional jika multi-tenant di level DB
4. **HTTPS & Headers** — Enforce HTTPS, add HSTS, implement CSP, security headers (`@fastify/helmet`)
5. **Input Validation** — Validate ALL user input dengan schema validators (JSON Schema Fastify / zod)
6. **Password Security** — Use bcrypt/argon2; JWT dengan expiry + denylist `fw_jwt_revoked_jti` (+ refresh bila dipakai)
7. **CORS & CSRF** — Restrict origins; antarkan Bearer JWT dengan benar; SameSite bila cookie dipakai
8. **Monitoring** — Log security events tanpa sensitive data; setup alerts
9. **Code Review** — Integrate SAST tools (ESLint + security plugins, `npm run lint`)
10. **Testing** — Implement security-focused unit/integration tests (`npm run test`)
```

---

## HTML Template Styling Guide

When generating HTML output, use this self-contained single-file structure with inline CSS.

### Color Palette (Indonesian Government / Professional)

```css
:root {
  --color-bg: #f5f7fa;
  --color-surface: #ffffff;
  --color-border: #e2e8f0;
  --color-text: #1a202c;
  --color-text-muted: #718096;
  
  /* Severity colors */
  --color-critical: #c53030;
  --color-critical-bg: #fff5f5;
  --color-high: #c05621;
  --color-high-bg: #fffaf0;
  --color-medium: #b7791f;
  --color-medium-bg: #fffff0;
  --color-low: #2b6cb0;
  --color-low-bg: #ebf8ff;
  --color-info: #4a5568;
  --color-info-bg: #f7fafc;
  
  --color-primary: #2c5282;
  --color-accent: #3182ce;
}
```

### HTML Document Structure

```html
<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Security Code Review Report — [Project Name]</title>
<style>
/* === RESET & BASE === */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Segoe UI', system-ui, sans-serif; background: var(--color-bg); color: var(--color-text); line-height: 1.6; font-size: 15px; }

/* === LAYOUT === */
.container { max-width: 960px; margin: 40px auto; padding: 0 24px; }

/* === HEADER === */
.report-header { background: var(--color-primary); color: white; padding: 40px; border-radius: 12px; margin-bottom: 32px; }
.report-header h1 { font-size: 28px; font-weight: 700; margin-bottom: 8px; }
.report-header .meta { opacity: 0.85; font-size: 14px; }
.report-header .meta span { margin-right: 24px; }

/* === CARDS === */
.card { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: 10px; padding: 28px; margin-bottom: 24px; }
.card h2 { font-size: 18px; font-weight: 600; color: var(--color-primary); margin-bottom: 16px; padding-bottom: 10px; border-bottom: 2px solid var(--color-border); }

/* === SEVERITY BADGE === */
.badge { display: inline-block; padding: 3px 10px; border-radius: 20px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
.badge-critical { background: var(--color-critical-bg); color: var(--color-critical); border: 1px solid var(--color-critical); }
.badge-high     { background: var(--color-high-bg);     color: var(--color-high);     border: 1px solid var(--color-high); }
.badge-medium   { background: var(--color-medium-bg);   color: var(--color-medium);   border: 1px solid var(--color-medium); }
.badge-low      { background: var(--color-low-bg);      color: var(--color-low);       border: 1px solid var(--color-low); }
.badge-info     { background: var(--color-info-bg);     color: var(--color-info);      border: 1px solid var(--color-info); }

/* === FINDING === */
.finding { border-left: 4px solid; border-radius: 0 8px 8px 0; padding: 20px 24px; margin-bottom: 20px; }
.finding.critical { border-color: var(--color-critical); background: var(--color-critical-bg); }
.finding.high     { border-color: var(--color-high);     background: var(--color-high-bg); }
.finding.medium   { border-color: var(--color-medium);   background: var(--color-medium-bg); }
.finding.low      { border-color: var(--color-low);      background: var(--color-low-bg); }
.finding-title    { font-size: 16px; font-weight: 600; margin-bottom: 12px; }
.finding-meta     { font-size: 13px; color: var(--color-text-muted); margin-bottom: 16px; }
.finding-section  { margin-bottom: 14px; }
.finding-section h4 { font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; color: var(--color-text-muted); margin-bottom: 6px; }

/* === CODE BLOCK === */
pre { background: #1a202c; color: #e2e8f0; padding: 16px; border-radius: 8px; overflow-x: auto; font-size: 13px; font-family: 'Cascadia Code', 'Fira Code', monospace; margin: 8px 0; }
code { font-family: inherit; }

/* === TABLE === */
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid var(--color-border); font-size: 14px; }
th { background: var(--color-bg); font-weight: 600; color: var(--color-text-muted); font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
tr:last-child td { border-bottom: none; }

/* === CHECKLIST === */
.checklist { list-style: none; }
.checklist li { display: flex; align-items: flex-start; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--color-border); font-size: 14px; }
.checklist li:last-child { border-bottom: none; }
.checklist input[type="checkbox"] { margin-top: 3px; accent-color: var(--color-accent); width: 16px; height: 16px; flex-shrink: 0; }

/* === FOOTER === */
.report-footer { text-align: center; font-size: 13px; color: var(--color-text-muted); margin-top: 40px; padding: 20px; border-top: 1px solid var(--color-border); }

/* === PRINT === */
@media print {
  body { background: white; }
  .container { max-width: 100%; margin: 0; padding: 16px; }
  pre { white-space: pre-wrap; word-break: break-all; }
}
</style>
</head>
<body>
<div class="container">

  <!-- HEADER -->
  <div class="report-header">
    <h1>🔒 Security Code Review Report</h1>
    <div class="meta">
      <span>📁 <strong>[Project/Module Name]</strong></span>
      <span>📅 [Date]</span>
      <span>🛠 Node.js · Fastify · TypeScript · Vue 3 · Vite · Pinia · Knex · PostgreSQL · JWT</span>
    </div>
  </div>

  <!-- EXECUTIVE SUMMARY -->
  <div class="card">
    <h2>Ringkasan Eksekutif</h2>
    <p>[Summary text in Bahasa Indonesia, describing what was reviewed and main security posture]</p>
  </div>

  <!-- FINDINGS OVERVIEW TABLE -->
  <div class="card">
    <h2>Ringkasan Temuan</h2>
    <table>
      <thead><tr><th>Severity</th><th>Jumlah</th><th>Prioritas Penanganan</th></tr></thead>
      <tbody>
        <tr><td><span class="badge badge-critical">🔴 Critical</span></td><td>N</td><td>Segera — maksimal 24 jam</td></tr>
        <tr><td><span class="badge badge-high">🟠 High</span></td><td>N</td><td>Sprint ini</td></tr>
        <tr><td><span class="badge badge-medium">🟡 Medium</span></td><td>N</td><td>Sprint berikutnya</td></tr>
        <tr><td><span class="badge badge-low">🔵 Low</span></td><td>N</td><td>Backlog / tech debt</td></tr>
        <tr><td><span class="badge badge-info">⚪ Info</span></td><td>N</td><td>Best practice</td></tr>
      </tbody>
    </table>
  </div>

  <!-- DETAILED FINDINGS -->
  <div class="card">
    <h2>Detail Temuan</h2>

    <!-- FINDING ITEM (repeat for each finding) -->
    <div class="finding critical">
      <div class="finding-title">
        <span class="badge badge-critical">Critical</span>&nbsp;
        [F-001] — [Short Finding Title]
      </div>
      <div class="finding-meta">
        📂 <strong>Lokasi:</strong> apps/mod/…/….ts · fungsi listUsers() · ~baris 42 &nbsp;|&nbsp;
        🏷 <strong>OWASP:</strong> A03:2021 – Injection
      </div>
      
      <div class="finding-section">
        <h4>Kerentanan</h4>
        <p>[Description — SQL injection, template injection, command injection, etc.]</p>
      </div>
      <div class="finding-section">
        <h4>Risiko</h4>
        <p>[Risk description — attacker could read/modify/delete data, execute code, etc.]</p>
      </div>
      <div class="finding-section">
        <h4>Kode Rentan (Node.js / Knex)</h4>
        <pre><code>// Vulnerable Knex/raw example
const rows = await knex.raw(`SELECT * FROM users WHERE id = ${req.query.id}`);</code></pre>
      </div>
      <div class="finding-section">
        <h4>Perbaikan</h4>
        <p>[Fix steps — gunakan parameterized queries, input validation, dll.]</p>
        <pre><code>const rows = await knex('users').where({ id: req.query.id }).select('*');</code></pre>
      </div>
    </div>
    <!-- END FINDING ITEM -->

  </div>

  <!-- REMEDIATION CHECKLIST -->
  <div class="card">
    <h2>Checklist Perbaikan</h2>
    <p style="font-size:13px; color:#718096; margin-bottom:14px;"><em>Urutan berdasarkan prioritas — centang saat sudah diperbaiki</em></p>
    <ul class="checklist">
      <li><input type="checkbox"> <span><span class="badge badge-critical">Critical</span> [F-001] SQL injection — gunakan prepared statement atau parameterized queries</span></li>
      <li><input type="checkbox"> <span><span class="badge badge-critical">Critical</span> [F-002] Command injection / template injection — validasi input dan escape output</span></li>
      <li><input type="checkbox"> <span><span class="badge badge-high">High</span> [F-003] CSRF protection — tambah CSRF token pada form POST</span></li>
      <li><input type="checkbox"> <span><span class="badge badge-high">High</span> [F-004] Password hashing — ganti MD5 dengan bcrypt/argon2</span></li>
      <li><input type="checkbox"> <span><span class="badge badge-medium">Medium</span> [F-005] Session security — set HttpOnly + Secure flags pada cookie</span></li>
      <li><input type="checkbox"> <span><span class="badge badge-medium">Medium</span> [F-006] Input validation — implementasikan schema validation (joi/yup/zod)</span></li>
      <li><input type="checkbox"> <span><span class="badge badge-low">Low</span> [F-007] Sensitive data — remove HTML comments dengan internal paths</span></li>
    </ul>
  </div>

  <!-- RECOMMENDATIONS -->
  <div class="card">
    <h2>Rekomendasi Umum</h2>
    <ol style="padding-left:20px; line-height:2;">
      <li><strong>Dependency Scanning:</strong> Jalankan <code>npm audit</code> atau <code>snyk test</code> secara berkala</li>
      <li><strong>Error Handling:</strong> Jangan expose stack traces di response API production (Pino / <code>LOG_LEVEL</code>)</li>
      <li><strong>Database Security:</strong> Gunakan database user dengan hak akses minimum; RBAC aplikasi (<code>fw_*</code>); RLS PostgreSQL hanya opsional untuk multi-tenant di level DB</li>
      <li><strong>HTTPS & Headers:</strong> Aktifkan HTTPS, tambahkan HSTS header, implementasikan CSP, X-Frame-Options, X-Content-Type-Options</li>
      <li><strong>Input Validation:</strong> Validasi ALL user input menggunakan schema validator (JSON Schema Fastify / zod)</li>
      <li><strong>Authentication:</strong> Gunakan bcrypt/argon2 untuk password hashing; JWT dengan expiry + denylist <code>fw_jwt_revoked_jti</code></li>
      <li><strong>CORS & CSRF:</strong> Restrict CORS origins; pastikan Bearer JWT + anti-replay <code>_t</code></li>
      <li><strong>Security Headers:</strong> Gunakan @fastify/helmet untuk security headers</li>
      <li><strong>Code Review Process:</strong> Integrate SAST tools (ESLint + security plugins)</li>
      <li><strong>Monitoring & Logging:</strong> Implement structured logging tanpa sensitive data; setup alerts untuk suspicious activity</li>
    </ol>
  </div>

  <div class="report-footer">
    Laporan ini dihasilkan melalui AI-assisted security review · Claude (Anthropic)<br>
    Mencakup: Node.js · Fastify · TypeScript · Vue 3 · Vite · Pinia · Knex · PostgreSQL · JWT<br>
    <em>Bukan pengganti penetration testing atau security audit profesional</em>
  </div>

</div>
</body>
</html>
```
