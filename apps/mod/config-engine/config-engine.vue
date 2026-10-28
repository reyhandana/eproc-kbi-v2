<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import ToggleSwitch from 'primevue/toggleswitch';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './config-engine.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'config-engine';

// Dispatcher API + RBAC + toast + formatter error
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();
/** Konteks jabatan aktif. */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    void loadConfig();
  },
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat config. */
const loading = ref(true);
/** Sedang menyimpan. */
const saving = ref(false);
/** Config masih memakai default (belum ada baris / JSON invalid). */
const isDefault = ref(true);
/** PK baris tenant_config bila ada. */
const tenantConfigId = ref(null);
/** Form feature flag. */
const form = reactive({
  plan_type: 'none',
  plan_binding: 'loose',
  request_form: 'standalone_form',
  verification_model: 'drt_simple',
  contract_closure_pattern: 'po_spk_agreement_bast',
  require_ba_approval: false,
  prinsip_enabled: false,
  anggaran_enabled: false,
  inventory_enabled: false,
  customer_enabled: false,
  tte_enabled: false,
  blast_vendor_enabled: false,
  katalog_enabled: true,
});

/** Opsi jenis rencana. */
const planTypeOptions = [
  { label: 'Tanpa rencana (none)', value: 'none' },
  { label: 'RUP', value: 'rup' },
  { label: 'RKAT', value: 'rkat' },
  { label: 'RKAP', value: 'rkap' },
];
/** Opsi mode ikatan pagu (ekstensi plan_binding). */
const planBindingOptions = [
  { label: 'Longgar (indikatif)', value: 'loose' },
  { label: 'Ketat (satu baris)', value: 'strict' },
  { label: 'Gabungan beberapa baris', value: 'multiple' },
];
/** Opsi bentuk usulan. */
const requestFormOptions = [
  { label: 'Form mandiri', value: 'standalone_form' },
  { label: 'Tertanam di surat', value: 'embedded_in_letter' },
];
/** Opsi model verifikasi vendor. */
const verificationOptions = [
  { label: 'DRT sederhana', value: 'drt_simple' },
  { label: 'Review kepatuhan', value: 'compliance_review' },
  { label: 'Onboarding bertahap', value: 'staged_onboarding' },
];
/** Opsi pola penutupan kontrak. */
const contractOptions = [
  { label: 'Serah terima legal', value: 'legal_handoff' },
  { label: 'PO / SPK / perjanjian / BAST', value: 'po_spk_agreement_bast' },
  { label: 'SPK sederhana', value: 'simple_spk' },
];

/** Boleh simpan (RBAC). */
const canUpdate = computed(() => can('config_update'));

// ============================================================
// HANDLERS
// ============================================================
/** Terapkan payload config ke form lokal. */
function applyConfig(payload) {
  const row = payload?.result ?? payload;
  const flags = row?.flags ?? row;
  const extensions = row?.extensions ?? {};
  form.plan_type = flags?.plan_type ?? 'none';
  form.plan_binding = ['strict', 'loose', 'multiple'].includes(extensions?.plan_binding)
    ? extensions.plan_binding
    : 'loose';
  form.request_form = flags?.request_form ?? 'standalone_form';
  form.verification_model = flags?.verification_model ?? 'drt_simple';
  form.contract_closure_pattern = flags?.contract_closure_pattern ?? 'po_spk_agreement_bast';
  form.require_ba_approval = Boolean(flags?.require_ba_approval);
  form.prinsip_enabled = Boolean(flags?.prinsip_enabled);
  form.anggaran_enabled = Boolean(flags?.anggaran_enabled);
  form.inventory_enabled = Boolean(flags?.inventory_enabled);
  form.customer_enabled = Boolean(flags?.customer_enabled);
  form.tte_enabled = Boolean(flags?.tte_enabled);
  form.blast_vendor_enabled = Boolean(flags?.blast_vendor_enabled);
  form.katalog_enabled = flags?.katalog_enabled !== false;
  isDefault.value = Boolean(row?.is_default);
  tenantConfigId.value = row?.tenant_config_id ?? null;
}

