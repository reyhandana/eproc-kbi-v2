<script setup>
// ── 1. IMPORT ───────────────────────────────────────────
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Dialog from 'primevue/dialog';
import Divider from 'primevue/divider';
import InputText from 'primevue/inputtext';
import Password from 'primevue/password';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import Avatar from 'primevue/avatar';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useAuthStore } from '@/stores/auth';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { formatUserFacingError } from '@/utils/userErrors';
import { resolveStorageUrlForBrowser } from '@/utils/storagePublicPath.js';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';

// ── 2. KONSTANTA ───────────────────────────────────────
const MODULE_ID = 'fw-my-profile';

/** Opsi tampilan dashboard di preferensi user. */
const DASHBOARD_OPTIONS = [
  { label: 'Ringkasan', value: 'ringkasan' },
  { label: 'Detail', value: 'detail' },
  { label: 'Kompak', value: 'kompak' },
];

/** Opsi bahasa antarmuka. */
const LANGUAGE_OPTIONS = [
  { label: 'Bahasa Indonesia', value: 'id' },
  { label: 'English', value: 'en' },
];

/** Opsi tipe menu (sidebar vertikal vs bilah horizontal). */
const MENU_LAYOUT_OPTIONS = [
  { label: 'Vertical', value: 'vertical' },
  { label: 'Horizontal', value: 'horizontal' },
];

// ── 3. COMPOSABLES ─────────────────────────────────────
// Dispatcher API + RBAC modul ini
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const auth = useAuthStore();
const toast = useToast();
const { formatDateTime, formatDate } = useUtils();

// ── 4. STATE ───────────────────────────────────────────
/** Flag muat data profil dari API. */
const loading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Data profil lengkap dari server. */
const profile = ref(null);
/** Form informasi pribadi (editable). */
const personalForm = ref({
  nama: '',
  email: '',
  no_hp: '',
  alamat: '',
});
/** Form pengaturan aplikasi. */
const settingsForm = ref({
  notif_email: true,
  notif_whatsapp: true,
  dashboard_view: 'ringkasan',
  language: 'id',
  menu_layout: 'vertical',
});
/** Visibilitas dialog ubah password. */
const passwordDialogVisible = ref(false);
/** Form ganti password. */
const passwordForm = ref({
  current_password: '',
  new_password: '',
  new_password_confirmation: '',
});
/** Flag simpan informasi pribadi. */
const savingPersonal = ref(false);
/** Flag simpan pengaturan. */
const savingSettings = ref(false);
/** Flag simpan password. */
const savingPassword = ref(false);

// ── 5. COMPUTED ────────────────────────────────────────
/** Ringkasan user untuk kartu kiri. */
const userSummary = computed(() => profile.value?.user ?? auth.user ?? {});
/** Status aktif akun. */
const isActive = computed(() => userSummary.value.active !== false);
/** URL avatar untuk tampilan. */
const avatarUrl = computed(() => resolveStorageUrlForBrowser(userSummary.value.avatar));
/** Label status akun. */
const statusLabel = computed(() => (isActive.value ? 'Aktif' : 'Nonaktif'));
/** Severity tag status. */
const statusSeverity = computed(() => (isActive.value ? 'success' : 'secondary'));

// ── 6. HELPERS ─────────────────────────────────────────
/** Normalisasi nilai layout menu ke vertical | horizontal. */
function normalizeMenuLayout(value) {
  return String(value ?? 'vertical').trim().toLowerCase() === 'horizontal' ? 'horizontal' : 'vertical';
}

/** Terapkan respons API ke state form. */
function applyProfileData(data) {
  profile.value = data;
  const settings = data?.settings ?? {};
  personalForm.value = {
    nama: data?.user?.nama ?? '',
    email: data?.user?.email ?? '',
    no_hp: data?.user?.no_hp ?? '',
    alamat: settings.alamat ?? '',
  };
  settingsForm.value = {
    notif_email: settings.notif_email !== false,
    notif_whatsapp: settings.notif_whatsapp !== false,
    dashboard_view: settings.dashboard_view ?? 'ringkasan',
    language: settings.language ?? 'id',
    menu_layout: normalizeMenuLayout(settings.menu_layout ?? data?.user?.meta?.menu_layout),
  };
}

