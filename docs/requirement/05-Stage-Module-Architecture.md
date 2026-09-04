# Stage Module Architecture (Plug-and-Play) — di atas FW-Integra
## Sistem E-Procurement

| Info Dokumen | Keterangan |
|---|---|
| Versi | 0.8 (Perbaikan gap: komponen harga wajib dihitung otomatis, bukan diskor manual) |
| Tanggal | September 2026 |
| Status | Draft — melengkapi Technical Specification v0.11 |
| Referensi | 04-Technical-Specification.md v0.11, `02-FW-INTEGRA-MODULE-DEVELOPMENT.md` |

> **Perubahan mendasar dari v0.1**: desain sebelumnya mengasumsikan Stage Registry + Orchestrator + Event Bus sebagai lapisan **lintas modul** yang bebas dipanggil dari mana saja. FW-Integra secara eksplisit **melarang** pola ini — modul tidak boleh saling impor kode domain, Vue modul A tidak boleh memanggil `module('modul-b', ...)`, dan backend tidak boleh memanggil handler modul lain secara langsung. Dokumen ini merancang ulang arsitektur plug-and-play agar **tetap "callable dari mana saja" dalam artian yang benar untuk FW-Integra**: setiap tahap tetap modul mandiri berkontrak sama, tapi seluruhnya hidup **di dalam batas modul `eproc-paket`**, dengan titik kontak ke modul lain lewat tabel domain bersama (bukan pemanggilan kode).

---

## 1. Prinsip Desain (Direvisi)

1. **Satu kontrak, banyak implementasi** — tetap berlaku, tidak berubah dari v0.1.
2. **Plug-and-play = internal ke satu `module_id`.** Seluruh tahap (Aanwijzing, MPV, BAFO, BAST, dst.) adalah **sub-handler di dalam `eproc-paket.ts`**, bukan `fw_modules` terpisah. Ini konsisten dengan aturan framework: "kalau logic itu sebenarnya hanya milik satu domain, jangan taruh di `_shared`" — dan sebaliknya, katalog tahap adalah satu domain (siklus hidup paket), bukan domain terpisah-pisah.
3. **"Dipanggil dari mana saja" = dari `option/action` yang sama, konteks yang berbeda.** Karena satu-satunya pintu masuk adalah dispatcher `POST /api/m/eproc-paket/{option}/{action}`, "plug-and-play" berarti: menambah tahap baru = menambah `option` baru yang di-resolve otomatis oleh Stage Registry internal, **tanpa mengubah dispatcher utama**.
4. **Modul lain berinteraksi lewat tabel domain bersama, bukan panggilan kode.** `eproc-tender` (submission vendor), `eproc-evaluasi` (skoring), `eproc-kontrak` (closure) melakukan **query langsung** (Knex) ke tabel yang secara konseptual dimiliki alur tahap (`paket_tahap`, dst.) dari handler mereka sendiri — ini eksplisit diizinkan framework: *"handler modul melakukan query ke tabel lain selama tetap dari modulnya sendiri"*.
5. **Efek samping lewat `fw-notifikasi` dan `fw_log_activity`**, bukan event bus custom — reuse modul framework yang sudah ada, sesuai rekomendasi `02-FW-INTEGRA-MODULE-DEVELOPMENT.md` §14.2.
6. **Registrasi otomatis tetap berlaku**, tapi lingkupnya di dalam file `eproc-paket.ts` + folder `stages/`, bukan lintas `apps/mod/`.

---

## 2. Kontrak Modul Tahap (`StageModule` Interface) — Disesuaikan Konvensi FW

```ts
// apps/mod/eproc-paket/stages/types.ts

interface StageContext {
  tenantId: string;
  paketId: string;
  paketTahapId: string;
  currentUser: { userId: string; groups: string[] }; // dari ctx FW (fw_users.user_id + group aktif)
  knex: Knex;
  tenantConfig: TenantConfigSnapshot;
}

interface StageModule {
  code: string;                    // unik, cocok dengan tahap.code (mis. 'aanwijzing', 'mpv', 'bast')
  name: string;
  category: 'meeting' | 'submission' | 'scoring' | 'closure' | 'approval-doc';
  inputSchema: object;              // JSON Schema field yang diterima action submit
  documentRequirements: string[];
  actorGroups: string[];            // fw_groups yang boleh action di tahap ini (lihat Technical Spec §7)
  producesApproval: boolean;        // true → tutup tahap ini memicu alur approval domain
  uiComponent: string;              // nama komponen Vue di apps/mod/eproc-paket/components/stages/

  onOpen(ctx: StageContext): Promise<void>;
  onSubmit(ctx: StageContext, payload: unknown): Promise<unknown>;
  validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }>;
  onClose(ctx: StageContext): Promise<void>;
  getSummary(ctx: StageContext): Promise<unknown>;
}
```

Perbedaan dari v0.1: `actorGroups` sekarang eksplisit merujuk `fw_groups.group_id` (bukan role generik), dan seluruh akses data lewat `ctx.knex` yang sudah discope tenant — tidak ada asumsi ORM/ODM lain.

---

## 3. Stage Registry — Internal ke `eproc-paket`

```ts
// apps/mod/eproc-paket/stages/registry.ts
class StageRegistry {
  private modules = new Map<string, StageModule>();

  register(mod: StageModule) {
    if (this.modules.has(mod.code)) {
      throw new Error(`Stage module '${mod.code}' sudah terdaftar`);
    }
    this.modules.set(mod.code, mod);
  }

  get(code: string): StageModule {
    const mod = this.modules.get(code);
    if (!mod) throw new Error(`Stage module '${code}' tidak ditemukan`);
    return mod;
  }

  list(): StageModule[] {
    return [...this.modules.values()];
  }
}

export const stageRegistry = new StageRegistry();
```

```ts
// apps/mod/eproc-paket/stages/bootstrap.ts
import { stageRegistry } from './registry';

stageRegistry.register(require('./aanwijzing').default);
stageRegistry.register(require('./prakualifikasi').default);
stageRegistry.register(require('./bidding').default);
stageRegistry.register(require('./beauty-contest').default);
stageRegistry.register(require('./lelang').default);
stageRegistry.register(require('./koreksi-aritmatik').default);
stageRegistry.register(require('./pascakualifikasi').default);
stageRegistry.register(require('./negosiasi').default);
stageRegistry.register(require('./mpv').default);
stageRegistry.register(require('./fppmkl').default);
stageRegistry.register(require('./penetapan-pemenang').default);
stageRegistry.register(require('./sanggah').default);
stageRegistry.register(require('./assign-pic').default);
stageRegistry.register(require('./po-spk').default);
stageRegistry.register(require('./agreement').default);
stageRegistry.register(require('./bast').default);
stageRegistry.register(require('./kick-off').default);
```

Ini **satu-satunya file** yang perlu disentuh saat menambah tahap baru — file ini hidup sepenuhnya di dalam `apps/mod/eproc-paket/`, tidak menyentuh modul lain.

---

## 4. Dispatcher Modul Utama (`eproc-paket.ts`) — Sub-routing ke Stage Registry

Ini bagian terpenting untuk memenuhi aturan FW-Integra "satu pintu API": seluruh interaksi tahap tetap lewat `POST /api/m/eproc-paket/{option}/{action}`, tapi `option = 'stage'` di-sub-route ke modul tahap yang sesuai berdasarkan `stage_code` yang dikirim di params.

