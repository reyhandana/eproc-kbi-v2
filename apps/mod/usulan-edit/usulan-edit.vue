<script setup>
/**
 * Wizard buat/ubah usulan — dibuka modal dari daftar atau profil (`payload.usulan_id`).
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './usulan-edit.css';

/** Payload dari openModule (create tanpa id, edit dengan usulan_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'usulan-edit';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + tutup modal
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency } = useUtils();
const modulesStore = useModulesStore();

/** Langkah wizard: 0 identitas … 5 tinjau. */
const STEPS = [
  { key: 'identitas', label: 'Identitas' },
  { key: 'anggaran', label: 'Metode & anggaran' },
  { key: 'lingkup', label: 'Lingkup' },
  { key: 'lampiran', label: 'Lampiran' },
  { key: 'tim', label: 'Tim & penyedia' },
  { key: 'review', label: 'Tinjau' },
];

/** Indeks langkah aktif. */
const step = ref(0);
/** Error muat / validasi halaman. */
const pageError = ref('');
/** Sedang memuat detail atau picklist. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Ringkasan flag tenant dari data_list. */
const summary = ref(null);
/** Detail usulan setelah tersimpan (anak: dokumen/tim/vendor). */
const detail = ref(null);
/** Opsi metode. */
const metodeOptions = ref([]);
/** Opsi item rencana. */
const rencanaItemOptions = ref([]);
/** Opsi vendor aktif. */
const vendorOptions = ref([]);
/** Dialog tambah lampiran. */
const showDokumenForm = ref(false);
/** Dialog undang vendor. */
const showVendorForm = ref(false);
/** Vendor terpilih untuk undangan. */
const vendorPick = ref(null);
/** Teks anggota tim manual. */
const timText = ref('');

/** Form header + detail usulan. */
const form = reactive({
  usulan_id: null,
  usulan_judul: '',
  usulan_deskripsi: '',
  usulan_hps: null,
  metode_id: null,
  unit_id: '',
  rencana_item_id: null,
  usulan_ruang_lingkup: '',
  usulan_justifikasi: '',
  usulan_penunjukan_ke: '',
  usulan_potensi_kenaikan_harga: '',
});

/** Form lampiran sementara. */
const dokumenForm = reactive({
  usulan_dokumen_jenis: '',
  usulan_dokumen_url: '',
  usulan_dokumen_nama: '',
});

/** Form mandiri aktif menurut flag. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Usulan sudah punya PK (langkah anak boleh dibuka). */
const hasId = computed(() => Boolean(form.usulan_id));
/** Status masih boleh diedit. */
const editable = computed(() => {
  const s = detail.value?.usulan_status ?? 'draft';
  return s === 'draft' || s === 'dikembalikan';
});
/** Metode terpilih tampak penunjukan (justifikasi wajib). */
const isPenunjukan = computed(() => {
  const opt = metodeOptions.value.find((m) => m.value === form.metode_id);
  const label = String(opt?.label ?? '').toLowerCase();
  return label.includes('penunjukan');
});
/** Boleh ajukan dari langkah tinjau. */
const canSubmit = computed(
  () =>
    standaloneActive.value &&
    can('usulan_submit') &&
    hasId.value &&
    editable.value,
);
/** Judul wizard. */
const wizardTitle = computed(() =>
  hasId.value ? 'Ubah usulan' : 'Buat usulan',
);

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Format uang tampilan. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Label metode terpilih. */
function metodeLabel() {
  const opt = metodeOptions.value.find((m) => m.value === form.metode_id);
  return opt?.label || form.metode_id || '—';
}

/** Label item rencana terpilih. */
function rencanaLabel() {
  const opt = rencanaItemOptions.value.find((m) => m.value === form.rencana_item_id);
  return opt?.label || form.rencana_item_id || '—';
}

