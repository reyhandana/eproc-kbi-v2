<script setup>
/**
 * Area kerja satu tahap: header status + aksi skip/sisip + panel sesuai kode tahap.
 * Panel khusus terdaftar di STAGE_PANELS; tahap lain memakai GenericStage (buka/tutup + jadwal).
 */
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Menu from 'primevue/menu';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import BeautyContestStage from './stages/BeautyContestStage.vue';
import AanwijzingStage from './stages/AanwijzingStage.vue';
import PenawaranStage from './stages/PenawaranStage.vue';
import EvaluasiTeknisStage from './stages/EvaluasiTeknisStage.vue';
import NegosiasiStage from './stages/NegosiasiStage.vue';
import ReverseAuctionStage from './stages/ReverseAuctionStage.vue';
import KualifikasiStage from './stages/KualifikasiStage.vue';
import PenetapanStage from './stages/PenetapanStage.vue';
import MasaSanggahStage from './stages/MasaSanggahStage.vue';
import KontrakStage from './stages/KontrakStage.vue';
import GenericStage from './stages/GenericStage.vue';
import PengumumanStage from './stages/PengumumanStage.vue';
import TahapKembaliDialog from './TahapKembaliDialog.vue';
import TahapSisipDialog from './TahapSisipDialog.vue';
import TahapSkipDialog from './TahapSkipDialog.vue';

const props = defineProps({
  /** Tahap terpilih (null = belum ada). */
  tahap: { type: Object, default: null },
  /** Header paket (metode_kode, judul, …) untuk panel tahap. */
  paket: { type: Object, default: null },
  /** Seluruh daftar tahap (untuk konfirmasi buka/tutup tetangga). */
  tahapList: { type: Array, default: () => [] },
  /** Nomor urut tahap (1-based) dan total tahap. */
  posisi: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  /** Ada tahap sebelum / sesudah (tombol navigasi). */
  hasPrev: { type: Boolean, default: false },
  hasNext: { type: Boolean, default: false },
});

const emit = defineEmits(['prev', 'next', 'changed']);

const MODULE_ID = 'procurement-process';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();

/** Sedang memanggil API skip/sisip. */
const busy = ref(false);
/** Dialog lewati. */
const showSkip = ref(false);
/** Dialog sisip. */
const showSisip = ref(false);
/** Dialog kembali ke tahap sebelumnya. */
const showKembali = ref(false);
/** Katalog tahap untuk dialog sisip. */
const katalog = ref([]);
/** Menu aksi tahap (popup). */
const aksiMenu = ref(null);

/** Label & nada status tahap. */
const STATUS = {
  pending: { label: 'Belum dimulai', tone: 'inactive', icon: 'pi pi-clock' },
  ongoing: { label: 'Sedang berjalan', tone: 'info', icon: 'pi pi-play-circle' },
  closed: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
  skipped: { label: 'Dilewati', tone: 'warn', icon: 'pi pi-minus-circle' },
};

/** Meta status tahap terpilih. */
const statusMeta = computed(() => STATUS[props.tahap?.status] ?? STATUS.pending);

/** Kode tahap (lowercase) untuk pilih panel. */
const tahapKode = computed(() => String(props.tahap?.tahap_kode || '').toLowerCase());

/** Registry panel kertas kerja khusus per kode tahap (tahap lain → GenericStage). */
const STAGE_PANELS = {
  pengumuman: PengumumanStage,
  aanwijzing: AanwijzingStage,
  beauty_contest: BeautyContestStage,
  penawaran_harga: PenawaranStage,
  evaluasi_teknis: EvaluasiTeknisStage,
  klarifikasi_negosiasi: NegosiasiStage,
  reverse_auction: ReverseAuctionStage,
  prakualifikasi: KualifikasiStage,
  pascakualifikasi: KualifikasiStage,
  penetapan_pemenang: PenetapanStage,
  masa_sanggah: MasaSanggahStage,
  po_spk: KontrakStage,
  kontrak: KontrakStage,
};

/** Komponen panel untuk tahap terpilih. */
const stagePanel = computed(() => STAGE_PANELS[tahapKode.value] ?? GenericStage);

/** Lewati hanya pending non-wajib. */
const canSkip = computed(
  () => props.tahap?.status === 'pending' && !props.tahap?.wajib && can('tahap_skip'),
);
const canUnskip = computed(() => props.tahap?.status === 'skipped' && can('tahap_unskip'));
const canSisip = computed(() => can('tahap_sisip') && can('tahap_katalog'));