```ts
// apps/mod/eproc-paket/eproc-paket.ts
import { stageRegistry } from './stages/registry';
import './stages/bootstrap'; // registrasi seluruh stage module saat load

const moduleDef = {
  async handle(knex, ctx, option, action, params) {
    const actionId = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, actionId);

    switch (`${option}.${action}`) {
      case 'data.list':
        return [];

      case 'paket.list':
        return knex('paket').where({ tenant_id: ctx.tenantId }).select('*');

      case 'paket.insert':
        return createPaketFromUsulan(knex, ctx, params);

      // --- Sub-routing ke Stage Module ---
      case 'stage.open': {
        const instance = await getStageInstance(knex, params.paketTahapId);
        const stageModule = stageRegistry.get(instance.stage_code);
        const stageCtx = buildStageContext(knex, ctx, instance);
        await ctx.authorize(ctx.moduleId, `stage_${instance.stage_code}_open`); // action_id granular per tahap
        await stageModule.onOpen(stageCtx);
        await markStageInstance(knex, instance.id, { status: 'ongoing', opened_at: new Date() });
        return { message: `Tahap ${instance.stage_code} dibuka` };
      }

      case 'stage.submit': {
        const instance = await getStageInstance(knex, params.paketTahapId);
        const stageModule = stageRegistry.get(instance.stage_code);
        const stageCtx = buildStageContext(knex, ctx, instance);
        await ctx.authorize(ctx.moduleId, `stage_${instance.stage_code}_submit`);
        return stageModule.onSubmit(stageCtx, params.payload);
      }

      case 'stage.close': {
        const instance = await getStageInstance(knex, params.paketTahapId);
        const stageModule = stageRegistry.get(instance.stage_code);
        const stageCtx = buildStageContext(knex, ctx, instance);
        await ctx.authorize(ctx.moduleId, `stage_${instance.stage_code}_close`);

        const validation = await stageModule.validateCanClose(stageCtx);
        if (!validation.ok) {
          throw new Error(`ERR_VALIDATE_422: ${validation.reasons.join('; ')}`);
        }
        await stageModule.onClose(stageCtx);
        await markStageInstance(knex, instance.id, { status: 'closed', closed_at: new Date() });

        if (stageModule.producesApproval) {
          await triggerApprovalForStage(knex, ctx, instance); // tulis ke tabel approval domain
        }
        await notifyStageClosed(ctx, instance); // reuse fw-notifikasi

        await activateNextStage(knex, ctx, params.paketId);
        return { message: `Tahap ${instance.stage_code} ditutup, lanjut ke tahap berikutnya` };
      }

      case 'stage.summary': {
        const instance = await getStageInstance(knex, params.paketTahapId);
        const stageModule = stageRegistry.get(instance.stage_code);
        const stageCtx = buildStageContext(knex, ctx, instance);
        return stageModule.getSummary(stageCtx);
      }

      default:
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    }
  },
};

export default moduleDef;
```

### 4.1 Implikasi RBAC Granular per Tahap

Karena setiap tahap punya `actorGroups` berbeda (mis. hanya `pemeriksa-bast` yang boleh `stage.close` untuk tahap `bast`), `action_id` didaftarkan **granular per tahap** di `fw_actions`, bukan hanya `stage_open`/`stage_submit`/`stage_close` generik:

```sql
-- docs/database/script/034_insert_eproc-paket_stage_actions.sql
INSERT INTO {schema}.fw_actions (module_id, action_id, "option", action, description, log)
VALUES
  ('eproc-paket', 'stage_aanwijzing_open',  'stage', 'open',  'Buka tahap aanwijzing', 0),
  ('eproc-paket', 'stage_aanwijzing_submit','stage', 'submit','Submit data aanwijzing', 0),
  ('eproc-paket', 'stage_aanwijzing_close', 'stage', 'close', 'Tutup tahap aanwijzing', 1),
  ('eproc-paket', 'stage_mpv_open',         'stage', 'open',  'Buka tahap MPV', 0),
  ('eproc-paket', 'stage_mpv_submit',       'stage', 'submit','Submit skor MPV', 0),
  ('eproc-paket', 'stage_mpv_close',        'stage', 'close', 'Tutup tahap MPV', 1),
  ('eproc-paket', 'stage_bast_open',        'stage', 'open',  'Buka tahap BAST', 0),
  ('eproc-paket', 'stage_bast_submit',      'stage', 'submit','Submit BAST', 0),
  ('eproc-paket', 'stage_bast_close',       'stage', 'close', 'Approve/tutup BAST', 1)
  -- ... pola sama untuk seluruh 20+ tahap di katalog
ON CONFLICT (module_id, action_id) DO NOTHING;
```

Lalu di-assign ke `fw_group_has_actions` sesuai `actorGroups` masing-masing modul tahap (mis. `stage_bast_close` hanya untuk group `pemeriksa-bast` + `developer`).

> **Catatan penting**: ini artinya `stageModule.actorRoles` di kontrak (§2) bukan sekadar dokumentasi — ia **harus konsisten** dengan apa yang didaftarkan di `fw_group_has_actions`. Saat menambah tahap baru, dua hal harus dikerjakan bersamaan: (a) buat folder modul tahap, (b) tambah baris SQL action + group assignment.

---

## 5. Struktur Folder — Tetap Satu Folder per Tahap, di Dalam Boundary `eproc-paket`

```
apps/mod/eproc-paket/
├── eproc-paket.ts              # dispatcher utama modul (given oleh FW: 1 module = 1 file utama)
├── eproc-paket.vue             # orchestrator halaman utama (given oleh FW)
├── components/
│   └── stages/                  # komponen Vue generik per kategori tahap
│       ├── StageMeetingPanel.vue
│       ├── StageScoringMatrixPanel.vue
│       ├── StageDocumentUploadPanel.vue
│       ├── StageClosureApprovalPanel.vue
│       ├── StageBiddingRoundPanel.vue   # rangkaian ronde e-Bidding (dinamis)
│       └── StageLiveAuctionPanel.vue    # leaderboard realtime untuk Reverse Auction
├── helpers.ts
└── stages/                      # KHUSUS: internal stage modules (BUKAN fw_modules terpisah)
    ├── types.ts
    ├── registry.ts
    ├── bootstrap.ts
    ├── aanwijzing/
    │   ├── index.ts              # export default StageModule
    │   ├── schema.ts
    │   └── service.ts             # query ke aanwijzing, aanwijzing_presensi, dst.
    ├── bidding/
    │   ├── index.ts
    │   ├── schema.ts
    │   └── service.ts             # query ke bidding_ronde, bidding_submission — lihat §6.3
    ├── mpv/
    │   ├── index.ts
    │   ├── schema.ts
    │   └── service.ts             # query ke mpv
    ├── lelang/
    │   ├── index.ts
    │   ├── schema.ts
    │   └── service.ts             # query ke lelang, lelang_bid — lihat §6.3
    ├── bast/
    │   ├── index.ts
    │   ├── schema.ts
    │   └── service.ts             # query ke bast
    └── ... (satu folder per tahap di katalog)
```

**Penting**: folder `stages/` ini secara fisik berada di dalam `apps/mod/eproc-paket/`, sehingga **tidak melanggar** aturan "SQL tidak boleh ditaruh di folder modul" (§3.3 dok. 02) — karena ini kode TypeScript, bukan file `.sql`. Dan karena semuanya di bawah satu `module_id = eproc-paket`, tidak melanggar aturan isolasi antar-modul.

---

## 6. Contoh Implementasi Konkret (Disesuaikan Konvensi FW)

### 6.1 Modul tahap `mpv`

```ts
// apps/mod/eproc-paket/stages/mpv/index.ts
import { StageModule } from '../types';
import schema from './schema';
import * as service from './service';

const mpvStage: StageModule = {
  code: 'mpv',
  name: 'MPV (Matriks Penilaian Vendor)',
  category: 'scoring',
  inputSchema: schema.inputSchema,
  documentRequirements: [],
  actorGroups: ['tim-pengadaan'],
  producesApproval: true,
  uiComponent: 'StageScoringMatrixPanel',

  async onOpen(ctx) {
    await service.initMatrixForCandidates(ctx.knex, ctx.paketId, ctx.paketTahapId);
  },

  async onSubmit(ctx, payload) {
    // payload: { vendorId, scores: [{ criteriaId, score }] }
    return service.saveVendorScore(ctx.knex, ctx.paketTahapId, payload);
  },

  async validateCanClose(ctx) {
    const incomplete = await service.getUnscoredVendors(ctx.knex, ctx.paketTahapId);
    return incomplete.length === 0
      ? { ok: true, reasons: [] }
      : { ok: false, reasons: [`${incomplete.length} vendor belum dinilai lengkap`] };
  },

  async onClose(ctx) {
    await service.computeTotalScores(ctx.knex, ctx.paketTahapId);
  },

  async getSummary(ctx) {
    return service.getRanking(ctx.knex, ctx.paketTahapId);
  },
};

export default mpvStage;
```

```ts
// apps/mod/eproc-paket/stages/mpv/service.ts
import { Knex } from 'knex';

export async function initMatrixForCandidates(knex: Knex, paketId: string, paketTahapId: string) {
  // Kandidat vendor MPV diambil dari peserta yang submit di ronde e-Bidding terakhir milik paket ini
  const candidates = await knex('bidding_submission as bs')
    .join('bidding_ronde as br', 'bs.bidding_ronde_id', 'br.bidding_ronde_id')
    .join('paket_tahap as pt', 'br.paket_tahap_id', 'pt.paket_tahap_id')
    .where('pt.paket_id', paketId)
    .distinct('bs.vendor_id as vendor_id');
  // insert baris mpv kosong per kandidat vendor
  const rows = candidates.map((c) => ({
    paket_tahap_id: paketTahapId,
    vendor_id: c.vendor_id,
    mpv_matriks: JSON.stringify({}),
    mpv_skor_total: null,
    mpv_status: 'draft',
  }));
  if (rows.length) await knex('mpv').insert(rows).onConflict(['paket_tahap_id', 'vendor_id']).ignore();
}

export async function saveVendorScore(knex: Knex, paketTahapId: string, payload: { vendorId: string; scores: unknown }) {
  return knex('mpv')
    .where({ paket_tahap_id: paketTahapId, vendor_id: payload.vendorId })
    .update({ mpv_matriks: JSON.stringify(payload.scores), updated_at: new Date() });
}

export async function getUnscoredVendors(knex: Knex, paketTahapId: string) {
  return knex('mpv').where({ paket_tahap_id: paketTahapId, mpv_status: 'draft' }).select('vendor_id');
}

export async function computeTotalScores(knex: Knex, paketTahapId: string) {
  const rows = await knex('mpv').where({ paket_tahap_id: paketTahapId });
  for (const row of rows) {
    const scores = JSON.parse(row.mpv_matriks);
    const total = Object.values(scores).reduce((a: number, b: number) => a + b, 0);
    await knex('mpv').where({ mpv_id: row.mpv_id }).update({ mpv_skor_total: total, mpv_status: 'scored' });
  }
}

export async function getRanking(knex: Knex, paketTahapId: string) {
  return knex('mpv')
    .where({ paket_tahap_id: paketTahapId })
    .orderBy('mpv_skor_total', 'desc')
    .select('*');
}
```

