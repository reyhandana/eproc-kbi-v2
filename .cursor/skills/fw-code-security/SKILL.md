---
name: code-review-security
description: >
  Perform comprehensive security code reviews for modern web projects using Node.js 20+,
  Fastify 5.x, TypeScript, Vue 3, Vite 7.x, Pinia, Knex, PostgreSQL, JWT, and more.
  Use this skill whenever the user wants to:
  - Review code for security vulnerabilities or security issues
  - Check for SQL injection, XSS, CSRF, or other OWASP Top 10 vulnerabilities
  - Audit authentication (JWT), authorization, or session management code
  - Analyze backend (Fastify/Node.js), frontend (Vue 3), ORM (Knex), or database (PostgreSQL) for risks
  - Get security feedback, security report, or a security audit on any web codebase
  - Ask "is this code secure?", "review this for security", "audit my code", "security check"
  Always trigger this skill for any security-related code analysis request, even if the user
  only pastes a snippet and asks "is there anything wrong with this?"
---

# Security Code Review — Node.js · Fastify · TypeScript · Vue 3 · Vite · Pinia · Knex · PostgreSQL · JWT

## Overview

This skill performs a **structured, actionable security review** of web application code on the **FW-Integra stack**: Node.js / Fastify backend, Vue 3 frontend, Knex + PostgreSQL, and JWT auth. After the analysis, it produces a professional report in **Markdown or HTML** format (user's choice), ready to share with a team or attach to a project document.

### Baseline audit proyek ini (FW-Integra)

Laporan HTML terbaru: **`docs/security-review-2026-07-05.html`**. Patch selesai (2026-07-05):

| ID | Perbaikan |
|----|-----------|
| **A1** | Anti-replay `_t` pada jalur plain (dispatcher + login) — independen `FW_ENCRYPT` |
| **B1** | `GET /health` → **HTTP 503** saat DB down |
| **B2** | Logging Pino JSON produksi + `LOG_LEVEL` + redaksi |

Dokumen operasional terkait: **`docs/security-ci-workflows.md`**, **`docs/deployment-release.md`**, **`docs/implementasi-checklist-fitur-v1.1.0.md`** §3.4 / §11.

---

## Workflow

### Step 1 — Receive Input

Accept one or more of:
- Raw code snippets (TypeScript/JS, Vue SFC, SQL, HTML/CSS)
- Uploaded files (`.ts`, `.vue`, `.js`, `.html`, `.sql`, `.css`)
- A description of the feature/module to review

If the user provides only a description without code, ask for the relevant code before proceeding.

### Step 2 — Triage the Stack

Identify which layers are present, then apply the appropriate checklist from the references:

| Layer | Reference File |
|---|---|
| Node.js / Fastify | `references/nodejs-security.md`, `references/fastify-security.md` |
| TypeScript | `references/typescript-security.md` |
| Vue 3 | `references/vue3-security.md`, `references/vuejs-js-security.md` |
| Frontend Build (Vite) | `references/vite-security.md` |
| State Management (Pinia) | `references/pinia-security.md` |
| SQL Query Builder (Knex) | `references/knex-security.md` |
| PostgreSQL | `references/postgresql-security.md` |
| Authentication & Tokens (JWT) | `references/jwt-security.md`, `references/auth-session-security.md` |
| HTML/CSS | `references/html-css-security.md` |

> Read only the reference files relevant to the submitted code. For a typical FW-Integra review (Node.js + Fastify + Knex + PostgreSQL + Vue 3 + Vite + Pinia + JWT), read: `nodejs-security.md`, `fastify-security.md`, `typescript-security.md`, `vue3-security.md`, `vite-security.md`, `pinia-security.md`, `knex-security.md`, `postgresql-security.md`, and `jwt-security.md`.

### Step 3 — Analyze

Work through each applicable checklist systematically. For every finding, capture:

1. **Category** (OWASP ID if applicable, e.g. A03:2021 – Injection)
2. **Severity** — Critical / High / Medium / Low / Info
3. **Location** — file name, function name, or line number if available
4. **Finding** — what the vulnerability is
5. **Risk** — why it is dangerous (impact + exploitability)
6. **Fix** — concrete remediation steps
7. **Secure Code Example** — rewrite the vulnerable snippet securely

### Step 4 — Produce the Report

Ask the user (if not already specified): **"Laporan dalam format Markdown atau HTML?"**

Then generate the report using the template in `references/report-template.md`.

The report MUST include:
- Executive Summary (1 paragraph, non-technical)
- Findings table (severity × count)
- Detailed findings, each with the 7 fields above
- Remediation Checklist (checkbox list, ordered by severity)
- General Best-Practice Recommendations for the stack

For **HTML output**: produce a self-contained single-file HTML with inline CSS — professional, printable, suitable for client delivery. Use the styling guide in `references/report-template.md`.

For **Markdown output**: use standard GitHub-flavored Markdown with proper heading hierarchy.

Save the output file to `reports-html/security-review-report.[md|html]` and present it to the user.

---

## Severity Definitions

| Severity | Description |
|---|---|
| 🔴 Critical | Directly exploitable; immediate data breach or system compromise risk |
| 🟠 High | Significant security risk; exploitable under common conditions |
| 🟡 Medium | Security risk present; requires specific conditions to exploit |
| 🔵 Low | Minor security concern; defense-in-depth improvement |
| ⚪ Info | Best-practice recommendation, no direct vulnerability |

---

## Quick-Reference: Top Vulnerabilities Per Layer

### Node.js (Express, Fastify, etc.)
- SQL/NoSQL injection via string concatenation or template literals
- Command injection with `exec()` or `shell: true` in spawn
- Template injection (EJS, Pug with unsanitized data)
- Missing input validation (no joi/yup/zod schema)
- Hardcoded JWT secrets or weak session secrets
- Missing security headers (`helmet` not used)
- Unhandled promise rejections crashing server
- Insecure deserialization (large JSON payloads, unsafe YAML)
- Missing rate limiting on auth endpoints
- Sensitive data in logs or console output

### Fastify
- Missing route schema validation (no Joi/schema validation)
- No authentication/authorization hooks on protected routes
- sensitiveFields in response schema (passwords, tokens)
- File uploads without size limits or MIME validation
- Unhandled errors exposing stack traces
- CORS allowing all origins (`*`)
- Missing @fastify/helmet for security headers
- Query/body parameters not validated with JSON Schema

### TypeScript
- Overuse of `any` type bypassing type safety
- Type assertions (`as`) without runtime validation
- Missing type guards on discriminated unions
- `private` keyword assumptions (compile-time only, not runtime)
- Dynamic `require()` with user input
- Type definitions exposing schema internals
- Missing `sourceMap: false` in production builds
- Unhandled async/promise rejections
- Enums used for authorization checks
- Missing strict tsconfig options

### Vue 3
- `v-html` with unsanitized data (XSS vector)
- Dynamic `:is` component binding from user input (no whitelist)
- Sensitive data in reactive refs (tokens, passwords)
- postMessage without origin validation
- Missing CSRF token in API requests (if cookie-based session)
- localStorage for auth tokens without mitigating controls
- Props without validator functions
- API responses trusted without validation

### Vite
- Source maps deployed to production
- Environment secrets (non-VITE_ prefix) exposed in bundle
- Hardcoded API keys in config
- Dynamic imports from untrusted sources
- Third-party scripts without SRI integrity
- Dev server CORS: true without origin restriction
- Proxy exposing internal API endpoints
- No build output validation for secrets/sourcemaps

### Pinia
- Auth tokens persisted in state/localStorage
- Sensitive data in reactive store (passwords, API keys)
- Getters returning full entities with private fields
- Actions without input validation
- No protection against race conditions
- Circular store dependencies
- Stores exposed to window (e.g., window.__store = useStore())

### Knex
- String concatenation in `.raw()` queries (SQL injection)
- Table/column names from user input (must allowlist)
- No parameter binding on WHERE/ORDER BY/LIMIT
- LIMIT/OFFSET without bounds checking
- Bulk insert without schema validation
- `.returning('*')` exposing all columns including secrets
- Race conditions in multi-step updates (lost updates)
- No query timeout protection
- Unbounded connection pool
- Long-running transactions locking tables

### PostgreSQL
- Passwords in connection strings
- No SSL/TLS for remote connections (rejectUnauthorized = false)
- App user with SUPERUSER or GRANT ALL privileges
- SQL injection in stored procedures/functions
- Functions with EXECUTE permission granted to public
- Plaintext passwords or MD5 hashing
- No encryption for sensitive fields (pgcrypto)
- Query results without limits (full table scans)
- No query logging or audit trails
- *(Opsional)* Row-Level Security (RLS) — hanya relevan jika produk multi-tenant memakai isolasi di level DB; FW-Integra default memakai RBAC aplikasi (`fw_*`), bukan RLS wajib

### JWT
- JWT_SECRET hardcoded or < 32 characters
- No expiresIn (tokens never expire)
- Accepting 'none' algorithm
- Sensitive data in token payload (passwords, API keys)
- No jti (JWT ID) for revocation
- No algorithm whitelist (accepts unexpected algorithms)
- No issuer/audience validation
- Single long-lived token (no refresh pattern)
- Token in query parameters or localStorage without controls
- No mechanism to revoke tokens after logout (`fw_jwt_revoked_jti`)

### HTML/CSS
- Form `autocomplete="on"` on sensitive fields
- Inline event handlers (`onclick="..."`) that accept user data
- Missing `Content-Security-Policy` header
- Missing `X-Frame-Options` / clickjacking protection
- Sensitive data in HTML comments
- CSS injection via user-controlled `style` attributes

### Auth & Sessions
- Session fixation
- Session ID in URL
- Missing `HttpOnly` / `Secure` / `SameSite` cookie flags (bila cookie dipakai)
- Predictable session tokens
- No rate limiting on login endpoints
- JWT `alg: none` or weak secret
- Klaim `sid` tidak selaras dengan `fw_sessions` / header `X-Session-Id`

---

## XSS & Output Encoding Checklist

When reviewing Vue/JS/HTML, follow these concrete checks for XSS and output encoding:

- Audit uses of `v-html`, `innerHTML`, and `document.write()`; require sanitizer (e.g., DOMPurify) or avoid entirely.
- Verify CSP headers are present and restrictive (`default-src 'self'; script-src 'self'` etc.) and report missing or overly permissive policies.
- Ensure `target="_blank"` links include `rel="noopener noreferrer"` to avoid reverse tabnabbing.
- Check for DOM-based XSS sinks in JS (e.g., `element.innerHTML = userData`, `new Function(...)`, `eval()`), and refactor to safe DOM APIs.
- For attributes (e.g., `onclick`, `style`), use strict allowlists and avoid inserting raw user content into event handlers or style attributes.
- Prefer text interpolation in Vue templates; sanitize HTML only when rich content is required.

Reference: `references/vue3-security.md` and `references/vuejs-js-security.md` for frontend-specific patterns.


## Output Quality Standards

- Every finding MUST include a secure code example (TypeScript/JS, Vue, SQL as appropriate)
- Do NOT just say "validate input" — show exactly which function/approach to use
- Reference CVE numbers or OWASP IDs where applicable
- If code is too large to review completely, state scope limitations clearly
- Write the Executive Summary in Bahasa Indonesia if the user has been communicating in Indonesian, English otherwise (or ask)
