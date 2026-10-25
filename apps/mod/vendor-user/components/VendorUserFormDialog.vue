<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Password from 'primevue/password';
import RadioButton from 'primevue/radiobutton';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Dialog terlihat. */
  visible: { type: Boolean, default: false },
  /** create | edit */
  mode: { type: String, default: 'create' },
  /** ID modul dispatcher. */
  moduleId: { type: String, required: true },
  /** Baris awal saat ubah. */
  row: { type: Object, default: null },
  /** Prefill vendor saat tambah dari baris penyedia. */
  presetVendorId: { type: String, default: '' },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const { formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Mode insert: link | create. */
const insertMode = ref('link');
/** Vendor terpilih. */
const vendorId = ref(null);
/** User terpilih (mode link). */
const userId = ref(null);
/** Peran pic|staff. */
const peran = ref('pic');
/** Flag utama. */
const utama = ref(false);
/** Field akun baru. */
const username = ref('');
/** Kata sandi akun baru. */
const password = ref('');
/** Nama akun baru. */
const nama = ref('');
/** Email opsional. */
const email = ref('');
/** Opsi select vendor. */
const vendorOptions = ref([]);
/** Opsi select user. */
const userOptions = ref([]);
/** Loading picklist. */
const loadingPick = ref(false);
/** Galat lokal form. */
const localError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Judul dialog. */
const title = computed(() => (props.mode === 'edit' ? 'Ubah pasangan' : 'Tambah pasangan'));
/** Subjudul. */
const subtitle = computed(() =>
  props.mode === 'edit'
    ? 'Ubah peran atau penanda akun utama untuk penyedia ini.'
    : 'Tautkan pengguna yang sudah ada atau buat akun baru.',
);
/** Opsi peran. */
const peranOptions = [
  { label: 'PIC', value: 'pic' },
  { label: 'Staf', value: 'staff' },
];

// ============================================================
// HANDLERS
// ============================================================
/** Muat picklist vendor. */
async function loadVendors(keyword = '') {
  loadingPick.value = true;
  try {
    const res = await module(props.moduleId, 'vendor', 'picklist', { keyword, limit: 80 });
    vendorOptions.value = Array.isArray(res.result) ? res.result : res.result?.result ?? res ?? [];
  } catch (e) {
    localError.value = formatUserFacingError(e);
  } finally {
    loadingPick.value = false;
  }
}

/** Muat picklist user (kecualikan yang sudah tertaut ke vendor terpilih). */
async function loadUsers(keyword = '') {
  loadingPick.value = true;
  try {
    const res = await module(props.moduleId, 'user', 'picklist', {
      keyword,
      limit: 80,
      exclude_vendor_id: vendorId.value || undefined,
    });
    userOptions.value = Array.isArray(res.result) ? res.result : res.result?.result ?? res ?? [];
  } catch (e) {
    localError.value = formatUserFacingError(e);
  } finally {
    loadingPick.value = false;
  }
}

/** Reset / isi form saat dialog dibuka. */
function resetForm() {
  localError.value = '';
  if (props.mode === 'edit' && props.row) {
    insertMode.value = 'link';
    vendorId.value = props.row.vendor_id;
    userId.value = props.row.user_id;
    peran.value = props.row.vendor_user_peran || 'pic';
    utama.value = !!props.row.vendor_user_utama;
    username.value = '';
    password.value = '';
    nama.value = '';
    email.value = '';
  } else {
    insertMode.value = 'link';
    vendorId.value = props.presetVendorId || null;
    userId.value = null;
    peran.value = 'pic';
    utama.value = false;
    username.value = '';
    password.value = '';
    nama.value = '';
    email.value = '';
  }
}

/** Tutup dialog. */
function close() {
  emit('update:visible', false);
}

/** Validasi lokal lalu emit save. */
function onSave() {
  localError.value = '';
  if (props.mode === 'edit') {
    emit('save', {
      vendor_user_id: props.row?.vendor_user_id,
      vendor_user_peran: peran.value,
      vendor_user_utama: utama.value,
    });
    return;
  }
  if (!vendorId.value) {
    localError.value = 'Pilih penyedia.';
    return;
  }
  if (insertMode.value === 'link') {
    if (!userId.value) {
      localError.value = 'Pilih pengguna yang akan ditautkan.';
      return;
    }
    emit('save', {
      mode: 'link',
      vendor_id: vendorId.value,
      user_id: userId.value,
      vendor_user_peran: peran.value,
      vendor_user_utama: utama.value,
    });
    return;
  }
  if (!String(username.value).trim() || !String(nama.value).trim() || String(password.value).length < 6) {
    localError.value = 'Lengkapi nama pengguna, nama, dan kata sandi (minimal 6 karakter).';
    return;
  }
  emit('save', {
    mode: 'create',
    vendor_id: vendorId.value,
    username: String(username.value).trim(),
    password: password.value,
    nama: String(nama.value).trim(),
    email: String(email.value).trim() || undefined,
    vendor_user_peran: peran.value,
    vendor_user_utama: utama.value,
  });
}

watch(
  () => props.visible,
  (v) => {
    if (v) {
      resetForm();
      void loadVendors();
      if (props.mode === 'create') void loadUsers();
    }
  },
);

watch(vendorId, () => {
  if (props.visible && props.mode === 'create' && insertMode.value === 'link') {
    userId.value = null;
    void loadUsers();
  }
});

watch(insertMode, (m) => {
  if (props.visible && props.mode === 'create' && m === 'link') void loadUsers();
});
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="primary"
    icon="pi pi-users"
    :title="title"
    :subtitle="subtitle"
    size="form"
    @update:visible="emit('update:visible', $event)"
  >
    <Message v-if="error || localError" severity="error" class="mb-3" :closable="false">
      {{ error || localError }}
    </Message>

    <template v-if="mode === 'create'">
      <div class="vu-mode-row" role="radiogroup" aria-label="Cara penambahan">
        <div class="flex align-items-center gap-2">
          <RadioButton v-model="insertMode" input-id="vu-mode-link" value="link" />
          <label for="vu-mode-link">Tautkan pengguna</label>
        </div>
        <div class="flex align-items-center gap-2">
          <RadioButton v-model="insertMode" input-id="vu-mode-create" value="create" />
          <label for="vu-mode-create">Buat akun baru</label>
        </div>
      </div>

      <div class="vu-field">
        <label for="vu-vendor">Penyedia <span class="req">*</span></label>
        <Select
          id="vu-vendor"
          v-model="vendorId"
          :options="vendorOptions"
          option-label="label"
          option-value="vendor_id"
          placeholder="Pilih penyedia"
          filter
          show-clear
          size="small"
          class="w-full"
          :loading="loadingPick"
        />
      </div>

      <template v-if="insertMode === 'link'">
        <div class="vu-field">
          <label for="vu-user">Pengguna <span class="req">*</span></label>
          <Select
            id="vu-user"
            v-model="userId"
            :options="userOptions"
            option-label="label"
            option-value="user_id"
            placeholder="Pilih pengguna"
            filter
            show-clear
            size="small"
            class="w-full"
            :loading="loadingPick"
            :disabled="!vendorId"
          />
        </div>
      </template>

      <template v-else>
        <div class="vu-grid-2">
          <div class="vu-field">
            <label for="vu-username">Nama pengguna <span class="req">*</span></label>
            <InputText id="vu-username" v-model="username" size="small" class="w-full" autocomplete="off" />
          </div>
          <div class="vu-field">
            <label for="vu-password">Kata sandi <span class="req">*</span></label>
            <Password
              id="vu-password"
              v-model="password"
              :feedback="false"
              toggle-mask
              size="small"
              input-class="w-full"
              class="w-full"
              autocomplete="new-password"
            />
          </div>
          <div class="vu-field">
            <label for="vu-nama">Nama <span class="req">*</span></label>
            <InputText id="vu-nama" v-model="nama" size="small" class="w-full" />
          </div>
          <div class="vu-field">
            <label for="vu-email">Email</label>
            <InputText id="vu-email" v-model="email" size="small" class="w-full" />
          </div>
        </div>
      </template>
    </template>

    <template v-else>
      <div class="vu-field">
        <label>Penyedia</label>
        <strong>{{ row?.vendor_nama }}</strong>
        <span class="vu-sub">{{ row?.vendor_kode }}</span>
      </div>
      <div class="vu-field">
        <label>Pengguna</label>
        <strong>{{ row?.nama || row?.username }}</strong>
        <span class="vu-sub">{{ row?.username }}</span>
      </div>
    </template>

    <div class="vu-grid-2">
      <div class="vu-field">
        <label for="vu-peran">Peran <span class="req">*</span></label>
        <Select
          id="vu-peran"
          v-model="peran"
          :options="peranOptions"
          option-label="label"
          option-value="value"
          size="small"
          class="w-full"
        />
      </div>
      <div class="vu-field">
        <label>&nbsp;</label>
        <div class="flex align-items-center gap-2 mt-1">
          <Checkbox v-model="utama" input-id="vu-utama" binary />
          <label for="vu-utama">Akun utama penyedia</label>
        </div>
      </div>
    </div>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" :disabled="saving" @click="close" />
      <Button
        :label="mode === 'edit' ? 'Simpan' : 'Tambah'"
        icon="pi pi-check"
        size="small"
        :loading="saving"
        @click="onSave"
      />
    </template>
  </AppModalDialog>
</template>
