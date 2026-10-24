<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';
import { REQUIREMENT_LABEL } from './paymentStatus.js';

/** Dialog syarat, tagihan, keputusan, dan sinkron bayar satu termin. */
defineProps({
  selected: { type: Object, default: null },
  panelError: { type: String, default: '' },
  requirements: { type: Array, default: () => [] },
  invoices: { type: Array, default: () => [] },
  decidableInvoices: { type: Array, default: () => [] },
  approvedInvoices: { type: Array, default: () => [] },
  visiblePayments: { type: Array, default: () => [] },
  payLoading: { type: Boolean, default: false },
  unmetRequirements: { type: Array, default: () => [] },
  unmetRequirementText: { type: String, default: '' },
  appliedKeyword: { type: String, default: '' },
  canRequirement: { type: Boolean, default: false },
  canSubmit: { type: Boolean, default: false },
  canDecide: { type: Boolean, default: false },
  canSync: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  invoiceForm: { type: Object, required: true },
  decideForm: { type: Object, required: true },
  syncForm: { type: Object, required: true },
  decisionOptions: { type: Array, default: () => [] },
  paymentStatusOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['add-requirement', 'submit-invoice', 'reuse-invoice', 'save-decision', 'save-sync']);

const { formatRupiah } = useUtils();

/** Rupiah atau strip. */
function money(value) {
  return value == null || value === '' ? '—' : formatRupiah(Number(value));
}

/** Label jenis syarat. */
function requirementLabel(value) {
  return REQUIREMENT_LABEL[value] || value || '—';
}
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    dialog-class="cpm-dialog"
    variant="primary"
    icon="pi pi-wallet"
    :title="selected?.contract_nomor || 'Termin'"
    subtitle="Syarat pencairan, tagihan, dan status bayar."
    width="min(42rem, 96vw)"
  >
    <p v-if="!selected" class="cpm-muted">Pilih satu termin untuk mengelola syarat dan tagihan.</p>
    <div v-else class="cpm-stack">
      <Message severity="info" :closable="false" size="small">
        Syarat yang belum terpenuhi menghalangi persetujuan tagihan. Pengecualian memerlukan catatan.
      </Message>
      <Message v-if="panelError" severity="error" :closable="false" size="small">{{ panelError }}</Message>

      <h3 class="cpm-sub">Syarat pencairan</h3>
      <ul class="cpm-stack">
        <li v-for="req in requirements" :key="req.payment_term_requirement_id">
          <div class="cpm-req-line">
            <strong>{{ requirementLabel(req.payment_term_requirement_tipe) }}</strong>
            <span class="cpm-status-tag" :class="req.requirement_met ? 'cpm-status-tag--active' : 'cpm-status-tag--warn'">
              <i :class="req.requirement_met ? 'pi pi-check' : 'pi pi-exclamation-triangle'" aria-hidden="true" />
              {{ req.requirement_met ? 'Terpenuhi' : 'Belum terpenuhi' }}
            </span>
          </div>
          <div class="cpm-muted">{{ req.requirement_label || 'Status syarat belum diketahui' }}</div>
          <div v-if="req.payment_term_requirement_catatan" class="cpm-muted">{{ req.payment_term_requirement_catatan }}</div>
        </li>
        <li v-if="!requirements.length" class="cpm-muted">Belum ada syarat.</li>
      </ul>
      <Button v-if="canRequirement" label="Tambah syarat" icon="pi pi-plus" size="small" outlined @click="emit('add-requirement')" />

      <h3 class="cpm-sub">Tagihan</h3>
      <ul class="cpm-stack">
        <li v-for="inv in invoices" :key="inv.payment_request_id">
          <div>
            <AppHighlightText :text="inv.payment_request_nomor || 'Tanpa nomor'" :keyword="appliedKeyword" />
            <RefStatusTag :status="inv.payment_request_status" kind="invoice" />
          </div>
          <div class="cpm-muted">{{ money(inv.payment_request_klaim) }}<template v-if="inv.payment_request_disetujui != null"> · disetujui {{ money(inv.payment_request_disetujui) }}</template></div>
          <Button
            v-if="canSubmit && inv.payment_request_status === 'revision_required'"
            label="Ajukan ulang"
            size="small"
            text
            @click="emit('reuse-invoice', inv)"
          />
        </li>
        <li v-if="!invoices.length" class="cpm-muted">Belum ada tagihan pada termin ini.</li>
      </ul>

      <div v-if="canSubmit" class="cpm-stack">
        <div class="cpm-field">
          <label for="cpm-nomor">Nomor tagihan <span class="cpm-req">*</span></label>
          <InputText id="cpm-nomor" v-model="invoiceForm.nomor" size="small" />
        </div>
        <div class="cpm-field">
          <label for="cpm-tgl">Tanggal <span class="cpm-req">*</span></label>
          <DatePicker id="cpm-tgl" v-model="invoiceForm.tanggal" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cpm-field">
          <label for="cpm-klaim">Nilai tagihan <span class="cpm-req">*</span></label>
          <InputNumber id="cpm-klaim" v-model="invoiceForm.klaim" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
        </div>
        <Button label="Ajukan tagihan" icon="pi pi-send" size="small" :loading="saving" @click="emit('submit-invoice')" />
      </div>

      <div v-if="canDecide && decidableInvoices.length" class="cpm-stack">
        <h3 class="cpm-sub">Keputusan keuangan</h3>
        <div class="cpm-field">
          <label for="cpm-inv">Tagihan</label>
          <Select
            v-model="decideForm.payment_request_id"
            input-id="cpm-inv"
            :options="decidableInvoices"
            option-label="payment_request_nomor"
            option-value="payment_request_id"
            placeholder="Pilih tagihan"
            size="small"
          />
        </div>
        <div class="cpm-field">
          <label for="cpm-decision">Keputusan</label>
          <Select v-model="decideForm.decision" input-id="cpm-decision" :options="decisionOptions" option-label="label" option-value="value" size="small" />
        </div>
        <div v-if="decideForm.decision === 'approve'" class="cpm-field">
          <label for="cpm-approved">Nilai disetujui <span class="cpm-req">*</span></label>
          <InputNumber id="cpm-approved" v-model="decideForm.approved_amount" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
        </div>
        <div v-if="decideForm.decision === 'approve' && unmetRequirements.length" class="cpm-field">
          <Message severity="warn" :closable="false" size="small">
            Syarat berikut belum terpenuhi: {{ unmetRequirementText }}. Centang pengecualian dan isi catatan bila tetap disetujui.
          </Message>
          <div class="cpm-req-line">
            <Checkbox v-model="decideForm.override" input-id="cpm-override" binary />
            <label for="cpm-override">Setujui dengan pengecualian</label>
          </div>
        </div>
        <div class="cpm-field">
          <label for="cpm-catatan">Catatan <span v-if="decideForm.override" class="cpm-req">*</span></label>
          <Textarea id="cpm-catatan" v-model="decideForm.catatan" rows="2" auto-resize />
        </div>
        <Button label="Simpan keputusan" size="small" :loading="saving" @click="emit('save-decision')" />
      </div>

      <div v-if="canSync" class="cpm-stack">
        <h3 class="cpm-sub">Sinkron pembayaran</h3>
        <div class="cpm-field">
          <label for="cpm-approved-inv">Tagihan disetujui</label>
          <Select
            v-model="syncForm.payment_request_id"
            input-id="cpm-approved-inv"
            :options="approvedInvoices"
            option-label="payment_request_nomor"
            option-value="payment_request_id"
            placeholder="Pilih tagihan disetujui"
            size="small"
            :disabled="!approvedInvoices.length"
          />
        </div>
        <div class="cpm-field">
          <label for="cpm-ext">ID transaksi eksternal <span class="cpm-req">*</span></label>
          <InputText id="cpm-ext" v-model="syncForm.external_transaction_id" size="small" />
        </div>
        <div class="cpm-field">
          <label for="cpm-paid">Jumlah dibayar <span class="cpm-req">*</span></label>
          <InputNumber id="cpm-paid" v-model="syncForm.paid_amount" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="cpm-field">
          <label for="cpm-paid-at">Dibayar pada</label>
          <DatePicker id="cpm-paid-at" v-model="syncForm.paid_at" show-time date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cpm-field">
          <label for="cpm-pay-status">Status bayar</label>
          <Select v-model="syncForm.status" input-id="cpm-pay-status" :options="paymentStatusOptions" option-label="label" option-value="value" size="small" />
        </div>
        <Button label="Simpan sinkron" icon="pi pi-sync" size="small" :loading="saving" :disabled="!approvedInvoices.length" @click="emit('save-sync')" />
      </div>

      <h3 class="cpm-sub">Riwayat bayar</h3>
      <ul class="cpm-stack">
        <li v-for="pay in visiblePayments" :key="pay.payment_transaction_id">
          <div>{{ pay.external_transaction_id }} · {{ money(pay.payment_transaction_nilai) }}</div>
          <RefStatusTag :status="pay.payment_transaction_status" kind="payment" />
        </li>
        <li v-if="!payLoading && !visiblePayments.length" class="cpm-muted">Belum ada pembayaran tercatat.</li>
      </ul>
    </div>
  </AppModalDialog>
</template>
