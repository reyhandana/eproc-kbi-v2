<script setup>
/**
 * Dialog tambah anggota Tim Pengadaan (dari user atau dari pembuat paket).
 */
import { computed, reactive, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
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
  /** True bila belum ada PIC utama di tabel. */
  perluPicUtama: { type: Boolean, default: true },
});

const emit = defineEmits(['update:visible', 'save', 'cari-user']);

/** Sumber penambahan anggota. */
const SUMBER_OPTS = [
  { label: 'Dari User', value: 'user' },
  { label: 'Dari Pembuat', value: 'pembuat' },
];

/** Draf isian dialog. */
const draft = reactive({
  sumber: 'user',
  user_id: null,
  pic_utama: false,
});
/** Galat validasi di dalam dialog. */
const error = ref('');

watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    draft.sumber = 'user';
    draft.user_id = null;
    draft.pic_utama = Boolean(props.perluPicUtama);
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

/** Baris ringkasan AppFormDialog. */
const summaryRows = computed(() => {
  const siapa =
    draft.sumber === 'pembuat'
      ? pembuatLabel.value || '—'
      : selectedUser.value?.label || '—';
  return [
    { icon: 'pi pi-users', label: 'Sumber', value: draft.sumber === 'pembuat' ? 'Pembuat paket' : 'User' },
    { icon: 'pi pi-user', label: 'Anggota', value: siapa },
    { icon: 'pi pi-star', label: 'PIC utama', value: draft.pic_utama ? 'Ya' : 'Tidak' },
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
    pic_utama: Boolean(draft.pic_utama),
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

        <div class="afd-field afd-span-2 afd-check-row">
          <Checkbox v-model="draft.pic_utama" binary input-id="tpd-pic" />
          <label for="tpd-pic">Jadikan PIC utama</label>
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
.afd-check-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.afd-check-row label {
  margin: 0;
  font-weight: 500;
  cursor: pointer;
}
</style>