// ── 7. API ─────────────────────────────────────────────
/** Muat profil lengkap pengguna. */
async function loadProfile() {
  if (!can('data_list')) return;
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    const data = res.result?.result ?? res.result ?? null;
    applyProfileData(data);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Simpan informasi pribadi. */
async function savePersonal() {
  if (!can('data_update')) return;
  savingPersonal.value = true;
  try {
    await module(MODULE_ID, 'data', 'update', {
      nama: personalForm.value.nama,
      email: personalForm.value.email,
      no_hp: personalForm.value.no_hp,
      alamat: personalForm.value.alamat,
    });
    toast.success('Informasi pribadi berhasil disimpan');
    await auth.updateProfile({
      nama: personalForm.value.nama,
      email: personalForm.value.email,
      no_hp: personalForm.value.no_hp,
      meta: { ...(auth.user?.meta ?? {}), alamat: personalForm.value.alamat },
    });
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    savingPersonal.value = false;
  }
}

/** Simpan pengaturan aplikasi (termasuk tipe menu). */
async function saveSettings() {
  if (!can('data_update_settings')) return;
  savingSettings.value = true;
  try {
    await module(MODULE_ID, 'data', 'update_settings', { ...settingsForm.value });
    // Sinkron meta di store agar layout menu langsung berubah tanpa boot ulang
    if (auth.user) {
      auth.user = {
        ...auth.user,
        meta: {
          ...(auth.user.meta && typeof auth.user.meta === 'object' ? auth.user.meta : {}),
          notif_email: settingsForm.value.notif_email,
          notif_whatsapp: settingsForm.value.notif_whatsapp,
          dashboard_view: settingsForm.value.dashboard_view,
          language: settingsForm.value.language,
          menu_layout: normalizeMenuLayout(settingsForm.value.menu_layout),
        },
      };
    }
    toast.success('Pengaturan aplikasi berhasil disimpan');
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    savingSettings.value = false;
  }
}

/** Reset form password ke kosong. */
function resetPasswordForm() {
  passwordForm.value = {
    current_password: '',
    new_password: '',
    new_password_confirmation: '',
  };
}

/** Tutup dialog ubah password dan kosongkan form. */
function closePasswordDialog() {
  passwordDialogVisible.value = false;
  resetPasswordForm();
}

/** Simpan password baru dari dialog. */
async function savePassword() {
  if (!can('data_change_password')) return;
  savingPassword.value = true;
  try {
    await module(MODULE_ID, 'data', 'change_password', { ...passwordForm.value });
    toast.success('Password berhasil diubah');
    closePasswordDialog();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    savingPassword.value = false;
  }
}

/** Unggah avatar lewat endpoint auth. */
async function onAvatarSelect(event) {
  const file = event.files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    toast.warning('Ukuran maksimal 2 MB');
    return;
  }
  try {
    await auth.uploadAvatar(file);
    toast.success('Foto profil diperbarui');
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Format tanggal bergabung. */
function formatJoined(dateVal) {
  if (!dateVal) return '—';
  return formatDate(dateVal, 'HARI_DMY');
}

/** Format terakhir login. */
function formatLastLogin(dateVal) {
  if (!dateVal) return '—';
  return formatDateTime(dateVal);
}

// ── 8. LIFECYCLE ───────────────────────────────────────
onMounted(() => {
  void loadProfile();
});
</script>

<template>
  <div class="module-fw-my-profile w-full min-w-0" style="font-size: var(--fw-font-size-md)">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <!-- Header halaman -->
    <div class="fw-profile-page-header flex flex-wrap align-items-center justify-content-between gap-3 mb-4 p-4 border-1 surface-border border-round">
      <div class="flex align-items-center gap-3 min-w-0">
        <div class="fw-profile-header-icon flex align-items-center justify-content-center shrink-0">
          <i class="pi pi-user text-xl" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <h1 class="text-xl font-semibold m-0 text-color">Profil Saya</h1>
          <p class="text-color-secondary text-sm mt-1 mb-0">
            Kelola informasi akun dan preferensi aplikasi.
          </p>
        </div>
      </div>
      <Button
        v-if="can('data_change_password')"
        label="Ubah Password"
        icon="pi pi-lock"
        size="small"
        severity="secondary"
        variant="outlined"
        class="shrink-0"
        @click="passwordDialogVisible = true"
      />
    </div>

    <div v-if="loading && !profile" class="flex flex-column align-items-center justify-content-center gap-3 p-8">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
      <span class="text-sm text-color-secondary">Memuat profil…</span>
    </div>

    <div v-else class="grid">
      <!-- Sidebar: ringkasan identitas profil -->
      <div class="col-12 lg:col-4 flex flex-column gap-3">
        <Card class="fw-profile-summary overflow-hidden lg:sticky" style="top: 1rem">
          <template #content>
            <div class="fw-profile-summary-hero flex flex-column align-items-center text-center px-3 pt-4 pb-5 -mx-3 -mt-3">
              <div class="fw-profile-avatar-ring mb-3">
                <Avatar
                  :image="avatarUrl || undefined"
                  :label="!avatarUrl ? (userSummary.nama?.charAt(0) || '?') : undefined"
                  shape="circle"
                  size="xlarge"
                  class="fw-profile-avatar-lg"
                />
                <label class="fw-profile-avatar-upload" aria-label="Ubah foto profil">
                  <i class="pi pi-camera text-xs" aria-hidden="true" />
                  <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" class="hidden" @change="(e) => onAvatarSelect({ files: e.target.files })" />
                </label>
              </div>
              <h2 class="text-lg font-semibold m-0 text-white">{{ userSummary.nama || '—' }}</h2>
              <Tag :value="statusLabel" :severity="statusSeverity" class="text-xs mt-2" />
            </div>

            <div class="grid mt-3 mb-1">
              <div class="col-6">
                <div class="fw-profile-stat surface-ground border-1 surface-border border-round p-2 text-center">
                  <div class="text-xs text-color-secondary">Bergabung</div>
                  <div class="text-sm font-medium mt-1">{{ formatJoined(userSummary.created_at) }}</div>
                </div>
              </div>
              <div class="col-6">
                <div class="fw-profile-stat surface-ground border-1 surface-border border-round p-2 text-center">
                  <div class="text-xs text-color-secondary">Login Terakhir</div>
                  <div class="text-sm font-medium mt-1 line-clamp-2">{{ formatLastLogin(profile?.last_login) }}</div>
                </div>
              </div>
            </div>

            <Divider class="my-3" />

            <ul class="list-none p-0 m-0 flex flex-column gap-2">
              <li class="fw-profile-meta-row flex align-items-center gap-3 p-2 border-round">
                <span class="fw-profile-meta-icon flex align-items-center justify-content-center shrink-0">
                  <i class="pi pi-user text-sm" aria-hidden="true" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs text-color-secondary">Username</div>
                  <div class="text-sm font-medium break-all">{{ userSummary.username || '—' }}</div>
                </div>
              </li>
              <li class="fw-profile-meta-row flex align-items-center gap-3 p-2 border-round">
                <span class="fw-profile-meta-icon flex align-items-center justify-content-center shrink-0">
                  <i class="pi pi-envelope text-sm" aria-hidden="true" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs text-color-secondary">Email</div>
                  <div class="text-sm font-medium break-all">{{ userSummary.email || '—' }}</div>
                </div>
              </li>
              <li class="fw-profile-meta-row flex align-items-center gap-3 p-2 border-round">
                <span class="fw-profile-meta-icon flex align-items-center justify-content-center shrink-0">
                  <i class="pi pi-phone text-sm" aria-hidden="true" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs text-color-secondary">No. Handphone</div>
                  <div class="text-sm font-medium">{{ userSummary.no_hp || '—' }}</div>
                </div>
              </li>
            </ul>
          </template>
        </Card>
      </div>

      <!-- Area utama: informasi pribadi + pengaturan aplikasi -->
      <div class="col-12 lg:col-8 flex flex-column gap-3">
        <Card>
          <template #title>
            <span class="inline-flex align-items-center gap-2">
              <i class="pi pi-id-card" aria-hidden="true" />
              Informasi Pribadi
            </span>
          </template>
          <template #subtitle>
            <span class="text-sm text-color-secondary">Perbarui data kontak yang dapat Anda ubah sendiri.</span>
          </template>
          <template #content>
            <div class="fw-my-profile-form flex flex-column gap-3 w-full min-w-0">
              <div class="formgrid grid w-full min-w-0">
                <div class="field col-12 md:col-6">
                  <label for="mp-nama" class="font-medium text-sm">Nama Lengkap</label>
                  <InputText id="mp-nama" v-model="personalForm.nama" size="small" fluid />
                </div>
                <div class="field col-12 md:col-6">
                  <label for="mp-email" class="font-medium text-sm">Email</label>
                  <InputText id="mp-email" v-model="personalForm.email" type="email" size="small" fluid />
                </div>
                <div class="field col-12 md:col-6">
                  <label for="mp-hp" class="font-medium text-sm">No. Handphone</label>
                  <InputText id="mp-hp" v-model="personalForm.no_hp" size="small" fluid />
                </div>
                <div class="field col-12 md:col-6">
                  <label for="mp-alamat" class="font-medium text-sm">Alamat</label>
                  <Textarea id="mp-alamat" v-model="personalForm.alamat" rows="1" size="small" fluid auto-resize />
                </div>
              </div>
              <div class="flex justify-content-end pt-3 border-top-1 surface-border">
                <Button
                  v-if="can('data_update')"
                  label="Simpan Perubahan"
                  icon="pi pi-check"
                  size="small"
                  :loading="savingPersonal"
                  @click="savePersonal"
                />
              </div>
            </div>
          </template>
        </Card>

        <Card>
          <template #title>
            <span class="inline-flex align-items-center gap-2">
              <i class="pi pi-cog" aria-hidden="true" />
              Pengaturan Aplikasi
            </span>
          </template>
          <template #subtitle>
            <span class="text-sm text-color-secondary">Notifikasi dan tampilan sesuai preferensi Anda.</span>
          </template>
          <template #content>
            <div class="fw-profile-settings w-full min-w-0">
              <div class="formgrid grid w-full min-w-0">
                <div class="col-12 md:col-6 flex flex-column gap-3">
                  <div class="text-xs font-semibold text-color-secondary uppercase tracking-wide">Notifikasi</div>
                  <div class="fw-setting-row flex align-items-center justify-content-between gap-2 p-3 border-1 surface-border border-round">
                    <div class="min-w-0">
                      <div class="font-medium text-sm">Email</div>
                      <div class="text-xs text-color-secondary">Ke email terdaftar</div>
                    </div>
                    <ToggleSwitch v-model="settingsForm.notif_email" />
                  </div>
                  <div class="fw-setting-row flex align-items-center justify-content-between gap-2 p-3 border-1 surface-border border-round">
                    <div class="min-w-0">
                      <div class="font-medium text-sm">WhatsApp</div>
                      <div class="text-xs text-color-secondary">Ke nomor WhatsApp</div>
                    </div>
                    <ToggleSwitch v-model="settingsForm.notif_whatsapp" />
                  </div>
                </div>

                <div class="col-12 md:col-6 flex flex-column gap-3">
                  <div class="text-xs font-semibold text-color-secondary uppercase tracking-wide">Tampilan</div>
                  <div class="field mb-0">
                    <label for="mp-menu-layout" class="font-medium text-sm">Tipe Menu</label>
                    <SelectButton
                      id="mp-menu-layout"
                      v-model="settingsForm.menu_layout"
                      :options="MENU_LAYOUT_OPTIONS"
                      option-label="label"
                      option-value="value"
                      size="small"
                      class="w-full fw-menu-layout-toggle"
                      aria-label="Tipe menu"
                    />
                  </div>
                  <div class="field mb-0">
                    <label for="mp-dashboard" class="font-medium text-sm">Dashboard</label>
                    <Select
                      id="mp-dashboard"
                      v-model="settingsForm.dashboard_view"
                      :options="DASHBOARD_OPTIONS"
                      option-label="label"
                      option-value="value"
                      size="small"
                      fluid
                    />
                  </div>
                  <div class="field mb-0">
                    <label for="mp-bahasa" class="font-medium text-sm">Bahasa</label>
                    <Select
                      id="mp-bahasa"
                      v-model="settingsForm.language"
                      :options="LANGUAGE_OPTIONS"
                      option-label="label"
                      option-value="value"
                      size="small"
                      fluid
                    />
                  </div>
                </div>
              </div>

              <div class="flex justify-content-end pt-3 mt-3 border-top-1 surface-border">
                <Button
                  v-if="can('data_update_settings')"
                  label="Simpan Pengaturan"
                  icon="pi pi-check"
                  size="small"
                  :loading="savingSettings"
                  @click="saveSettings"
                />
              </div>
            </div>
          </template>
        </Card>
      </div>
    </div>

    <!-- Dialog ubah password -->
    <Dialog
      v-model:visible="passwordDialogVisible"
      modal
      :style="{ width: 'min(52rem, 95vw)' }"
      :closable="!savingPassword"
      @hide="resetPasswordForm"
    >
      <template #header>
        <span class="inline-flex align-items-center gap-2 font-semibold">
          <i class="pi pi-lock text-primary" aria-hidden="true" />
          Ubah Password
        </span>
      </template>
      <div class="fw-password-grid">
        <div class="fw-password-col-input">
          <div class="fw-profile-field">
            <label for="mp-pw-cur" class="font-medium text-sm">Password Saat Ini</label>
            <Password
              id="mp-pw-cur"
              v-model="passwordForm.current_password"
              size="small"
              :feedback="false"
              toggle-mask
              fluid
              :input-props="{ autocomplete: 'current-password' }"
            />
          </div>
          <div class="fw-profile-field">
            <label for="mp-pw-new" class="font-medium text-sm">Password Baru</label>
            <Password
              id="mp-pw-new"
              v-model="passwordForm.new_password"
              size="small"
              :feedback="false"
              toggle-mask
              fluid
              :input-props="{ autocomplete: 'new-password' }"
            />
          </div>
          <div class="fw-profile-field">
            <label for="mp-pw-conf" class="font-medium text-sm">Konfirmasi Password Baru</label>
            <Password
              id="mp-pw-conf"
              v-model="passwordForm.new_password_confirmation"
              size="small"
              :feedback="false"
              toggle-mask
              fluid
              :input-props="{ autocomplete: 'new-password' }"
            />
          </div>
        </div>
        <div class="fw-password-col-info">
          <div class="fw-password-info-card">
            <div class="fw-password-info-title">
              <i class="pi pi-shield" aria-hidden="true" />
              Ketentuan Password
            </div>
            <ul class="fw-password-info-list">
              <li>Minimal 6 karakter</li>
              <li>Gunakan kombinasi huruf dan angka</li>
              <li>Hindari password yang mudah ditebak (tanggal lahir, nama, dll.)</li>
              <li>Jangan gunakan password yang sama dengan akun lain</li>
              <li>Ganti password secara berkala untuk keamanan</li>
            </ul>
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" variant="outlined" size="small" :disabled="savingPassword" @click="closePasswordDialog" />
        <Button label="Simpan Password" icon="pi pi-check" size="small" :loading="savingPassword" @click="savePassword" />
      </template>
    </Dialog>
  </div>
</template>

<style scoped>
.fw-profile-page-header {
  background: var(--p-content-background, var(--fw-bg));
}

.fw-profile-header-icon {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--fw-radius, var(--p-content-border-radius));
  background: color-mix(in srgb, var(--p-primary-color, var(--fw-accent)) 12%, transparent);
  color: var(--p-primary-color, var(--fw-accent));
}

.fw-profile-summary-hero {
  background: linear-gradient(
    135deg,
    var(--p-primary-500, var(--fw-accent, #3b82f6)) 0%,
    color-mix(in srgb, var(--p-primary-700, #1d4ed8) 85%, #000) 100%
  );
}

.fw-profile-avatar-ring {
  position: relative;
  display: inline-flex;
}

.fw-profile-avatar-lg {
  width: 6.5rem !important;
  height: 6.5rem !important;
  font-size: 2rem !important;
  border: 3px solid color-mix(in srgb, #fff 85%, transparent);
}

.fw-profile-avatar-upload {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: var(--p-content-background, var(--fw-bg));
  color: var(--p-primary-500, var(--fw-accent));
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 2px solid color-mix(in srgb, #fff 90%, transparent);
  box-shadow: 0 1px 4px color-mix(in srgb, #000 15%, transparent);
  transition: transform 0.15s ease;
}

.fw-profile-avatar-upload:hover {
  transform: scale(1.05);
}

.fw-profile-avatar-upload input {
  display: none;
}

.fw-profile-meta-row:hover {
  background: var(--p-content-hover-background, color-mix(in srgb, var(--p-primary-color) 6%, transparent));
}

.fw-profile-meta-icon {
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: color-mix(in srgb, var(--p-primary-color, var(--fw-accent)) 10%, transparent);
  color: var(--p-primary-color, var(--fw-accent));
}

.fw-profile-settings .field label {
  display: block;
  margin-bottom: 0.35rem;
}

.fw-profile-settings :deep(.p-select) {
  width: 100%;
}

.fw-profile-settings .formgrid > div:first-child {
  border-right: none;
}

@media (min-width: 768px) {
  .fw-profile-settings .formgrid > div:first-child {
    border-right: 1px solid var(--p-content-border-color, var(--fw-border));
    padding-right: 1.5rem;
  }

  .fw-profile-settings .formgrid > div:last-child {
    padding-left: 1.5rem;
  }
}

.fw-menu-layout-toggle :deep(.p-button) {
  flex: 1 1 0;
  justify-content: center;
}

.fw-setting-row {
  background: var(--p-content-background, var(--fw-bg));
  transition: border-color 0.15s ease;
}

.fw-setting-row:hover {
  border-color: color-mix(in srgb, var(--p-primary-color, var(--fw-accent)) 35%, var(--p-content-border-color));
}

.fw-my-profile-form .field label {
  display: block;
  margin-bottom: 0.35rem;
}

.fw-my-profile-form :deep(.p-select),
.fw-my-profile-form :deep(.p-password),
.fw-my-profile-form :deep(.p-inputtext),
.fw-my-profile-form :deep(.p-textarea) {
  width: 100%;
}

.fw-profile-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.fw-profile-field label {
  display: block;
}

.fw-password-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.5rem;
  align-items: start;
}

.fw-password-grid :deep(.p-password),
.fw-password-grid :deep(.p-inputtext) {
  width: 100%;
}

@media (max-width: 768px) {
  .fw-password-grid {
    grid-template-columns: 1fr;
  }
}

.fw-password-col-input {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.fw-password-col-info {
  position: sticky;
  top: 0;
}

.fw-password-info-card {
  padding: 1rem 1.25rem;
  background: var(--fw-bg2, var(--p-surface-50));
  border: 1px solid var(--fw-border, var(--p-content-border-color));
  border-radius: var(--fw-radius, var(--p-content-border-radius));
}

.fw-password-info-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
  color: var(--fw-accent, var(--p-primary-color));
  margin-bottom: 0.75rem;
}

.fw-password-info-title i {
  color: var(--fw-accent, var(--p-primary-color));
}

.fw-password-info-list {
  margin: 0;
  padding-left: 1.25rem;
  font-size: var(--fw-font-size-sm, 0.875rem);
  color: var(--fw-text-muted, var(--p-text-muted-color));
  line-height: 1.7;
}

.fw-password-info-list li {
  margin-bottom: 0.35rem;
}

.fw-password-info-list li:last-child {
  margin-bottom: 0;
}
</style>
