<!-- Setiap modul eproc wajib SPEC.md + CHANGELOG.md (flow, DB, hubungan modul). -->


# E-Procurement — spesifikasi modul wajib

Melengkapi `02-FW-INTEGRA-MODULE-DEVELOPMENT.md` §5 dan Tech Spec §9. Saat membuat atau mengubah modul domain, **wajib** ikut skill **`eproc-module-spec`**.

## Wajib

- `docs/modules/{module_id}/SPEC.md` — flow, aktor, FSD, tabel dibaca/ditulis, hubungan modul, option/action, notifikasi, batas tanggung jawab.
- `docs/modules/{module_id}/CHANGELOG.md` — Added / Changed / Fixed / Removed + tanggal.
- Tulis SPEC **sebelum atau bersamaan** dengan handler/Vue. Jangan commit modul tanpa kedua file itu.
- Update SPEC + changelog bila action, tabel, flow, atau integrasi berubah.

## Jangan

- Jangan taruh markdown/SQL domain di `apps/mod/{module_id}/`.
- Jangan panggil `module('modul-lain', …)` dari Vue; interaksi antar modul lewat tabel domain + action di handler sendiri.
- Jangan skip group `developer` pada skrip RBAC.

Template: `.claude/skills/eproc-module-spec/template-spec.md` dan `template-changelog.md`.
