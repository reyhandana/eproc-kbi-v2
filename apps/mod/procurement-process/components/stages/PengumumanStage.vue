<script setup>
/**
 * Ringkasan tahap Pengumuman — UI menurut metode:
 * - Tender umum → publikasi pengumuman (`stage-pengumuman-edit`)
 * - Terbatas / penunjukan → kirim email + daftar vendor (`stage-pengumuman-email`)
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useStagePengumumanEdit } from '@/composables/useStagePengumumanEdit';
import { useStagePengumumanEmail } from '@/composables/useStagePengumumanEmail';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import {
  METODE_LABEL,
  closeFormTitle,
  evaluateCloseChecklist,
  needsPengumumanPublik,
  needsUndangan,
} from '../../../_shared/eprocPengumumanStageConfig.js';
import TahapAktualDialog from '../TahapAktualDialog.vue';
import TahapSummaryAction from '../TahapSummaryAction.vue';
import TahapTutupDialog from '../TahapTutupDialog.vue';
import { useTahapLifecycle } from '../useTahapLifecycle.js';

const props = defineProps({
  /** Baris tahap aktif dari proses_get. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Seluruh tahap paket (untuk konfirmasi tetangga). */
  tahapList: { type: Array, default: () => [] },
});

const emit = defineEmits(['changed']);

/** ID modul kertas kerja. */
const MODULE_ID = 'procurement-process';

// API + RBAC + UI helpers
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { openStagePengumumanEdit } = useStagePengumumanEdit(MODULE_ID);
const { openStagePengumumanEmail } = useStagePengumumanEmail(MODULE_ID);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();

/** Hasil pengumuman_ringkas. */
const ringkas = ref(null);
/** Sedang memuat ringkas. */
const loading = ref(false);
/** Galat muat. */
const loadError = ref('');
/** Kode metode. */
const metodeKode = computed(() => String(ringkas.value?.paket?.metode_kode || props.paket?.metode_kode || 'tender'));
const metodeLabel = computed(() => METODE_LABEL[metodeKode.value] || ringkas.value?.paket?.metode_nama || props.paket?.metode_nama || '—');
/** Terbatas / penunjukan → email + list vendor. */
const showUndangan = computed(() => needsUndangan(metodeKode.value));
/** Tender umum → UI publikasi pengumuman. */
const showPengumuman = computed(() => needsPengumumanPublik(metodeKode.value));
/** Pengumuman + undangan + aksi. */
const peng = computed(() => ringkas.value?.pengumuman ?? null);
const undangan = computed(() => ringkas.value?.undangan ?? { total: 0, terkirim: 0, belum: 0, items: [] });
const aksi = computed(() => ringkas.value?.aksi ?? {});
const tahapStatus = computed(() => String(ringkas.value?.tahap?.status || props.tahap?.status || 'pending'));

/** Hak tombol (RBAC + server). */
const canOpenBtn = computed(() => aksi.value.can_open && can('tahap_buka'));
const canCloseBtn = computed(() => aksi.value.can_close && can('tahap_tutup'));

/** Tanggal/waktu singkat. */
function tgl(v, fmt = 'DM3Y') {
  return v ? formatDate(v, fmt) : '—';
}

/** Muat ringkasan operasional. */
async function loadRingkas() {
  const paketId = String(props.paket?.paket_id || '').trim();
  const tahapId = String(props.tahap?.paket_tahap_id || '').trim();
  if (!paketId || !tahapId) {
    ringkas.value = null;
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    const res = await module(MODULE_ID, 'pengumuman', 'ringkas', {
      paket_id: paketId,
      paket_tahap_id: tahapId,
    });
    ringkas.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    loadError.value = formatUserFacingError(e);
    ringkas.value = null;
  } finally {
    loading.value = false;
  }
}

// Lifecycle buka/tutup bersama semua tahap (tutup otomatis membuka tahap berikutnya).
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
  reload: loadRingkas,
  onChanged: () => emit('changed'),
});

/** Checklist tutup tahap + judul menurut metode. */
const closeChecklist = computed(() => evaluateCloseChecklist(ringkas.value || {}));
const closeTitle = computed(() => closeFormTitle(metodeKode.value));

/** Payload buka modal form. */
function paketPayload() {
  return {
    paket_id: props.paket?.paket_id,
    paket_tahap_id: props.tahap?.paket_tahap_id,
    paket_kode: props.paket?.paket_kode,
    paket_judul: props.paket?.paket_judul,
  };
}

/** Buka form ubah. */
function openEdit() {
  openStagePengumumanEdit(paketPayload());
}

/** Buka modal kirim undangan/email. */
function openEmail() {
  openStagePengumumanEmail(paketPayload());
}

/** Muat ulang ringkas setelah modal form/email ditutup. */
function onPengumumanSaved() {
  void loadRingkas();
}