### 6.2 Modul tahap `bast` — Titik Kontak dengan `eproc-kontrak`

```ts
// apps/mod/eproc-paket/stages/bast/index.ts
import { StageModule } from '../types';
import schema from './schema';
import * as service from './service';

const bastStage: StageModule = {
  code: 'bast',
  name: 'BAST (Berita Acara Serah Terima)',
  category: 'closure',
  inputSchema: schema.inputSchema,
  documentRequirements: ['dokumen_serah_terima'],
  actorGroups: ['tim-pengadaan', 'pemeriksa-bast'],
  producesApproval: true,
  uiComponent: 'StageClosureApprovalPanel',

  async onOpen(ctx) {
    await service.createDraft(ctx.knex, ctx.paketId, ctx.paketTahapId);
  },

  async onSubmit(ctx, payload) {
    return service.submitForReview(ctx.knex, ctx.paketTahapId, payload);
  },

  async validateCanClose(ctx) {
    const status = await service.getReviewStatus(ctx.knex, ctx.paketTahapId);
    return status === 'approved'
      ? { ok: true, reasons: [] }
      : { ok: false, reasons: ['BAST belum disetujui Pemeriksa BAST'] };
  },

  async onClose(ctx) {
    await service.finalize(ctx.knex, ctx.paketTahapId);
  },

  async getSummary(ctx) {
    return service.getStatus(ctx.knex, ctx.paketTahapId);
  },
};

export default bastStage;
```

> **Titik kontak penting**: tabel `bast` yang ditulis modul tahap ini (dari dalam `eproc-paket`) adalah tabel yang **sama** yang disebut sebagai milik `eproc-kontrak` di Technical Spec §6.1. Ini butuh keputusan desain eksplisit — lihat §8 di bawah.

### 6.3 Modul tahap `bidding` — e-Bidding dengan Ronde Dinamis

Tahap ini menggantikan pendekatan lama yang memecah SPH I/SPH II/RFI/RFP/RFQ/BAFO jadi tahap-tahap terpisah dengan tipe hardcode. Sekarang **satu tahap `bidding`** menangani seluruh ronde secara dinamis — jumlah dan jenis ronde dibaca dari tabel `bidding_ronde` (dikonfigurasi Tim Pengadaan), bukan dari cabang kode `if/switch` per jenis ronde.

```ts
// apps/mod/eproc-paket/stages/bidding/index.ts
import { StageModule } from '../types';
import schema from './schema';
import * as service from './service';

const biddingStage: StageModule = {
  code: 'bidding',
  name: 'e-Bidding',
  category: 'submission',
  inputSchema: schema.inputSchema,
  documentRequirements: [], // ditentukan per ronde (bidding_ronde_wajib_dokumen), bukan tetap di level tahap
  actorGroups: ['tim-pengadaan', 'vendor'],
  producesApproval: false,
  uiComponent: 'StageBiddingRoundPanel',

  async onOpen(ctx) {
    // Tidak otomatis membuka ronde manapun — Tim Pengadaan yang memutuskan kapan tiap ronde dibuka (onSubmit type 'buka_ronde')
    await service.ensureDefaultRoundsFromPreset(ctx.knex, ctx.paketTahapId);
  },

  async onSubmit(ctx, payload) {
    switch (payload.type) {
      case 'konfigurasi_ronde':
        return service.saveRoundConfiguration(ctx.knex, ctx.paketTahapId, payload);
      case 'filter_peserta':
        return service.filterParticipants(ctx.knex, payload.bidding_ronde_id, payload.vendorIds, payload.status);
      case 'buka_ronde':
        return service.openRound(ctx.knex, payload.bidding_ronde_id);
      case 'submission':
        return service.submitToRound(ctx.knex, payload.bidding_ronde_id, ctx.currentUser, payload);
      case 'tutup_ronde':
        return service.closeRound(ctx.knex, payload.bidding_ronde_id);
      default:
        throw new Error('ERR_VALIDATE_422: payload.type tidak dikenali');
    }
  },

  async validateCanClose(ctx) {
    const belumTutup = await service.getOpenRounds(ctx.knex, ctx.paketTahapId);
    return belumTutup.length === 0
      ? { ok: true, reasons: [] }
      : { ok: false, reasons: [`${belumTutup.length} ronde masih berjalan, tutup semua ronde dulu`] };
  },

  async onClose(ctx) {
    await service.finalizeAllRounds(ctx.knex, ctx.paketTahapId);
  },

  async getSummary(ctx) {
    return service.getRoundsOverview(ctx.knex, ctx.paketTahapId);
  },
};

export default biddingStage;
```

