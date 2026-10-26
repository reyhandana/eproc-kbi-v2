# Agenda Pengadaan & Vendor (`paket-agenda`, `vendor-agenda`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dua modul kalender FullCalendar — `paket-agenda` (tim pengadaan: tahap + CRUD kegiatan manual) dan `vendor-agenda` (penyedia: baca-saja tahap + kegiatan pada paket yang diikuti).

**Architecture:** Event digabung di handler dari `paket_tahap` (read-only) + tabel baru `paket_agenda` (CRUD hanya di `paket-agenda`). Mapping event murni di `_shared/eprocPaketAgendaHelpers.ts` (dipakai kedua handler). UI Vue 3 membungkus FullCalendar **v5** lewat komponen lokal (Calendar API langsung di `onMounted` — `@fullcalendar/vue3` mengunci major v6). Isolasi modul: Vue hanya `module(module_id sendiri)`.

**Tech Stack:** Vue 3 `<script setup>`, PrimeVue, `@fullcalendar/core@5` + plugins daygrid/timegrid/list/interaction, Fastify dispatcher, Knex/PostgreSQL, `node:test` + `tsx`.

**Spec:** `docs/superpowers/specs/2026-10-27-paket-agenda-vendor-agenda-design.md`

## Global Constraints

- `module_id` = folder = `{id}.ts` / `{id}.vue`. `fw_modules.module`: `PaketAgenda`, `VendorAgenda`.
- Vue tidak memanggil `module('modul-lain', …)`; tidak impor `apps/mod/{modul-fitur-lain}/`.
- Tidak mengubah jadwal/status `paket_tahap`. Tidak mengganti `paket-kalender`.
- Kegiatan manual wajib `paket_id`. Vendor melihat semua kegiatan manual paket yang ada di `tender_undangan` miliknya.
- Cakupan pengadaan: semua paket tenant yang punya tanggal tahap atau baris agenda (bukan hanya published/berjalan).
- Views FC: `dayGridMonth`, `timeGridWeek`, `timeGridDay`, `listWeek`; locale `id`.
- Ikon menu: `ti ti-calendar-plus` (ada di subset Tabler; jangan `calendar-event`).
- Menu: `paket-agenda` → `011;Procurement;ti ti-building/`, `sort_order` 23; `vendor-agenda` → `015;Portal Vendor;ti ti-building-store/`, sort setelah `paket-pekerjaan`.
- SQL di `docs/database/script/` nomor **367+**; **jangan dieksekusi** sebelum konfirmasi user (rule 23). Schema = `DB_PG_SCHEMA` (`eproc`).
- Respons list event: **array** di `result` (bukan `listResponse` paginasi). Mutasi: `{ result: { ok: true }, message }`.
- Teks UI Bahasa Indonesia; `errValidate` + `AppPageAlert`; komentar satu baris wajib di fungsi/state.
- FullCalendar **v5** di `apps/web/package.json`. Jika instal gagal peer Vue 3, tetap v5 + wrapper manual (jangan loncat ke v6 tanpa update SPEC).

## File map

| Path | Peran |
|------|--------|
| `apps/mod/_shared/eprocPaketAgendaHelpers.ts` | Map tahap/agenda → event FC; range; warna; validasi field |
| `apps/mod/_shared/eprocPaketAgendaHelpers.test.ts` | Tes murni |
| `docs/database/script/367_create_paket_agenda.sql` | DDL `paket_agenda` |
| `docs/database/script/368_insert_paket-agenda_module.sql` | Registrasi + RBAC pengadaan |
| `docs/database/script/369_insert_vendor-agenda_module.sql` | Registrasi + RBAC vendor |
| `apps/mod/paket-agenda/paket-agenda.ts` | Handler list + CRUD + picklist |
| `apps/mod/paket-agenda/paket-agenda.vue` | Orkestrator kalender pengadaan |
| `apps/mod/paket-agenda/paket-agenda.css` | Token halaman |
| `apps/mod/paket-agenda/components/AgendaCalendar.vue` | Wrapper FC v5 |
| `apps/mod/paket-agenda/components/AgendaEventDialog.vue` | Form/detail kegiatan |
| `apps/mod/vendor-agenda/*` | Mirror baca-saja (calendar + dialog RO + handler list) |
| `docs/modules/paket-agenda/SPEC.md` + `CHANGELOG.md` | Dokumentasi |
| `docs/modules/vendor-agenda/SPEC.md` + `CHANGELOG.md` | Dokumentasi |
| `apps/web/package.json` | Deps FullCalendar 5 |