watch(
  () => [props.tahap?.paket_tahap_id, props.paket?.paket_id],
  () => loadRingkas(),
);
onMounted(() => {
  void loadRingkas();
  window.addEventListener('fw:pengumuman-saved', onPengumumanSaved);
  window.addEventListener('fw:pengumuman-email-saved', onPengumumanSaved);
});
onUnmounted(() => {
  window.removeEventListener('fw:pengumuman-saved', onPengumumanSaved);
  window.removeEventListener('fw:pengumuman-email-saved', onPengumumanSaved);
});
</script>

<template>
  <div class="pp-pg-info">
    <div v-if="loading && !ringkas" class="pp-pg-info-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else>
      <!-- Hero status + aksi -->
      <section class="pp-pg-info-hero" :class="{ 'pp-pg-info-hero--live': showPengumuman && peng?.sedang_tayang }">
        <div class="pp-pg-info-hero-text">
          <span class="pp-pg-info-eyebrow">{{ metodeLabel }} · Tahap {{ tahapStatus }}</span>
          <!-- Tender umum: status pengumuman -->
          <template v-if="showPengumuman">
            <h3>
              <template v-if="peng?.sedang_tayang">Pengumuman sedang tayang</template>
              <template v-else-if="peng?.status === 'diterbitkan'">Pengumuman diterbitkan</template>
              <template v-else-if="peng?.status === 'ditarik'">Pengumuman ditarik</template>
              <template v-else-if="peng?.ada">Pengumuman {{ peng.status_label || 'draf' }}</template>
              <template v-else>Belum ada pengumuman</template>
            </h3>
            <p>
              <template v-if="peng?.ada">
                <strong>{{ peng.nomor || 'Tanpa nomor' }}</strong>
                <span v-if="peng.judul"> — {{ peng.judul }}</span>
              </template>
              <template v-else>Lengkapi dan terbitkan pengumuman lewat tombol Ubah Pengumuman.</template>
            </p>
          </template>
          <!-- Terbatas / langsung: undangan email -->
          <template v-else>
            <h3>
              <template v-if="undangan.terkirim > 0">Undangan terkirim ke {{ undangan.terkirim }} vendor</template>
              <template v-else-if="undangan.total > 0">Siap kirim undangan ({{ undangan.total }} vendor)</template>
              <template v-else>Belum ada vendor diundang</template>
            </h3>
            <p>Kirim undangan email ke penyedia terpilih. Daftar vendor dapat ditambah dari tombol Kirim Undangan.</p>
          </template>
        </div>
        <div class="pp-pg-info-actions">
          <Button v-if="canOpenBtn" label="Buka Tahap" icon="pi pi-play" size="small" :loading="busy" @click="onBuka" />
          <Button v-if="canCloseBtn" label="Tutup Tahap" icon="pi pi-check" size="small" :loading="busy" severity="success" @click="onTutup(aksi.close_blockers || [])" />
          <TahapSummaryAction
            v-if="tahapStatus === 'closed'"
            title="Pengumuman"
            icon="pi pi-megaphone"
            :checklist="closeChecklist"
            :info="showUndangan ? 'Termasuk undangan vendor' : ''"
            :catatan="tahap.keterangan"
            :dibuka-pada="ringkas?.tahap?.dibuka_pada || tahap.dibuka_pada"
            :ditutup-pada="ringkas?.tahap?.ditutup_pada || tahap.ditutup_pada"
            :tahap-nomor="tahapNomor"
            :tahap-total="tahapTotal"
          />
          <Button
            v-if="showPengumuman"
            label="Ubah Pengumuman"
            icon="pi pi-pencil"
            size="small"
            outlined
            @click="openEdit"
          />
          <Button
            v-if="showUndangan"
            label="Kirim Undangan"
            icon="pi pi-envelope"
            size="small"
            outlined
            @click="openEmail"
          />
        </div>
      </section>

      <Message v-if="!aksi.paket_aktif" severity="info" :closable="false">
        Tahap dapat dibuka setelah paket diumumkan (status paket: published / berjalan).
      </Message>
      <Message v-else-if="aksi.open_blockers?.length && tahapStatus === 'pending'" severity="warn" :closable="false">
        {{ aksi.open_blockers.join(' ') }}
      </Message>
      <Message v-else-if="aksi.close_blockers?.length && tahapStatus === 'ongoing'" severity="warn" :closable="false">
        Sebelum menutup tahap: {{ aksi.close_blockers.join(' ') }}
      </Message>

      <!-- KPI: tender = publikasi; terbatas/langsung = undangan -->
      <section class="pp-pg-info-kpi" :aria-label="showPengumuman ? 'Status pengumuman' : 'Status undangan'">
        <template v-if="showPengumuman">
          <article>
            <span class="pp-pg-info-eyebrow">Status tayang</span>
            <strong>{{ peng?.sedang_tayang ? 'Tayang' : (peng?.status_label || '—') }}</strong>
            <span class="pp-pg-info-muted">{{ peng?.diterbitkan_pada ? `Sejak ${tgl(peng.diterbitkan_pada, 'DM3Y_JAM')}` : 'Belum diterbitkan' }}</span>
          </article>
          <article>
            <span class="pp-pg-info-eyebrow">Periode</span>
            <strong>{{ tgl(peng?.mulai) }} – {{ tgl(peng?.batas_akhir) }}</strong>
            <span class="pp-pg-info-muted">Jadwal tahap {{ tgl(tahap.mulai) }} – {{ tgl(tahap.selesai) }}</span>
          </article>
          <article>
            <span class="pp-pg-info-eyebrow">Mode</span>
            <strong>Publikasi terbuka</strong>
            <span class="pp-pg-info-muted">Tanpa undangan khusus</span>
          </article>
        </template>
        <template v-else>
          <article>
            <span class="pp-pg-info-eyebrow">Vendor paket</span>
            <strong>{{ undangan.total }}</strong>
            <span class="pp-pg-info-muted">Penyedia tujuan undangan</span>
          </article>
          <article>
            <span class="pp-pg-info-eyebrow">Email terkirim</span>
            <strong>{{ undangan.terkirim }} / {{ undangan.total }}</strong>
            <span class="pp-pg-info-muted">{{ undangan.belum }} belum dikirim</span>
          </article>
          <article>
            <span class="pp-pg-info-eyebrow">Jadwal tahap</span>
            <strong>{{ tgl(tahap.mulai) }} – {{ tgl(tahap.selesai) }}</strong>
            <span class="pp-pg-info-muted">Rencana</span>
          </article>
        </template>
        <article>
          <span class="pp-pg-info-eyebrow">Tahap</span>
          <strong>{{ tahapStatus === 'ongoing' ? 'Berjalan' : tahapStatus === 'closed' ? 'Selesai' : tahapStatus === 'skipped' ? 'Dilewati' : 'Belum dibuka' }}</strong>
          <span class="pp-pg-info-muted">
            <template v-if="ringkas?.tahap?.dibuka_pada">Dibuka {{ tgl(ringkas.tahap.dibuka_pada, 'DM3Y_JAM') }}</template>
            <template v-else>Belum dibuka</template>
          </span>
        </article>
      </section>

      <!-- Daftar vendor (hanya terbatas / penunjukan) -->
      <section v-if="showUndangan" class="pp-pg-info-card">
        <header class="pp-pg-info-card-head">
          <h4>Daftar vendor</h4>
          <Button label="Kirim Undangan" icon="pi pi-envelope" size="small" text @click="openEmail" />
        </header>
        <div v-if="!undangan.total" class="pp-pg-info-empty">
          Belum ada vendor. Tambahkan dan kirim email lewat <strong>Kirim Undangan</strong>.
        </div>
        <table v-else class="pp-pg-info-table">
          <thead>
            <tr>
              <th>Vendor</th>
              <th>Email</th>
              <th>Status</th>
              <th>Diundang</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="v in undangan.items" :key="v.vendor_id">
              <td>{{ v.vendor_nama }}</td>
              <td>{{ v.vendor_email || '—' }}</td>
              <td>
                <span class="pp-pg-info-badge" :class="v.email_status === 'terkirim' ? 'pp-pg-info-badge--ok' : ''">
                  {{ v.email_status_label }}
                </span>
              </td>
              <td>{{ tgl(v.diundang_pada, 'DM3Y_JAM') }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="undangan.total > undangan.items.length" class="pp-pg-info-muted">
          +{{ undangan.total - undangan.items.length }} vendor lainnya — buka Kirim Undangan untuk daftar lengkap
        </p>
      </section>
    </template>

    <TahapAktualDialog
      v-model:visible="showAktual"
      mode="buka"
      tahap-nama="Pengumuman"
      :jadwal-mulai="tahap?.mulai"
      :jadwal-selesai="tahap?.selesai"
      :loading="busy"
      @confirm="onAktualConfirm"
    />

    <TahapTutupDialog
      v-model:visible="showTutup"
      :title="closeTitle"
      icon="pi pi-megaphone"
      :checklist="closeChecklist"
      :info="showUndangan ? 'Termasuk undangan vendor' : ''"
      footer-note="BA tidak diperlukan"
      :tahap-nomor="tahapNomor"
      :tahap-total="tahapTotal"
      :buka-berikutnya="bukaBerikutnyaNama"
      :loading="busy"
      @confirm="onTutupConfirm"
    />
  </div>
</template>