```ts
// apps/mod/eproc-paket/stages/bidding/service.ts
import { Knex } from 'knex';

export async function saveRoundConfiguration(knex: Knex, paketTahapId: string, cfg: {
  label: string;
  tipeKode: string; // 'informasi' | 'dokumen' | 'harga' | 'final' | tipe kustom lain dari master bidding_tipe_ronde
  wajibDokumen: boolean;
  wajibHarga: boolean;
  ceilingOtomatis: boolean;
  wajibPerbaikanHarga: boolean;
  mulai: Date;
  selesai: Date;
}) {
  const tipe = await knex('bidding_tipe_ronde').where({ bidding_tipe_ronde_kode: cfg.tipeKode }).first();
  if (!tipe) throw new Error(`ERR_VALIDATE_422: tipe ronde '${cfg.tipeKode}' tidak ditemukan di master`);

  const urutanTerakhir = await knex('bidding_ronde')
    .where({ paket_tahap_id: paketTahapId })
    .max('bidding_ronde_urutan as maks')
    .first();

  return knex('bidding_ronde').insert({
    paket_tahap_id: paketTahapId,
    bidding_ronde_urutan: (urutanTerakhir?.maks ?? 0) + 1,
    bidding_ronde_label: cfg.label,
    bidding_tipe_ronde_id: tipe.bidding_tipe_ronde_id,
    bidding_ronde_wajib_dokumen: cfg.wajibDokumen,
    bidding_ronde_wajib_harga: cfg.wajibHarga,
    bidding_ronde_ceiling_otomatis: cfg.ceilingOtomatis,
    bidding_ronde_wajib_perbaikan_harga: cfg.wajibPerbaikanHarga,
    bidding_ronde_mulai: cfg.mulai,
    bidding_ronde_selesai: cfg.selesai,
    bidding_ronde_status: 'draft',
  });
}

export async function filterParticipants(knex: Knex, biddingRondeId: string, vendorIds: string[], status: 'included' | 'excluded') {
  const rows = vendorIds.map((vendorId) => ({
    bidding_ronde_id: biddingRondeId,
    vendor_id: vendorId,
    bidding_ronde_peserta_status: status,
  }));
  return knex('bidding_ronde_peserta')
    .insert(rows)
    .onConflict(['bidding_ronde_id', 'vendor_id'])
    .merge(['bidding_ronde_peserta_status']);
}

export async function openRound(knex: Knex, biddingRondeId: string) {
  return knex('bidding_ronde').where({ bidding_ronde_id: biddingRondeId }).update({ bidding_ronde_status: 'ongoing' });
}

/**
 * Inti fleksibilitas modul ini: tidak ada percabangan "if tipe === 'sph2' maka ..." —
 * seluruh perilaku ronde (wajib dokumen/harga, ceiling, wajib perbaikan harga) dibaca
 * dari konfigurasi baris `bidding_ronde`, berlaku sama untuk tipe ronde apa pun,
 * termasuk tipe kustom yang belum ada saat kode ini ditulis.
 */
export async function submitToRound(
  knex: Knex,
  biddingRondeId: string,
  currentUser: { userId: string },
  payload: { harga?: number; tkdn?: number; dokumen?: { jenis: string; url: string }[] }
) {
  return knex.transaction(async (trx) => {
    const ronde = await trx('bidding_ronde').where({ bidding_ronde_id: biddingRondeId }).forUpdate().first();
    if (ronde.bidding_ronde_status !== 'ongoing') {
      throw new Error('ERR_VALIDATE_422: Ronde tidak sedang berjalan');
    }

    const vendorId = await resolveVendorIdFromUser(trx, currentUser.userId);

    const peserta = await trx('bidding_ronde_peserta')
      .where({ bidding_ronde_id: biddingRondeId, vendor_id: vendorId })
      .first();
    if (peserta && peserta.bidding_ronde_peserta_status === 'excluded') {
      throw new Error('ERR_FORBIDDEN_403: Vendor tidak diikutsertakan pada ronde ini');
    }

    if (ronde.bidding_ronde_wajib_dokumen && !payload.dokumen?.length) {
      throw new Error('ERR_VALIDATE_422: Ronde ini wajib melampirkan dokumen');
    }
    if (ronde.bidding_ronde_wajib_harga && payload.harga == null) {
      throw new Error('ERR_VALIDATE_422: Ronde ini wajib mengisi harga');
    }

    if (ronde.bidding_ronde_ceiling_otomatis && payload.harga != null) {
      const rondeSebelumnya = await getPreviousRound(trx, ronde);
      if (rondeSebelumnya) {
        const hargaTerendahSebelumnya = await getLowestPriceInRound(trx, rondeSebelumnya.bidding_ronde_id);
        if (hargaTerendahSebelumnya != null && payload.harga > hargaTerendahSebelumnya) {
          throw new Error(`ERR_VALIDATE_422: Harga tidak boleh melebihi ${hargaTerendahSebelumnya} (ceiling ronde sebelumnya)`);
        }
      }
    }

    if (ronde.bidding_ronde_wajib_perbaikan_harga && payload.harga != null) {
      const hargaSayaSebelumnya = await getOwnPreviousPrice(trx, ronde, vendorId);
      if (hargaSayaSebelumnya != null && payload.harga >= hargaSayaSebelumnya) {
        throw new Error(`ERR_VALIDATE_422: Harga harus lebih rendah dari penawaran Anda sebelumnya (${hargaSayaSebelumnya})`);
      }
    }

    const [submission] = await trx('bidding_submission')
      .insert({
        bidding_ronde_id: biddingRondeId,
        vendor_id: vendorId,
        bidding_submission_harga: payload.harga ?? null,
        bidding_submission_tkdn: payload.tkdn ?? null,
        bidding_submission_disegel: ronde.bidding_ronde_wajib_harga, // harga disegel hingga ronde ditutup
        bidding_submission_dikirim_pada: new Date(),
      })
      .returning('*');

    if (payload.dokumen?.length) {
      await trx('bidding_submission_dokumen').insert(
        payload.dokumen.map((d) => ({
          bidding_submission_id: submission.bidding_submission_id,
          bidding_submission_dokumen_jenis: d.jenis,
          bidding_submission_dokumen_url: d.url,
        }))
      );
    }

    return submission;
  });
}

export async function closeRound(knex: Knex, biddingRondeId: string) {
  return knex('bidding_ronde').where({ bidding_ronde_id: biddingRondeId }).update({ bidding_ronde_status: 'closed' });
}

export async function getOpenRounds(knex: Knex, paketTahapId: string) {
  return knex('bidding_ronde').where({ paket_tahap_id: paketTahapId, bidding_ronde_status: 'ongoing' });
}

export async function finalizeAllRounds(knex: Knex, paketTahapId: string) {
  return knex('bidding_ronde').where({ paket_tahap_id: paketTahapId }).update({ bidding_ronde_status: 'closed' });
}

export async function getRoundsOverview(knex: Knex, paketTahapId: string) {
  return knex('bidding_ronde')
    .where({ paket_tahap_id: paketTahapId })
    .orderBy('bidding_ronde_urutan', 'asc');
}

export async function ensureDefaultRoundsFromPreset(knex: Knex, paketTahapId: string) {
  // Opsional: bila metode punya preset ronde default (mis. dari konfigurasi metode di eproc-config-engine),
  // salin preset itu ke bidding_ronde saat tahap pertama kali dibuka. Tim Pengadaan tetap bisa mengubahnya
  // sebelum ronde pertama benar-benar dibuka (bidding_ronde_status masih 'draft').
}

async function getPreviousRound(knex: Knex, ronde: { paket_tahap_id: string; bidding_ronde_urutan: number }) {
  return knex('bidding_ronde')
    .where({ paket_tahap_id: ronde.paket_tahap_id })
    .andWhere('bidding_ronde_urutan', '<', ronde.bidding_ronde_urutan)
    .orderBy('bidding_ronde_urutan', 'desc')
    .first();
}

async function getLowestPriceInRound(knex: Knex, biddingRondeId: string) {
  const row = await knex('bidding_submission')
    .where({ bidding_ronde_id: biddingRondeId })
    .whereNotNull('bidding_submission_harga')
    .min('bidding_submission_harga as terendah')
    .first();
  return row?.terendah ?? null;
}

async function getOwnPreviousPrice(knex: Knex, ronde: { paket_tahap_id: string; bidding_ronde_urutan: number }, vendorId: string) {
  const rondeSebelumnya = await getPreviousRound(knex, ronde);
  if (!rondeSebelumnya) return null;
  const row = await knex('bidding_submission')
    .where({ bidding_ronde_id: rondeSebelumnya.bidding_ronde_id, vendor_id: vendorId })
    .first();
  return row?.bidding_submission_harga ?? null;
}

async function resolveVendorIdFromUser(knex: Knex, userId: string) {
  const row = await knex('vendor_user').where({ user_id: userId }).first();
  if (!row) throw new Error('ERR_FORBIDDEN_403: user tidak terhubung ke vendor manapun');
  return row.vendor_id;
}
```

**Catatan desain penting**:
- Tidak ada satu pun `if (tipe === 'sph2')` atau sejenisnya di kode ini — seluruh perilaku ronde murni data-driven dari kolom-kolom `bidding_ronde`. Menambah tipe ronde baru (mis. "presentasi teknis" atau nama lain sesuai kebutuhan tenant) cukup insert baris baru ke master `bidding_tipe_ronde`, **tanpa mengubah kode ini sama sekali**.
- `saveRoundConfiguration` menghitung `bidding_ronde_urutan` otomatis dari ronde terakhir — mendukung penambahan ronde baru di tengah proses (pola "Create new round" ala SAP Ariba), bukan cuma di awal.
- Validasi ceiling dan wajib-perbaikan-harga sama-sama dijalankan di dalam transaksi dengan row-lock (`forUpdate()`), pola yang sama seperti modul `lelang` di §6.4 — karena keduanya sama-sama rawan race condition saat submission bersamaan.
- `bidding_submission_disegel` otomatis `true` untuk ronde bertipe harga — harga tidak terlihat siapa pun (termasuk Tim Pengadaan) sampai ronde ditutup, konsisten dengan prinsip sealed bid di FSD-5.2.

### 6.4 Modul tahap `lelang` — Reverse Auction dengan Validasi Real-time

Tahap ini paling berbeda dari tahap lain karena melibatkan **banyak submit berulang dalam jendela waktu pendek** (bukan satu kali submit per vendor seperti ronde e-Bidding biasa), validasi harga yang harus konsisten meski diakses concurrent oleh banyak vendor sekaligus, dan mekanisme **anti-sniping** (perpanjangan otomatis).