---

### Task 1: Helper event + tes

**Files:**
- Create: `apps/mod/_shared/eprocPaketAgendaHelpers.ts`
- Create: `apps/mod/_shared/eprocPaketAgendaHelpers.test.ts`

**Interfaces:**
- Consumes: tidak ada (murni)
- Produces:
  - `AGENDA_MSG` — `TENANT`, `JUDUL`, `RENTANG`, `PAKET`, `RANGE`
  - `AgendaTahapRow`, `AgendaManualRow`, `FcEvent`
  - `warnaTahapHex(kode: unknown): string`
  - `resolveTahapBounds(row, now: Date): { start: Date; end: Date } | null`
  - `tahapToEvent(row, now?: Date): FcEvent | null`
  - `manualToEvent(row): FcEvent`
  - `parseRange(params): { start: Date; end: Date }` — lempar `Error('INVALID_RANGE')`
  - `overlapsRange(start, end, rangeStart, rangeEnd): boolean`
  - `validateAgendaFields(input): { ok: true; values } | { ok: false; message: string }`
  - Prefiks id: `tahap:` / `manual:`

- [ ] **Step 1: Tulis tes yang gagal**

```ts
/**
 * Tes map agenda: tahap → event, range, validasi field.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    manualToEvent,
    overlapsRange,
    parseRange,
    resolveTahapBounds,
    tahapToEvent,
    validateAgendaFields,
    warnaTahapHex,
} from './eprocPaketAgendaHelpers.js';

describe('warnaTahapHex', () => {
    it('mengembalikan hex untuk pengumuman dan fallback', () => {
        assert.match(warnaTahapHex('pengumuman'), /^#[0-9a-fA-F]{6}$/);
        assert.match(warnaTahapHex('kode_tidak_ada'), /^#[0-9a-fA-F]{6}$/);
    });
});

describe('resolveTahapBounds / tahapToEvent', () => {
    const now = new Date('2026-10-27T12:00:00+07:00');
    it('pakai rencana mulai/selesai', () => {
        const b = resolveTahapBounds({
            paket_tahap_mulai: '2026-10-01',
            paket_tahap_selesai: '2026-10-05',
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now);
        assert.ok(b);
        assert.equal(b!.start.toISOString().slice(0, 10), '2026-09-30'); // UTC date may shift — assert via toYmd helper if exported
    });
    it('satu ujung → satu hari', () => {
        const b = resolveTahapBounds({
            paket_tahap_mulai: '2026-10-10T00:00:00+07:00',
            paket_tahap_selesai: null,
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now);
        assert.ok(b);
        assert.equal(b!.start.getTime(), b!.end.getTime());
    });
    it('ongoing tanpa tutup → end = now', () => {
        const b = resolveTahapBounds({
            paket_tahap_mulai: null,
            paket_tahap_selesai: null,
            paket_tahap_dibuka_pada: '2026-10-01T00:00:00+07:00',
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'ongoing',
        }, now);
        assert.ok(b);
        assert.equal(b!.end.getTime(), now.getTime());
    });
    it('tanpa tanggal → null event', () => {
        assert.equal(tahapToEvent({
            paket_tahap_id: 'a',
            paket_id: 'p',
            paket_judul: 'X',
            paket_kode: null,
            tahap_kode: 'aanwijzing',
            tahap_nama: 'Aanwijzing',
            paket_tahap_mulai: null,
            paket_tahap_selesai: null,
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now), null);
    });
    it('judul tahap · paket', () => {
        const ev = tahapToEvent({
            paket_tahap_id: 't1',
            paket_id: 'p1',
            paket_judul: 'Paket A',
            paket_kode: 'PK-1',
            tahap_kode: 'aanwijzing',
            tahap_nama: 'Aanwijzing',
            paket_tahap_mulai: '2026-10-01T00:00:00+07:00',
            paket_tahap_selesai: '2026-10-02T00:00:00+07:00',
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now);
        assert.equal(ev?.id, 'tahap:t1');
        assert.equal(ev?.editable, false);
        assert.match(String(ev?.title), /Aanwijzing/);
        assert.equal(ev?.extendedProps.source, 'tahap');
    });
});

describe('manualToEvent / validate / range', () => {
    it('manual id prefix dan editable true', () => {
        const ev = manualToEvent({
            paket_agenda_id: 'm1',
            paket_id: 'p1',
            paket_judul: 'Paket A',
            paket_kode: null,
            paket_tahap_id: null,
            tahap_kode: null,
            paket_agenda_judul: 'Rapat',
            paket_agenda_uraian: null,
            paket_agenda_mulai: '2026-10-10T09:00:00+07:00',
            paket_agenda_selesai: '2026-10-10T10:00:00+07:00',
            paket_agenda_all_day: false,
            paket_agenda_warna: '#336699',
        });
        assert.equal(ev.id, 'manual:m1');
        assert.equal(ev.editable, true);
        assert.equal(ev.backgroundColor, '#336699');
        assert.equal(ev.extendedProps.source, 'manual');
    });
    it('validate menolak judul kosong dan selesai < mulai', () => {
        assert.equal(validateAgendaFields({
            judul: '  ',
            mulai: '2026-10-01',
            selesai: '2026-10-02',
            paket_id: 'p',
        }).ok, false);
        assert.equal(validateAgendaFields({
            judul: 'X',
            mulai: '2026-10-05',
            selesai: '2026-10-01',
            paket_id: 'p',
        }).ok, false);
    });
    it('parseRange dan overlaps', () => {
        const r = parseRange({ range_start: '2026-10-01', range_end: '2026-10-31' });
        assert.ok(overlapsRange(new Date('2026-10-15'), new Date('2026-10-16'), r.start, r.end));
        assert.equal(overlapsRange(new Date('2026-09-01'), new Date('2026-09-02'), r.start, r.end), false);
        assert.throws(() => parseRange({}), /INVALID_RANGE/);
    });
});
```

