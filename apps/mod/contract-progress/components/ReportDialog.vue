<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';
import { decisionLabel } from './progressStatus.js';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Dialog laporan dan verifikasi satu milestone. */
defineProps({
  selected: { type: Object, default: null },
  reports: { type: Array, default: () => [] },
  reportLoading: { type: Boolean, default: false },
  reportError: { type: String, default: '' },
  reportMode: { type: String, default: 'create' },
  canSubmit: { type: Boolean, default: false },
  canSubmitCurrent: { type: Boolean, default: false },
  canVerifyCurrent: { type: Boolean, default: false },
  reportForm: { type: Object, required: true },
  verifyForm: { type: Object, required: true },
  decisionOptions: { type: Array, default: () => [] },
  saving: { type: Boolean, default: false },
  reportPage: { type: Number, default: 1 },
  reportPageCount: { type: Number, default: 1 },
  reportPages: { type: Array, default: () => [] },
  reportTotal: { type: Number, default: 0 },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['select-report', 'submit', 'verify', 'go-page']);

const { formatDate, formatNumber } = useUtils();

// ============================================================
// HELPERS
// ============================================================
/** Tanggal singkat atau strip. */
function tgl(value) {
  if (!value) return '—';
  try {
    return formatDate(value, 'DM3Y');
  } catch {
    return String(value).slice(0, 10);
  }
}

/** Persen tampilan. */
function pct(value) {
  if (value == null || value === '') return '—';
  return `${formatNumber(Number(value), 2)}%`;
}
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-chart-line"
    :title="selected?.contract_milestone_judul || 'Laporan progres'"
    subtitle="Pengajuan dan verifikasi laporan milestone ini."
    width="min(66rem, 96vw)"
    dialog-class="cp-dialog"
  >
    <p class="cp-muted">Progres resmi milestone ini {{ pct(selected?.verified_percent) }}. Yang dihitung hanya laporan yang sudah disahkan.</p>
    <Message v-if="reportError" severity="error" :closable="false">{{ reportError }}</Message>
    <div class="cp-split">
      <div>
        <div class="cp-table-scroll">
          <DataTable :value="reports" :loading="reportLoading" data-key="progress_report_id" size="small">
            <Column field="progress_report_nomor" header="Laporan" style="min-width: 10rem">
              <template #body="{ data }">
                <button type="button" class="cp-link" @click="emit('select-report', data)">{{ data.progress_report_nomor || 'Tanpa nomor' }}</button>
                <div class="cp-subline">Versi {{ data.progress_report_versi || 1 }} · {{ tgl(data.progress_report_periode) }}</div>
              </template>
            </Column>
            <Column header="Klaim" style="width: 6rem">
              <template #body="{ data }">{{ pct(data.progress_report_klaim) }}</template>
            </Column>
            <Column header="Disahkan" style="width: 6rem">
              <template #body="{ data }">{{ data.progress_report_status === 'approved' ? pct(data.progress_verification_progres) : '—' }}</template>
            </Column>
            <Column header="Status" style="width: 10rem">
              <template #body="{ data }">
                <RefStatusTag kind="report" :status="data.progress_report_status" />
                <div v-if="data.progress_verification_keputusan" class="cp-subline">{{ decisionLabel(data.progress_verification_keputusan) }}</div>
              </template>
            </Column>
            <template #empty>
              <p class="cp-muted">Belum ada laporan pada milestone ini.</p>
            </template>
          </DataTable>
        </div>
        <footer v-if="reportPageCount > 1" class="cp-pager">
          <span class="cp-muted">{{ reportTotal }} laporan</span>
          <div class="cp-pager-side">
            <button type="button" class="cp-page-btn" aria-label="Halaman laporan sebelumnya" :disabled="reportPage <= 1" @click="emit('go-page', reportPage - 1)">
              <i class="pi pi-angle-left" aria-hidden="true"></i>
            </button>
            <button
              v-for="n in reportPages"
              :key="'r' + n"
              type="button"
              class="cp-page-btn"
              :class="{ 'cp-page-btn--on': n === reportPage }"
              @click="emit('go-page', n)"
            >{{ n }}</button>
            <button type="button" class="cp-page-btn" aria-label="Halaman laporan berikutnya" :disabled="reportPage >= reportPageCount" @click="emit('go-page', reportPage + 1)">
              <i class="pi pi-angle-right" aria-hidden="true"></i>
            </button>
          </div>
        </footer>
      </div>

      <div class="cp-form">
        <h2 style="margin-bottom: 0">{{ reportMode === 'new_version' ? 'Ajukan versi baru' : 'Ajukan laporan' }}</h2>
        <p v-if="!canSubmit" class="cp-muted">Anda dapat melihat laporan. Pengajuan dilakukan oleh penyedia atau penanggung jawab kontrak.</p>
        <template v-else>
          <div class="cp-field">
            <label for="cp-periode">Periode <span class="cp-req">*</span></label>
            <DatePicker id="cp-periode" v-model="reportForm.periode" date-format="dd MM yy" show-icon size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-klaim">Persentase periode ini <span class="cp-req">*</span></label>
            <InputNumber id="cp-klaim" v-model="reportForm.klaim" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-volume">Volume</label>
            <InputNumber id="cp-volume" v-model="reportForm.volume" :min="0" :max-fraction-digits="4" size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-uraian">Uraian <span class="cp-req">*</span></label>
            <Textarea id="cp-uraian" v-model="reportForm.uraian" rows="4" auto-resize maxlength="4000" />
            <span class="cp-muted">{{ String(reportForm.uraian || '').length }}/4000</span>
          </div>
          <div class="cp-field">
            <label for="cp-bukti">Tautan bukti</label>
            <InputText id="cp-bukti" v-model="reportForm.bukti_url" size="small" class="w-full" />
          </div>
          <Button
            :label="reportMode === 'new_version' ? 'Ajukan versi baru' : 'Ajukan laporan'"
            icon="pi pi-send"
            size="small"
            :disabled="!canSubmitCurrent || saving"
            :loading="saving"
            @click="emit('submit')"
          />
        </template>

        <template v-if="canVerifyCurrent">
          <h2 style="margin: 0.5rem 0 0">Verifikasi</h2>
          <div class="cp-field">
            <label for="cp-decision">Keputusan <span class="cp-req">*</span></label>
            <Select id="cp-decision" v-model="verifyForm.decision" :options="decisionOptions" option-label="label" option-value="value" placeholder="Pilih keputusan" size="small" class="w-full" />
          </div>
          <div v-if="verifyForm.decision === 'accepted' || verifyForm.decision === 'partial'" class="cp-field">
            <label for="cp-approved">Progres yang disahkan <span v-if="verifyForm.decision === 'partial'" class="cp-req">*</span></label>
            <InputNumber id="cp-approved" v-model="verifyForm.approved_progress" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-catatan">Catatan</label>
            <Textarea id="cp-catatan" v-model="verifyForm.catatan" rows="3" auto-resize maxlength="2000" />
          </div>
          <Button label="Simpan verifikasi" icon="pi pi-check" size="small" :loading="saving" @click="emit('verify')" />
        </template>
      </div>
    </div>
  </AppModalDialog>
</template>
