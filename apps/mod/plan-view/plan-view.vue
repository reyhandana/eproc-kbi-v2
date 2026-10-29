<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { usePlanEdit } from '@/composables/usePlanEdit';
import { clearPendingPlanView, peekPendingPlanView, peekSessionPlanView } from '@/composables/usePlanView';
import { useRequestEdit } from '@/composables/useRequestEdit';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import { durationDays, relativeDays, utilisasiPersen } from '../_shared/eprocDetailRules.ts';
import ApprovalTimeline from './components/ApprovalTimeline.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import UserAvatar from './components/UserAvatar.vue';
import {
  canCreateRequestStatus,
  canDeleteStatus,
  canEditStatus,
  canSubmitStatus,
} from './components/planStatus.js';
import './plan-view.css';

/** Payload dari openModule — sumber PK multi-instance. */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'plan-view';
/** Modul daftar tujuan tombol kembali (tab RUP). */
const LIST_MODULE_ID = 'plan';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canPlanEdit } = useRbac('plan-edit');
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const { openPlanEdit } = usePlanEdit(MODULE_ID);
const { openRequestCreate } = useRequestEdit(MODULE_ID);
const auth = useAuthStore();
const modulesStore = useModulesStore();
/** Penempatan jabatan aktif — storage selaras modul plan. */
const { withWorkContext, loadJabatanOptions } = useActorWorkContext('plan-view', {
  storageKey: 'fw:plan:user_jabatan_id',
});

/** Cari node modul di pohon boot berdasarkan module_id. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === id) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul header = name modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Detail Paket RUP');
/** Subjudul = description; kosong = disembunyikan. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());

/** Gabungkan prop tab + cadangan memory/session + payload tab aktif. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const pending = peekPendingPlanView();
  const session = peekSessionPlanView();
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, session || {}, pending || {}, fromTab, fromProps);
}

/** PK paket dari payload yang sudah digabung. */
const planItemId = computed(() => String(resolvePayload().plan_item_id ?? '').trim() || null);
/** Modul sumber pembuka tab. */
const fromModuleId = computed(() => String(resolvePayload().from_module_id ?? '').trim());
/** Sedang memuat bundel detail. */
const loading = ref(false);
/** Sedang menjalankan aksi (kirim/hapus). */
const busy = ref(false);
/** Error muat detail. */
const pageError = ref('');
/** Bundel plan_get (termasuk approval + aktivitas). */
const detail = ref(null);
/** Menu popup Proses Lanjutan. */
const menuRef = ref(null);
/** Tab aktif konten detail. */
const activeTab = ref('ringkasan');

/** Status paket saat ini. */
const status = computed(() => String(detail.value?.plan_item_status ?? ''));
/** Dibuka dari monitoring — mode baca saja. */
const readOnlySource = computed(() => fromModuleId.value === 'plan-monitoring');
/** Tampilkan "tidak ditemukan" bila tab dibuka tanpa id. */
const showNotFound = computed(() => !loading.value && !planItemId.value);
/** Tombol Ubah hanya bila bukan monitoring dan status mengizinkan. */
const showEdit = computed(
  () => !readOnlySource.value && canPlanEdit('plan_update') && canEditStatus(status.value),
);

/** Subjudul identitas: unit • tahun. */
const identSubline = computed(() => {
  const unit = String(detail.value?.plan_item_unit ?? '').trim() || 'Unit belum diisi';
  const tahun = detail.value?.plan_tahun ?? '—';
  return `${unit} • Tahun ${tahun}`;
});

/** Pagu, terpakai, saldo, utilisasi. */
const terpakai = computed(() => Number(detail.value?.plan_item_pagu ?? 0) - Number(detail.value?.plan_item_saldo ?? 0));
const utilisasi = computed(() => utilisasiPersen(detail.value?.plan_item_pagu, detail.value?.plan_item_saldo));

const tglSelesaiPengadaan = computed(
  () => detail.value?.plan_item_tgl_selesai_pengadaan || detail.value?.plan_item_tgl_target_kontrak,
);
const durasi = computed(() => durationDays(detail.value?.plan_item_tgl_mulai_pengadaan, tglSelesaiPengadaan.value));
const mulaiRelatif = computed(() => relativeDays(detail.value?.plan_item_tgl_mulai_pengadaan));
const selesaiRelatif = computed(() => relativeDays(tglSelesaiPengadaan.value));
const kontrakRelatif = computed(() => relativeDays(detail.value?.plan_item_tgl_target_kontrak));