Sesuaikan assert tanggal ISO dengan helper `toDate` yang diekspor (hindari flaky timezone: bandingkan `getTime()` setelah parse string `+07:00` yang sama).

- [ ] **Step 2: Jalankan tes — harus gagal**

```bash
cd apps/api && npx tsx --test ../mod/_shared/eprocPaketAgendaHelpers.test.ts
```

Expected: FAIL (modul belum ada).

- [ ] **Step 3: Implementasi helper**

Buat `eprocPaketAgendaHelpers.ts` dengan:

- Palette hex per `tahap_kode` (selaras spirit paket-kalender: pengumuman biru `#3b82f6`, aanwijzing sian `#06b6d4`, dll.; unknown `#64748b`).
- `toDate(v)`: `Date` atau null.
- `resolveTahapBounds`: rencana dulu; fallback realisasi; satu ujung → start=end; ongoing tanpa tutup → end=`now`; kosong → null.
- `tahapToEvent` / `manualToEvent` sesuai kontrak SPEC §2.
- `parseRange`: wajib `range_start` + `range_end` parseable.
- `validateAgendaFields`: trim judul; parse mulai/selesai; `selesai >= mulai`; `paket_id` non-kosong; kembalikan values ternormalisasi (ISO strings, `all_day` bool, `warna` nullable, `paket_tahap_id` nullable).

- [ ] **Step 4: Jalankan tes — harus lulus**

```bash
cd apps/api && npx tsx --test ../mod/_shared/eprocPaketAgendaHelpers.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/_shared/eprocPaketAgendaHelpers.ts apps/mod/_shared/eprocPaketAgendaHelpers.test.ts
git commit -m "feat(paket-agenda): add shared FullCalendar event helpers"
```

---

### Task 2: DDL `paket_agenda`

**Files:**
- Create: `docs/database/script/367_create_paket_agenda.sql`

**Interfaces:**
- Produces: tabel `{schema}.paket_agenda` + PK/FK/index

- [ ] **Step 1: Tulis skrip idempoten**

Header wajib sebut `DB_PG_SCHEMA` / `v_schema_default = eproc`. Pola seperti `042` (DO $$ + `format('%I.…')`).

Kolom:

