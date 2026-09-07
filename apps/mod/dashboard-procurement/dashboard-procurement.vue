<script setup>
/**
 * Layar dashboard pengadaan — persona + pending approval (tanpa shell CRUD).
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Chart as ChartJS, registerables } from 'chart.js';
import Chart from 'primevue/chart';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import ProgressSpinner from 'primevue/progressspinner';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import Tabs from 'primevue/tabs';
import TabList from 'primevue/tablist';
import Tab from 'primevue/tab';
import TabPanels from 'primevue/tabpanels';
import TabPanel from 'primevue/tabpanel';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import './dashboard-procurement.css';

ChartJS.register(...registerables);

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dashboard-procurement';

// Dispatcher API + RBAC + sumber data
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatNumber, formatCurrency, formatDate, formatUserFacingError } = useUtils();
const router = useRouter();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live' });

/** Flag loading. */
const loading = ref(false);
/** Error halaman. */
const pageError = ref('');
/** Payload procurement. */
const procurement = ref(null);
/** Payload vendor. */
const vendorDash = ref(null);
/** Payload user/PIC. */
const userDash = ref(null);
/** Payload executive. */
const executive = ref(null);
/** Payload pending approval. */
const pending = ref(null);
/** Tab persona aktif. */
const activePersona = ref('procurement');

/** Opsi switcher live/demo. */
const sourceSwitcherOptions = computed(() =>
  (sourceOptions.value || []).map((o) => ({
    ...o,
    icon: o.value === 'dummy' ? 'pi pi-sparkles' : 'pi pi-database',
  })),
);

/** Persona yang boleh dilihat. */
const visiblePersonas = computed(() => {
  const list = [];
  if (can('dash_procurement')) list.push({ id: 'procurement', label: 'Procurement', icon: 'pi pi-briefcase' });
  if (can('dash_vendor')) list.push({ id: 'vendor', label: 'Vendor', icon: 'pi pi-building' });
  if (can('dash_user')) list.push({ id: 'user', label: 'PIC / User', icon: 'pi pi-user' });
  if (can('dash_executive')) list.push({ id: 'executive', label: 'Eksekutif', icon: 'pi pi-chart-line' });
  if (can('dash_pending_approval')) list.push({ id: 'pending', label: 'Pending Approval', icon: 'pi pi-inbox' });
  return list;
});

/** Data chart status paket. */
const statusChartData = computed(() => {
  const rows = procurement.value?.kpi?.paket_by_status ?? [];
  return {
    labels: rows.map((r) => r.status),
    datasets: [
      {
        data: rows.map((r) => r.count),
        backgroundColor: ['#94a3b8', '#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ef4444', '#64748b'],
      },
    ],
  };
});

/** Opsi chart donut. */
const chartOptions = {
  plugins: { legend: { position: 'bottom' } },
  maintainAspectRatio: false,
};