/** Aktivitas terakhir dari audit. */
const aktivitas = computed(() => detail.value?.aktivitas ?? []);

/** Catatan approver terakhir untuk banner revisi. */
const catatanApprover = computed(() => {
  const steps = detail.value?.approval?.steps ?? [];
  const last = [...steps].reverse().find((s) => s.catatan && (s.status === 'dikembalikan' || s.status === 'ditolak'));
  return last ? `${last.approver_nama || 'Approver'}: ${last.catatan}` : '';
});

/** Tab konten (pola request-view). */
const contentTabs = computed(() => [
  { id: 'ringkasan', label: 'Ringkasan', icon: 'pi pi-info-circle' },
  { id: 'jadwal', label: 'Jadwal', icon: 'pi pi-calendar' },
  { id: 'persetujuan', label: 'Persetujuan', icon: 'pi pi-sitemap' },
  {
    id: 'aktivitas',
    label: 'Aktivitas',
    icon: 'pi pi-history',
    count: aktivitas.value.length > 0 ? aktivitas.value.length : null,
  },
]);

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
  if (readOnlySource.value) return [];
  const items = [];
  if (can('plan_submit') && canSubmitStatus(status.value)) {
    items.push({
      label: status.value === 'dikembalikan' ? 'Ajukan ulang' : 'Kirim',
      icon: 'pi pi-send',
      command: () => void submitPlan(),
    });
  }
  if (canCreateRequestStatus(status.value)) {
    items.push({ label: 'Buat Purchase Request', icon: 'pi pi-file-plus', command: () => openPurchaseRequest() });
  }
  if (can('plan_delete') && canDeleteStatus(status.value)) {
    if (items.length) items.push({ separator: true });
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => void deletePlan() });
  }
  return items;
});

/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Tanggal panjang atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Tutup tab detail lalu aktifkan daftar asal. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const target = fromModuleId.value === 'plan-monitoring' ? 'plan-monitoring' : LIST_MODULE_ID;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(target);
}

/** Salin kode paket ke clipboard. */
async function copyKode() {
  const kode = String(detail.value?.plan_item_kode ?? '').trim();
  if (!kode) {
    toast.warning('Kode paket belum tersedia.');
    return;
  }
  try {
    await navigator.clipboard.writeText(kode);
    toast.success('Kode paket disalin.');
  } catch {
    toast.error('Gagal menyalin kode. Salin secara manual dari layar.');
  }
}

/** Buka form Purchase Request dengan paket RUP terpilih. */
function openPurchaseRequest() {
  const row = detail.value;
  if (!row?.plan_item_id) return;
  openRequestCreate({
    title: 'Buat Purchase Request',
    plan_item_id: row.plan_item_id,
    plan_item_nama: row.plan_item_nama,
  });
}