```sql
paket_agenda_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
tenant_id TEXT NOT NULL,
paket_id UUID NOT NULL,
paket_tahap_id UUID NULL,
paket_agenda_judul TEXT NOT NULL,
paket_agenda_uraian TEXT NULL,
paket_agenda_mulai TIMESTAMPTZ NOT NULL,
paket_agenda_selesai TIMESTAMPTZ NOT NULL,
paket_agenda_all_day BOOLEAN NOT NULL DEFAULT FALSE,
paket_agenda_warna VARCHAR(16) NULL,
created_by TEXT NULL,
updated_by TEXT NULL,
created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

Constraint: `CHECK (paket_agenda_selesai >= paket_agenda_mulai)`; FK `paket_id` → `paket`; FK `paket_tahap_id` → `paket_tahap`; FK audit `created_by`/`updated_by` → `fw_users(user_id)` bila pola produk memakainya. Index `(tenant_id, paket_agenda_mulai)`, `(paket_id)`.

- [ ] **Step 2: Jangan eksekusi** — catat di chat bahwa user harus konfirmasi nanti.

- [ ] **Step 3: Commit**

```bash
git add docs/database/script/367_create_paket_agenda.sql
git commit -m "feat(paket-agenda): add paket_agenda DDL script"
```

---

### Task 3: Registrasi modul + RBAC

**Files:**
- Create: `docs/database/script/368_insert_paket-agenda_module.sql`
- Create: `docs/database/script/369_insert_vendor-agenda_module.sql`

- [ ] **Step 1: `368` — paket-agenda**

Ikuti pola `310_insert_paket-kalender_module.sql`:

- `fw_modules`: name `Agenda Pengadaan`, description singkat, menu `011;Procurement;ti ti-building/`, icon `ti ti-calendar-plus`, `sort_order` 23, `onmenu=1`, `onview=tabpanel`.
- Actions: `data_list`, `agenda_get`, `agenda_insert` (log=1), `agenda_update` (log=1), `agenda_delete` (log=1), `paket_picklist`.
- Grant **semua** action → `developer`, `tim-pengadaan`.
- Grant **hanya** `data_list` → `executive`, `admin-sistem`.
- `WHERE EXISTS (fw_groups …)` + `ON CONFLICT DO NOTHING` / upsert modul.

- [ ] **Step 2: `369` — vendor-agenda**

- Name `Agenda Saya`, menu `015;Portal Vendor;ti ti-building-store/`, icon `ti ti-calendar-plus`, `sort_order` = `(SELECT COALESCE(MAX(sort_order),0)+1 FROM fw_modules WHERE menu LIKE '015;Portal Vendor;%')` atau angka tetap di atas `paket-pekerjaan` (cek DB saat tulis; bila tidak pasti pakai 20).
- Action: hanya `data_list`.
- Grant: `developer`, `vendor`.

- [ ] **Step 3: Commit (tanpa eksekusi SQL)**

```bash
git add docs/database/script/368_insert_paket-agenda_module.sql docs/database/script/369_insert_vendor-agenda_module.sql
git commit -m "feat(paket-agenda): register paket-agenda and vendor-agenda RBAC"
```

---

### Task 4: Handler `paket-agenda`

**Files:**
- Create: `apps/mod/paket-agenda/paket-agenda.ts`

**Interfaces:**
- Consumes: `eprocPaketAgendaHelpers`, `resolveTenantId`, `MD_TABLE`, `errValidate`, `ownVendorId` tidak perlu
- Produces: module default export `handle(knex, ctx, option, action, params)`

- [ ] **Step 1: Implement `data_list`**

1. `authorize` `data_list`.
2. `parseRange(params)` → catch → `errValidate(AGENDA_MSG.RANGE)`.
3. Query tahap: join `paket_tahap` + `md_tahap`/`tahap` via `MD_TABLE.tahap` + `paket` where `tenant_id`, irisan tanggal dengan range (SQL: `(mulai IS NOT NULL OR selesai IS NOT NULL OR dibuka IS NOT NULL OR ditutup IS NOT NULL)` dan overlap kasar; filter akurat di memori dengan `overlapsRange`).
4. Keyword opsional: ILIKE pada `paket_judul`, `paket_kode`, atau nanti judul agenda.
5. Query `paket_agenda` + join `paket` untuk judul; map `manualToEvent`; filter overlap + keyword.
6. Return `[...tahapEvents, ...manualEvents]` (array).

- [ ] **Step 2: CRUD + picklist**

- `agenda.get`: by `paket_agenda_id` + tenant; 404 user-facing jika tidak ada.
- `agenda.insert` / `update`: `validateAgendaFields`; pastikan `paket_id` milik tenant; jika `paket_tahap_id` diisi, row tahap `paket_id` sama; set audit `ctx.userId`.
- `agenda.delete`: soft tidak perlu — hard delete by id + tenant.
- `paket.picklist`: `paket_id`, `paket_kode`, `paket_judul` tenant, limit 50, keyword.

Return mutasi: `{ result: { ok: true, paket_agenda_id }, message: '…' }`.

- [ ] **Step 3: Smoke typecheck / build modul bila ada**

```bash
cd apps/api && npx tsc --noEmit -p . 2>&1 | head -40
```

Atau `npm run server:build` di root bila itu standar — perbaiki error yang muncul di file baru saja.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/paket-agenda/paket-agenda.ts
git commit -m "feat(paket-agenda): add agenda list and CRUD handler"
```

