<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Baris langkah; null = tambah. */
  record: { type: Object, default: null },
  /** Jenis langkah. */
  nodeTypeOptions: { type: Array, default: () => [] },
  /** Resolver. */
  resolverOptions: { type: Array, default: () => [] },
  /** Mode routing. */
  routingOptions: { type: Array, default: () => [] },
  /** Level organisasi. */
  levelOptions: { type: Array, default: () => [] },
  /** Unit. */
  organisasiOptions: { type: Array, default: () => [] },
  /** Jabatan. */
  jabatanOptions: { type: Array, default: () => [] },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server. */
  error: { type: String, default: '' },
});

const emit = defineEmits(['update:visible', 'save']);

/** Kunci langkah. */
const nodeKey = ref('');
/** Jenis. */
const nodeType = ref('APPROVAL');
/** Label. */
const label = ref('');
/** Wajib dilalui. */
const isMandatory = ref(true);
/** Resolver. */
const resolverType = ref('ORIGIN_ORG_HEAD');
/** Target jabatan. */
const jabatanId = ref(null);
/** Target level induk. */
const organisasiLevelId = ref(null);
/** Target unit. */
const organisasiId = ref(null);
/** Role key. */
const roleKey = ref('');
/** User id langsung. */
const userId = ref('');
/** Mode routing. */
const routingMode = ref('AUTO');
/** Boleh override. */
const allowOverride = ref(false);
/** Alasan override. */
const reasonRequired = ref(false);
/** Ad-hoc review. */
const adhocReview = ref(false);
/** Ad-hoc revisi. */
const adhocRevision = ref(false);
/** Galat lokal. */
const localError = ref('');

/** Mode ubah. */
const isEdit = computed(() => Boolean(props.record?.id));
/** Judul. */
const title = computed(() => (isEdit.value ? 'Ubah langkah' : 'Tambah langkah'));
/** Pil header. */
const badge = computed(() => (isEdit.value ? 'Ubah Data' : 'Data Baru'));
/** Node tugas manusia. */
const isTask = computed(() => ['APPROVAL', 'VERIFICATION', 'REVIEW', 'ASSIGNMENT'].includes(nodeType.value));
/** Perlu level induk. */
const needLevel = computed(() => resolverType.value === 'ANCESTOR_ORG_HEAD');
/** Perlu jabatan. */
const needJabatan = computed(() => resolverType.value === 'POSITION');
/** Perlu unit + role. */
const needUnitRole = computed(() => resolverType.value === 'ORG_UNIT_ROLE');
/** Perlu user. */
const needUser = computed(() => resolverType.value === 'USER');
/** Label jenis. */
const typeLabel = computed(() => {
  const hit = props.nodeTypeOptions.find((o) => o.value === nodeType.value);
  return hit?.label || nodeType.value;
});
/** Label resolver. */
const resolverLabel = computed(() => {
  const hit = props.resolverOptions.find((o) => o.value === resolverType.value);
  return hit?.label || resolverType.value;
});
/** Label routing. */
const routingLabel = computed(() => {
  const hit = props.routingOptions.find((o) => o.value === routingMode.value);
  return hit?.label || routingMode.value;
});
/** Jumlah wajib terisi. */
const filledRequired = computed(() => {
  let n = 0;
  if (String(nodeKey.value).trim()) n += 1;
  if (String(label.value).trim()) n += 1;
  if (nodeType.value) n += 1;
  if (isTask.value && resolverType.value) n += 1;
  return n;
});
/** Total wajib. */
const requiredTotal = computed(() => (isTask.value ? 4 : 3));
/** Persen kelengkapan. */
const percent = computed(() => Math.round((filledRequired.value / requiredTotal.value) * 100));
/** Form siap simpan. */
const formValid = computed(() => filledRequired.value === requiredTotal.value);
/** Galat tampil di dialog. */
const dialogError = computed(() => props.error || localError.value);
/** Baris ringkasan. */
const summaryRows = computed(() => [
  { icon: 'pi pi-key', label: 'Kunci', value: nodeKey.value },
  { icon: 'pi pi-tag', label: 'Jenis', value: typeLabel.value },
  { icon: 'pi pi-user', label: 'Penerima', value: isTask.value ? resolverLabel.value : 'Tidak berlaku' },
  { icon: 'pi pi-directions', label: 'Routing', value: routingLabel.value },
]);
/** Petunjuk. */
const infoText = computed(() => {
  if (!isTask.value) return 'Langkah sistem (mulai, akhir, atau cabang) tidak membutuhkan penerima.';
  return 'Resolver menentukan siapa yang menerima tugas saat transaksi dijalankan.';
});

