<script setup>
/**
 * Kontrak/SPK milik penyedia (hanya baca): daftar + detail (dokumen, PO/SPK + termin, agreement, BAST, kick off).
 * Dipakai bila akun penyedia (aksi kontrak_saya_*); panitia tetap memakai layar kontrak utama.
 */
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import '../contract-closure-saya.css';

// ============================================================
// PROPS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
});

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + formatter + paginasi + metadata modul
const { module } = useApi();
const { formatUserFacingError, formatDate, formatRupiah } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
const { first, limit } = useFwTablePagination();
const auth = useAuthStore();

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
// ============================================================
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
/** Baris fw_modules layar ini; judul = name, subjudul = description (kosong = disembunyikan). */
const fwModule = computed(() => findAuthModuleById(auth.modules, props.moduleId));
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || props.moduleId);
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());

// ============================================================
// KONSTANTA TAMPILAN
// ============================================================
/** Label + nada pil status kontrak. */
const STATUS_LABEL = { draft: 'Draf', active: 'Berjalan', completed: 'Selesai', cancelled: 'Dibatalkan' };
const STATUS_TONE = { draft: 'inactive', active: 'info', completed: 'active', cancelled: 'danger' };
/** Label pola penutupan kontrak. */
const POLA_LABEL = { legal_handoff: 'Melalui Legal', po_spk_agreement_bast: 'PO/SPK, Agreement, dan BAST', simple_spk: 'SPK sederhana' };
/** Label + nada status BAST. */
const BAST_LABEL = { draft: 'Draf', submitted: 'Diajukan', approved: 'Disetujui', rejected: 'Ditolak' };
const BAST_TONE = { draft: 'inactive', submitted: 'warn', approved: 'active', rejected: 'danger' };
/** Label tipe versi dokumen. */
const VERSI_LABEL = { draft: 'Draf', revisi: 'Revisi', addendum: 'Addendum' };
/** Label status PO/SPK. */
const PO_LABEL = { draft: 'Draf', issued: 'Diterbitkan', aktif: 'Aktif', selesai: 'Selesai' };

// ============================================================
// STATE
// ============================================================
/** Baris daftar kontrak halaman ini + total sesuai filter. */
const rows = ref([]);
const total = ref(0);
/** Ringkasan jumlah per status (tidak ikut filter). */
const summary = ref({});
/** Loading daftar, loading detail, galat halaman. */
const loading = ref(false);
const loadingDetail = ref(false);
const pageError = ref('');
/** Kata kunci (input) dan yang sudah diterapkan, filter status. */
const keyword = ref('');
const appliedKeyword = ref('');
const filterStatus = ref('');
/** Detail kontrak terbuka (null = tampilkan daftar). */
const detail = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Opsi filter status + "Semua Status". */
const statusOptions = computed(() => [{ label: 'Semua Status', value: '' }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ label, value }))]);
/** Halaman aktif, jumlah halaman, dan rentang baris. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
const rangeText = computed(() => (total.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`));
/** Termin pembayaran sebagai array (kosong bila format tidak dikenal). */
const termin = computed(() => (Array.isArray(detail.value?.po_spk?.po_spk_termin) ? detail.value.po_spk.po_spk_termin : []));
/** BAST terbaru. */
const bastTerbaru = computed(() => (detail.value?.bast ?? [])[0] ?? null);