---

### Task 5: UI `paket-agenda` + FullCalendar 5

**Files:**
- Modify: `apps/web/package.json` (deps)
- Create: `apps/mod/paket-agenda/paket-agenda.vue`
- Create: `apps/mod/paket-agenda/paket-agenda.css`
- Create: `apps/mod/paket-agenda/components/AgendaCalendar.vue`
- Create: `apps/mod/paket-agenda/components/AgendaEventDialog.vue`

**Interfaces:**
- Calendar props: `events: FcEvent[]`, `editable: boolean`
- Emits: `dates-set` `{ start, end }`, `event-click`, `date-select` `{ start, end, allDay }`, `event-drop` / `event-resize` (manual only)

- [ ] **Step 1: Install deps di `apps/web`**

```bash
cd apps/web && npm install @fullcalendar/core@5.11.5 @fullcalendar/daygrid@5.11.5 @fullcalendar/timegrid@5.11.5 @fullcalendar/list@5.11.5 @fullcalendar/interaction@5.11.5
```

Jangan pasang `@fullcalendar/vue3` (v6). Wrapper sendiri.

- [ ] **Step 2: `AgendaCalendar.vue`**

```vue
<script setup>
/**
 * FullCalendar v5 di-mount ke el; plugins daygrid/timegrid/list/interaction.
 */
import { Calendar } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import idLocale from '@fullcalendar/core/locales/id';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({
  events: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
});
const emit = defineEmits(['dates-set', 'event-click', 'date-select', 'event-change']);

/** Root DOM kalender. */
const el = ref(null);
/** Instance Calendar. */
let cal = null;

onMounted(() => {
  cal = new Calendar(el.value, {
    plugins: [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin],
    locale: idLocale,
    initialView: 'dayGridMonth',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
    },
    height: 'auto',
    selectable: props.editable,
    editable: props.editable,
    events: props.events,
    datesSet(info) {
      emit('dates-set', { start: info.startStr, end: info.endStr });
    },
    eventClick(info) {
      emit('event-click', info.event);
    },
    select(info) {
      emit('date-select', { start: info.startStr, end: info.endStr, allDay: info.allDay });
    },
    eventDrop(info) {
      emit('event-change', info.event);
    },
    eventResize(info) {
      emit('event-change', info.event);
    },
  });
  cal.render();
});

watch(() => props.events, (ev) => {
  if (!cal) return;
  cal.removeAllEvents();
  cal.addEventSource(ev);
}, { deep: true });

onBeforeUnmount(() => { cal?.destroy(); cal = null; });
</script>

<template>
  <div ref="el" class="pa-fc" />
</template>
```

Impor CSS plugin di `paket-agenda.vue` atau CSS modul:

```js
import '@fullcalendar/common/main.css';
import '@fullcalendar/daygrid/main.css';
import '@fullcalendar/timegrid/main.css';
import '@fullcalendar/list/main.css';
```

(Path CSS v5: sesuaikan jika paket memakai struktur berbeda — cek `node_modules/@fullcalendar/*/main.css`.)

- [ ] **Step 3: Dialog + halaman**

- `AgendaEventDialog.vue`: mode `create|edit|view`; field Select paket (dari picklist API), InputText judul, Textarea, DatePicker mulai/selesai, Toggle all-day, Select tahap opsional (boleh kosong v1 jika picklist tahap belum ada — boleh omit tahap di v1 UI dan kirim `paket_tahap_id: null`), Color opsional atau InputText hex.
- `paket-agenda.vue`: `MODULE_ID`, metadata `fw_modules`, keyword, `loadEvents` → `module('paket-agenda','data','list',{ range_start, range_end, keyword })`, `unwrapList`, `useProcReqView` saat klik `source==='tahap'`, dialog untuk manual, `can('agenda_insert')` dll.
- CSS: `.module-paket-agenda`, `.pa-page` (tanpa hardcode padding — rule 31), kartu kalender.

