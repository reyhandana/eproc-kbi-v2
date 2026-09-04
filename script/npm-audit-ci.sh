#!/usr/bin/env bash
# CI: gagal bila ada kerentanan high/critical; daftar pengecualian opsional (paket tanpa patch upstream).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Paket tanpa patch upstream (opsional). Kosong = tidak ada pengecualian.
KNOWN_UNFIXABLE=()

audit_json="$(mktemp)"
trap 'rm -f "$audit_json"' EXIT

npm audit --audit-level=high --json >"$audit_json" 2>/dev/null || true

# set -u: array kosong tidak boleh di-expand sebagai "${arr[@]}"
node --input-type=module - "$audit_json" ${KNOWN_UNFIXABLE[@]+"${KNOWN_UNFIXABLE[@]}"} <<'NODE'
import { readFileSync } from 'node:fs';

const auditPath = process.argv[2];
const known = new Set(process.argv.slice(3));
const report = JSON.parse(readFileSync(auditPath, 'utf8'));

const vulns = Object.values(report.vulnerabilities ?? {});
const blocking = [];

for (const v of vulns) {
    const sev = String(v.severity ?? '').toLowerCase();
    if (sev !== 'high' && sev !== 'critical') {
        continue;
    }
    const name = String(v.name ?? '');
    if (known.has(name)) {
        console.log(`==> audit: known unfixable (${sev}): ${name} — ${v.via?.[0]?.url ?? 'no advisory url'}`);
        continue;
    }
    blocking.push({ name, severity: sev, title: v.via?.[0]?.title ?? v.via?.[0] ?? 'unknown' });
}

if (blocking.length > 0) {
    console.error('ERROR: npm audit — kerentanan high/critical:');
    for (const b of blocking) {
        console.error(`  - ${b.name} (${b.severity}): ${b.title}`);
    }
    process.exit(1);
}

console.log('OK: npm audit — tidak ada kerentanan high/critical');
NODE