// ============================================================
// HELPERS
// ============================================================
/** Tanggal ringkas atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}
/** Rupiah atau strip. */
function rp(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}
/** Kelas pil status. */
function pil(tone) {
  return `drc-status-tag drc-status-tag--${tone || 'inactive'}`;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar kontrak milik penyedia sesuai filter dan halaman. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(props.moduleId, 'kontrak', 'saya_list', {
      page: currentPage.value,
      limit: limit.value,
      keyword: appliedKeyword.value || undefined,
      contract_status: filterStatus.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    summary.value = res.summary ?? {};
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter/cari dari halaman pertama. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Pindah halaman. */
function goPage(p) {
  first.value = (Math.min(Math.max(1, p), pageCount.value) - 1) * limit.value;
  void loadRows();
}

/** Buka detail satu kontrak. */
async function bukaDetail(row) {
  loadingDetail.value = true;
  pageError.value = '';
  try {
    const res = await module(props.moduleId, 'kontrak', 'saya_get', { contract_id: row.contract_id });
    detail.value = res.result?.result ?? res.result;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loadingDetail.value = false;
  }
}

/** Kembali ke daftar. */
function kembali() {
  detail.value = null;
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(loadRows);
</script>

<template>
  <div class="module-contract-closure-saya">
    <div class="pl-page">
      <Message v-if="pageError" severity="error" :closable="false">{{ pageError }}</Message>

      <!-- ══ Detail ══ -->
      <template v-if="detail">
        <nav class="pl-crumbs" aria-label="Breadcrumb">
          <button type="button" class="pl-crumb-link" @click="kembali">{{ moduleTitle }}</button>
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <strong>Detail Kontrak</strong>
        </nav>

        <section class="pl-d-card pl-d-hero">
          <div class="pl-d-hero-main">
            <span class="pl-d-hero-icon"><i class="pi pi-file" aria-hidden="true"></i></span>
            <div class="min-w-0">
              <h1 class="pl-d-title">{{ detail.paket_judul }}</h1>
              <p class="pl-d-kode">{{ detail.contract_nomor || 'Nomor belum diterbitkan' }}</p>
              <p class="pl-d-sub">{{ detail.paket_kode }} • {{ POLA_LABEL[detail.contract_pola_penutupan] || detail.contract_pola_penutupan }}</p>
              <span :class="pil(STATUS_TONE[detail.contract_status])">{{ STATUS_LABEL[detail.contract_status] || detail.contract_status }}</span>
            </div>
          </div>
          <div class="pl-d-hero-side">
            <div class="pl-d-actions">
              <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="kembali" />
            </div>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-info-circle" aria-hidden="true"></i>Informasi Kontrak</h2>
          <dl class="pl-d-dl">
            <dt>Nilai kontrak</dt><dd><strong>{{ rp(detail.contract_nilai) }}</strong></dd>
            <dt>Periode</dt><dd>{{ tgl(detail.contract_mulai) }} – {{ tgl(detail.contract_selesai) }}</dd>
            <dt>Terakhir diperbarui</dt><dd>{{ tgl(detail.updated_at) }}</dd>
          </dl>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-copy" aria-hidden="true"></i>Dokumen Kontrak</h2>
          <p v-if="!detail.versi?.length" class="pd-empty">Belum ada dokumen kontrak yang diunggah panitia.</p>
          <div v-else class="pl-table-scroll">
            <table class="pd-table">
              <thead><tr><th>#</th><th>Dokumen</th><th>Jenis</th><th>Tanggal</th><th>Berkas</th></tr></thead>
              <tbody>
                <tr v-for="v in detail.versi" :key="v.contract_version_id">
                  <td>{{ v.contract_version_nomor }}</td>
                  <td>{{ v.contract_version_nama || 'Dokumen kontrak' }}<div v-if="v.contract_version_ket" class="pd-empty">{{ v.contract_version_ket }}</div></td>
                  <td>{{ VERSI_LABEL[v.contract_version_tipe] || v.contract_version_tipe }}</td>
                  <td>{{ tgl(v.created_at) }}</td>
                  <td><a v-if="v.contract_version_url" :href="v.contract_version_url" target="_blank" rel="noopener">Lihat berkas</a><span v-else>—</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file-edit" aria-hidden="true"></i>PO/SPK dan Jadwal Pembayaran</h2>
          <p v-if="!detail.po_spk" class="pd-empty">PO/SPK belum diterbitkan.</p>
          <template v-else>
            <dl class="pl-d-dl">
              <dt>Status</dt><dd>{{ PO_LABEL[detail.po_spk.po_spk_status] || detail.po_spk.po_spk_status }}</dd>
              <dt>Nominal</dt><dd><strong>{{ rp(detail.po_spk.po_spk_nominal) }}</strong></dd>
              <dt>Ruang lingkup</dt><dd>{{ detail.po_spk.po_spk_ruang_lingkup || '—' }}</dd>
            </dl>
            <div v-if="termin.length" class="pl-table-scroll">
              <table class="pd-table">
                <thead><tr><th>Termin</th><th>Persentase</th><th>Nominal</th><th>Keterangan</th></tr></thead>
                <tbody>
                  <tr v-for="(t, i) in termin" :key="i">
                    <td>{{ t.nama || `Termin ${i + 1}` }}</td>
                    <td>{{ t.persen != null ? `${t.persen}%` : '—' }}</td>
                    <td>{{ rp(t.nominal) }}</td>
                    <td>{{ t.keterangan || '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-pencil" aria-hidden="true"></i>Agreement, Kick Off, dan BAST</h2>
          <dl class="pl-d-dl">
            <dt>Agreement</dt>
            <dd>
              <template v-if="detail.agreement">Ditandatangani {{ tgl(detail.agreement.agreement_tanggal_tanda_tangan) }}<template v-if="detail.agreement.agreement_url"> • <a :href="detail.agreement.agreement_url" target="_blank" rel="noopener">Lihat berkas</a></template></template>
              <template v-else>Belum ada</template>
            </dd>
            <dt>Kick off</dt>
            <dd>
              <template v-if="detail.kick_off?.length">
                <div v-for="(k, i) in detail.kick_off" :key="i">{{ tgl(k.kick_off_jadwal) }}<template v-if="k.kick_off_notulen_url"> • <a :href="k.kick_off_notulen_url" target="_blank" rel="noopener">Notulen</a></template></div>
              </template>
              <template v-else>Belum dijadwalkan</template>
            </dd>
            <dt>BAST</dt>
            <dd>
              <template v-if="bastTerbaru">
                <span :class="pil(BAST_TONE[bastTerbaru.bast_status])">{{ BAST_LABEL[bastTerbaru.bast_status] || bastTerbaru.bast_status }}</span>
                <template v-if="bastTerbaru.bast_dokumen_url"> • <a :href="bastTerbaru.bast_dokumen_url" target="_blank" rel="noopener">Lihat berkas</a></template>
              </template>
              <template v-else>Belum diajukan</template>
            </dd>
          </dl>
        </section>
      </template>

      <!-- ══ Daftar ══ -->
      <template v-else>
        <header class="pl-head">
          <div class="min-w-0">
            <h1 class="pl-title">{{ moduleTitle }}</h1>
            <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
          </div>
          <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
            <Button
              :icon="summaryToggleIcon"
              severity="secondary"
              outlined
              size="small"
              :aria-label="summaryToggleLabel"
              :aria-pressed="showSummary"
              @click="toggleSummary"
            />
            <Button icon="pi pi-refresh" severity="secondary" outlined size="small" class="pl-refresh" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
          </div>
        </header>

        <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Total Kontrak</span><strong class="pl-kpi-value">{{ summary.total ?? 0 }}</strong></div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-file" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Draf</span><strong class="pl-kpi-value">{{ summary.draft ?? 0 }}</strong></div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-spinner" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Berjalan</span><strong class="pl-kpi-value">{{ summary.active ?? 0 }}</strong></div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Selesai</span><strong class="pl-kpi-value">{{ summary.completed ?? 0 }}</strong></div>
          </article>
        </section>

        <section class="pl-filters">
          <div class="pl-filter">
            <label for="ks-f-status">Status</label>
            <Select id="ks-f-status" v-model="filterStatus" :options="statusOptions" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
          </div>
          <div class="pl-search">
            <i class="pi pi-search" aria-hidden="true"></i>
            <input v-model="keyword" type="text" placeholder="Cari paket, kode paket, atau nomor kontrak..." aria-label="Cari kontrak" @keydown.enter="applyFilters" />
          </div>
        </section>

        <section class="pl-table-card">
          <div class="pl-table-scroll">
            <div v-if="loadingDetail" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
            <DataTable
              :value="rows"
              :loading="loading"
              data-key="contract_id"
              lazy
              class="pl-table"
              scrollable
              scroll-height="flex"
      >
              <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Belum ada kontrak atau SPK untuk Anda.</p>
            </div>
          </template>
              <Column header="Paket" style="min-width: 15rem">
                <template #body="{ data }">
                  <button type="button" class="pl-link" @click="bukaDetail(data)">{{ data.paket_judul }}</button>
                  <span class="pl-sub">{{ data.paket_kode }} • {{ data.contract_nomor || 'Nomor belum terbit' }}</span>
                </template>
              </Column>
              <Column header="Nilai" style="min-width: 9rem"><template #body="{ data }">{{ rp(data.contract_nilai) }}</template></Column>
              <Column header="Periode" style="min-width: 11rem"><template #body="{ data }">{{ tgl(data.contract_mulai) }} – {{ tgl(data.contract_selesai) }}</template></Column>
              <Column header="Status" style="min-width: 8rem">
                <template #body="{ data }"><span :class="pil(STATUS_TONE[data.contract_status])">{{ STATUS_LABEL[data.contract_status] || data.contract_status }}</span></template>
              </Column>
              <Column header="Aksi" style="width: 6rem">
                <template #body="{ data }">
                  <div class="pl-actions">
                    <button type="button" class="pl-icon-btn" aria-label="Lihat detail kontrak" @click="bukaDetail(data)"><i class="pi pi-eye" aria-hidden="true"></i></button>
                  </div>
                </template>
              </Column>
            </DataTable>
          </div>
          <footer class="pl-pager">
            <div class="pl-pager-left"><span>{{ rangeText }} dari <strong>{{ total }}</strong> kontrak</span></div>
            <nav class="pl-pager-right" aria-label="Navigasi halaman">
              <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Halaman sebelumnya" @click="goPage(currentPage - 1)"><i class="pi pi-angle-left" aria-hidden="true"></i></button>
              <button type="button" class="pl-page-btn pl-page-btn--on" aria-current="page">{{ currentPage }}</button>
              <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Halaman berikutnya" @click="goPage(currentPage + 1)"><i class="pi pi-angle-right" aria-hidden="true"></i></button>
            </nav>
          </footer>
        </section>
      </template>
    </div>
  </div>
</template>