```ts
// apps/mod/eproc-paket/stages/lelang/index.ts
import { StageModule } from '../types';
import schema from './schema';
import * as service from './service';

const lelangStage: StageModule = {
  code: 'lelang',
  name: 'Reverse Auction (Lelang)',
  category: 'submission',
  inputSchema: schema.inputSchema,
  documentRequirements: [],
  actorGroups: ['tim-pengadaan', 'vendor'],
  producesApproval: false, // hasil lelang hanya jadi INPUT ke Penetapan Pemenang, bukan approval tersendiri
  uiComponent: 'StageLiveAuctionPanel',

  async onOpen(ctx) {
    // dipanggil orchestrator saat waktunya tiba (lelang_mulai) — bukan saat Tim Pengadaan submit konfigurasi
    await service.activateAuction(ctx.knex, ctx.paketTahapId);
  },

  async onSubmit(ctx, payload) {
    // payload: { type: 'konfigurasi' } → hanya tim-pengadaan, dipanggil sebelum onOpen
    // payload: { type: 'bid', harga } → hanya vendor, dipanggil selama lelang_status = 'ongoing'
    if (payload.type === 'konfigurasi') {
      return service.saveConfiguration(ctx.knex, ctx.paketTahapId, payload);
    }
    if (payload.type === 'bid') {
      return service.submitBid(ctx.knex, ctx.paketTahapId, ctx.currentUser, payload.harga);
    }
    throw new Error('ERR_VALIDATE_422: payload.type tidak dikenali');
  },

  async validateCanClose(ctx) {
    const state = await service.getAuctionState(ctx.knex, ctx.paketTahapId);
    if (state.lelang_status !== 'ongoing') {
      return { ok: false, reasons: ['Lelang belum dibuka atau sudah ditutup'] };
    }
    const now = new Date();
    if (now < state.lelang_selesai_aktual) {
      return { ok: false, reasons: [`Lelang masih berjalan hingga ${state.lelang_selesai_aktual.toISOString()}`] };
    }
    return { ok: true, reasons: [] };
  },

  async onClose(ctx) {
    await service.finalizeAuction(ctx.knex, ctx.paketTahapId);
    // Hasil akhir (ranking harga lelang) dibaca oleh tahap Penetapan Pemenang berikutnya
    // sebagai salah satu evaluasi_formula_kode = 'reverse_auction_lowest' (Technical Spec §6.1)
  },

  async getSummary(ctx) {
    // dipanggil untuk leaderboard — perilaku berbeda tergantung siapa yang meminta (Tim Pengadaan vs Vendor)
    // dan lelang_mode_visibilitas yang dikonfigurasi (lihat service.getLeaderboard)
    return service.getLeaderboard(ctx.knex, ctx.paketTahapId, ctx.currentUser);
  },
};

export default lelangStage;
```

```ts
// apps/mod/eproc-paket/stages/lelang/service.ts
import { Knex } from 'knex';

const AUCTION_FORMAT_DEFAULT = 'english'; // MVP: hanya English Reverse Auction diimplementasikan penuh

export async function saveConfiguration(knex: Knex, paketTahapId: string, cfg: {
  format?: string;
  hargaPembuka: number;
  hargaReserve?: number;
  penurunanTipe: 'nominal' | 'persentase';
  penurunanMinimal: number;
  mulai: Date;
  selesaiTerjadwal: Date;
  perpanjanganMenit: number;
  modeVisibilitas: 'harga_penuh' | 'rank_saja' | 'anonim';
}) {
  return knex('lelang').insert({
    paket_tahap_id: paketTahapId,
    lelang_format: cfg.format ?? AUCTION_FORMAT_DEFAULT,
    lelang_harga_pembuka: cfg.hargaPembuka,
    lelang_harga_reserve: cfg.hargaReserve ?? null,
    lelang_penurunan_tipe: cfg.penurunanTipe,
    lelang_penurunan_minimal: cfg.penurunanMinimal,
    lelang_mulai: cfg.mulai,
    lelang_selesai_terjadwal: cfg.selesaiTerjadwal,
    lelang_selesai_aktual: cfg.selesaiTerjadwal, // awalnya sama, bisa mundur akibat perpanjangan
    lelang_perpanjangan_menit: cfg.perpanjanganMenit,
    lelang_mode_visibilitas: cfg.modeVisibilitas,
    lelang_status: 'scheduled',
  });
}

export async function activateAuction(knex: Knex, paketTahapId: string) {
  await knex('lelang').where({ paket_tahap_id: paketTahapId }).update({ lelang_status: 'ongoing' });
}

export async function getAuctionState(knex: Knex, paketTahapId: string) {
  return knex('lelang').where({ paket_tahap_id: paketTahapId }).first();
}

/**
 * Inti validasi reverse auction. Dijalankan di dalam transaksi Knex agar aman dari
 * race condition saat >1 vendor submit bid nyaris bersamaan (dua bid tidak boleh
 * lolos validasi "lebih rendah dari bid terendah saat ini" terhadap harga yang sama).
 */
export async function submitBid(knex: Knex, paketTahapId: string, currentUser: { userId: string }, harga: number) {
  return knex.transaction(async (trx) => {
    const state = await trx('lelang').where({ paket_tahap_id: paketTahapId }).forUpdate().first();

    if (state.lelang_status !== 'ongoing') {
      throw new Error('ERR_VALIDATE_422: Lelang tidak sedang berjalan');
    }
    const now = new Date();
    if (now > state.lelang_selesai_aktual) {
      throw new Error('ERR_VALIDATE_422: Waktu lelang sudah berakhir');
    }

    const vendorId = await resolveVendorIdFromUser(trx, currentUser.userId); // lihat Technical Spec §6.2.1

    const lowestBid = await trx('lelang_bid')
      .where({ lelang_id: state.lelang_id })
      .orderBy('lelang_bid_harga', 'asc')
      .first();

    const batasAtas = lowestBid ? lowestBid.lelang_bid_harga : state.lelang_harga_pembuka;
    const minimalPenurunan = state.lelang_penurunan_tipe === 'persentase'
      ? batasAtas * (state.lelang_penurunan_minimal / 100)
      : state.lelang_penurunan_minimal;

    if (harga > batasAtas - minimalPenurunan) {
      throw new Error(
        `ERR_VALIDATE_422: Bid harus lebih rendah dari ${batasAtas} dikurangi minimal penurunan ${minimalPenurunan}`
      );
    }

    // Anti-sniping: bila bid masuk dalam jendela menit terakhir, perpanjang lelang_selesai_aktual
    const jendelaMs = state.lelang_perpanjangan_menit * 60 * 1000;
    const memicuPerpanjangan = state.lelang_selesai_aktual.getTime() - now.getTime() <= jendelaMs;
    if (memicuPerpanjangan) {
      const selesaiBaru = new Date(now.getTime() + jendelaMs);
      await trx('lelang').where({ lelang_id: state.lelang_id }).update({ lelang_selesai_aktual: selesaiBaru });
    }

    await trx('lelang_bid').insert({
      lelang_id: state.lelang_id,
      vendor_id: vendorId,
      lelang_bid_harga: harga,
      lelang_bid_waktu: now,
      lelang_bid_memicu_perpanjangan: memicuPerpanjangan,
    });

    await recomputeRanks(trx, state.lelang_id);

    // TODO (lihat Technical Spec §12.2, open item realtime): broadcast update leaderboard
    // ke seluruh vendor yang connect ke tahap ini — mekanisme (WebSocket/polling) masih
    // [TBD-framework]. Untuk MVP fallback, cukup andalkan endpoint getLeaderboard yang
    // di-poll frontend setiap beberapa detik selama lelang_status = 'ongoing'.

    return { ok: true, memicuPerpanjangan };
  });
}

async function recomputeRanks(trx: Knex.Transaction, lelangId: string) {
  const bids = await trx('lelang_bid').where({ lelang_id: lelangId }).orderBy('lelang_bid_harga', 'asc');
  for (let i = 0; i < bids.length; i++) {
    await trx('lelang_bid').where({ lelang_bid_id: bids[i].lelang_bid_id }).update({ lelang_bid_rank: i + 1 });
  }
}

export async function getLeaderboard(knex: Knex, paketTahapId: string, currentUser: { userId: string; groups: string[] }) {
  const state = await getAuctionState(knex, paketTahapId);
  const isInternal = currentUser.groups.includes('tim-pengadaan') || currentUser.groups.includes('admin-sistem');

  const bids = await knex('lelang_bid')
    .where({ lelang_id: state.lelang_id })
    .orderBy('lelang_bid_harga', 'asc');

  if (isInternal) {
    // Tim Pengadaan/Admin selalu melihat detail penuh (harga + identitas vendor) apa pun mode visibilitas
    return bids;
  }

  const vendorId = await resolveVendorIdFromUser(knex, currentUser.userId);
  const ownBid = bids.find((b) => b.vendor_id === vendorId);

  switch (state.lelang_mode_visibilitas) {
    case 'harga_penuh':
      // vendor melihat harga terendah saat ini + rank, tanpa identitas vendor lain
      return {
        hargaTerendahSaatIni: bids[0]?.lelang_bid_harga ?? state.lelang_harga_pembuka,
        rankSaya: ownBid?.lelang_bid_rank ?? null,
        bidSaya: ownBid?.lelang_bid_harga ?? null,
      };
    case 'rank_saja':
    case 'anonim':
      // vendor hanya melihat peringkatnya sendiri, tidak ada info harga/identitas vendor lain sama sekali
      return {
        rankSaya: ownBid?.lelang_bid_rank ?? null,
        totalPeserta: state.lelang_mode_visibilitas === 'anonim' ? undefined : bids.length,
        bidSaya: ownBid?.lelang_bid_harga ?? null,
      };
    default:
      throw new Error(`ERR_VALIDATE_422: mode visibilitas tidak dikenali`);
  }
}

export async function finalizeAuction(knex: Knex, paketTahapId: string) {
  await knex('lelang').where({ paket_tahap_id: paketTahapId }).update({ lelang_status: 'closed' });
}

async function resolveVendorIdFromUser(knex: Knex, userId: string) {
  const row = await knex('vendor_user').where({ user_id: userId }).first();
  if (!row) throw new Error('ERR_FORBIDDEN_403: user tidak terhubung ke vendor manapun');
  return row.vendor_id;
}
```

