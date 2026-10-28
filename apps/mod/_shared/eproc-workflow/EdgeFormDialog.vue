<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Baris jalur; null = tambah. */
  record: { type: Object, default: null },
  /** Langkah pada versi kerja. */
  nodes: { type: Array, default: () => [] },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server. */
  error: { type: String, default: '' },
});

const emit = defineEmits(['update:visible', 'save']);

/** Dari langkah. */
const fromNodeId = ref(null);
/** Ke langkah. */
const toNodeId = ref(null);
/** Kode keputusan. */
const decisionCode = ref('');
/** Prioritas. */
const priority = ref(100);
/** Field kondisi. */
const condField = ref('');
/** Operator kondisi. */
const condOp = ref('gte');
/** Nilai kondisi. */
const condValue = ref('');
/** Galat lokal. */
const localError = ref('');

/** Mode ubah. */
const isEdit = computed(() => Boolean(props.record?.id));
/** Judul. */
const title = computed(() => (isEdit.value ? 'Ubah jalur' : 'Tambah jalur'));
/** Pil header. */
const badge = computed(() => (isEdit.value ? 'Ubah Data' : 'Data Baru'));
/** Opsi langkah. */
const nodeOptions = computed(() =>
  props.nodes.map((n) => ({
    id: n.id,
    label: `${n.node_key} — ${n.label}`,
  })),
);
/** Operator DSL. */
const opOptions = [
  { value: 'eq', label: 'Sama dengan' },
  { value: 'ne', label: 'Tidak sama' },
  { value: 'gt', label: 'Lebih dari' },
  { value: 'gte', label: 'Minimal' },
  { value: 'lt', label: 'Kurang dari' },
  { value: 'lte', label: 'Maksimal' },
];
/** Label langkah. */
function nodeName(id) {
  const hit = nodeOptions.value.find((n) => n.id === id);
  return hit?.label || '';
}
/** Label operator. */
const opLabel = computed(() => {
  const hit = opOptions.find((o) => o.value === condOp.value);
  return hit?.label || condOp.value;
});
/** Ringkasan kondisi. */
const conditionSummary = computed(() => {
  if (!String(condField.value).trim()) return 'Tanpa syarat';
  return `${condField.value} ${opLabel.value} ${condValue.value || '—'}`.trim();
});
/** Form siap simpan. */
const formValid = computed(() => Boolean(fromNodeId.value && toNodeId.value && fromNodeId.value !== toNodeId.value));
/** Persen kelengkapan dua ujung. */
const percent = computed(() => {
  let n = 0;
  if (fromNodeId.value) n += 1;
  if (toNodeId.value) n += 1;
  return Math.round((n / 2) * 100);
});
/** Galat tampil di dialog. */
const dialogError = computed(() => props.error || localError.value);
/** Baris ringkasan. */
const summaryRows = computed(() => [
  { icon: 'pi pi-sign-out', label: 'Dari', value: nodeName(fromNodeId.value) },
  { icon: 'pi pi-sign-in', label: 'Ke', value: nodeName(toNodeId.value) },
  { icon: 'pi pi-check', label: 'Keputusan', value: decisionCode.value },
  { icon: 'pi pi-filter', label: 'Kondisi', value: conditionSummary.value },
]);

/** Isi form. */
function fill() {
  localError.value = '';
  const rec = props.record || {};
  fromNodeId.value = rec.from_node_id ?? null;
  toNodeId.value = rec.to_node_id ?? null;
  decisionCode.value = String(rec.decision_code ?? '');
  priority.value = Number(rec.priority ?? 100);
  const cond = rec.condition_json && typeof rec.condition_json === 'object' ? rec.condition_json : {};
  condField.value = String(cond.field ?? '');
  condOp.value = String(cond.operator ?? 'gte');
  condValue.value = cond.value != null ? String(cond.value) : '';
}

watch(
  () => [props.visible, props.record],
  () => {
    if (props.visible) fill();
  },
);

/** Kirim payload. */
function handleSave() {
  localError.value = '';
  if (!fromNodeId.value || !toNodeId.value) {
    localError.value = 'Pilih langkah asal dan tujuan.';
    return;
  }
  if (fromNodeId.value === toNodeId.value) {
    localError.value = 'Langkah asal dan tujuan tidak boleh sama.';
    return;
  }
  const condition = condField.value.trim()
    ? { field: condField.value.trim(), operator: condOp.value, value: coerceValue(condValue.value) }
    : null;
  emit('save', {
    edge_id: props.record?.id ?? null,
    from_node_id: fromNodeId.value,
    to_node_id: toNodeId.value,
    decision_code: decisionCode.value,
    priority: priority.value,
    condition,
  });
}

/** Angka bila numerik. */
function coerceValue(raw) {
  const t = String(raw ?? '').trim();
  if (t === '') return t;
  const n = Number(t);
  return Number.isFinite(n) && t !== '' ? n : t;
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-arrow-right-arrow-left"
    :title="title"
    :badge="badge"
    subtitle="Hubungan antarlangkah dan syarat cabang"
    save-label="Simpan jalur"
    :saving="saving"
    :error="dialogError"
    :valid="formValid"
    :percent="percent"
    :summary-rows="summaryRows"
    info="Prioritas lebih kecil dinilai lebih dulu. Isi field kondisi hanya untuk cabang bersyarat."
    width="min(56rem, 96vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="handleSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-sitemap"></i></span>
        <div>
          <h3 class="afd-section-title">Informasi jalur</h3>
          <p class="afd-section-hint">Hubungkan dua langkah pada versi kerja.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="wf-edge-from">Dari <span class="afd-req">*</span></label>
          <Select
            id="wf-edge-from"
            v-model="fromNodeId"
            :options="nodeOptions"
            option-label="label"
            option-value="id"
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field">
          <label for="wf-edge-to">Ke <span class="afd-req">*</span></label>
          <Select
            id="wf-edge-to"
            v-model="toNodeId"
            :options="nodeOptions"
            option-label="label"
            option-value="id"
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field">
          <label for="wf-edge-decision">Keputusan</label>
          <InputText id="wf-edge-decision" v-model="decisionCode" size="small" class="w-full" placeholder="APPROVE" />
          <small class="afd-hint">Kosongkan bila jalur selalu dilalui.</small>
        </div>
        <div class="afd-field">
          <label for="wf-edge-priority">Prioritas</label>
          <InputNumber id="wf-edge-priority" v-model="priority" size="small" class="w-full" :min="1" :max="999" />
        </div>
      </div>
    </section>

    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-filter"></i></span>
        <div>
          <h3 class="afd-section-title">Syarat cabang</h3>
          <p class="afd-section-hint">Opsional. Contoh: amount minimal 500000000.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="wf-edge-field">Field kondisi</label>
          <InputText id="wf-edge-field" v-model="condField" size="small" class="w-full" placeholder="amount" />
        </div>
        <div class="afd-field">
          <label for="wf-edge-op">Operator</label>
          <Select
            id="wf-edge-op"
            v-model="condOp"
            :options="opOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field afd-span-2">
          <label for="wf-edge-value">Nilai</label>
          <InputText id="wf-edge-value" v-model="condValue" size="small" class="w-full" placeholder="500000000" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
