<script setup>
/**
 * Form create/edit customer — layout 2 kolom + preview + draft localStorage.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Rating from 'primevue/rating';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import RefStarRating from './RefStarRating.vue';
import RefStatusTag from './RefStatusTag.vue';
import RefVerifiedMark from './RefVerifiedMark.vue';

const props = defineProps({
  /** Mode edit bila ada id. */
  customerId: { type: [Number, null], default: null },
  /** Tanpa header halaman (untuk Dialog modal). */
  embedded: { type: Boolean, default: false },
});

const emit = defineEmits(['cancel', 'saved']);

/** ID modul. */
const MODULE_ID = 'dev-ref-customer';
/** Key draft create di localStorage. */
const DRAFT_KEY = 'drc-customer-draft';

const { module } = useApi();
const toast = useToast();
const { formatCurrency, formatDate, formatUserFacingError } = useUtils();

/** Loading muat data edit / draft. */
const loading = ref(false);
/** Menyimpan ke API. */
const saving = ref(false);
/** Preview avatar lokal (blob) bila file dipilih. */
const avatarPreview = ref('');
/** Ref input file avatar. */
const avatarInputRef = ref(null);
/** Error validasi ringkas. */
const formError = ref('');

/** State form pelanggan. */
const form = reactive({
  code: '',
  name: '',
  company: '',
  representative: '',
  status: 'ACTIVE',
  verified: false,
  rating: 4,
  email: '',
  phone: '',
  country: 'Indonesia',
  city: 'Jakarta',
  date_added: new Date(),
  last_order_date: null,
  notes: '',
  avatar_url: '',
});

/** Opsi status (LEAD = PROSPECT). */
const statusOptions = [
  { label: 'ACTIVE', value: 'ACTIVE' },
  { label: 'LEAD', value: 'PROSPECT' },
  { label: 'INACTIVE', value: 'INACTIVE' },
  { label: 'BLOCKED', value: 'BLOCKED' },
];

/** Opsi negara. */
const countryOptions = ['Indonesia', 'Singapore', 'Malaysia', 'Thailand', 'Japan', 'Australia', 'United States'];

/** Opsi kota (umum). */
const cityOptions = [
  'Jakarta',
  'Bandung',
  'Surabaya',
  'Medan',
  'Semarang',
  'Yogyakarta',
  'Denpasar',
  'Makassar',
  'Singapore',
  'Kuala Lumpur',
];

/** Judul halaman. */
const title = computed(() => (props.customerId ? 'Ubah Pelanggan' : 'Tambah Pelanggan'));
/** Breadcrumb akhir. */
const crumb = computed(() => (props.customerId ? 'Ubah' : 'Baru'));
/** Panjang notes. */
const notesLen = computed(() => String(form.notes ?? '').length);
/** URL avatar yang ditampilkan. */
const displayAvatar = computed(() => avatarPreview.value || form.avatar_url || '');
/** Label status summary. */
const statusSummary = computed(() => {
  const map = { ACTIVE: 'Aktif', PROSPECT: 'Lead', INACTIVE: 'Nonaktif', BLOCKED: 'Diblokir' };
  return map[form.status] || form.status;
});