/** Muat semua panel yang diizinkan. */
async function loadAll() {
  if (!can('data_list') && visiblePersonas.value.length === 0) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat dashboard pengadaan.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const payload = apiPayload({});
    const tasks = [];
    if (can('dash_procurement')) {
      tasks.push(
        module(MODULE_ID, 'dash', 'procurement', payload).then((res) => {
          procurement.value = res.result ?? null;
        }),
      );
    }
    if (can('dash_vendor')) {
      tasks.push(
        module(MODULE_ID, 'dash', 'vendor', payload).then((res) => {
          vendorDash.value = res.result ?? null;
        }),
      );
    }
    if (can('dash_user')) {
      tasks.push(
        module(MODULE_ID, 'dash', 'user', payload).then((res) => {
          userDash.value = res.result ?? null;
        }),
      );
    }
    if (can('dash_executive')) {
      tasks.push(
        module(MODULE_ID, 'dash', 'executive', payload).then((res) => {
          executive.value = res.result ?? null;
        }),
      );
    }
    if (can('dash_pending_approval')) {
      tasks.push(
        module(MODULE_ID, 'dash', 'pending_approval', payload).then((res) => {
          pending.value = res.result ?? null;
        }),
      );
    }
    await Promise.all(tasks);
    if (visiblePersonas.value.length && !visiblePersonas.value.some((p) => p.id === activePersona.value)) {
      activePersona.value = visiblePersonas.value[0].id;
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Buka deep-link modul sumber (navigasi FW, bukan API lintas modul). */
function openDeepLink(path) {
  if (!path) return;
  void router.push(path);
}

watch(dataSource, () => {
  void loadAll();
});

onMounted(() => {
  void loadAll();
});
</script>

<template>
  <div class="module-dashboard-procurement">
    <AppPageAlert
      v-if="pageError"
      class="mb-2 shrink-0 mx-3 mt-2"
    >
      {{ pageError }}
    </AppPageAlert>

    <div class="ddp-scroll">
      <header class="ddp-header">
        <div>
          <h1 class="ddp-title">Dashboard Pengadaan</h1>
          <p class="ddp-sub">Ringkasan operasional, vendor, PIC, eksekutif, dan antrian persetujuan.</p>
        </div>
        <div class="flex align-items-center gap-2 flex-wrap">
          <Tag
            v-if="isDummyActive || procurement?.is_dummy || vendorDash?.is_dummy"
            severity="warn"
            value="Data demo"
          />
          <SelectButton
            v-if="dummySelectable"
            :model-value="dataSource"
            :options="sourceSwitcherOptions"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            aria-label="Sumber data dashboard"
            @update:model-value="(v) => (dataSource = v)"
          >
            <template #option="{ option }">
              <i
                :class="option.icon"
                class="mr-1"
              />
              {{ option.label }}
            </template>
          </SelectButton>
        </div>
      </header>

      <div
        v-if="loading"
        class="flex justify-content-center py-6"
      >
        <ProgressSpinner
          style="width: 2.5rem; height: 2.5rem"
          stroke-width="4"
        />
      </div>

      <template v-else>
        <div
          v-if="!visiblePersonas.length"
          class="ddp-empty"
        >
          Tidak ada panel yang dapat ditampilkan untuk akun Anda.
        </div>

        <Tabs
          v-else
          v-model:value="activePersona"
          class="ddp-tabs"
        >
          <TabList>
            <Tab
              v-for="p in visiblePersonas"
              :key="p.id"
              :value="p.id"
            >
              <i
                :class="p.icon"
                class="mr-2"
              />
              {{ p.label }}
            </Tab>
          </TabList>
          <TabPanels>
            <TabPanel
              v-if="can('dash_procurement')"
              value="procurement"
            >
              <div class="ddp-kpi-grid">
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Total paket</div>
                  <div class="ddp-kpi__value">{{ formatNumber(procurement?.kpi?.paket_total ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Tahap overdue</div>
                  <div class="ddp-kpi__value">{{ formatNumber(procurement?.kpi?.overdue_tahap ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Nilai berjalan (HPS)</div>
                  <div class="ddp-kpi__value">{{ formatCurrency(procurement?.kpi?.nilai_berjalan ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Pending approval</div>
                  <div class="ddp-kpi__value">{{ formatNumber(procurement?.kpi?.pending_approval_count ?? 0) }}</div>
                </div>
              </div>
              <div class="ddp-panel">
                <h2 class="ddp-panel__title">Paket per status</h2>
                <div
                  v-if="(procurement?.kpi?.paket_by_status ?? []).length"
                  class="ddp-chart-wrap"
                  style="height: 16rem"
                >
                  <Chart
                    type="doughnut"
                    :data="statusChartData"
                    :options="chartOptions"
                  />
                </div>
                <p
                  v-else
                  class="ddp-empty"
                >
                  Belum ada data paket.
                </p>
              </div>
            </TabPanel>

            <TabPanel
              v-if="can('dash_vendor')"
              value="vendor"
            >
              <div class="ddp-kpi-grid">
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Status verifikasi</div>
                  <div class="ddp-kpi__value" style="font-size: 1rem">
                    {{ vendorDash?.kpi?.verifikasi_label ?? '—' }}
                  </div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Partisipasi (ronde)</div>
                  <div class="ddp-kpi__value">{{ formatNumber(vendorDash?.kpi?.partisipasi_paket ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Undangan</div>
                  <div class="ddp-kpi__value">{{ formatNumber(vendorDash?.kpi?.undangan_aktif ?? 0) }}</div>
                </div>
              </div>
            </TabPanel>

            <TabPanel
              v-if="can('dash_user')"
              value="user"
            >
              <div class="ddp-kpi-grid">
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Paket sebagai PIC</div>
                  <div class="ddp-kpi__value">{{ formatNumber(userDash?.kpi?.paket_sebagai_pic ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Tahap ongoing</div>
                  <div class="ddp-kpi__value">{{ formatNumber(userDash?.kpi?.tahap_ongoing ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Pending approval</div>
                  <div class="ddp-kpi__value">{{ formatNumber(userDash?.kpi?.pending_approval_count ?? 0) }}</div>
                </div>
              </div>
            </TabPanel>

            <TabPanel
              v-if="can('dash_executive')"
              value="executive"
            >
              <div class="ddp-kpi-grid">
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Paket berjalan</div>
                  <div class="ddp-kpi__value">{{ formatNumber(executive?.kpi?.paket_berjalan ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Paket selesai</div>
                  <div class="ddp-kpi__value">{{ formatNumber(executive?.kpi?.paket_selesai ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Nilai HPS berjalan</div>
                  <div class="ddp-kpi__value">{{ formatCurrency(executive?.kpi?.nilai_hps_berjalan ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Nilai kontrak</div>
                  <div class="ddp-kpi__value">{{ formatCurrency(executive?.kpi?.nilai_kontrak ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Usulan aktif</div>
                  <div class="ddp-kpi__value">{{ formatNumber(executive?.kpi?.usulan_aktif ?? 0) }}</div>
                </div>
                <div class="ddp-kpi">
                  <div class="ddp-kpi__label">Vendor aktif</div>
                  <div class="ddp-kpi__value">{{ formatNumber(executive?.kpi?.vendor_active ?? 0) }}</div>
                </div>
              </div>
            </TabPanel>

            <TabPanel
              v-if="can('dash_pending_approval')"
              value="pending"
            >
              <div class="ddp-panel">
                <h2 class="ddp-panel__title">
                  Menunggu keputusan Anda ({{ formatNumber(pending?.total ?? 0) }})
                </h2>
                <DataTable
                  :value="pending?.rows ?? []"
                  size="small"
                  striped-rows
                  :paginator="(pending?.rows?.length ?? 0) > 10"
                  :rows="10"
                  empty-message="Tidak ada dokumen menunggu approval."
                >
                  <Column
                    header="Jenis"
                    field="tipe_label"
                  />
                  <Column header="Dibuat">
                    <template #body="{ data }">
                      {{ data.created_at ? formatDate(data.created_at, 'DM3Y') : '—' }}
                    </template>
                  </Column>
                  <Column header="Status">
                    <template #body="{ data }">
                      <Tag
                        :value="data.status_instance"
                        severity="warn"
                      />
                    </template>
                  </Column>
                  <Column header="Buka">
                    <template #body="{ data }">
                      <a
                        href="#"
                        class="ddp-link"
                        @click.prevent="openDeepLink(data.deep_link)"
                      >Buka modul</a>
                    </template>
                  </Column>
                </DataTable>
              </div>
            </TabPanel>
          </TabPanels>
        </Tabs>
      </template>
    </div>
  </div>
</template>