/** Isi form dari bundel get. */
function applyDetail(row) {
  detail.value = row;
  form.usulan_id = row.usulan_id;
  form.usulan_judul = row.usulan_judul || '';
  form.usulan_deskripsi = row.usulan_deskripsi || '';
  form.usulan_hps = row.usulan_hps != null ? Number(row.usulan_hps) : null;
  form.metode_id = row.metode_id || null;
  form.unit_id = row.unit_id || '';
  form.rencana_item_id = row.rencana_item_id || null;
  const d = row.detail || {};
  form.usulan_ruang_lingkup = d.usulan_ruang_lingkup || '';
  form.usulan_justifikasi = d.usulan_justifikasi || '';
  form.usulan_penunjukan_ke = d.usulan_penunjukan_ke || '';
  form.usulan_potensi_kenaikan_harga = d.usulan_potensi_kenaikan_harga || '';
  const manual = (row.tim || []).filter((t) => !t.usulan_tim_otomatis);
  timText.value = manual.map((t) => `${t.user_id},${t.usulan_tim_peran || 'anggota'}`).join('\n');
}

/** Payload header + detail untuk insert/update. */
function headerPayload() {
  return {
    usulan_judul: form.usulan_judul,
    usulan_deskripsi: form.usulan_deskripsi,
    usulan_hps: form.usulan_hps,
    metode_id: form.metode_id,
    unit_id: form.unit_id || null,
    rencana_item_id: form.rencana_item_id,
    detail: {
      usulan_ruang_lingkup: form.usulan_ruang_lingkup,
      usulan_justifikasi: form.usulan_justifikasi,
      usulan_penunjukan_ke: form.usulan_penunjukan_ke,
      usulan_potensi_kenaikan_harga: form.usulan_potensi_kenaikan_harga,
    },
  };
}

/** Beritahu daftar usulan agar memuat ulang. */
function notifySaved() {
  window.dispatchEvent(
    new CustomEvent('fw:usulan-saved', {
      detail: { usulan_id: form.usulan_id },
    }),
  );
}

/** Validasi langkah sebelum lanjut (tanpa hit API). */
function validateStep(index) {
  if (index === 0 && !String(form.usulan_judul || '').trim()) {
    toast.error('Judul usulan wajib diisi.');
    return false;
  }
  if (index === 1 && !form.metode_id) {
    toast.error('Metode pengadaan wajib dipilih.');
    return false;
  }
  if (index === 2 && isPenunjukan.value && !String(form.usulan_justifikasi || '').trim()) {
    toast.error('Justifikasi wajib diisi untuk metode penunjukan.');
    return false;
  }
  return true;
}

/** Apakah langkah boleh diklik (anak butuh PK). */
function canGoTo(index) {
  if (index <= 2) return true;
  return hasId.value;
}

/** Pindah langkah bila diizinkan. */
function goTo(index) {
  if (!canGoTo(index)) return;
  step.value = index;
}

/** Muat picklist lokal modul ini. */
async function loadPicklists() {
  try {
    const res = await module(MODULE_ID, 'usulan', 'metode_picklist', {});
    metodeOptions.value = unwrapList(res.result).map((m) => ({
      label: `${m.metode_nama} (${m.metode_kode})`,
      value: m.metode_id,
    }));
  } catch {
    metodeOptions.value = [];
  }
  try {
    const res = await module(MODULE_ID, 'usulan', 'rencana_item_picklist', {});
    rencanaItemOptions.value = unwrapList(res.result).map((m) => ({
      label: `${m.rencana_item_nama} · saldo ${money(m.rencana_item_saldo)}`,
      value: m.rencana_item_id,
    }));
  } catch {
    rencanaItemOptions.value = [];
  }
  try {
    const res = await module(MODULE_ID, 'usulan', 'vendor_picklist', {});
    vendorOptions.value = unwrapList(res.result).map((m) => ({
      label: `${m.vendor_nama}${m.vendor_npwp ? ` · ${m.vendor_npwp}` : ''}`,
      value: m.vendor_id,
    }));
  } catch {
    vendorOptions.value = [];
  }
}

/** Muat bundel usulan untuk form edit. */
async function loadDetail(usulanId) {
  const res = await module(MODULE_ID, 'usulan', 'get', { usulan_id: usulanId });
  applyDetail(res?.result ?? res);
}

