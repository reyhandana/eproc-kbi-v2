<script setup>
/**
 * Panel kertas kerja berbasis ringkasan server (`tahap_ringkas`) — dipakai tahap yang punya modul kerja sendiri:
 * hero + KPI + tabel peserta + syarat penutupan + jalan pintas ke modul tahap (dengan konteks paket/tahap).
 * Panel khusus per tahap hanya menyuplai teks hero dan daftar aksi; data & aturan tutup berasal dari server.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import TahapAktualDialog from './TahapAktualDialog.vue';
import TahapStageShell from './TahapStageShell.vue';
import TahapTutupDialog from './TahapTutupDialog.vue';
import { useTahapLifecycle } from './useTahapLifecycle.js';
import { useTahapRingkas } from './useTahapRingkas.js';

const props = defineProps({
  /** Baris tahap aktif dari proses_get. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Seluruh tahap paket. */
  tahapList: { type: Array, default: () => [] },
  /**
   * Penyusun teks hero: `({ ringkas, status }) => ({ title, desc })`; kosong = teks umum.
   * @type {(ctx: { ringkas: any, status: string }) => { title: string, desc: string }}
   */
  describe: { type: Function, default: null },
  /** Aksi jalan pintas: `{ label, icon, moduleId, name, primary?, when?: (ringkas, status) => boolean, payload?: (ctx) => object }`. */
  actions: { type: Array, default: () => [] },
  /** Kunci event/aksi RBAC tambahan tidak diperlukan; teks petunjuk kosong untuk tabel. */
  tabelKosong: { type: String, default: 'Belum ada data pada tahap ini.' },
});

const emit = defineEmits(['changed']);

/** ID modul kertas kerja. */
const MODULE_ID = 'procurement-process';

// RBAC, formatter, store modul.
const { can } = useRbac(MODULE_ID);
const { formatDate } = useUtils();
const modulesStore = useModulesStore();

// Ringkasan server + penyegaran otomatis.
const { ringkas, loading, loadError, load } = useTahapRingkas({
  moduleId: MODULE_ID,
  getPaket: () => props.paket,
  getTahap: () => props.tahap,
});

// Lifecycle buka/tutup bersama.
const { busy, showAktual, showTutup, tahapNomor, tahapTotal, bukaBerikutnyaNama, onBuka, onTutup, onAktualConfirm, onTutupConfirm } =
  useTahapLifecycle({
    moduleId: MODULE_ID,
    getPaket: () => props.paket,
    getTahap: () => props.tahap,
    getTahapList: () => props.tahapList,
    reload: () => load(true),
    sendKode: true,
    onChanged: () => emit('changed'),
  });

/** Status tahap (ringkasan terbaru, cadangan dari props). */
const status = computed(() => String(ringkas.value?.tahap?.status || props.tahap?.status || 'pending'));
/** Hak aksi dari server. */
const aksi = computed(() => ringkas.value?.aksi || {});
/** Paket boleh mengubah tahap. */
const paketAktif = computed(() => aksi.value.paket_aktif ?? props.paket?.paket_aktif !== false);
/** Tombol Buka Tahap. */
const canOpen = computed(() => !!aksi.value.can_open && can('tahap_buka'));
/** Tombol Tutup Tahap. */
const canClose = computed(() => !!aksi.value.can_close && can('tahap_tutup'));
/** Kartu KPI dari server. */
const kpi = computed(() => (Array.isArray(ringkas.value?.kpi) ? ringkas.value.kpi : []));
/** Tabel peserta dari server (judul, kolom, baris). */
const tabel = computed(() => ringkas.value?.tabel || null);
/** Checklist tutup tahap. */
const checklist = computed(() => (Array.isArray(ringkas.value?.checklist) ? ringkas.value.checklist : []));
/** Jumlah butir keras terpenuhi / total (untuk bilah progres). */
const hardProgress = computed(() => {
  const hard = checklist.value.filter((c) => c.required !== false);
  return { done: hard.filter((c) => c.done).length, total: hard.length };
});

/** Teks hero (dari prop `describe`, atau umum menurut status). */
const hero = computed(() => {
  const custom = props.describe?.({ ringkas: ringkas.value, status: status.value });
  if (custom?.title) return custom;
  switch (status.value) {
    case 'ongoing':
      return { title: 'Tahap sedang berjalan', desc: 'Kerjakan tahap ini lewat modul terkait, lalu tutup tahap bila sudah selesai.' };
    case 'closed':
      return { title: 'Tahap selesai', desc: 'Tahap sudah ditutup. Ringkasan hasil ada di bawah.' };
    case 'skipped':
      return { title: 'Tahap dilewati', desc: props.tahap?.keterangan ? `Alasan: ${props.tahap.keterangan}` : 'Tahap ini dilewati pada paket ini.' };
    default:
      return { title: 'Tahap belum dimulai', desc: 'Buka tahap ini setelah tahap sebelumnya selesai.' };
  }
});

/** Aksi jalan pintas yang sedang relevan. */
const visibleActions = computed(() =>
  props.actions.filter((a) => (a.when ? a.when(ringkas.value, status.value) : status.value !== 'pending' && status.value !== 'skipped')),
);

/** Buka modul tahap dengan konteks paket + tahap sebagai tab. */
function openAction(a) {
  const base = { paket_id: props.paket?.paket_id, paket_tahap_id: props.tahap?.paket_tahap_id };
  const extra = a.payload ? a.payload({ ringkas: ringkas.value, paket: props.paket, tahap: props.tahap }) : {};
  void modulesStore.openModule({ module_id: a.moduleId, name: a.name, icon: a.icon }, false, { ...base, ...extra }, true);
}