/** Muat konfigurasi tenant. */
async function loadConfig() {
  pageError.value = '';
  loading.value = true;
  try {
    const res = await module(MODULE_ID, 'config', 'get', withWorkContext({}));
    applyConfig(res);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Simpan konfigurasi. */
async function saveConfig() {
  if (!canUpdate.value) {
    return;
  }
  saving.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'config', 'update', withWorkContext({
      plan_type: form.plan_type,
      request_form: form.request_form,
      verification_model: form.verification_model,
      contract_closure_pattern: form.contract_closure_pattern,
      require_ba_approval: form.require_ba_approval,
      prinsip_enabled: form.prinsip_enabled,
      anggaran_enabled: form.anggaran_enabled,
      inventory_enabled: form.inventory_enabled,
      customer_enabled: form.customer_enabled,
      tte_enabled: form.tte_enabled,
      blast_vendor_enabled: form.blast_vendor_enabled,
      katalog_enabled: form.katalog_enabled,
      extensions: { plan_binding: form.plan_binding },
    }));
    applyConfig(res);
    toast.success(res?.message || 'Konfigurasi berhasil disimpan.');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  loadConfig();
});
</script>

<template>
  <div class="module-config-engine">
    <EprocDomainCard
      title="Konfigurasi Mesin Pengadaan"
      description="Atur jenis rencana, bentuk usulan, verifikasi vendor, pola kontrak, dan flag evaluasi untuk organisasi Anda. Perubahan memengaruhi alur modul lain tanpa mengubah kode."
      icon="ti ti-settings"
    >
      <template #actions>
        <Tag
          v-if="!loading && !pageError"
          :value="isDefault ? 'Belum disimpan (default)' : 'Tersimpan'"
          :severity="isDefault ? 'warn' : 'success'"
        />
      </template>

      <div v-if="needsJabatanPicker" class="flex align-items-center gap-2 mb-3">
      <label for="ce-jabatan" class="text-sm">Jabatan aktif</label>
      <Select
        id="ce-jabatan"
        v-model="jabatanFilter"
        :options="jabatanSelect"
        option-label="label"
        option-value="value"
        placeholder="Pilih jabatan…"
        size="small"
        class="w-20rem"
      />
    </div>
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <div v-if="loading" class="ece-loading">
        <ProgressSpinner style="width: 2rem; height: 2rem" stroke-width="4" />
        <span>Memuat konfigurasi…</span>
      </div>

      <template v-else-if="!pageError">
        <Message v-if="isDefault" severity="info" :closable="false" class="mb-3">
          Konfigurasi belum disimpan untuk organisasi ini. Nilai di bawah adalah default sistem —
          sesuaikan lalu simpan untuk menyelesaikan onboarding.
        </Message>

          <div class="ece-groups">
            <section class="ece-group" aria-labelledby="ece-rencana">
              <h2 id="ece-rencana" class="ece-group-title">
                <i class="pi pi-calendar" aria-hidden="true" /> Rencana
              </h2>
              <p class="ece-group-hint">
                Jenis rencana anggaran yang aktif. Pilih «Tanpa rencana» bila modul rencana tidak dipakai.
                Mode ikatan memengaruhi batas HPS usulan (dibaca modul usulan).
              </p>
              <div class="ece-field">
                <label for="ece-plan-type">Jenis rencana</label>
                <Select
                  id="ece-plan-type"
                  v-model="form.plan_type"
                  :options="planTypeOptions"
                  option-label="label"
                  option-value="value"
                  :disabled="!canUpdate"
                  fluid
                />
              </div>
              <div class="ece-field">
                <label for="ece-plan-binding">Mode ikatan pagu</label>
                <Select
                  id="ece-plan-binding"
                  v-model="form.plan_binding"
                  :options="planBindingOptions"
                  option-label="label"
                  option-value="value"
                  :disabled="!canUpdate || form.plan_type === 'none'"
                  fluid
                />
              </div>
            </section>

            <section class="ece-group" aria-labelledby="ece-usulan">
              <h2 id="ece-usulan" class="ece-group-title">
                <i class="pi pi-file-edit" aria-hidden="true" /> Usulan
              </h2>
              <p class="ece-group-hint">Bentuk formulir permintaan / usulan pengadaan.</p>
              <div class="ece-field">
                <label for="ece-request-form">Bentuk usulan</label>
                <Select
                  id="ece-request-form"
                  v-model="form.request_form"
                  :options="requestFormOptions"
                  option-label="label"
                  option-value="value"
                  :disabled="!canUpdate"
                  fluid
                />
              </div>
            </section>

            <section class="ece-group" aria-labelledby="ece-vendor">
              <h2 id="ece-vendor" class="ece-group-title">
                <i class="pi pi-users" aria-hidden="true" /> Vendor
              </h2>
              <p class="ece-group-hint">Model verifikasi / onboarding penyedia.</p>
              <div class="ece-field">
                <label for="ece-verification">Model verifikasi</label>
                <Select
                  id="ece-verification"
                  v-model="form.verification_model"
                  :options="verificationOptions"
                  option-label="label"
                  option-value="value"
                  :disabled="!canUpdate"
                  fluid
                />
              </div>
            </section>

            <section class="ece-group" aria-labelledby="ece-kontrak">
              <h2 id="ece-kontrak" class="ece-group-title">
                <i class="pi pi-briefcase" aria-hidden="true" /> Kontrak
              </h2>
              <p class="ece-group-hint">Pola dokumen dan penutupan kontrak yang dipakai organisasi.</p>
              <div class="ece-field">
                <label for="ece-contract">Pola penutupan kontrak</label>
                <Select
                  id="ece-contract"
                  v-model="form.contract_closure_pattern"
                  :options="contractOptions"
                  option-label="label"
                  option-value="value"
                  :disabled="!canUpdate"
                  fluid
                />
              </div>
            </section>

            <section class="ece-group" aria-labelledby="ece-prakondisi">
              <h2 id="ece-prakondisi" class="ece-group-title">
                <i class="pi pi-file-check" aria-hidden="true" /> Prakondisi
              </h2>
              <p class="ece-group-hint">
                Aktifkan izin prinsip dan/atau persetujuan anggaran secara independen sebelum usulan
                pengadaan.
              </p>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.prinsip_enabled"
                  :disabled="!canUpdate"
                  input-id="ece-prinsip"
                />
                <label for="ece-prinsip">Izin prinsip aktif</label>
              </div>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.anggaran_enabled"
                  :disabled="!canUpdate"
                  input-id="ece-anggaran"
                />
                <label for="ece-anggaran">Persetujuan anggaran aktif</label>
              </div>
            </section>

            <section class="ece-group" aria-labelledby="ece-addon">
              <h2 id="ece-addon" class="ece-group-title">
                <i class="pi pi-box" aria-hidden="true" /> Modul tambahan
              </h2>
              <p class="ece-group-hint">
                Inventory stok internal dan master mitra/pelanggan non-vendor. Nonaktif secara
                default.
              </p>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.inventory_enabled"
                  :disabled="!canUpdate"
                  input-id="ece-inventory"
                />
                <label for="ece-inventory">Inventory stok internal aktif</label>
              </div>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.customer_enabled"
                  :disabled="!canUpdate"
                  input-id="ece-customer"
                />
                <label for="ece-customer">Master mitra / customer aktif</label>
              </div>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.tte_enabled"
                  :disabled="!canUpdate"
                  input-id="ece-tte"
                />
                <label for="ece-tte">Tanda tangan elektronik (TTE) aktif</label>
              </div>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.blast_vendor_enabled"
                  :disabled="!canUpdate"
                  input-id="ece-blast"
                />
                <label for="ece-blast">Blast pemberitahuan vendor aktif</label>
              </div>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.katalog_enabled"
                  :disabled="!canUpdate"
                  input-id="ece-katalog"
                />
                <label for="ece-katalog">E-katalog (marketplace &amp; kontrak katalog) aktif</label>
              </div>
            </section>

            <section class="ece-group" aria-labelledby="ece-evaluasi">
              <h2 id="ece-evaluasi" class="ece-group-title">
                <i class="pi pi-check-square" aria-hidden="true" /> Evaluasi
              </h2>
              <p class="ece-group-hint">
                Jika diaktifkan, berita acara (BA) harus disetujui sebelum negosiasi dianggap final.
              </p>
              <div class="ece-toggle-row">
                <ToggleSwitch
                  v-model="form.require_ba_approval"
                  :disabled="!canUpdate"
                  input-id="ece-ba"
                />
                <label for="ece-ba">Wajib persetujuan BA</label>
              </div>
            </section>
          </div>

          <div class="ece-form-actions">
            <Button
              label="Muat ulang"
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              :disabled="saving"
              @click="loadConfig"
            />
            <Button
              v-if="canUpdate"
              label="Simpan konfigurasi"
              icon="pi pi-save"
              :loading="saving"
              @click="saveConfig"
            />
          </div>
        </template>
    </EprocDomainCard>
  </div>
</template>
