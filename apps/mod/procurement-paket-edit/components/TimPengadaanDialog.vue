<script setup>
/**
 * Dialog tambah anggota Tim Pengadaan (dari user atau dari pembuat paket).
 * Jabatan: Ketua (maks. 1 di tim) atau Anggota.
 */
import { computed, reactive, ref, watch } from 'vue';
import Message from 'primevue/message';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** Opsi user { label, value }. */
  userOptions: { type: Array, default: () => [] },
  /** Data pembuat paket (user login / created_by). */
  pembuat: { type: Object, default: null },
  /** User_id yang sudah ada di tim (cegah duplikat). */
  existingIds: { type: Array, default: () => [] },
  /** True bila belum ada Ketua di tabel — default jabatan = ketua. */
  perluKetua: { type: Boolean, default: true },
});

const emit = defineEmits(['update:visible', 'save', 'cari-user']);

/** Sumber penambahan anggota. */
const SUMBER_OPTS = [
  { label: 'Dari User', value: 'user' },
  { label: 'Dari Pembuat', value: 'pembuat' },
];

/** Opsi jabatan di tim. */
const JABATAN_OPTS = [
  { label: 'Ketua', value: 'ketua' },
  { label: 'Anggota', value: 'anggota' },
];

/** Draf isian dialog. */
const draft = reactive({
  sumber: 'user',
  user_id: null,
  jabatan: 'anggota',
});
/** Galat validasi di dalam dialog. */
const error = ref('');

watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    draft.sumber = 'user';
    draft.user_id = null;
    draft.jabatan = props.perluKetua ? 'ketua' : 'anggota';
    error.value = '';
  },
);

/** Label pembuat untuk ringkasan. */
const pembuatLabel = computed(() => {
  const p = props.pembuat;
  if (!p?.user_id) return '';
  return p.nama || p.username || p.user_id;
});

/** User terpilih dari Select. */
const selectedUser = computed(() => props.userOptions.find((o) => o.value === draft.user_id) ?? null);

/** Apakah isian cukup untuk simpan. */
const valid = computed(() => {
  if (draft.sumber === 'pembuat') return Boolean(props.pembuat?.user_id);
  return Boolean(draft.user_id);
});

/** Label jabatan untuk ringkasan. */
const jabatanLabel = computed(() => (draft.jabatan === 'ketua' ? 'Ketua' : 'Anggota'));

/** Baris ringkasan AppFormDialog. */
const summaryRows = computed(() => {
  const siapa =
    draft.sumber === 'pembuat'
      ? pembuatLabel.value || '—'
      : selectedUser.value?.label || '—';
  return [
    { icon: 'pi pi-users', label: 'Sumber', value: draft.sumber === 'pembuat' ? 'Pembuat paket' : 'User' },
    { icon: 'pi pi-user', label: 'Orang', value: siapa },
    { icon: 'pi pi-id-card', label: 'Jabatan', value: jabatanLabel.value },
  ];
});

/** Simpan anggota baru. */
function onSave() {
  error.value = '';
  let userId = null;
  let nama = '';
  let username = '';
  if (draft.sumber === 'pembuat') {
    if (!props.pembuat?.user_id) {
      error.value = 'Data pembuat paket tidak tersedia.';
      return;
    }
    userId = String(props.pembuat.user_id);
    nama = props.pembuat.nama || props.pembuat.username || userId;
    username = props.pembuat.username || '';
  } else {
    if (!draft.user_id) {
      error.value = 'Pilih pengguna terlebih dahulu.';
      return;
    }
    userId = String(draft.user_id);
    const opt = selectedUser.value;
    nama = opt?.label || userId;
    username = '';
  }
  if (props.existingIds.map(String).includes(userId)) {
    error.value = 'Pengguna ini sudah ada di tim pengadaan.';
    return;
  }
  emit('save', {
    user_id: userId,
    nama,
    username,
    sumber: draft.sumber,
    jabatan: draft.jabatan === 'ketua' ? 'ketua' : 'anggota',
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-users"
    title="Tambah Tim Pengadaan"
    badge="Data Baru"
    subtitle="Tambahkan anggota dari daftar user atau dari pembuat paket"
    save-label="Tambahkan"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summaryRows"
    width="min(48rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label>Sumber anggota <span class="afd-req">*</span></label>
          <SelectButton
            v-model="draft.sumber"
            :options="SUMBER_OPTS"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            size="small"
          />
        </div>

        <div v-if="draft.sumber === 'user'" class="afd-field afd-span-2">
          <label for="tpd-user">Pengguna <span class="afd-req">*</span></label>
          <Select
            id="tpd-user"
            v-model="draft.user_id"
            :options="userOptions"
            option-label="label"
            option-value="value"
            filter
            show-clear
            placeholder="Cari nama atau username…"
            size="small"
            class="w-full"
            @filter="(e) => emit('cari-user', e.value)"
          />
        </div>

        <div v-else class="afd-field afd-span-2">
          <label>Pembuat paket</label>
          <Message v-if="pembuat?.user_id" severity="info" :closable="false">
            {{ pembuatLabel }}
            <span v-if="pembuat.username" class="tpd-muted"> ({{ pembuat.username }})</span>
          </Message>
          <Message v-else severity="warn" :closable="false">Data pembuat tidak tersedia pada sesi ini.</Message>
        </div>

        <div class="afd-field afd-span-2">
          <label>Jabatan <span class="afd-req">*</span></label>
          <SelectButton
            v-model="draft.jabatan"
            :options="JABATAN_OPTS"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            size="small"
          />
          <small v-if="!perluKetua && draft.jabatan === 'ketua'" class="tpd-hint">
            Tim sudah punya Ketua — menyimpan akan mengganti Ketua lama menjadi Anggota.
          </small>
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>

<style scoped>
.tpd-muted {
  opacity: 0.75;
  font-weight: 400;
}
.tpd-hint {
  display: block;
  margin-top: 0.35rem;
  color: var(--p-text-muted-color, #64748b);
  font-size: 0.8rem;
}
</style>
