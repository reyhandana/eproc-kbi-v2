<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import { useModulesStore } from '@/stores/modules';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { durationDays, relativeDays } from '../../_shared/eprocDetailRules.ts';
import { canActivateContractStatus, canUpdateContractMetaStatus, mapLegacyContractStatus } from '../helpers.ts';
import { ACTIVITY_KIND_LABEL, STATUS_ICON, STATUS_TONE, amendmentStatusLabel, documentTypeLabel, paymentMethodLabel, progressMethodLabel, statusLabel, typeLabel } from './contractStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb modul. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Payload contract_get. */
  row: { type: Object, required: true },
  /** Sedang menjalankan aksi. */
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'edit', 'activate', 'add-document', 'edit-document', 'add-amendment', 'decide-amendment']);

// ============================================================
// COMPOSABLES
// ============================================================
/** RBAC modul ini + formatter + pembuka tab sibling. */
const { can } = useRbac(props.moduleId);
const { formatDate, formatRupiah } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Tab detail yang sedang terbuka. */
const tab = ref('ringkasan');
/** Menu Proses Lanjutan. */
const menuRef = ref(null);
/** Filter jenis pada tab riwayat. */
const activityKind = ref('semua');
/** Pilihan filter riwayat. */
const activityKindOptions = Object.entries(ACTIVITY_KIND_LABEL).map(([value, label]) => ({ value, label }));

/** Tab sibling: yang siap dibuka vs yang masih placeholder. */
const siblingTabs = [
  { value: 'progress', label: 'Progres', icon: 'pi pi-chart-line', moduleId: 'contract-progress', ready: true },
  { value: 'payment', label: 'Termin & Pembayaran', icon: 'pi pi-wallet', moduleId: 'contract-payment', ready: true },
  { value: 'bast', label: 'Pemeriksaan & BAST', icon: 'pi pi-clipboard', moduleId: 'contract-bast', ready: true },
  { value: 'warranty', label: 'Garansi', icon: 'pi pi-shield', moduleId: 'contract-warranty', ready: true },
  { value: 'eval', label: 'Evaluasi', icon: 'pi pi-star', moduleId: 'contract-vendor-eval', ready: true },
];

// ============================================================
// COMPUTED
// ============================================================
/** Status kanonik untuk label dan tombol. */
const status = computed(() => {
  try {
    return mapLegacyContractStatus(props.row.contract_status);
  } catch {
    return String(props.row.contract_status ?? '');
  }
});
/** Ubah meta hanya bila status dan hak mengizinkan. */
const showEdit = computed(() => can('contract_update_meta') && canUpdateContractMetaStatus(status.value));
/** Menu lanjutan: aktifkan bila status masih draf / menunggu. */
const menuItems = computed(() => {
  const items = [];
  if (can('contract_activate') && canActivateContractStatus(status.value)) {
    items.push({ label: 'Aktifkan kontrak', icon: 'pi pi-check', command: () => emit('activate') });
  }
  return items;
});

/** KPI ringkas dari payload (progres dan pembayaran masih stub). */
const kpi = computed(() => props.row.kpi ?? {});
const nilaiBerjalan = computed(() => props.row.current_value ?? props.row.contract_nilai);
const progres = computed(() => Number(kpi.value.progress_verified ?? 0));
/** Durasi dan teks relatif periode. */
const durasi = computed(() => durationDays(props.row.contract_mulai, props.row.contract_selesai));
const mulaiRelatif = computed(() => relativeDays(props.row.contract_mulai));
const selesaiRelatif = computed(() => relativeDays(props.row.contract_selesai));
/** Dokumen dan aktivitas dari get. */
const dokumen = computed(() => props.row.dokumen ?? []);
const aktivitas = computed(() => props.row.aktivitas ?? []);
/** Riwayat setelah filter jenis. */
const aktivitasTampil = computed(() => {
  if (activityKind.value === 'semua') return aktivitas.value;
  return aktivitas.value.filter((item) => item.jenis === activityKind.value);
});
/** Boleh mencatat meta dokumen. */
const canUploadDoc = computed(() => can('document_upsert'));
/** Nilai awal tetap baseline meski nilai berjalan berubah. */
const nilaiAwal = computed(() => props.row.initial_value ?? props.row.contract_nilai);
/** Addendum pada kontrak ini. */
const addendum = computed(() => props.row.addendum ?? []);
/** Ajukan hanya pada kontrak berjalan dan bila berhak. */
const canSubmitAmd = computed(() => can('amendment_submit') && (status.value === 'active' || status.value === 'suspended'));
/** Putuskan addendum yang masih menunggu. */
const canApproveAmd = computed(() => can('amendment_approve'));
/** Ringkasan penutupan pengadaan (baca saja). */
const penutupan = computed(() => props.row.penutupan ?? {});
/** Tahun dari tanggal mulai. */
const tahun = computed(() => {
  const raw = String(props.row.contract_mulai ?? '').slice(0, 4);
  return /^\d{4}$/.test(raw) ? raw : '—';
});

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function money(value) {
  return value == null || value === '' ? '—' : formatRupiah(Number(value));
}