- [ ] **Step 4: Manual UI check**

Buka modul setelah SQL dijalankan user; pastikan month/week/day/list berganti tanpa error console.

- [ ] **Step 5: Commit**

```bash
git add apps/web/package.json apps/web/package-lock.json apps/mod/paket-agenda/
git commit -m "feat(paket-agenda): FullCalendar UI for procurement agenda"
```

---

### Task 6: Modul `vendor-agenda`

**Files:**
- Create: `apps/mod/vendor-agenda/vendor-agenda.ts`
- Create: `apps/mod/vendor-agenda/vendor-agenda.vue`
- Create: `apps/mod/vendor-agenda/vendor-agenda.css`
- Create: `apps/mod/vendor-agenda/components/AgendaCalendar.vue` (salin dari paket-agenda; `editable=false`)
- Create: `apps/mod/vendor-agenda/components/AgendaEventDialog.vue` (view-only)

**Interfaces:**
- Consumes: helpers, `ownVendorId` dari `eprocTahapContext`, `resolveTenantId`
- `data_list` only

- [ ] **Step 1: Handler**

1. Resolve `vendor_id` via `ownVendorId`; jika null → `errValidate` pesan akun belum terhubung penyedia.
2. Subquery / `whereIn` paket_id dari `tender_undangan` where `vendor_id` + `tenant_id`.
3. Query tahap + agenda hanya paket itu; map events; return array.
4. Jangan daftarkan/implementasi mutasi.

- [ ] **Step 2: Vue**

Sama filter/kalender; klik event → dialog baca-saja. Opsional: tombol buka `usePaketPekerjaanView` jika `paket_id` ada.

- [ ] **Step 3: Commit**

```bash
git add apps/mod/vendor-agenda/
git commit -m "feat(vendor-agenda): read-only calendar for joined packages"
```

---

### Task 7: SPEC + CHANGELOG + status desain

**Files:**
- Create: `docs/modules/paket-agenda/SPEC.md`, `CHANGELOG.md`
- Create: `docs/modules/vendor-agenda/SPEC.md`, `CHANGELOG.md`
- Modify: design status already Disetujui; pastikan Plan path benar

- [ ] **Step 1: Tulis SPEC dari template** — isi flow, aktor, tabel dibaca/ditulis, option/action, batas vs `paket-kalender` / `paket-pekerjaan`, pengecualian UI (bukan DataTable).

- [ ] **Step 2: CHANGELOG `Added` bertanggal 2026-10-27**

- [ ] **Step 3: Commit**

```bash
git add docs/modules/paket-agenda/ docs/modules/vendor-agenda/
git commit -m "docs(paket-agenda): SPEC and CHANGELOG for agenda modules"
```

- [ ] **Step 4: Minta konfirmasi eksekusi SQL**

Tampilkan target dari `apps/api/.env` (`DB_HOST`, `DB_NAME`, `DB_PG_SCHEMA`) + daftar:

1. `367_create_paket_agenda.sql`
2. `368_insert_paket-agenda_module.sql`
3. `369_insert_vendor-agenda_module.sql`

Jalankan **hanya** setelah user bilang ya — `./script/run-pg-sql.sh …` berurutan. Lalu minta login ulang.

---

## Spec coverage (self-review)

| Spec requirement | Task |
|------------------|------|
| Campuran tahap + manual | 1, 4, 6 |
| CRUD hanya pengadaan | 3, 4, 5 |
| Vendor read-all manual joined | 3, 6 |
| Semua paket tenant (pengadaan) | 4 |
| FC month/week/day/list | 5 |
| Tabel `paket_agenda` | 2 |
| Dua module_id + RBAC + developer | 3 |
| Tidak ubah paket-kalender / tahap | Global + 4 |
| SPEC/CHANGELOG | 7 |
| Konfirmasi SQL | 7 step 4 |

## Placeholder / consistency check

- Prefiks id `tahap:` / `manual:` konsisten Task 1↔4↔5.
- Action names `agenda_*` / `paket_picklist` konsisten Task 3↔4↔5.
- Ikon `ti ti-calendar-plus` (bukan calendar-event).
- FC v5 + wrapper manual (bukan `@fullcalendar/vue3`).