**Catatan desain penting**:
- Validasi bid (`submitBid`) dijalankan di dalam **transaksi dengan row lock** (`forUpdate()`) untuk mencegah dua vendor lolos validasi terhadap harga terendah yang sama secara bersamaan (race condition khas sistem bidding real-time).
- Perhitungan ulang rank (`recomputeRanks`) dilakukan setiap kali ada bid baru — untuk volume peserta lelang yang wajar (puluhan vendor per paket), pendekatan ini cukup efisien tanpa perlu optimasi lanjutan di MVP.
- Mekanisme dorong pembaruan leaderboard ke seluruh vendor yang sedang menonton (`broadcast`) masih **`[TBD-framework]`** — lihat Technical Spec §12.2. Kode di atas tetap benar secara fungsional tanpa realtime push (vendor polling `getSummary`/leaderboard secara berkala), hanya kurang optimal dari sisi pengalaman pengguna dibanding push realtime.
- `resolveVendorIdFromUser` memakai pola yang sama dengan resolusi identitas vendor di Technical Spec §6.2.1 — konsisten dengan modul `eproc-vendor`.

---

## 7. Formula Registry — Mesin Metode Evaluasi (`eproc-evaluasi`)

Selaras dengan prinsip Stage Registry (§3), **penentuan pemenang juga dirancang sebagai plug-in registry** — bukan `if/switch` per jenis formula. Bedanya: Formula Registry hidup di dalam modul `eproc-evaluasi` (bukan `eproc-paket`), karena perhitungan formula adalah operasi lintas-tahap (dipanggil setelah e-Bidding/evaluasi selesai, dikonsumsi oleh tahap Penetapan Pemenang), bukan bagian dari lifecycle satu tahap tunggal.

### 7.1 Kontrak Modul Formula

```ts
// apps/mod/eproc-evaluasi/formulas/types.ts

interface FormulaContext {
  tenantId: string;
  paketId: string;
  evaluasiMetodeId: string;
  knex: Knex;
}

interface FormulaResult {
  vendorId: string;
  nilaiAkhir: number;
  detail: Record<string, unknown>; // rincian perhitungan untuk transparansi/audit
}

interface EvaluationFormulaModule {
  code: string;              // cocok dengan evaluasi_formula.evaluasi_formula_kode
  name: string;
  requiresComponents: boolean; // true untuk weighted_scoring — butuh evaluasi_metode_komponen
  higherIsBetter: boolean;     // true: nilai_akhir tertinggi menang (weighted_scoring) — false: terendah menang (lowest_price, hea_tkdn)

  compute(ctx: FormulaContext): Promise<FormulaResult[]>;
}
```

### 7.2 Formula Registry & Bootstrap

```ts
// apps/mod/eproc-evaluasi/formulas/registry.ts
class FormulaRegistry {
  private modules = new Map<string, EvaluationFormulaModule>();
  register(mod: EvaluationFormulaModule) { this.modules.set(mod.code, mod); }
  get(code: string): EvaluationFormulaModule {
    const mod = this.modules.get(code);
    if (!mod) throw new Error(`Formula '${code}' tidak ditemukan`);
    return mod;
  }
}
export const formulaRegistry = new FormulaRegistry();
```

```ts
// apps/mod/eproc-evaluasi/formulas/bootstrap.ts
import { formulaRegistry } from './registry';

formulaRegistry.register(require('./lowest-price').default);
formulaRegistry.register(require('./weighted-scoring').default); // juga dipakai untuk preset QCBS
formulaRegistry.register(require('./hea-tkdn').default);
formulaRegistry.register(require('./mpv-adapter').default);
formulaRegistry.register(require('./fppmkl-adapter').default);
formulaRegistry.register(require('./reverse-auction-adapter').default);
```

> **Catatan**: `mpv-adapter`, `fppmkl-adapter`, `reverse-auction-adapter` bukan formula hitung baru — ketiganya adalah *adapter tipis* yang membaca hasil yang sudah dihitung modul tahap terkait (`mpv.mpv_skor_total`, `fppmkl.fppmkl_skor_total`, `lelang_bid.lelang_bid_rank`) dan memetakannya ke bentuk `FormulaResult` yang seragam, agar Penetapan Pemenang (§7.4) dapat memperlakukan seluruh formula secara konsisten tanpa peduli asal datanya.

### 7.3 Contoh Implementasi: `lowest_price` dan `weighted_scoring`

```ts
// apps/mod/eproc-evaluasi/formulas/lowest-price.ts
import { EvaluationFormulaModule } from './types';
import { computeHargaOtomatisScores } from './helpers/harga-otomatis';

/**
 * Secara matematis, formula ini identik dengan `weighted_scoring` berbobot 100% pada
 * komponen harga_otomatis (lihat FSD-5.4.1) — disediakan sebagai formula tersendiri
 * murni untuk kemudahan UI (Tim Pengadaan tidak perlu menyusun komponen sama sekali
 * bila memang hanya ingin harga terendah menang), memakai helper yang sama persis.
 */
const lowestPrice: EvaluationFormulaModule = {
  code: 'lowest_price',
  name: 'Harga Terendah',
  requiresComponents: false,
  higherIsBetter: false,

  async compute(ctx) {
    const skorHargaPerVendor = await computeHargaOtomatisScores(ctx.knex, ctx.paketId);

    return skorHargaPerVendor.map(({ vendorId, harga }) => ({
      vendorId,
      nilaiAkhir: harga, // higherIsBetter: false → ranking langsung berdasar nilai harga asli (bukan skor 0-100)
      detail: { harga },
    }));
  },
};

export default lowestPrice;
```

```ts
// apps/mod/eproc-evaluasi/formulas/weighted-scoring.ts
import { EvaluationFormulaModule } from './types';
import { computeHargaOtomatisScores } from './helpers/harga-otomatis';

const weightedScoring: EvaluationFormulaModule = {
  code: 'weighted_scoring',
  name: 'Weighted Scoring (mencakup Harga Terendah & QCBS sebagai kasus khusus bobot)',
  requiresComponents: true,
  higherIsBetter: true,

  async compute(ctx) {
    const komponen = await ctx.knex('evaluasi_metode_komponen')
      .where({ evaluasi_metode_id: ctx.evaluasiMetodeId })
      .orderBy('evaluasi_metode_komponen_urutan', 'asc');

    // Business rule (Technical Spec §7.3): total bobot komponen skor harus 100 —
    // divalidasi saat konfigurasi disimpan (evaluasi_metode_komponen_insert),
    // di sini diasumsikan sudah valid.

    const komponenManual = komponen.filter((k) => k.evaluasi_metode_komponen_sumber === 'manual');
    const komponenHargaOtomatis = komponen.filter((k) => k.evaluasi_metode_komponen_sumber === 'harga_otomatis');

    const skorManual = await ctx.knex('evaluasi_skor')
      .where({ paket_id: ctx.paketId })
      .whereIn('evaluasi_metode_komponen_id', komponenManual.map((k) => k.evaluasi_metode_komponen_id));

    // Komponen harga_otomatis TIDAK dibaca dari evaluasi_skor (tidak boleh dientri manual) —
    // dihitung langsung dari harga penawaran sesungguhnya via rumus normalisasi standar:
    // Skor Harga = (Harga Terendah / Harga Vendor Ini) × 100
    const skorHargaPerVendor = await computeHargaOtomatisScores(ctx.knex, ctx.paketId);

    const vendorIds = [...new Set([
      ...skorManual.map((s) => s.vendor_id),
      ...skorHargaPerVendor.map((s) => s.vendorId),
    ])];

    return vendorIds.map((vendorId) => {
      const skorVendorManual = skorManual.filter((s) => s.vendor_id === vendorId);
      const skorHargaVendor = skorHargaPerVendor.find((s) => s.vendorId === vendorId);
      const detail: Record<string, number> = {};
      let gugur = false;
      let nilaiAkhir = 0;

      for (const k of komponenManual) {
        const s = skorVendorManual.find((x) => x.evaluasi_metode_komponen_id === k.evaluasi_metode_komponen_id);
        const nilai = s?.evaluasi_skor_nilai ?? 0;
        detail[k.evaluasi_metode_komponen_nama] = nilai;

        if (k.evaluasi_metode_komponen_tipe === 'pass_fail' && nilai === 0) {
          gugur = true; // komponen pass/fail bernilai 0 = gugur, tidak masuk perhitungan bobot
        }
        if (k.evaluasi_metode_komponen_tipe === 'skor' && k.evaluasi_metode_komponen_bobot) {
          nilaiAkhir += nilai * (k.evaluasi_metode_komponen_bobot / 100);
        }
      }

      for (const k of komponenHargaOtomatis) {
        const skorHarga = skorHargaVendor?.skor ?? 0; // 0 bila vendor ini tidak submit harga sama sekali
        detail[k.evaluasi_metode_komponen_nama] = skorHarga;
        nilaiAkhir += skorHarga * (k.evaluasi_metode_komponen_bobot / 100);
      }

      return { vendorId, nilaiAkhir: gugur ? -1 : nilaiAkhir, detail: { ...detail, gugur } };
    });
  },
};

export default weightedScoring;
```