/** Id tahap aktif paket: yang sedang berjalan, atau yang menunggu pertama (sama aturan dengan server). */
const tahapAktifId = computed(() => {
  const list = props.tahapList || [];
  const aktif = list.find((t) => t.status === 'ongoing') ?? list.find((t) => t.status === 'pending');
  return aktif?.paket_tahap_id || '';
});

/** Tahap selesai terdekat sebelum tahap terpilih (yang akan dibuka ulang); tahap dilewati tidak dihitung. */
const prevClosed = computed(() => {
  const list = props.tahapList || [];
  const idx = list.findIndex((t) => t.paket_tahap_id === props.tahap?.paket_tahap_id);
  if (idx <= 0) return null;
  return [...list.slice(0, idx)].reverse().find((t) => t.status === 'closed') || null;
});

/** Kembali ke tahap sebelumnya: hanya di tab tahap aktif (berjalan/menunggu), ada tahap selesai sebelumnya, paket aktif. */
const canKembali = computed(
  () =>
    !!props.tahap &&
    props.tahap.paket_tahap_id === tahapAktifId.value &&
    (props.tahap.status === 'ongoing' || props.tahap.status === 'pending') &&
    !!prevClosed.value &&
    props.paket?.paket_aktif !== false &&
    can('tahap_kembali'),
);

/** Item menu aksi kelola tahap. */
const aksiItems = computed(() => {
  const items = [];
  if (canSisip.value) {
    items.push({
      label: 'Sisipkan tahap…',
      icon: 'pi pi-plus-circle',
      command: () => openSisip(),
    });
  }
  if (canSkip.value) {
    items.push({
      label: 'Lewati tahap ini…',
      icon: 'pi pi-minus-circle',
      command: () => {
        showSkip.value = true;
      },
    });
  }
  if (canUnskip.value) {
    items.push({
      label: 'Batalkan lewati',
      icon: 'pi pi-replay',
      command: () => void onUnskip(),
    });
  }
  // Aksi merusak (hapus data tahap aktif) — dipisah garis dan diberi nada merah.
  if (canKembali.value) {
    if (items.length) items.push({ separator: true });
    items.push({
      label: 'Kembali ke tahap sebelumnya…',
      icon: 'pi pi-history',
      class: 'pp-menu-danger',
      command: () => {
        showKembali.value = true;
      },
    });
  }
  return items;
});

/** Ada aksi kelola tahap. */
const hasAksi = computed(() => aksiItems.value.length > 0);

/** Buka popup menu aksi. */
function toggleAksi(ev) {
  aksiMenu.value?.toggle(ev);
}

/** Muat katalog lalu buka dialog sisip. */
async function openSisip() {
  const paketId = String(props.paket?.paket_id || '').trim();
  if (!paketId) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'tahap', 'katalog', { paket_id: paketId });
    const rows = Array.isArray(res?.result) ? res.result : (res?.result?.result ?? []);
    katalog.value = Array.isArray(rows) ? rows : [];
    showSisip.value = true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/**
 * Setelah skip: pilih tahap pending berikutnya (atau tetap di sekitar).
 * @returns {string|null}
 */
function nextPendingAfterSkip() {
  const list = props.tahapList || [];
  const idx = list.findIndex((t) => t.paket_tahap_id === props.tahap?.paket_tahap_id);
  if (idx < 0) return null;
  const after = list.slice(idx + 1).find((t) => t.status === 'pending');
  if (after) return after.paket_tahap_id;
  const before = [...list.slice(0, idx)].reverse().find((t) => t.status === 'pending' || t.status === 'ongoing');
  return before?.paket_tahap_id || props.tahap?.paket_tahap_id || null;
}