/** Simpan draf (insert atau update). */
async function saveDraft() {
  if (!validateStep(0) || !validateStep(1)) return false;
  if (!editable.value) {
    toast.error('Usulan terkunci dan tidak dapat diubah.');
    return false;
  }
  saving.value = true;
  pageError.value = '';
  try {
    if (!form.usulan_id) {
      const res = await module(MODULE_ID, 'usulan', 'insert', headerPayload());
      toast.success(res.message || 'Draf usulan dibuat.');
      const id = res.result?.usulan_id ?? res.result?.result?.usulan_id;
      if (id) {
        form.usulan_id = id;
        await loadDetail(id);
      }
    } else {
      await module(MODULE_ID, 'usulan', 'update', { ...headerPayload(), usulan_id: form.usulan_id });
      toast.success('Usulan diperbarui.');
      await loadDetail(form.usulan_id);
    }
    notifySaved();
    return true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return false;
  } finally {
    saving.value = false;
  }
}

/** Lanjut ke langkah berikutnya; simpan draf saat meninggalkan lingkup. */
async function nextStep() {
  if (!validateStep(step.value)) return;
  if (step.value === 2) {
    const ok = await saveDraft();
    if (!ok) return;
  }
  if (step.value < STEPS.length - 1) {
    if (!canGoTo(step.value + 1)) {
      toast.error('Simpan draf terlebih dahulu untuk melanjutkan.');
      return;
    }
    step.value += 1;
  }
}

/** Kembali satu langkah. */
function prevStep() {
  if (step.value > 0) step.value -= 1;
}