```ts
// apps/mod/eproc-evaluasi/formulas/helpers/harga-otomatis.ts
import { Knex } from 'knex';

/**
 * Rumus normalisasi standar untuk komponen harga dalam Weighted Scoring:
 * Skor Harga = (Harga Terendah di antara vendor / Harga Penawaran Vendor Ini) × 100
 * Vendor dengan harga terendah otomatis mendapat skor 100; vendor lain proporsional lebih rendah.
 * Ini berlaku sama persis untuk profil "Harga Terendah" (bobot 100%), "Standar 30:70",
 * "Jasa 40:60", atau kombinasi bobot apa pun lainnya — tidak ada percabangan kode per profil.
 */
export async function computeHargaOtomatisScores(knex: Knex, paketId: string) {
  const rows = await knex('bidding_submission as bs')
    .join('bidding_ronde as br', 'bs.bidding_ronde_id', 'br.bidding_ronde_id')
    .join('paket_tahap as pt', 'br.paket_tahap_id', 'pt.paket_tahap_id')
    .where('pt.paket_id', paketId)
    .andWhere('br.bidding_ronde_wajib_harga', true)
    .whereNotNull('bs.bidding_submission_harga')
    .select('bs.vendor_id', 'bs.bidding_submission_harga', 'br.bidding_ronde_urutan')
    .orderBy('br.bidding_ronde_urutan', 'desc');

  const hargaTerakhirPerVendor = new Map<string, number>();
  for (const row of rows) {
    if (!hargaTerakhirPerVendor.has(row.vendor_id)) {
      hargaTerakhirPerVendor.set(row.vendor_id, row.bidding_submission_harga); // ronde harga paling terakhir
    }
  }

  const hargaTerendah = Math.min(...hargaTerakhirPerVendor.values());

  return [...hargaTerakhirPerVendor.entries()].map(([vendorId, harga]) => ({
    vendorId,
    skor: (hargaTerendah / harga) * 100,
    harga,
  }));
}
```

**Inti fleksibilitas**: preset **QCBS** (Quality Cost Based Selection) dan **Harga Terendah** dari dokumen riset tidak butuh kode terpisah — cukup buat baris `evaluasi_metode` baru berformula `weighted_scoring` dengan kombinasi bobot berbeda: "Standar" (Teknis 30 manual + Harga 70 harga_otomatis), "Jasa" (Teknis 40 manual + Harga 60 harga_otomatis), "QCBS Konsultan" (Kualitas 70 + Harga 30), atau "Harga Terendah" (Harga 100 harga_otomatis saja, tanpa komponen manual sama sekali). Tidak ada satu baris kode pun yang membedakan keempatnya — murni perbedaan **konfigurasi bobot** yang diinput bebas, persis seperti insight di FSD-5.4.1. Fungsi `computeHargaOtomatisScores` juga direuse oleh formula `lowest_price` (§7.3 sebelumnya) — kedua formula pada akhirnya membaca sumber harga yang sama.

### 7.4 Konsumsi oleh Tahap Penetapan Pemenang

```ts
// apps/mod/eproc-paket/stages/penetapan-pemenang/service.ts (potongan relevan)
import { formulaRegistry } from '../../../eproc-evaluasi/formulas/registry';
// Catatan: ini SATU-SATUNYA titik di mana eproc-paket "memanggil" logic eproc-evaluasi secara langsung.
// Karena formulaRegistry murni fungsi kalkulasi (tanpa DB write ke tabel milik eproc-evaluasi selain
// evaluasi_hasil yang memang milik bersama), ini diperlakukan sebagai shared computation helper,
// bukan pemanggilan handler modul lain — konsisten dengan pola _shared di 02-FW-INTEGRA-MODULE-DEVELOPMENT.md §11.1.

export async function computeAndSnapshotResults(knex: Knex, paketId: string, evaluasiMetodeId: string) {
  const metode = await knex('evaluasi_metode').where({ evaluasi_metode_id: evaluasiMetodeId }).first();
  const formula = await knex('evaluasi_formula').where({ evaluasi_formula_id: metode.evaluasi_formula_id }).first();
  const module = formulaRegistry.get(formula.evaluasi_formula_kode);

  const hasil = await module.compute({ tenantId: metode.tenant_id, paketId, evaluasiMetodeId, knex });

  const terurut = [...hasil].sort((a, b) =>
    module.higherIsBetter ? b.nilaiAkhir - a.nilaiAkhir : a.nilaiAkhir - b.nilaiAkhir
  );

  const rows = terurut.map((h, i) => ({
    paket_id: paketId,
    vendor_id: h.vendorId,
    evaluasi_hasil_nilai_akhir: h.nilaiAkhir,
    evaluasi_hasil_rank: i + 1,
    evaluasi_hasil_detail: JSON.stringify(h.detail),
    evaluasi_hasil_dihitung_pada: new Date(),
  }));

  return knex('evaluasi_hasil').insert(rows); // snapshot — baris baru tiap kali dihitung ulang, tidak overwrite
}
```

**Catatan desain**: fungsi ini sengaja diletakkan di `eproc-paket/stages/penetapan-pemenang/service.ts` (bukan di dalam `eproc-evaluasi`) karena yang membutuhkan hasil akhir adalah tahap Penetapan Pemenang itu sendiri — pola ini sama dengan titik kontak lain yang dibahas di §8 (dokumen ini bagian bawah): kode boleh membaca/menulis tabel milik modul lain dari dalam `eproc-paket`, selama lewat query langsung (bukan memanggil handler `eproc-evaluasi.ts`). `formulaRegistry` di sini diperlakukan sebagai pure function/helper (tidak melakukan I/O ke luar tabel `evaluasi_*` yang memang dibaca), bukan pemanggilan lintas-handler yang dilarang framework.

---

## 8. Keputusan Desain: Siapa Pemilik Tabel Closure (PO/SPK, Agreement, BAST, Kick Off)?

Ada tegangan antara dua kebutuhan:
- Method & Stage Engine (di `eproc-paket`) perlu **mengorkestrasi** tahap PO/SPK → Agreement → BAST → Kick Off sebagai bagian dari alur paket.
- Domain kontrak (Legal handoff, repository versioning) secara bisnis adalah tanggung jawab `eproc-kontrak` (FSD v0.3 Modul 7).

**Rekomendasi**: 

1. **`eproc-paket`** memiliki tabel **orkestrasi status tahap** (`paket_tahap` — kapan tahap dibuka/ditutup, siapa yang menutup). Ini murni tentang *state machine* paket.
2. **`eproc-kontrak`** memiliki tabel **konten domain kontrak** (`po_spk`, `agreement`, `bast`, `kick_off`, `kontrak_versi`) — data bisnis sesungguhnya.
3. Modul tahap `po-spk`/`agreement`/`bast`/`kick-off` di dalam `stages/` milik `eproc-paket` **menulis ke tabel `eproc-kontrak`** lewat query Knex langsung (diizinkan framework, §1 poin 4) — **service.ts** pada folder tahap tersebut melakukan `knex('bast').insert(...)`, bukan memanggil handler `eproc-kontrak.ts`.
4. Sebaliknya, **halaman Vue `eproc-kontrak.vue`** (untuk Legal melihat/mengelola repository kontrak secara independen dari alur paket) membaca tabel yang sama lewat action miliknya sendiri (`eproc-kontrak.ts` men-query `bast` dari handler-nya sendiri).
5. **Dokumentasikan dualitas ini secara eksplisit** di `SPEC.md` kedua modul: `eproc-paket/SPEC.md` mencatat "menulis ke `bast` (tabel dimiliki `eproc-kontrak`) sebagai bagian orkestrasi tahap"; `eproc-kontrak/SPEC.md` mencatat "tabel `bast` juga ditulis oleh alur tahap `eproc-paket`, jangan asumsikan hanya modul ini yang menulis".

Pola yang sama berlaku untuk titik kontak lain: `eproc-bidding` menulis `bidding_submission`/`lelang_bid` (dimiliki secara desain oleh dirinya sendiri, dipakai `eproc-paket` untuk validasi `validateCanClose`), `eproc-tender` menulis `aanwijzing_presensi`, dan `eproc-evaluasi` menulis `mpv`/`fppmkl`/`negosiasi`/`sanggah`.