/** Isi form. */
function fill() {
  localError.value = '';
  const rec = props.record || {};
  nodeKey.value = String(rec.node_key ?? '');
  nodeType.value = String(rec.node_type ?? 'APPROVAL');
  label.value = String(rec.label ?? '');
  isMandatory.value = Number(rec.is_mandatory ?? 1) === 1;
  resolverType.value = String(rec.resolver_type ?? 'ORIGIN_ORG_HEAD');
  const cfg = rec.target_config && typeof rec.target_config === 'object' ? rec.target_config : {};
  jabatanId.value = cfg.jabatan_id ?? cfg.position_id ?? null;
  organisasiLevelId.value = cfg.organisasi_level_id ?? cfg.org_level_id ?? null;
  organisasiId.value = cfg.organisasi_id ?? cfg.org_unit_id ?? null;
  roleKey.value = String(cfg.role_key ?? '');
  userId.value = String(cfg.user_id ?? '');
  routingMode.value = String(rec.routing_mode ?? 'AUTO');
  allowOverride.value = Number(rec.allow_override ?? 0) === 1;
  reasonRequired.value = Number(rec.reason_required ?? 0) === 1;
  const acts = Array.isArray(rec.adhoc_actions) ? rec.adhoc_actions : [];
  adhocReview.value = acts.includes('REQUEST_REVIEW');
  adhocRevision.value = acts.includes('RETURN_FOR_REVISION');
}

watch(
  () => [props.visible, props.record],
  () => {
    if (props.visible) fill();
  },
);

watch(routingMode, (mode) => {
  if (mode === 'HYBRID') allowOverride.value = true;
});