/** Muat detail paket (+ timeline approval). */
async function loadProfile() {
  if (!planItemId.value) {
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    await loadJabatanOptions();
    const res = await module(MODULE_ID, 'plan', 'get', withWorkContext({
      plan_item_id: planItemId.value,
      from_module_id: fromModuleId.value || undefined,
    }));
    detail.value = res?.result ?? res;
    clearPendingPlanView();
  } catch (e) {
    detail.value = null;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Ajukan paket ke approval. */
async function submitPlan() {
  const row = detail.value;
  if (!row?.plan_item_id) return;
  const ok = await confirm(
    'Ajukan untuk persetujuan?',
    `Paket "${row.plan_item_nama}" akan dikirim ke approver dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'plan', 'submit', withWorkContext({ plan_item_id: row.plan_item_id }));
    toast.success(res.message || 'Paket diajukan.');
    window.dispatchEvent(new CustomEvent('fw:plan-saved', { detail: { plan_item_id: row.plan_item_id } }));
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Hapus paket draft/revisi. */
async function deletePlan() {
  const row = detail.value;
  if (!row?.plan_item_id) return;
  const ok = await confirmDelete('Hapus paket?', `Paket "${row.plan_item_nama}" akan dihapus.`);
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'plan', 'delete', withWorkContext({ plan_item_id: row.plan_item_id }));
    toast.success(res.message || 'Paket dihapus.');
    window.dispatchEvent(new CustomEvent('fw:plan-saved', { detail: { plan_item_id: row.plan_item_id } }));
    await goBack();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Muat ulang bila form/daftar menyimpan paket yang sama. */
function onPlanSaved(ev) {
  const id = String(ev?.detail?.plan_item_id ?? '');
  if (id && id === planItemId.value) void loadProfile();
}

watch(
  () => [props.payload?.plan_item_id, planItemId.value],
  () => {
    activeTab.value = 'ringkasan';
    void loadProfile();
  },
);

onMounted(() => {
  activeTab.value = 'ringkasan';
  void loadProfile();
  window.addEventListener('fw:plan-saved', onPlanSaved);
});

onUnmounted(() => window.removeEventListener('fw:plan-saved', onPlanSaved));
</script>

<template>
  <div class="module-plan-view">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !detail" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="showNotFound" class="rv-notfound">
        <i class="pi pi-briefcase" aria-hidden="true"></i>
        <p>
          Belum ada paket yang dipilih. Buka dari
          <a href="#" class="rv-notfound-link" @click.prevent="goBack">daftar RUP</a>.
        </p>
      </div>

      <template v-else-if="detail">
        <header class="pl-head">
          <div class="min-w-0">
            <h1 class="pl-title">{{ moduleTitle }}</h1>
            <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
          </div>
          <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
            <Button
              label="Kembali"
              icon="pi pi-arrow-left"
              severity="secondary"
              outlined
              size="small"
              :aria-label="readOnlySource ? 'Kembali ke Monitoring RUP' : 'Kembali ke daftar RUP'"
              @click="goBack"
            />
            <Button
              label="Salin kode"
              icon="pi pi-copy"
              severity="secondary"
              outlined
              size="small"
              :disabled="!detail.plan_item_kode"
              @click="copyKode"
            />
            <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="openPlanEdit(detail)" />
            <Button
              v-if="menuItems.length"
              label="Proses Lanjutan"
              icon="pi pi-angle-down"
              icon-pos="right"
              size="small"
              severity="secondary"
              outlined
              :loading="busy"
              aria-haspopup="true"
              @click="toggleMenu"
            />
            <Menu ref="menuRef" :model="menuItems" popup />
          </div>
        </header>

        <section class="rv-ident pl-d-card">
          <div class="rv-ident-head">
            <div class="rv-ident-text min-w-0">
              <h2 class="rv-ident-title">{{ detail.plan_item_nama }}</h2>
              <p v-if="detail.plan_item_kode" class="rv-ident-nomor">{{ detail.plan_item_kode }}</p>
              <p class="rv-ident-sub">{{ identSubline }}</p>
            </div>
            <div class="rv-ident-side">
              <div class="rv-ident-badges">
                <RefStatusTag :status="status" />
              </div>
            </div>
          </div>
          <p v-if="status === 'dikirim'" class="rv-meta-hint">
            <span class="rv-meta-lamp rv-meta-lamp--blue" aria-hidden="true" />
            Paket sudah dikirim dan tidak dapat diubah.
          </p>
        </section>

        <Message v-if="catatanApprover && status === 'draft'" severity="warn" :closable="false">
          Revisi dari persetujuan: {{ catatanApprover }}
        </Message>

        <section class="rv-kpis" aria-label="Ringkasan angka">
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--blue" aria-hidden="true"><i class="pi pi-database" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Pagu</span>
              <strong class="rv-kpi-value">{{ money(detail.plan_item_pagu) }}</strong>
            </div>
          </article>
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--red" aria-hidden="true"><i class="pi pi-wallet" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Terpakai</span>
              <strong class="rv-kpi-value">{{ money(terpakai) }}</strong>
            </div>
          </article>
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--green" aria-hidden="true"><i class="pi pi-chart-pie" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Saldo</span>
              <strong class="rv-kpi-value">{{ money(detail.plan_item_saldo) }}</strong>
            </div>
          </article>
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--teal" aria-hidden="true"><i class="pi pi-chart-bar" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Utilisasi</span>
              <strong class="rv-kpi-value">{{ utilisasi }}%</strong>
            </div>
          </article>
        </section>

        <nav class="rv-tabs-nav no-print" role="tablist" aria-label="Bagian detail paket RUP">
          <button
            v-for="t in contentTabs"
            :key="t.id"
            type="button"
            role="tab"
            class="rv-tab-btn"
            :class="{ 'rv-tab-btn--on': activeTab === t.id }"
            :aria-selected="activeTab === t.id"
            @click="activeTab = t.id"
          >
            <i :class="t.icon" aria-hidden="true"></i>
            <span>{{ t.label }}</span>
            <span v-if="t.count" class="rv-tab-count">({{ t.count }})</span>
          </button>
        </nav>

        <div v-show="activeTab === 'ringkasan'" class="rv-tab-body">
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi paket</h2>
            <div class="rv-info-grid">
              <div class="rv-info-col">
                <div class="rv-info-row">
                  <span class="rv-info-label">Jenis pengadaan</span>
                  <span class="rv-info-value">{{ detail.jenis_pengadaan_nama || '—' }}</span>
                </div>
                <div class="rv-info-row">
                  <span class="rv-info-label">Saran metode</span>
                  <span class="rv-info-value">{{ detail.metode_nama || '—' }}</span>
                </div>
                <div class="rv-info-row">
                  <span class="rv-info-label">Sumber anggaran</span>
                  <span class="rv-info-value">{{ detail.plan_item_sumber_anggaran || '—' }}</span>
                </div>
              </div>
              <div class="rv-info-col">
                <div class="rv-info-row">
                  <span class="rv-info-label">Penanggung jawab</span>
                  <span class="rv-info-value rv-info-person">
                    <template v-if="detail.plan_item_pic">
                      <UserAvatar :name="detail.plan_item_pic" size="sm" />
                      <span>{{ detail.plan_item_pic }}</span>
                    </template>
                    <template v-else>—</template>
                  </span>
                </div>
                <div class="rv-info-row">
                  <span class="rv-info-label">Unit pengusul</span>
                  <span class="rv-info-value">{{ detail.plan_item_unit || '—' }}</span>
                </div>
                <div class="rv-info-row">
                  <span class="rv-info-label">Tahun RUP</span>
                  <span class="rv-info-value">{{ detail.plan_tahun ?? '—' }}</span>
                </div>
              </div>
            </div>
            <div class="rv-info-tujuan">
              <span class="rv-info-label">Uraian kebutuhan</span>
              <p class="rv-info-value">{{ detail.plan_item_uraian || '—' }}</p>
            </div>
          </section>

          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen pendukung</h2>
            <div class="pl-d-empty">
              <i class="pi pi-folder-open" aria-hidden="true"></i>
              <p>Belum ada dokumen pendukung.</p>
              <span>Fitur melampirkan dokumen akan tersedia menyusul.</span>
            </div>
          </section>
        </div>

        <div v-show="activeTab === 'jadwal'" class="rv-tab-body">
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal pengadaan</h2>
            <div class="pl-d-tiles">
              <div class="pl-d-tile">
                <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
                <div>
                  <span class="pl-d-tile-label">Target mulai pengadaan</span>
                  <strong>{{ tgl(detail.plan_item_tgl_mulai_pengadaan) }}</strong>
                  <span class="pl-d-tile-sub">{{ mulaiRelatif }}</span>
                </div>
              </div>
              <div class="pl-d-tile">
                <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
                <div>
                  <span class="pl-d-tile-label">Target selesai pengadaan</span>
                  <strong>{{ tgl(detail.plan_item_tgl_selesai_pengadaan) }}</strong>
                  <span class="pl-d-tile-sub">{{ selesaiRelatif }}</span>
                </div>
              </div>
              <div class="pl-d-tile">
                <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
                <div>
                  <span class="pl-d-tile-label">Target kontrak</span>
                  <strong>{{ tgl(detail.plan_item_tgl_target_kontrak) }}</strong>
                  <span class="pl-d-tile-sub">{{ kontrakRelatif }}</span>
                </div>
              </div>
              <div class="pl-d-tile">
                <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-clock" aria-hidden="true"></i></span>
                <div>
                  <span class="pl-d-tile-label">Durasi pengadaan</span>
                  <strong>{{ durasi == null ? '—' : `${durasi} hari` }}</strong>
                  <span class="pl-d-tile-sub">Dari mulai hingga kontrak</span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div v-show="activeTab === 'persetujuan'" class="rv-tab-body">
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Riwayat persetujuan</h2>
            <ApprovalTimeline :approval="detail.approval" />
          </section>
        </div>

        <div v-show="activeTab === 'aktivitas'" class="rv-tab-body">
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Aktivitas terakhir</h2>
            <p v-if="!aktivitas.length" class="ap-timeline-empty">Belum ada aktivitas.</p>
            <ul v-else class="pl-d-activity">
              <li v-for="(a, i) in aktivitas" :key="i">
                <span class="pl-d-act-icon" :class="`pl-d-act--${a.nada}`"><i :class="a.ikon" aria-hidden="true"></i></span>
                <div class="pl-d-act-main">
                  <strong>{{ a.judul }}</strong>
                  <span>Oleh {{ a.aktor_nama || 'Sistem' }}</span>
                </div>
                <time class="pl-d-act-time">{{ formatDate(a.waktu, 'DMY_JAM') }}</time>
              </li>
            </ul>
          </section>
        </div>
      </template>
    </div>
  </div>
</template>
