<script setup>
/**
 * Panel generik tahap tanpa kertas kerja khusus: status, jadwal rencana vs aktual, Buka/Tutup Tahap,
 * dan jalan pintas ke modul daftar tahap lama (bila ada).
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import TahapAktualDialog from '../TahapAktualDialog.vue';
import TahapStageShell from '../TahapStageShell.vue';
import TahapTutupDialog from '../TahapTutupDialog.vue';
import { stageModuleFor } from '../stageModules.js';
import { useTahapLifecycle } from '../useTahapLifecycle.js';

const props = defineProps({
  /** Baris tahap aktif dari proses_get (termasuk open_blockers). */
  tahap: { type: Object, required: true },
  /** Header paket (termasuk paket_aktif). */
  paket: { type: Object, default: null },
  /** Seluruh tahap paket (untuk membuka tahap berikutnya saat tutup). */
  tahapList: { type: Array, default: () => [] },
});

const emit = defineEmits(['changed']);

/** ID modul kertas kerja. */
const MODULE_ID = 'procurement-process';

// RBAC, formatter, store modul.
const { can } = useRbac(MODULE_ID);
const { formatDate } = useUtils();
const modulesStore = useModulesStore();

// Lifecycle buka/tutup bersama; tidak ada ringkasan khusus untuk dimuat ulang.
const {
  busy,
  showAktual,
  showTutup,
  tahapNomor,
  tahapTotal,
  bukaBerikutnyaNama,
  onBuka,
  onTutup,
  onAktualConfirm,
  onTutupConfirm,
} = useTahapLifecycle({
  moduleId: MODULE_ID,
  getPaket: () => props.paket,
  getTahap: () => props.tahap,
  getTahapList: () => props.tahapList,
  sendKode: true,
  onChanged: () => emit('changed'),
});

/** Status tahap aktif. */
const status = computed(() => String(props.tahap?.status || 'pending'));
/** Paket boleh mengubah tahap. */
const paketAktif = computed(() => props.paket?.paket_aktif !== false);
/** Hambatan buka dari server (urutan tahap). */
const openBlockers = computed(() => (Array.isArray(props.tahap?.open_blockers) ? props.tahap.open_blockers : []));
/** Tombol buka: paket aktif, tahap menunggu, tanpa hambatan, punya hak. */
const canOpen = computed(
  () => paketAktif.value && status.value === 'pending' && !openBlockers.value.length && can('tahap_buka'),
);
/** Tombol tutup: paket aktif, tahap berjalan, punya hak. */
const canClose = computed(() => paketAktif.value && status.value === 'ongoing' && can('tahap_tutup'));
/** Modul daftar tahap lama (jalan pintas). */
const legacyModule = computed(() => stageModuleFor(props.tahap?.tahap_kode));

/** Judul hero menurut status. */
const heroTitle = computed(() => {
  switch (status.value) {
    case 'ongoing':
      return 'Tahap sedang berjalan';
    case 'closed':
      return 'Tahap selesai';
    case 'skipped':
      return 'Tahap dilewati';
    default:
      return 'Tahap belum dimulai';
  }
});

/** Deskripsi hero menurut status. */
const heroDesc = computed(() => {
  switch (status.value) {
    case 'ongoing':
      return 'Kerjakan tahap ini lewat modul terkait, lalu tutup tahap bila sudah selesai.';
    case 'closed':
      return 'Tahap sudah ditutup. Riwayat aktual tercatat di bawah.';
    case 'skipped':
      return props.tahap?.keterangan ? `Alasan: ${props.tahap.keterangan}` : 'Tahap ini dilewati pada paket ini.';
    default:
      return 'Buka tahap ini setelah tahap sebelumnya selesai.';
  }
});

/** Tanggal singkat atau em dash. */
function tgl(v, fmt = 'DM3Y') {
  return v ? formatDate(v, fmt) : '—';
}

/** Buka modul daftar tahap lama. */
function openLegacy() {
  const m = legacyModule.value;
  if (!m) return;
  void modulesStore.openModule({ module_id: m.module_id, name: m.name, icon: m.icon }, false, {}, true);
}
</script>

<template>
  <TahapStageShell
    :eyebrow="`${tahap.tahap_nama} · ${heroTitle}`"
    :live="status === 'ongoing'"
    :status="status"
    :paket-aktif="paketAktif"
    :open-blockers="openBlockers"
    :can-open="canOpen"
    :can-close="canClose"
    :busy="busy"
    :summary-title="tahap.tahap_nama"
    :summary-catatan="tahap.keterangan"
    :dibuka-pada="tahap.dibuka_pada"
    :ditutup-pada="tahap.ditutup_pada"
    :tahap-nomor="tahapNomor"
    :tahap-total="tahapTotal"
    @buka="onBuka"
    @tutup="onTutup([])"
  >
    <template #hero>
      <h3>{{ heroTitle }}</h3>
      <p>{{ heroDesc }}</p>
    </template>
    <template #actions>
      <Button
        v-if="legacyModule"
        :label="`Buka ${legacyModule.name}`"
        :icon="legacyModule.icon"
        size="small"
        outlined
        @click="openLegacy"
      />
    </template>

    <section class="pp-pg-info-kpi" aria-label="Jadwal tahap">
      <article>
        <span class="pp-pg-info-eyebrow">Jadwal rencana</span>
        <strong>{{ tgl(tahap.mulai) }} – {{ tgl(tahap.selesai) }}</strong>
        <span class="pp-pg-info-muted">Rencana</span>
      </article>
      <article>
        <span class="pp-pg-info-eyebrow">Aktual dibuka</span>
        <strong>{{ tgl(tahap.dibuka_pada, 'DM3Y_JAM') }}</strong>
        <span class="pp-pg-info-muted">{{ tahap.dibuka_pada ? 'Tercatat' : 'Belum dibuka' }}</span>
      </article>
      <article>
        <span class="pp-pg-info-eyebrow">Aktual ditutup</span>
        <strong>{{ tgl(tahap.ditutup_pada, 'DM3Y_JAM') }}</strong>
        <span class="pp-pg-info-muted">{{ tahap.ditutup_pada ? 'Tercatat' : 'Belum ditutup' }}</span>
      </article>
      <article>
        <span class="pp-pg-info-eyebrow">Sifat tahap</span>
        <strong>{{ tahap.wajib ? 'Wajib' : 'Opsional' }}</strong>
        <span class="pp-pg-info-muted">{{ tahap.wajib ? 'Tidak dapat dilewati' : 'Boleh dilewati' }}</span>
      </article>
    </section>

    <p v-if="tahap.keterangan && status !== 'skipped'" class="pp-pg-info-note">Catatan: {{ tahap.keterangan }}</p>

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
        :checklist="[]"
        :tahap-nomor="tahapNomor"
        :tahap-total="tahapTotal"
        :buka-berikutnya="bukaBerikutnyaNama"
        :loading="busy"
        @confirm="onTutupConfirm"
      />
    </template>
  </TahapStageShell>
</template>