/** Konfirmasi lewati tahap. */
async function onSkipConfirm(alasan) {
  const paketId = String(props.paket?.paket_id || '').trim();
  const tahapId = String(props.tahap?.paket_tahap_id || '').trim();
  if (!paketId || !tahapId) return;
  busy.value = true;
  try {
    const selectId = nextPendingAfterSkip();
    const res = await module(MODULE_ID, 'tahap', 'skip', {
      paket_id: paketId,
      paket_tahap_id: tahapId,
      alasan,
    });
    toast.success(res?.message || 'Tahap dilewati.');
    showSkip.value = false;
    emit('changed', { select_tahap_id: selectId });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Batalkan lewati. */
async function onUnskip() {
  const paketId = String(props.paket?.paket_id || '').trim();
  const tahapId = String(props.tahap?.paket_tahap_id || '').trim();
  if (!paketId || !tahapId) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'tahap', 'unskip', {
      paket_id: paketId,
      paket_tahap_id: tahapId,
    });
    toast.success(res?.message || 'Lewati dibatalkan.');
    emit('changed', { select_tahap_id: tahapId });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Konfirmasi kembali ke tahap sebelumnya: server menghapus data tahap aktif lalu membuka ulang tahap sebelumnya. */
async function onKembaliConfirm(alasan) {
  const paketId = String(props.paket?.paket_id || '').trim();
  const tahapId = String(props.tahap?.paket_tahap_id || '').trim();
  const prevId = prevClosed.value?.paket_tahap_id;
  if (!paketId || !tahapId || !prevId) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'tahap', 'kembali', {
      paket_id: paketId,
      paket_tahap_id: tahapId,
      alasan: alasan || undefined,
    });
    toast.success(res?.message || 'Kembali ke tahap sebelumnya.');
    showKembali.value = false;
    // Pindah ke tahap yang dibuka ulang.
    emit('changed', { select_tahap_id: prevId });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Konfirmasi sisip. */
async function onSisipConfirm(payload) {
  const paketId = String(props.paket?.paket_id || '').trim();
  if (!paketId) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'tahap', 'sisip', {
      paket_id: paketId,
      tahap_id: payload.tahap_id,
      after_paket_tahap_id: payload.after_paket_tahap_id || undefined,
    });
    const row = res?.result?.result ?? res?.result ?? {};
    toast.success(res?.message || 'Tahap disisipkan.');
    showSisip.value = false;
    emit('changed', { select_tahap_id: row.paket_tahap_id || null });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="pp-work" aria-live="polite">
    <div v-if="!tahap" class="pp-work-empty">
      <i class="pi pi-sitemap" aria-hidden="true"></i>
      <p>Pilih tahap pada timeline di atas untuk membuka kertas kerjanya.</p>
      <Button
        v-if="canSisip"
        label="Sisipkan tahap"
        icon="pi pi-plus"
        size="small"
        class="mt-3"
        :loading="busy"
        @click="openSisip"
      />
    </div>

    <template v-else>
      <header class="pp-work-head">
        <div class="pp-work-title">
          <span class="pp-work-no">Tahap {{ posisi }} dari {{ total }}</span>
          <h2>{{ tahap.tahap_nama }}</h2>
        </div>
        <div class="pp-work-tags">
          <span class="drc-status-tag" :class="`drc-status-tag--${statusMeta.tone}`">
            <i :class="statusMeta.icon" aria-hidden="true"></i>{{ statusMeta.label }}
          </span>
          <Button
            v-if="hasAksi"
            icon="pi pi-ellipsis-v"
            severity="secondary"
            outlined
            rounded
            size="small"
            aria-label="Kelola tahap"
            :loading="busy"
            @click="toggleAksi"
          />
          <Menu ref="aksiMenu" :model="aksiItems" popup />
        </div>
      </header>

      <component
        :is="stagePanel"
        :key="tahap.paket_tahap_id"
        :tahap="tahap"
        :paket="paket"
        :tahap-list="tahapList"
        @changed="emit('changed')"
      />

      <footer class="pp-work-foot">
        <Button
          label="Tahap Sebelumnya"
          icon="pi pi-arrow-left"
          severity="secondary"
          outlined
          size="small"
          :disabled="!hasPrev"
          @click="emit('prev')"
        />
        <Button
          label="Tahap Berikutnya"
          icon="pi pi-arrow-right"
          icon-pos="right"
          severity="secondary"
          outlined
          size="small"
          :disabled="!hasNext"
          @click="emit('next')"
        />
      </footer>
    </template>

    <TahapSkipDialog
      v-model:visible="showSkip"
      :tahap-nama="tahap?.tahap_nama || ''"
      :loading="busy"
      @confirm="onSkipConfirm"
    />
    <TahapKembaliDialog
      v-model:visible="showKembali"
      :tahap-nama="tahap?.tahap_nama || ''"
      :prev-nama="prevClosed?.tahap_nama || ''"
      :loading="busy"
      @confirm="onKembaliConfirm"
    />
    <TahapSisipDialog
      v-model:visible="showSisip"
      :katalog="katalog"
      :tahap-list="tahapList"
      :default-after-id="tahap?.paket_tahap_id || ''"
      :loading="busy"
      @confirm="onSisipConfirm"
    />
  </section>
</template>