/** Tanggal tampilan atau strip. */
function tgl(value) {
  return value ? formatDate(value, 'DMY') : '—';
}

/** Waktu aktivitas. */
function waktu(value) {
  return value ? formatDate(value, 'HARI_DMY_JAM') : '';
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Buka form meta dokumen baru. */
function addDocument() {
  emit('add-document');
}

/** Ubah meta dokumen yang belum final. */
function editDocument(doc) {
  if (doc?.contract_document_final) return;
  emit('edit-document', doc);
}

/** Buka form ajuan addendum. */
function addAmendment() {
  emit('add-amendment');
}

/** Setujui atau tolak addendum yang menunggu. */
function decideAmendment(item, keputusan) {
  emit('decide-amendment', item, keputusan);
}

/** Buka modul sibling dengan konteks kontrak ini. */
function openSibling(link) {
  if (!link.ready || !link.moduleId) return;
  const title = String(props.row.contract_title || props.row.contract_nomor || link.label);
  modulesStore.openModule(
    { module_id: link.moduleId, name: title, icon: link.icon },
    false,
    {
      contract_id: props.row.contract_id,
      title,
      from_module_id: props.moduleId,
    },
    true,
  );
}
</script>

<template>
  <div class="ct-page">
    <nav class="ct-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="ct-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail kontrak</strong>
    </nav>

    <section class="ct-d-card ct-d-hero">
      <div class="ct-d-hero-main">
        <span class="ct-d-hero-icon"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="ct-d-title">{{ row.contract_title || row.contract_nomor || 'Kontrak' }}</h1>
          <p v-if="row.contract_nomor" class="ct-d-kode">{{ row.contract_nomor }}</p>
          <p class="ct-d-sub">
            {{ row.vendor_nama || 'Penyedia belum diisi' }}
            <span aria-hidden="true"> • </span>
            {{ row.unit_nama || 'Unit belum diisi' }}
            <span aria-hidden="true"> • </span>
            Tahun {{ tahun }}
          </p>
          <span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[status] || 'inactive'}`">
            <i :class="STATUS_ICON[status] || 'pi pi-circle'" aria-hidden="true"></i>
            {{ statusLabel(status) }}
          </span>
        </div>
      </div>
      <div class="ct-d-hero-side">
        <div class="ct-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="emit('edit')" />
          <Button
            v-if="menuItems.length"
            label="Proses Lanjutan"
            icon="pi pi-angle-down"
            icon-pos="right"
            size="small"
            :loading="busy"
            aria-haspopup="true"
            @click="toggleMenu"
          />
          <Menu ref="menuRef" :model="menuItems" popup />
        </div>
        <div class="ct-d-stats">
          <div class="ct-d-stat">
            <span class="ct-d-stat-icon ct-d-tone--blue"><i class="pi pi-wallet" aria-hidden="true"></i></span>
            <div><span class="ct-d-stat-label">Nilai berjalan</span><strong>{{ money(nilaiBerjalan) }}</strong></div>
          </div>
          <div class="ct-d-stat">
            <span class="ct-d-stat-icon ct-d-tone--green"><i class="pi pi-chart-line" aria-hidden="true"></i></span>
            <div><span class="ct-d-stat-label">Progres</span><strong>{{ progres }}%</strong></div>
          </div>
          <div class="ct-d-stat">
            <span class="ct-d-stat-icon ct-d-tone--orange"><i class="pi pi-file" aria-hidden="true"></i></span>
            <div><span class="ct-d-stat-label">Tertagih</span><strong>{{ money(kpi.nilai_tertagih) }}</strong></div>
          </div>
          <div class="ct-d-stat">
            <span class="ct-d-stat-icon ct-d-tone--purple"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
            <div><span class="ct-d-stat-label">Dibayar</span><strong>{{ money(kpi.nilai_dibayar) }}</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Tabs v-model:value="tab" class="ct-tabs">
      <TabList>
        <Tab value="ringkasan"><span class="ct-tab"><i class="pi pi-info-circle" aria-hidden="true"></i>Ringkasan</span></Tab>
        <Tab v-for="link in siblingTabs" :key="link.value" :value="link.value">
          <span class="ct-tab"><i :class="link.icon" aria-hidden="true"></i>{{ link.label }}</span>
        </Tab>
        <Tab value="addendum"><span class="ct-tab"><i class="pi pi-file-edit" aria-hidden="true"></i>Addendum</span></Tab>
        <Tab value="dokumen"><span class="ct-tab"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen</span></Tab>
        <Tab value="riwayat"><span class="ct-tab"><i class="pi pi-history" aria-hidden="true"></i>Riwayat</span></Tab>
      </TabList>
      <TabPanels>
        <TabPanel value="ringkasan">
          <div class="ct-grid">
            <section class="ct-d-card">
              <h2 class="ct-card-title">Informasi</h2>
              <dl class="ct-dl">
                <dt>Nomor</dt><dd>{{ row.contract_nomor || '—' }}</dd>
                <dt>Penyedia</dt><dd>{{ row.vendor_nama || '—' }}</dd>
                <dt>Unit</dt><dd>{{ row.unit_nama || '—' }}</dd>
                <dt>Jenis</dt><dd>{{ typeLabel(row.contract_type) }}</dd>
                <dt>PIC</dt><dd>{{ row.pic_nama || '—' }}</dd>
                <dt>Mulai</dt><dd>{{ tgl(row.contract_mulai) }}</dd>
                <dt>Selesai</dt><dd>{{ tgl(row.contract_selesai) }}</dd>
                <dt>Nilai awal</dt><dd>{{ money(row.initial_value ?? row.contract_nilai) }}</dd>
                <dt>Nilai berjalan</dt><dd>{{ money(nilaiBerjalan) }}</dd>
                <dt>Progres</dt><dd>{{ progressMethodLabel(row.progress_method) }}</dd>
                <dt>Pembayaran</dt><dd>{{ paymentMethodLabel(row.payment_method) }}</dd>
                <dt>Mata uang</dt><dd>{{ row.contract_mata_uang || '—' }}</dd>
              </dl>
              <p v-if="row.contract_pajak_catatan" class="ct-note">{{ row.contract_pajak_catatan }}</p>
              <div class="ct-schedule">
                <article>
                  <span>Mulai</span>
                  <strong>{{ tgl(row.contract_mulai) }}</strong>
                  <small>{{ mulaiRelatif || '—' }}</small>
                </article>
                <article>
                  <span>Selesai</span>
                  <strong>{{ tgl(row.contract_selesai) }}</strong>
                  <small>{{ selesaiRelatif || '—' }}</small>
                </article>
                <article>
                  <span>Durasi</span>
                  <strong>{{ durasi == null ? '—' : `${durasi} hari` }}</strong>
                  <small>Periode kontrak</small>
                </article>
              </div>
            </section>
            <section class="ct-d-card">
              <h2 class="ct-card-title">Penutupan pengadaan</h2>
              <dl class="ct-dl">
                <dt>PO/SPK</dt>
                <dd>{{ penutupan.po_spk ? money(penutupan.po_spk.po_spk_nominal) : 'Belum ada' }}</dd>
                <dt>Status PO/SPK</dt>
                <dd>{{ penutupan.po_spk?.po_spk_status || '—' }}</dd>
                <dt>Tanda tangan</dt>
                <dd>{{ tgl(penutupan.agreement?.agreement_tanggal_tanda_tangan) }}</dd>
              </dl>
              <p class="ct-hint">Tagihan disetujui: {{ money(kpi.nilai_disetujui) }}. Angka progres dan pembayaran dilengkapi modul terkait.</p>
            </section>
          </div>
        </TabPanel>

        <TabPanel v-for="link in siblingTabs" :key="link.value" :value="link.value">
          <div class="ct-placeholder">
            <i :class="link.icon" aria-hidden="true"></i>
            <p v-if="link.ready">Kelola {{ link.label.toLowerCase() }} di modul tersendiri agar data kontrak ini tetap menjadi pusatnya.</p>
            <p v-else>Bagian {{ link.label.toLowerCase() }} belum tersedia pada tahap ini.</p>
            <Button v-if="link.ready" :label="`Buka ${link.label}`" icon="pi pi-external-link" size="small" @click="openSibling(link)" />
          </div>
        </TabPanel>

        <TabPanel value="addendum">
          <div class="ct-doc-head">
            <p class="ct-hint">Nilai awal tetap menjadi baseline. Persetujuan mengubah nilai berjalan dan tanggal yang diajukan. Riwayat progres, pembayaran, dan BAST tidak dihapus.</p>
            <Button v-if="canSubmitAmd" label="Ajukan addendum" icon="pi pi-plus" size="small" @click="addAmendment" />
          </div>
          <dl class="ct-dl">
            <dt>Nilai awal</dt><dd>{{ money(nilaiAwal) }}</dd>
            <dt>Nilai berjalan</dt><dd>{{ money(nilaiBerjalan) }}</dd>
          </dl>
          <ul v-if="addendum.length" class="ct-docs">
            <li v-for="item in addendum" :key="item.contract_amendment_id">
              <i class="pi pi-file-edit" aria-hidden="true"></i>
              <div>
                <strong>{{ item.contract_amendment_nomor }}</strong>
                <span>
                  {{ amendmentStatusLabel(item.contract_amendment_status) }}
                  · {{ tgl(item.contract_amendment_efektif) }}
                  · {{ money(item.contract_amendment_delta) }}
                </span>
                <span>{{ item.contract_amendment_alasan }}</span>
              </div>
              <a v-if="item.contract_amendment_url" :href="item.contract_amendment_url" target="_blank" rel="noopener">Lihat</a>
              <Button
                v-if="canApproveAmd && item.contract_amendment_status === 'submitted'"
                label="Setujui"
                size="small"
                :loading="busy"
                @click="decideAmendment(item, 'approve')"
              />
              <Button
                v-if="canApproveAmd && item.contract_amendment_status === 'submitted'"
                label="Tolak"
                severity="danger"
                outlined
                size="small"
                :loading="busy"
                @click="decideAmendment(item, 'reject')"
              />
            </li>
          </ul>
          <p v-else class="ct-placeholder">Belum ada addendum.</p>
        </TabPanel>

        <TabPanel value="dokumen">
          <div class="ct-doc-head">
            <p class="ct-hint">Catat tautan berkas, jenis, dan versi. Dokumen yang sudah final tidak dapat diubah.</p>
            <Button v-if="canUploadDoc" label="Tambah dokumen" icon="pi pi-plus" size="small" @click="addDocument" />
          </div>
          <ul v-if="dokumen.length" class="ct-docs">
            <li v-for="doc in dokumen" :key="doc.contract_document_id">
              <i class="pi pi-file" aria-hidden="true"></i>
              <div>
                <strong>{{ doc.contract_document_nama || documentTypeLabel(doc.contract_document_tipe) }}</strong>
                <span>
                  {{ documentTypeLabel(doc.contract_document_tipe) }}
                  · Versi {{ doc.contract_document_versi }}
                  <template v-if="doc.contract_document_final"> · Final</template>
                </span>
              </div>
              <a v-if="doc.contract_document_url" :href="doc.contract_document_url" target="_blank" rel="noopener">Lihat</a>
              <Button
                v-if="canUploadDoc && !doc.contract_document_final"
                icon="pi pi-pencil"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Ubah dokumen"
                @click="editDocument(doc)"
              />
            </li>
          </ul>
          <p v-else class="ct-placeholder">Belum ada dokumen pendukung.</p>
        </TabPanel>

        <TabPanel value="riwayat">
          <Select
            v-model="activityKind"
            :options="activityKindOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="ct-activity-filter"
            aria-label="Jenis aktivitas"
          />
          <ul v-if="aktivitasTampil.length" class="ct-activity">
            <li v-for="(item, idx) in aktivitasTampil" :key="idx">
              <i :class="item.ikon" aria-hidden="true"></i>
              <div>
                <strong>{{ item.judul }}</strong>
                <span v-if="item.aktor_nama">Oleh {{ item.aktor_nama }}</span>
              </div>
              <time>{{ waktu(item.waktu) }}</time>
            </li>
          </ul>
          <p v-else class="ct-placeholder">Belum ada aktivitas tercatat untuk filter ini.</p>
        </TabPanel>
      </TabPanels>
    </Tabs>
  </div>
</template>