/** Ajukan usulan dari tinjau. */
async function submitUsulan() {
  if (!form.usulan_id) return;
  const saved = await saveDraft();
  if (!saved) return;
  const ok = await confirm(
    'Ajukan usulan?',
    'Setelah diajukan, usulan terkunci sampai dikembalikan atau diputuskan.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'usulan', 'submit', { usulan_id: form.usulan_id });
    toast.success(res.message || 'Usulan diajukan.');
    notifySaved();
    modulesStore.closeModal();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Simpan lampiran. */
async function saveDokumen() {
  if (!form.usulan_id) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'usulan_dokumen', 'insert', {
      usulan_id: form.usulan_id,
      ...dokumenForm,
    });
    toast.success('Lampiran ditambahkan.');
    showDokumenForm.value = false;
    dokumenForm.usulan_dokumen_jenis = '';
    dokumenForm.usulan_dokumen_url = '';
    dokumenForm.usulan_dokumen_nama = '';
    await loadDetail(form.usulan_id);
    notifySaved();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus lampiran. */
async function deleteDokumen(row) {
  const ok = await confirm('Hapus lampiran?', row.usulan_dokumen_nama || row.usulan_dokumen_jenis || '');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'usulan_dokumen', 'delete', {
      usulan_id: form.usulan_id,
      usulan_dokumen_id: row.usulan_dokumen_id,
    });
    toast.success('Lampiran dihapus.');
    await loadDetail(form.usulan_id);
    notifySaved();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Undang penyedia. */
async function addVendor() {
  if (!form.usulan_id || !vendorPick.value) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'usulan_vendor', 'add', {
      usulan_id: form.usulan_id,
      vendor_id: vendorPick.value,
    });
    toast.success('Penyedia diundang.');
    showVendorForm.value = false;
    vendorPick.value = null;
    await loadDetail(form.usulan_id);
    notifySaved();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus undangan vendor. */
async function removeVendor(row) {
  const ok = await confirm('Hapus undangan?', row.vendor_nama || row.vendor_id || '');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'usulan_vendor', 'remove', {
      usulan_id: form.usulan_id,
      usulan_vendor_id: row.usulan_vendor_id,
    });
    toast.success('Undangan dihapus.');
    await loadDetail(form.usulan_id);
    notifySaved();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Sinkron anggota tim manual. */
async function saveTim() {
  if (!form.usulan_id) return;
  saving.value = true;
  try {
    const members = timText.value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [user_id, peran] = line.split(',').map((x) => x.trim());
        return { user_id, usulan_tim_peran: peran || 'anggota' };
      });
    await module(MODULE_ID, 'usulan_tim', 'sync', {
      usulan_id: form.usulan_id,
      members,
    });
    toast.success('Tim disinkronkan.');
    await loadDetail(form.usulan_id);
    notifySaved();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Boot wizard: flag + picklist + muat edit bila ada id. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    await loadPicklists();
    const id = String(props.payload?.usulan_id ?? '').trim();
    if (id) {
      await loadDetail(id);
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.payload?.usulan_id,
  (id) => {
    if (id) boot();
  },
);

onMounted(() => {
  boot();
});
</script>

<template>
  <div class="module-usulan-edit">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div class="ue-head">
      <div>
        <h2>{{ wizardTitle }}</h2>
        <p class="ue-muted">
          Lengkapi langkah demi langkah. Lampiran, tim, dan undangan penyedia tersedia setelah draf tersimpan.
        </p>
      </div>
      <Tag
        v-if="detail"
        :value="detail.usulan_status || 'draft'"
        :severity="detail.usulan_status === 'dikembalikan' ? 'contrast' : 'secondary'"
      />
    </div>

    <Message v-if="summary && !standaloneActive" severity="warn" :closable="false">
      Bentuk surat tertanam belum aktif. Wizard hanya mendukung form mandiri.
    </Message>

    <ol class="ue-steps">
      <li v-for="(s, i) in STEPS" :key="s.key">
        <button
          type="button"
          class="ue-step-btn"
          :class="{ 'is-active': step === i, 'is-done': i < step }"
          :disabled="!canGoTo(i)"
          @click="goTo(i)"
        >
          <span class="ue-step-num">{{ i + 1 }}</span>
          {{ s.label }}
        </button>
      </li>
    </ol>

    <!-- ── 0 Identitas ── -->
    <section v-if="step === 0" class="ue-panel">
      <h3>Identitas usulan</h3>
      <p class="ue-muted">Judul dan unit pemohon. Deskripsi membantu approver memahami kebutuhan.</p>
      <div class="ue-form-grid">
        <div class="ue-field ue-span-2">
          <label for="ue-judul">Judul</label>
          <InputText id="ue-judul" v-model="form.usulan_judul" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-unit">Unit</label>
          <InputText id="ue-unit" v-model="form.unit_id" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-deskripsi">Deskripsi</label>
          <Textarea id="ue-deskripsi" v-model="form.usulan_deskripsi" rows="4" class="w-full" :disabled="!editable" />
        </div>
      </div>
    </section>

    <!-- ── 1 Metode & anggaran ── -->
    <section v-else-if="step === 1" class="ue-panel">
      <h3>Metode dan anggaran</h3>
      <p class="ue-muted">
        Mode ikatan: {{ summary?.plan_binding || 'loose' }}. Item rencana wajib pada mode ketat.
      </p>
      <div class="ue-form-grid">
        <div class="ue-field">
          <label for="ue-hps">HPS</label>
          <InputNumber
            id="ue-hps"
            v-model="form.usulan_hps"
            mode="currency"
            currency="IDR"
            locale="id-ID"
            class="w-full"
            :disabled="!editable"
          />
        </div>
        <div class="ue-field">
          <label for="ue-metode">Metode</label>
          <Select
            id="ue-metode"
            v-model="form.metode_id"
            :options="metodeOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih metode"
            class="w-full"
            filter
            :disabled="!editable"
          />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-rencana">Item rencana</label>
          <Select
            id="ue-rencana"
            v-model="form.rencana_item_id"
            :options="rencanaItemOptions"
            option-label="label"
            option-value="value"
            placeholder="Opsional / wajib (strict)"
            class="w-full"
            filter
            show-clear
            :disabled="!editable"
          />
        </div>
      </div>
    </section>

    <!-- ── 2 Lingkup ── -->
    <section v-else-if="step === 2" class="ue-panel">
      <h3>Lingkup dan justifikasi</h3>
      <p class="ue-muted">Menyimpan langkah ini akan membuat atau memperbarui draf.</p>
      <Message v-if="isPenunjukan" severity="info" :closable="false">
        Metode penunjukan: justifikasi wajib sebelum pengajuan.
      </Message>
      <div class="ue-form-grid">
        <div class="ue-field ue-span-2">
          <label for="ue-lingkup">Ruang lingkup</label>
          <Textarea id="ue-lingkup" v-model="form.usulan_ruang_lingkup" rows="4" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-justifikasi">Justifikasi</label>
          <Textarea id="ue-justifikasi" v-model="form.usulan_justifikasi" rows="3" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-penunjukan">Penunjukan ke</label>
          <InputText id="ue-penunjukan" v-model="form.usulan_penunjukan_ke" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-kenaikan">Potensi kenaikan harga</label>
          <InputText id="ue-kenaikan" v-model="form.usulan_potensi_kenaikan_harga" class="w-full" :disabled="!editable" />
        </div>
      </div>
    </section>

    <!-- ── 3 Lampiran ── -->
    <section v-else-if="step === 3" class="ue-panel">
      <div class="ue-toolbar">
        <h3>Lampiran</h3>
        <Button
          v-if="can('usulan_dokumen_insert') && editable"
          class="ml-auto"
          label="Tambah"
          icon="pi pi-plus"
          size="small"
          @click="showDokumenForm = true"
        />
      </div>
      <DataTable :value="detail?.dokumen || []" data-key="usulan_dokumen_id" size="small">
        <template #empty>
          <div class="ue-empty">Belum ada lampiran.</div>
        </template>
        <Column field="usulan_dokumen_jenis" header="Jenis" />
        <Column field="usulan_dokumen_nama" header="Nama">
          <template #body="{ data }">{{ data.usulan_dokumen_nama || '—' }}</template>
        </Column>
        <Column field="usulan_dokumen_url" header="Tautan" />
        <Column header="" style="width: 5rem">
          <template #body="{ data }">
            <Button
              v-if="can('usulan_dokumen_delete') && editable"
              icon="pi pi-trash"
              severity="danger"
              text
              size="small"
              aria-label="Hapus lampiran"
              @click="deleteDokumen(data)"
            />
          </template>
        </Column>
      </DataTable>
      <div v-if="showDokumenForm" class="ue-form-grid">
        <div class="ue-field">
          <label for="ue-dok-jenis">Jenis</label>
          <InputText id="ue-dok-jenis" v-model="dokumenForm.usulan_dokumen_jenis" class="w-full" />
        </div>
        <div class="ue-field">
          <label for="ue-dok-nama">Nama</label>
          <InputText id="ue-dok-nama" v-model="dokumenForm.usulan_dokumen_nama" class="w-full" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-dok-url">Tautan / path</label>
          <InputText id="ue-dok-url" v-model="dokumenForm.usulan_dokumen_url" class="w-full" />
        </div>
        <div class="ue-toolbar">
          <Button label="Batal" severity="secondary" outlined size="small" @click="showDokumenForm = false" />
          <Button label="Simpan lampiran" size="small" :loading="saving" @click="saveDokumen" />
        </div>
      </div>
    </section>

    <!-- ── 4 Tim & penyedia ── -->
    <section v-else-if="step === 4" class="ue-panel">
      <h3>Tim dan undangan penyedia</h3>
      <p class="ue-muted">Anggota otomatis (kepatuhan/keu) tidak dihapus saat sinkron manual.</p>
      <div class="ue-field">
        <label for="ue-tim">Anggota manual (user_id,peran per baris)</label>
        <Textarea
          id="ue-tim"
          v-model="timText"
          rows="5"
          class="w-full"
          placeholder="user01,ketua&#10;user02,anggota"
          :disabled="!editable"
        />
      </div>
      <Button
        v-if="can('usulan_tim_sync') && editable"
        label="Simpan tim"
        icon="pi pi-users"
        size="small"
        :loading="saving"
        @click="saveTim"
      />

      <div class="ue-toolbar" style="margin-top: 1rem">
        <strong>Penyedia diundang</strong>
        <Button
          v-if="can('usulan_vendor_add') && editable"
          class="ml-auto"
          label="Undang"
          icon="pi pi-plus"
          size="small"
          @click="showVendorForm = true"
        />
      </div>
      <div v-if="showVendorForm" class="ue-field">
        <label for="ue-vendor">Penyedia aktif</label>
        <Select
          id="ue-vendor"
          v-model="vendorPick"
          :options="vendorOptions"
          option-label="label"
          option-value="value"
          placeholder="Pilih penyedia"
          class="w-full"
          filter
        />
        <div class="ue-toolbar">
          <Button label="Batal" severity="secondary" outlined size="small" @click="showVendorForm = false" />
          <Button label="Undang" size="small" :loading="saving" :disabled="!vendorPick" @click="addVendor" />
        </div>
      </div>
      <DataTable :value="detail?.vendors || []" data-key="usulan_vendor_id" size="small">
        <template #empty>
          <div class="ue-empty">Belum ada undangan penyedia.</div>
        </template>
        <Column field="vendor_nama" header="Nama">
          <template #body="{ data }">{{ data.vendor_nama || data.vendor_id }}</template>
        </Column>
        <Column field="vendor_npwp" header="NPWP">
          <template #body="{ data }">{{ data.vendor_npwp || '—' }}</template>
        </Column>
        <Column header="" style="width: 5rem">
          <template #body="{ data }">
            <Button
              v-if="can('usulan_vendor_remove') && editable"
              icon="pi pi-trash"
              severity="danger"
              text
              size="small"
              aria-label="Hapus undangan"
              @click="removeVendor(data)"
            />
          </template>
        </Column>
      </DataTable>
    </section>

    <!-- ── 5 Tinjau ── -->
    <section v-else class="ue-panel">
      <h3>Tinjau sebelum diajukan</h3>
      <p class="ue-muted">Periksa ringkasan. Anda masih dapat kembali ke langkah sebelumnya.</p>
      <div class="ue-review">
        <article class="ue-review-card">
          <h4>Identitas</h4>
          <dl class="ue-dl">
            <dt>Judul</dt>
            <dd>{{ form.usulan_judul || '—' }}</dd>
            <dt>Unit</dt>
            <dd>{{ form.unit_id || '—' }}</dd>
            <dt>Deskripsi</dt>
            <dd>{{ form.usulan_deskripsi || '—' }}</dd>
          </dl>
        </article>
        <article class="ue-review-card">
          <h4>Anggaran</h4>
          <dl class="ue-dl">
            <dt>HPS</dt>
            <dd>{{ money(form.usulan_hps) }}</dd>
            <dt>Metode</dt>
            <dd>{{ metodeLabel() }}</dd>
            <dt>Item rencana</dt>
            <dd>{{ rencanaLabel() }}</dd>
          </dl>
        </article>
        <article class="ue-review-card">
          <h4>Lingkup</h4>
          <dl class="ue-dl">
            <dt>Ruang lingkup</dt>
            <dd>{{ form.usulan_ruang_lingkup || '—' }}</dd>
            <dt>Justifikasi</dt>
            <dd>{{ form.usulan_justifikasi || '—' }}</dd>
          </dl>
        </article>
        <article class="ue-review-card">
          <h4>Kelengkapan</h4>
          <dl class="ue-dl">
            <dt>Lampiran</dt>
            <dd>{{ (detail?.dokumen || []).length }} berkas</dd>
            <dt>Tim</dt>
            <dd>{{ (detail?.tim || []).length }} anggota</dd>
            <dt>Penyedia</dt>
            <dd>{{ (detail?.vendors || []).length }} undangan</dd>
          </dl>
        </article>
      </div>
    </section>

    <div class="ue-footer">
      <Button label="Batal" severity="secondary" outlined @click="modulesStore.closeModal()" />
      <Button
        v-if="editable && standaloneActive"
        label="Simpan draf"
        severity="secondary"
        :loading="saving"
        :disabled="loading"
        @click="saveDraft"
      />
      <Button v-if="step > 0" label="Kembali" severity="secondary" outlined :disabled="saving" @click="prevStep" />
      <Button
        v-if="step < STEPS.length - 1"
        label="Lanjut"
        icon="pi pi-arrow-right"
        icon-pos="right"
        :loading="saving"
        @click="nextStep"
      />
      <Button
        v-if="step === STEPS.length - 1 && canSubmit"
        label="Ajukan"
        icon="pi pi-send"
        :loading="saving"
        @click="submitUsulan"
      />
    </div>
  </div>
</template>