/** Parse string tanggal ke Date. */
function parseToDate(v) {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const d = new Date(`${String(v).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Format Date → YYYY-MM-DD. */
function toYmd(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Isi form dari objek API / draft. */
function applyPayload(row) {
  form.code = String(row.code ?? '');
  form.name = String(row.name ?? '');
  form.company = String(row.company ?? '');
  form.representative = String(row.representative ?? '');
  form.status = String(row.status ?? 'ACTIVE') || 'ACTIVE';
  form.verified = Boolean(row.verified);
  form.rating = row.rating != null ? Number(row.rating) : null;
  form.email = String(row.email ?? '');
  form.phone = String(row.phone ?? '');
  form.country = String(row.country ?? '') || null;
  form.city = String(row.city ?? '') || null;
  form.date_added = parseToDate(row.date_added) || new Date();
  form.last_order_date = parseToDate(row.last_order_date);
  form.notes = String(row.notes ?? '');
  form.avatar_url = String(row.avatar_url ?? '');
  avatarPreview.value = '';
}

/** Payload untuk API. */
function buildPayload() {
  return {
    id: props.customerId || undefined,
    code: form.code.trim(),
    name: form.name.trim(),
    company: form.company.trim(),
    representative: form.representative.trim(),
    status: form.status,
    verified: form.verified,
    rating: form.rating,
    email: form.email.trim(),
    phone: form.phone.trim(),
    country: form.country || '',
    city: form.city || '',
    date_added: toYmd(form.date_added),
    last_order_date: form.last_order_date ? toYmd(form.last_order_date) : null,
    notes: form.notes,
    avatar_url: form.avatar_url.trim(),
  };
}

/** Validasi minimal sebelum simpan. */
function validate() {
  if (!form.code.trim()) return 'Kode pelanggan wajib diisi.';
  if (!form.name.trim()) return 'Nama pelanggan wajib diisi.';
  if (!form.status) return 'Status wajib dipilih.';
  if (!form.date_added) return 'Tanggal ditambahkan wajib diisi.';
  const email = form.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Format email tidak valid.';
  }
  const phone = form.phone.trim();
  if (phone && !/^[\d\s+\-().]{6,30}$/.test(phone)) {
    return 'Nomor telepon tidak valid. Gunakan angka, spasi, atau tanda + - ( ).';
  }
  if (notesLen.value > 500) return 'Catatan maksimal 500 karakter.';
  if (form.avatar_url && form.avatar_url.length > 255) {
    return 'URL foto profil terlalu panjang (maks 255 karakter).';
  }
  return '';
}

/** Buka file picker avatar. */
function openAvatarPicker() {
  avatarInputRef.value?.click();
}

/** Proses file avatar. */
function onAvatarFile(e) {
  const file = e.target?.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    toast.warning('Pilih berkas gambar.');
    return;
  }
  const blobUrl = URL.createObjectURL(file);
  avatarPreview.value = blobUrl;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result ?? '');
    if (dataUrl.length <= 255) {
      form.avatar_url = dataUrl;
    } else {
      toast.info('Gambar lokal hanya untuk pratinjau. Isi URL gambar singkat untuk disimpan.');
    }
  };
  reader.readAsDataURL(file);
}

/** Simpan draft ke localStorage (create saja). */
function saveDraft() {
  if (props.customerId) {
    toast.info('Draft hanya untuk pelanggan baru.');
    return;
  }
  const payload = {
    ...buildPayload(),
    date_added: toYmd(form.date_added),
    last_order_date: form.last_order_date ? toYmd(form.last_order_date) : null,
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
  toast.success('Draft tersimpan di perangkat ini.');
}

/** Muat draft bila create. */
function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    applyPayload(data);
    return true;
  } catch {
    return false;
  }
}

/** Hapus draft. */
function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}

/** Simpan ke API. */
async function handleSave() {
  formError.value = '';
  const err = validate();
  if (err) {
    formError.value = err;
    toast.error(err);
    return;
  }
  saving.value = true;
  try {
    const payload = buildPayload();
    let id = props.customerId;
    if (id) {
      await module(MODULE_ID, 'customer', 'update', payload);
      // Toast hanya di halaman penuh; modal memakai dialog sukses.
      if (!props.embedded) {
        toast.success('Pelanggan berhasil diperbarui.');
      }
    } else {
      const res = await module(MODULE_ID, 'customer', 'insert', payload);
      id = Number(res.result?.id ?? res.result?.result?.id ?? 0);
      clearDraft();
      if (!props.embedded) {
        toast.success(res.message || 'Pelanggan berhasil ditambahkan.');
      }
    }
    /** Payload tersimpan untuk parent (id + ringkasan label). */
    const savedId = id || props.customerId;
    emit('saved', { id: savedId, name: form.name, code: form.code });
  } catch (e) {
    formError.value = formatUserFacingError(e);
    toast.error(formError.value);
  } finally {
    saving.value = false;
  }
}

/** Bootstrap form. */
async function boot() {
  loading.value = true;
  formError.value = '';
  try {
    if (props.customerId) {
      const res = await module(MODULE_ID, 'customer', 'get', { id: props.customerId });
      applyPayload(res.result ?? {});
    } else if (!loadDraft()) {
      form.date_added = new Date();
      form.status = 'ACTIVE';
      form.rating = 4;
      form.country = 'Indonesia';
      form.city = 'Jakarta';
    }
  } catch (e) {
    formError.value = formatUserFacingError(e);
    toast.error(formError.value);
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.customerId,
  () => {
    void boot();
  },
);

onMounted(() => {
  void boot();
});

defineExpose({
  handleSave,
  saveDraft,
  saving,
});
</script>

<template>
  <div :class="embedded ? 'drc-form-embedded' : 'drc-page'">
    <div v-if="!embedded" class="drc-page-header">
      <div>
        <h1 class="drc-page-title">{{ title }}</h1>
        <p class="drc-breadcrumb">
          <button type="button" class="drc-crumb-link" @click="emit('cancel')">Pelanggan</button>
          <span> / {{ crumb }}</span>
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button label="Batal" severity="secondary" text size="small" @click="emit('cancel')" />
        <Button
          label="Simpan Draft"
          icon="pi pi-save"
          severity="secondary"
          outlined
          size="small"
          :disabled="!!customerId"
          @click="saveDraft"
        />
        <Button
          label="Simpan"
          icon="pi pi-check"
          size="small"
          :loading="saving"
          @click="handleSave"
        />
      </div>
    </div>

    <Message v-if="formError" severity="error" class="w-full mb-3" :closable="false">{{ formError }}</Message>

    <div v-if="loading" class="drc-card drc-placeholder">Memuat formulir…</div>

    <div v-else class="drc-form-layout" :class="{ 'drc-form-layout--modal': embedded }">
      <div class="drc-form-main flex flex-column gap-3">
        <!-- Identitas -->
        <section class="drc-card drc-form-section">
          <header class="drc-form-section-head">
            <h2 class="drc-form-section-title">Identitas pelanggan</h2>
            <p class="drc-form-section-desc">Isi data utama. Tanda <span class="text-red-500">*</span> wajib diisi.</p>
          </header>

          <div class="drc-form-identity">
            <div class="drc-avatar-edit">
              <Avatar
                :image="displayAvatar || undefined"
                :label="displayAvatar ? undefined : (form.name || 'P').slice(0, 1)"
                shape="circle"
                size="xlarge"
                class="drc-profile-avatar"
              />
              <Button
                icon="pi pi-camera"
                rounded
                size="small"
                class="drc-avatar-cam"
                aria-label="Ubah foto"
                @click="openAvatarPicker"
              />
              <input
                ref="avatarInputRef"
                type="file"
                accept="image/*"
                class="hidden"
                @change="onAvatarFile"
              >
              <span class="drc-field-hint text-center">Foto opsional</span>
            </div>

            <div class="drc-form-grid-2 drc-form-identity-fields">
              <div class="drc-field">
                <label for="drc-code">Kode pelanggan <span class="text-red-500">*</span></label>
                <InputText
                  id="drc-code"
                  v-model="form.code"
                  class="w-full"
                  size="small"
                  placeholder="Contoh: CUST-001"
                  :disabled="!!customerId"
                />
                <span class="drc-field-hint">Kode unik, tidak boleh sama dengan pelanggan lain.</span>
              </div>
              <div class="drc-field">
                <label for="drc-name">Nama lengkap <span class="text-red-500">*</span></label>
                <InputText
                  id="drc-name"
                  v-model="form.name"
                  class="w-full"
                  size="small"
                  placeholder="Nama yang mudah dikenali"
                />
              </div>
              <div class="drc-field">
                <label for="drc-company">Perusahaan</label>
                <InputText id="drc-company" v-model="form.company" class="w-full" size="small" placeholder="Opsional" />
              </div>
              <div class="drc-field">
                <label for="drc-rep">Perwakilan / PIC</label>
                <InputText id="drc-rep" v-model="form.representative" class="w-full" size="small" placeholder="Opsional" />
              </div>
              <div class="drc-field">
                <label for="drc-status">Status <span class="text-red-500">*</span></label>
                <Select
                  input-id="drc-status"
                  v-model="form.status"
                  :options="statusOptions"
                  option-label="label"
                  option-value="value"
                  class="w-full"
                  size="small"
                />
              </div>
              <div class="drc-field">
                <label>Terverifikasi</label>
                <div class="drc-field-inline">
                  <ToggleSwitch v-model="form.verified" input-id="drc-verified" />
                  <label for="drc-verified" class="drc-field-inline-label">
                    {{ form.verified ? 'Ya, sudah diverifikasi' : 'Belum diverifikasi' }}
                  </label>
                </div>
              </div>
              <div class="drc-field">
                <label>Rating</label>
                <Rating v-model="form.rating" :cancel="false" />
              </div>
              <div class="drc-field">
                <label for="drc-avatar-url">URL foto</label>
                <InputText
                  id="drc-avatar-url"
                  v-model="form.avatar_url"
                  class="w-full"
                  size="small"
                  placeholder="https://…"
                  @update:model-value="avatarPreview = ''"
                />
                <span class="drc-field-hint">Boleh dikosongkan jika sudah unggah foto di atas.</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Kontak -->
        <section class="drc-card drc-form-section">
          <header class="drc-form-section-head">
            <h2 class="drc-form-section-title">Kontak</h2>
            <p class="drc-form-section-desc">Cara menghubungi pelanggan.</p>
          </header>
          <div class="drc-form-grid-2">
            <div class="drc-field">
              <label for="drc-email">Email</label>
              <IconField class="w-full">
                <InputIcon class="pi pi-envelope" />
                <InputText
                  id="drc-email"
                  v-model="form.email"
                  type="email"
                  class="w-full"
                  size="small"
                  placeholder="nama@email.com"
                  autocomplete="email"
                  inputmode="email"
                />
              </IconField>
            </div>
            <div class="drc-field">
              <label for="drc-phone">Telepon / WA</label>
              <IconField class="w-full">
                <InputIcon class="pi pi-phone" />
                <InputText
                  id="drc-phone"
                  v-model="form.phone"
                  type="tel"
                  class="w-full"
                  size="small"
                  placeholder="08…"
                  autocomplete="tel"
                  inputmode="tel"
                />
              </IconField>
            </div>
            <div class="drc-field">
              <label for="drc-country">Negara</label>
              <Select
                input-id="drc-country"
                v-model="form.country"
                :options="countryOptions"
                editable
                class="w-full"
                size="small"
              />
            </div>
            <div class="drc-field">
              <label for="drc-city">Kota</label>
              <Select
                input-id="drc-city"
                v-model="form.city"
                :options="cityOptions"
                editable
                class="w-full"
                size="small"
              />
            </div>
          </div>
        </section>

        <!-- Keterangan -->
        <section class="drc-card drc-form-section">
          <header class="drc-form-section-head">
            <h2 class="drc-form-section-title">Keterangan tambahan</h2>
            <p class="drc-form-section-desc">Catatan untuk tim internal — tidak wajib.</p>
          </header>
          <div class="drc-form-grid-2">
            <div class="drc-field">
              <label for="drc-date-added">Tanggal ditambahkan <span class="text-red-500">*</span></label>
              <DatePicker
                input-id="drc-date-added"
                v-model="form.date_added"
                date-format="dd M yy"
                show-icon
                class="w-full"
                size="small"
              />
            </div>
            <div class="drc-field">
              <label for="drc-last-order">Tanggal pesanan terakhir</label>
              <DatePicker
                input-id="drc-last-order"
                v-model="form.last_order_date"
                date-format="dd M yy"
                show-icon
                show-clear
                class="w-full"
                size="small"
                placeholder="Belum ada"
              />
            </div>
            <div class="drc-field drc-field--full">
              <label for="drc-notes">Catatan</label>
              <Textarea
                id="drc-notes"
                v-model="form.notes"
                rows="3"
                class="w-full"
                size="small"
                maxlength="500"
                placeholder="Contoh: pelanggan prefer telepon di pagi hari"
              />
              <div class="drc-field-meta">
                <span class="drc-field-hint">Membantu sales &amp; support memahami konteks.</span>
                <span class="drc-field-count">{{ notesLen }} / 500</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <aside class="drc-form-side flex flex-column gap-3">
        <div class="drc-card drc-form-section drc-preview-card">
          <h3 class="drc-section-title">Pratinjau</h3>
          <p class="drc-form-section-desc mb-3">Begini tampilan pelanggan di daftar.</p>
          <div class="flex align-items-center gap-3 mb-3">
            <Avatar
              :image="displayAvatar || undefined"
              :label="displayAvatar ? undefined : (form.name || 'P').slice(0, 1)"
              shape="circle"
              size="large"
            />
            <div class="min-w-0">
              <div class="font-bold">{{ form.name || 'Nama pelanggan' }}</div>
              <div class="flex flex-wrap align-items-center gap-2 mt-1">
                <span class="text-color-secondary">{{ form.code || 'KODE' }}</span>
                <RefStatusTag :status="form.status" kind="customer" />
              </div>
              <div class="mt-2"><RefVerifiedMark :verified="form.verified" with-label /></div>
            </div>
          </div>
          <div class="drc-preview-meta flex flex-column gap-2">
            <div v-if="form.company" class="inline-flex align-items-center gap-2">
              <i class="pi pi-building" aria-hidden="true" />{{ form.company }}
            </div>
            <div class="inline-flex align-items-center gap-2">
              <i class="pi pi-map-marker" aria-hidden="true" />
              {{ [form.city, form.country].filter(Boolean).join(', ') || 'Lokasi belum diisi' }}
            </div>
            <div class="inline-flex align-items-center gap-2">
              <i class="pi pi-envelope" aria-hidden="true" />{{ form.email || 'Email belum diisi' }}
            </div>
            <div class="inline-flex align-items-center gap-2">
              <i class="pi pi-phone" aria-hidden="true" />{{ form.phone || 'Telepon belum diisi' }}
            </div>
            <div class="mt-1"><RefStarRating :model-value="form.rating" show-value /></div>
          </div>
        </div>

        <div v-if="!embedded" class="drc-card drc-form-section">
          <h3 class="drc-section-title">Ringkasan</h3>
          <dl class="drc-summary-list">
            <div><dt>Status</dt><dd :class="form.status === 'ACTIVE' ? 'text-green-600 font-semibold' : ''">{{ statusSummary }}</dd></div>
            <div><dt>Verifikasi</dt><dd>{{ form.verified ? 'Terverifikasi' : 'Belum' }}</dd></div>
            <div><dt>Ditambahkan</dt><dd>{{ form.date_added ? formatDate(toYmd(form.date_added), 'DM3Y') : '—' }}</dd></div>
          </dl>
        </div>

        <div class="drc-card drc-form-section drc-help-card">
          <h3 class="drc-section-title inline-flex align-items-center gap-2">
            <i class="pi pi-info-circle" aria-hidden="true" /> Tips singkat
          </h3>
          <ul class="drc-help-list m-0 pl-0 list-none flex flex-column gap-2">
            <li><i class="pi pi-check-circle" aria-hidden="true" /> Isi kode &amp; nama dulu — itu yang paling penting.</li>
            <li><i class="pi pi-check-circle" aria-hidden="true" /> Email atau telepon membantu follow-up.</li>
            <li><i class="pi pi-check-circle" aria-hidden="true" /> Tandai terverifikasi hanya jika data sudah dicek.</li>
          </ul>
        </div>
      </aside>
    </div>
  </div>
</template>