> **Catatan alternatif**: bila tim development lebih nyaman dengan boundary yang lebih ketat (satu tabel = satu modul pemilik tunggal, tanpa modul lain menulis langsung), alternatifnya adalah menjadikan `eproc-tender`, `eproc-evaluasi`, `eproc-kontrak` **bukan modul terpisah**, melainkan **UI/menu view** yang tetap memanggil `eproc-paket` sebagai satu-satunya pemilik seluruh tabel siklus paket (lebih sederhana secara boundary, tapi `eproc-paket` menjadi sangat besar). Ini adalah trade-off yang perlu diputuskan tim sebelum coding dimulai — lihat Open Item §10.

---

## 9. Bagaimana ini Tetap Mendukung "Plug-and-Play per Klien"

Prinsip dari v0.1 tetap berlaku, hanya lingkupnya sekarang jelas di dalam `eproc-paket`:

1. **Admin Sistem tenant A** mengonfigurasi `metode_tahap_mapping` untuk metode "Tender": `prakualifikasi → aanwijzing → bidding (1 ronde tipe harga) → koreksi_aritmatik → negosiasi → penetapan_pemenang → po_spk`.
2. **Admin Sistem tenant B (kombinasi konfigurasi lain)** mengonfigurasi urutan berbeda total: `aanwijzing → bidding (4 ronde: informasi → dokumen → harga → final) → beauty_contest → mpv → penetapan_pemenang → assign_pic → po_spk → agreement → bast → kick_off`.
3. **Kode `eproc-paket.ts` tidak berubah** — hanya baris konfigurasi di tabel `metode_tahap_mapping` (urutan tahap) dan `bidding_ronde` (isi ronde di dalam tahap `bidding`) yang berbeda; `Stage Registry` sudah memuat seluruh modul tahap sejak awal, orchestrator tinggal membaca urutan dari config. Perbedaan "dua amplop" vs "RFI/RFP/RFQ/BAFO" bukan lagi perbedaan tahap, melainkan perbedaan **isi konfigurasi ronde** di dalam tahap `bidding` yang sama.
4. Menambah tenant C dengan kombinasi baru dari katalog tahap yang sudah ada = **murni konfigurasi**, nol baris kode.
5. Menambah **tahap benar-benar baru** (belum ada di katalog) = tambah folder di `apps/mod/eproc-paket/stages/<kode>/` + baris di `bootstrap.ts` + baris SQL action `fw_actions` (§4.1) + baris di master `tahap`. **Tidak** perlu modul `fw_modules` baru, **tidak** menyentuh `eproc-tender`/`eproc-bidding`/`eproc-evaluasi`/`eproc-kontrak`.

---

## 10. Open Items untuk Klarifikasi

1. **Keputusan boundary §8**: apakah tim memilih pola "tahap closure menulis lintas-tabel modul lain via Knex" (lebih dekat FSD asli, lebih kompleks secara dokumentasi boundary) atau pola "semua tabel siklus paket dimiliki `eproc-paket` saja, modul lain hanya UI/read-view" (lebih sederhana boundary, `eproc-paket` lebih gemuk)?
2. Apakah `fw_actions` granular per tahap (§4.1, berpotensi 60-80+ baris action untuk 20 tahap × 3 lifecycle) dianggap wajar oleh tim, atau lebih disukai action generik (`stage_open`/`stage_submit`/`stage_close` saja) dengan otorisasi granular dicek di dalam handler (bukan di level `fw_actions`)?
3. Apakah `_shared` perlu helper baru khusus "stage lifecycle" (mis. `_shared/stage-lifecycle-helper.ts`) untuk menstandarkan pola `markStageInstance`, `activateNextStage`, dll. supaya tidak hanya hidup di `eproc-paket` lokal, mengingat helper ini murni framework-ish (tidak spesifik satu domain bisnis)?
4. **Mekanisme realtime untuk tahap `lelang`**: lihat Technical Spec §12.2 open item 6 — belum dikonfirmasi apakah FW-Integra punya kanal WebSocket/SSE bawaan. Kode `submitBid`/`getLeaderboard` di §6.3 sudah benar secara fungsional tanpa realtime push (fallback polling), tapi keputusan ini memengaruhi apakah perlu menambah dependency baru (mis. Socket.IO) ke `apps/api`.

---

### Log Revisi

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | Sept 2026 | Draft awal generik: Stage Registry + Orchestrator + Event Bus lintas modul |
| 0.2 | Sept 2026 | Redesain total mengikuti aturan isolasi modul FW-Integra: Stage Registry & Orchestrator dipindah ke dalam boundary `eproc-paket`, dispatcher tunggal dengan sub-routing `option=stage`, RBAC granular per tahap via `fw_actions`, event bus custom diganti reuse `fw-notifikasi`/`fw_log_activity`, ditambahkan pembahasan eksplisit soal kepemilikan tabel closure (PO/SPK/Agreement/BAST/Kick Off) yang disentuh dari dalam `eproc-paket` namun secara konseptual milik `eproc-kontrak` |
| 0.3 | Sept 2026 | Seluruh contoh kode (MPV, BAST) & referensi tabel disesuaikan dengan konvensi penamaan database resmi: `bid`→`penawaran`, `mpv_result`→`mpv`, `kontrak_version`→`kontrak_versi`, kolom `stage_instance_id`→`paket_tahap_id`, `matrix_scores`→`mpv_matriks`, `total_score`→`mpv_skor_total`, `status`→`mpv_status`, PK `id`→`mpv_id`; properti context `stageInstanceId` (JS) diganti `paketTahapId` agar selaras semantik dengan kolom DB |
| 0.4 | Sept 2026 | Prefiks `eproc_` dihapus dari seluruh nama tabel di contoh kode (mis. `eproc_vendor`→`vendor`, `eproc_mpv`→`mpv`, `eproc_bast`→`bast`) mengikuti keputusan Technical Spec v0.8; `module_id` (`eproc-paket`, dst.) tidak berubah |
| 0.5 | Sept 2026 | Ditambahkan contoh implementasi konkret ketiga: modul tahap `lelang` (Reverse Auction) di §6.3 — mencakup validasi bid dengan row-lock transaksi untuk mencegah race condition, logic anti-sniping (perpanjangan otomatis), dan leaderboard yang bentuknya berbeda tergantung `lelang_mode_visibilitas` (harga_penuh/rank_saja/anonim) serta peran pemanggil (internal vs vendor); folder `lelang/` & komponen `StageLiveAuctionPanel.vue` ditambahkan ke struktur folder §5 dan registrasi §3; open item baru soal mekanisme realtime |
| 0.6 | Sept 2026 | Modul tahap `sph1`/`sph2`/`rfi`/`rfp`/`proposal-rfq`/`bafo` (6 folder terpisah) dihapus, diganti **satu modul tahap `bidding`** (§6.3, direnumber dari `lelang` yang kini §6.4) — seluruh perilaku ronde (wajib dokumen/harga, ceiling otomatis, wajib perbaikan harga, filter peserta) murni data-driven dari tabel `bidding_ronde`, tanpa percabangan kode per tipe ronde. Kode MPV (§6.1) diperbaiki mengambil kandidat vendor dari `bidding_submission` (bukan tabel `penawaran` lama). Bootstrap registry, struktur folder (§5, tambah `StageBiddingRoundPanel.vue`), dan contoh konfigurasi plug-and-play (§8) diperbarui mengikuti Technical Spec v0.9 |
| 0.7 | Sept 2026 | Ditambahkan **§7 Formula Registry** — pola plug-in untuk mesin metode evaluasi (mirip Stage Registry, tapi hidup di `eproc-evaluasi` karena perhitungan formula lintas-tahap): kontrak `EvaluationFormulaModule`, registry & bootstrap, contoh implementasi `lowest_price` dan `weighted_scoring` (termasuk penjelasan mengapa preset QCBS tidak butuh kode terpisah), serta titik konsumsi oleh tahap Penetapan Pemenang. Section 7-9 lama direnumber jadi 8-10, seluruh referensi silang nomor section diperbarui |
| 0.8 | Sept 2026 | Perbaikan gap desain penting di §7.3: komponen harga pada `weighted_scoring` sebelumnya salah diasumsikan diskor manual lewat `evaluasi_skor` — diperbaiki jadi **selalu dihitung otomatis** via helper baru `computeHargaOtomatisScores` (rumus normalisasi `Harga Terendah / Harga Vendor × 100`), dipisah dari komponen manual (Teknis/Kualitas/dll). `lowest_price` disederhanakan reuse helper yang sama, dengan penjelasan eksplisit bahwa formula ini matematis identik dengan `weighted_scoring` berbobot 100% harga |