/** Kirim payload. */
function handleSave() {
  localError.value = '';
  if (!String(nodeKey.value).trim() || !String(label.value).trim()) {
    localError.value = 'Kunci dan nama langkah wajib diisi.';
    return;
  }
  const target_config = {};
  if (needJabatan.value && jabatanId.value) target_config.jabatan_id = jabatanId.value;
  if (needLevel.value && organisasiLevelId.value) target_config.organisasi_level_id = organisasiLevelId.value;
  if (needUnitRole.value) {
    if (organisasiId.value) target_config.organisasi_id = organisasiId.value;
    if (roleKey.value) target_config.role_key = roleKey.value;
  }
  if (needUser.value && userId.value) target_config.user_id = userId.value;
  const adhoc_actions = [];
  if (adhocReview.value) adhoc_actions.push('REQUEST_REVIEW');
  if (adhocRevision.value) adhoc_actions.push('RETURN_FOR_REVISION');
  emit('save', {
    node_id: props.record?.id ?? null,
    node_key: nodeKey.value,
    node_type: nodeType.value,
    label: label.value,
    is_mandatory: isMandatory.value ? 1 : 0,
    resolver_type: isTask.value ? resolverType.value : null,
    target_config,
    routing_mode: routingMode.value,
    allow_override: allowOverride.value ? 1 : 0,
    reason_required: reasonRequired.value ? 1 : 0,
    adhoc_actions,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-share-alt"
    :title="title"
    :badge="badge"
    subtitle="Langkah, penerima, dan cara tujuan dipilih"
    save-label="Simpan langkah"
    :saving="saving"
    :error="dialogError"
    :valid="formValid"
    :percent="percent"
    :summary-rows="summaryRows"
    :info="infoText"
    width="min(66rem, 96vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="handleSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-flag"></i></span>
        <div>
          <h3 class="afd-section-title">Informasi langkah</h3>
          <p class="afd-section-hint">Kunci dipakai di jalur dan jejak transaksi.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="wf-node-key">Kunci <span class="afd-req">*</span></label>
          <InputText id="wf-node-key" v-model="nodeKey" size="small" class="w-full" placeholder="UNIT_HEAD" />
        </div>
        <div class="afd-field">
          <label for="wf-node-type">Jenis <span class="afd-req">*</span></label>
          <Select
            id="wf-node-type"
            v-model="nodeType"
            :options="nodeTypeOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field afd-span-2">
          <label for="wf-node-label">Nama tampilan <span class="afd-req">*</span></label>
          <InputText
            id="wf-node-label"
            v-model="label"
            size="small"
            class="w-full"
            placeholder="Persetujuan Kepala Unit"
          />
        </div>
        <div class="afd-field">
          <label for="wf-node-mandatory">Wajib dilalui</label>
          <ToggleSwitch id="wf-node-mandatory" v-model="isMandatory" />
        </div>
      </div>
    </section>

    <section v-if="isTask" class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-users"></i></span>
        <div>
          <h3 class="afd-section-title">Penerima</h3>
          <p class="afd-section-hint">Cara sistem memilih pejabat atau unit pada saat transaksi.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="wf-node-resolver">Resolver <span class="afd-req">*</span></label>
          <Select
            id="wf-node-resolver"
            v-model="resolverType"
            :options="resolverOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </div>
        <div v-if="needLevel" class="afd-field afd-span-2">
          <label for="wf-node-level">Level organisasi induk</label>
          <Select
            id="wf-node-level"
            v-model="organisasiLevelId"
            :options="levelOptions"
            option-label="organisasi_level_nama"
            option-value="organisasi_level_id"
            size="small"
            class="w-full"
            show-clear
            placeholder="Pilih level"
          />
        </div>
        <div v-if="needJabatan" class="afd-field afd-span-2">
          <label for="wf-node-jabatan">Jabatan</label>
          <Select
            id="wf-node-jabatan"
            v-model="jabatanId"
            :options="jabatanOptions"
            option-label="jabatan_nama"
            option-value="jabatan_id"
            size="small"
            class="w-full"
            filter
            show-clear
            placeholder="Pilih jabatan"
          />
        </div>
        <div v-if="needUnitRole" class="afd-field">
          <label for="wf-node-org">Unit</label>
          <Select
            id="wf-node-org"
            v-model="organisasiId"
            :options="organisasiOptions"
            option-label="organisasi_nama"
            option-value="organisasi_id"
            size="small"
            class="w-full"
            filter
            show-clear
            placeholder="Pilih unit"
          />
        </div>
        <div v-if="needUnitRole" class="afd-field">
          <label for="wf-node-role">Kunci peran</label>
          <InputText id="wf-node-role" v-model="roleKey" size="small" class="w-full" placeholder="BUDGET_VERIFIER" />
        </div>
        <div v-if="needUser" class="afd-field afd-span-2">
          <label for="wf-node-user">ID pengguna</label>
          <InputText id="wf-node-user" v-model="userId" size="small" class="w-full" placeholder="user_id" />
        </div>
      </div>
    </section>

    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-directions"></i></span>
        <div>
          <h3 class="afd-section-title">Routing</h3>
          <p class="afd-section-hint">Otomatis, manual, atau boleh diubah dengan alasan.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="wf-node-routing">Mode</label>
          <Select
            id="wf-node-routing"
            v-model="routingMode"
            :options="routingOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field">
          <label for="wf-node-override">Boleh ubah tujuan</label>
          <ToggleSwitch id="wf-node-override" v-model="allowOverride" :disabled="routingMode === 'AUTO'" />
        </div>
        <div class="afd-field">
          <label for="wf-node-reason">Alasan wajib saat override</label>
          <ToggleSwitch id="wf-node-reason" v-model="reasonRequired" />
        </div>
      </div>
    </section>

    <section v-if="isTask" class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-comments"></i></span>
        <div>
          <h3 class="afd-section-title">Ad-hoc</h3>
          <p class="afd-section-hint">Izin tambahan pada langkah tugas manusia.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <div class="afd-check">
            <Checkbox id="wf-node-adhoc-review" v-model="adhocReview" binary />
            <label for="wf-node-adhoc-review">Minta review</label>
          </div>
        </div>
        <div class="afd-field">
          <div class="afd-check">
            <Checkbox id="wf-node-adhoc-rev" v-model="adhocRevision" binary />
            <label for="wf-node-adhoc-rev">Kembalikan untuk revisi</label>
          </div>
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