/** Tanggal singkat atau em dash. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y_JAM') : '—';
}

/** Nilai sel: teks polos atau `{ t, tone }`. */
function cellText(v) {
  if (v && typeof v === 'object') return v.t ?? '';
  return v ?? '—';
}
/** Nada sel untuk pil status. */
function cellTone(v) {
  return v && typeof v === 'object' ? v.tone || '' : '';
}

defineExpose({ reload: () => load(true) });
</script>

<template>
  <TahapStageShell
    :loading="loading && !ringkas"
    :load-error="loadError && !ringkas ? loadError : ''"
    :eyebrow="`${tahap.tahap_nama} · ${hero.title}`"
    :live="status === 'ongoing'"
    :status="status"
    :paket-aktif="paketAktif"
    :open-blockers="aksi.open_blockers || []"
    :close-blockers="aksi.close_blockers || []"
    :can-open="canOpen"
    :can-close="canClose"
    :busy="busy"
    :summary-title="tahap.tahap_nama"
    :summary-catatan="tahap.keterangan"
    :summary-checklist="checklist"
    :dibuka-pada="tahap.dibuka_pada"
    :ditutup-pada="tahap.ditutup_pada"
    :tahap-nomor="tahapNomor"
    :tahap-total="tahapTotal"
    @buka="onBuka"
    @tutup="onTutup([])"
  >
    <template #hero>
      <h3>{{ hero.title }}</h3>
      <p>{{ hero.desc }}</p>
    </template>
    <template #actions>
      <Button
        v-for="a in visibleActions"
        :key="a.moduleId + a.label"
        :label="a.label"
        :icon="a.icon"
        size="small"
        :outlined="!a.primary"
        @click="openAction(a)"
      />
    </template>

    <section v-if="kpi.length" class="pp-pg-info-kpi pp-st-kpi" :style="{ gridTemplateColumns: `repeat(${Math.min(kpi.length, 4)}, minmax(0, 1fr))` }" aria-label="Ringkasan tahap">
      <article v-for="k in kpi" :key="k.label">
        <span class="pp-pg-info-eyebrow">{{ k.label }}</span>
        <strong :class="k.tone ? `pp-st-tone--${k.tone}` : ''">{{ k.value }}</strong>
        <span class="pp-pg-info-muted">{{ k.hint || ' ' }}</span>
      </article>
    </section>

    <slot name="extra" :ringkas="ringkas" :status="status" />

    <section v-if="tabel" class="pp-st-card">
      <header class="pp-st-card-head">
        <h4>{{ tabel.judul }}</h4>
        <span v-if="tabel.baris?.length" class="pp-pg-info-muted">{{ tabel.baris.length }} baris</span>
      </header>
      <div v-if="tabel.baris?.length" class="pp-st-table-scroll">
        <table class="pp-st-table">
          <thead>
            <tr>
              <th v-for="c in tabel.kolom" :key="c.key" :class="c.align ? `pp-st-${c.align}` : ''">{{ c.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in tabel.baris" :key="r.id ?? i">
              <td v-for="c in tabel.kolom" :key="c.key" :class="c.align ? `pp-st-${c.align}` : ''">
                <span v-if="cellTone(r[c.key])" class="pp-st-pill" :class="`pp-st-pill--${cellTone(r[c.key])}`">{{ cellText(r[c.key]) }}</span>
                <template v-else>{{ cellText(r[c.key]) }}</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="pp-pg-info-muted pp-st-empty">{{ tabel.kosong || tabelKosong }}</p>
    </section>

    <section v-if="checklist.length && status !== 'closed' && status !== 'skipped'" class="pp-st-card">
      <header class="pp-st-card-head">
        <h4>Syarat menutup tahap</h4>
        <span class="pp-pg-info-muted">{{ hardProgress.done }}/{{ hardProgress.total }} wajib terpenuhi</span>
      </header>
      <ul class="pp-st-check">
        <li v-for="c in checklist" :key="c.id" :class="{ 'pp-st-check--done': c.done }">
          <i :class="c.done ? 'pi pi-check-circle' : c.required === false ? 'pi pi-info-circle' : 'pi pi-circle'" aria-hidden="true" />
          <span>
            {{ c.label }}
            <em v-if="c.required === false" class="pp-st-soft">disarankan</em>
            <small v-if="c.hint && !c.done">{{ c.hint }}</small>
          </span>
        </li>
      </ul>
    </section>

    <section v-if="status === 'closed' || tahap.dibuka_pada" class="pp-st-aktual">
      <span>Dibuka: <strong>{{ tgl(tahap.dibuka_pada) }}</strong></span>
      <span>Ditutup: <strong>{{ tgl(tahap.ditutup_pada) }}</strong></span>
    </section>

    <template #dialogs>
      <TahapAktualDialog
        v-model:visible="showAktual"
        mode="buka"
        :tahap-nama="tahap.tahap_nama"
        :jadwal-mulai="tahap.mulai"
        :jadwal-selesai="tahap.selesai"
        :loading="busy"
        @confirm="onAktualConfirm"
      />
      <TahapTutupDialog
        v-model:visible="showTutup"
        :title="tahap.tahap_nama"
        :checklist="checklist"
        :tahap-nomor="tahapNomor"
        :tahap-total="tahapTotal"
        :buka-berikutnya="bukaBerikutnyaNama"
        :loading="busy"
        @confirm="onTutupConfirm"
      />
    </template>
  </TahapStageShell>
</template>
