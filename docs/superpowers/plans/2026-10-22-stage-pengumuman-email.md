# stage-pengumuman-email — Implementation Plan

> **For agentic workers:** implement sequentially; SQL apply after user confirm.

**Goal:** Modal kirim undangan/email tahap Pengumuman; vendor dari `paket_vendor`; SMTP FW.

## Tasks

1. SQL `242_tender_undangan_email_status.sql` + `243_insert_stage-pengumuman-email_module.sql`
2. `_shared/eprocMailSend.ts` (load mailer API)
3. Modul `apps/mod/stage-pengumuman-email/` (service + vue + form)
4. Composable `useStagePengumumanEmail.js` + tombol di `PengumumanStage`
5. Hapus blok Undangan dari `PengumumanEditForm`
6. SPEC/CHANGELOG modul + update procurement-process / stage-pengumuman-edit
