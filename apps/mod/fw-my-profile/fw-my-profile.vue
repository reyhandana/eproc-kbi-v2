<script setup>
// ── 1. IMPORT ───────────────────────────────────────────
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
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
import './fw-my-profile.css';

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
/** Metadata modul dari pohon boot. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari fw_modules. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Profil Saya');
/** Subjudul dari fw_modules atau fallback. */
const pageSubtitle = computed(() => {
  const d = String(fwModule.value?.description ?? '').trim();
  return d || 'Kelola informasi akun dan preferensi aplikasi.';
});
/** Grup breadcrumb (segmen ke-2 menu). */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const match = pageTitle.value.match(/\(([^)]+)\)\s*$/);
  return match ? match[1] : pageTitle.value;
});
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
/** Cari entri modul di pohon/list boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === id) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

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

// ── 8. LIFECYCLE ───────────────────────────────────────
onMounted(() => {
  void loadProfile();
});
</script>

<template>
  <div class="module-fw-my-profile">
    <div class="mp-page">
      <nav v-if="breadcrumbCurrent" class="mp-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true" />
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true" />
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="mp-crumbs-sep">/</span>
        <strong>{{ breadcrumbCurrent }}</strong>
      </nav>

      <header class="mp-head">
        <div class="min-w-0">
          <h1 class="mp-title">{{ pageTitle }}</h1>
          <p v-if="pageSubtitle" class="mp-subtitle">{{ pageSubtitle }}</p>
        </div>
        <div class="flex flex-wrap align-items-center gap-2">
          <Button
            v-if="can('data_change_password')"
            label="Ubah Password"
            icon="pi pi-lock"
            size="small"
            severity="secondary"
            outlined
            @click="passwordDialogVisible = true"
          />
        </div>
      </header>

      <AppPageAlert v-if="pageError">
        {{ pageError }}
        <Button
          class="mt-2"
          label="Coba lagi"
          icon="pi pi-refresh"
          size="small"
          severity="secondary"
          outlined
          @click="loadProfile"
        />
      </AppPageAlert>

      <div v-if="loading && !profile" class="mp-loading">
        <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
        <span>Memuat profil…</span>
      </div>

      <div v-else class="mp-layout">
        <!-- Ringkasan identitas -->
        <aside class="mp-card mp-summary">
          <div class="mp-summary-hero">
            <div class="mp-avatar-ring">
              <Avatar
                :image="avatarUrl || undefined"
                :label="!avatarUrl ? (userSummary.nama?.charAt(0) || '?') : undefined"
                shape="circle"
                size="xlarge"
                class="mp-avatar-lg"
              />
              <label class="mp-avatar-upload" aria-label="Ubah foto profil">
                <i class="pi pi-camera text-xs" aria-hidden="true" />
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  @change="(e) => onAvatarSelect({ files: e.target.files })"
                />
              </label>
            </div>
            <h2>{{ userSummary.nama || '—' }}</h2>
            <Tag :value="statusLabel" :severity="statusSeverity" class="text-xs mt-2" />
          </div>

          <div class="mp-summary-body">
            <div class="mp-stats">
              <div class="mp-stat">
                <div class="mp-stat-label">Bergabung</div>
                <div class="mp-stat-value">{{ formatJoined(userSummary.created_at) }}</div>
              </div>
              <div class="mp-stat">
                <div class="mp-stat-label">Login Terakhir</div>
                <div class="mp-stat-value">{{ formatLastLogin(profile?.last_login) }}</div>
              </div>
            </div>

            <ul class="mp-meta">
              <li class="mp-meta-row">
                <span class="mp-meta-icon">
                  <i class="pi pi-user text-sm" aria-hidden="true" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs text-color-secondary">Username</div>
                  <div class="text-sm font-medium break-all">{{ userSummary.username || '—' }}</div>
                </div>
              </li>
              <li class="mp-meta-row">
                <span class="mp-meta-icon">
                  <i class="pi pi-envelope text-sm" aria-hidden="true" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs text-color-secondary">Email</div>
                  <div class="text-sm font-medium break-all">{{ userSummary.email || '—' }}</div>
                </div>
              </li>
              <li class="mp-meta-row">
                <span class="mp-meta-icon">
                  <i class="pi pi-phone text-sm" aria-hidden="true" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs text-color-secondary">No. Handphone</div>
                  <div class="text-sm font-medium">{{ userSummary.no_hp || '—' }}</div>
                </div>
              </li>
            </ul>
          </div>
        </aside>

        <!-- Form utama -->
        <div class="mp-main">
          <section class="mp-card">
            <div class="mp-card-head">
              <h2 class="mp-card-title">
                <i class="pi pi-id-card" aria-hidden="true" />
                Informasi Pribadi
              </h2>
              <p class="mp-card-sub">Perbarui data kontak yang dapat Anda ubah sendiri.</p>
            </div>
            <div class="mp-card-body">
              <div class="mp-fields">
                <div class="mp-field">
                  <label for="mp-nama">Nama Lengkap</label>
                  <InputText id="mp-nama" v-model="personalForm.nama" size="small" fluid />
                </div>
                <div class="mp-field">
                  <label for="mp-email">Email</label>
                  <InputText id="mp-email" v-model="personalForm.email" type="email" size="small" fluid />
                </div>
                <div class="mp-field">
                  <label for="mp-hp">No. Handphone</label>
                  <InputText id="mp-hp" v-model="personalForm.no_hp" size="small" fluid />
                </div>
                <div class="mp-field">
                  <label for="mp-alamat">Alamat</label>
                  <Textarea id="mp-alamat" v-model="personalForm.alamat" rows="1" size="small" fluid auto-resize />
                </div>
              </div>
              <div v-if="can('data_update')" class="mp-card-foot">
                <Button
                  label="Simpan Perubahan"
                  icon="pi pi-check"
                  size="small"
                  :loading="savingPersonal"
                  @click="savePersonal"
                />
              </div>
            </div>
          </section>

          <section class="mp-card">
            <div class="mp-card-head">
              <h2 class="mp-card-title">
                <i class="pi pi-cog" aria-hidden="true" />
                Pengaturan Aplikasi
              </h2>
              <p class="mp-card-sub">Notifikasi dan tampilan sesuai preferensi Anda.</p>
            </div>
            <div class="mp-card-body">
              <div class="mp-settings">
                <div class="mp-settings-col">
                  <div class="mp-section-label">Notifikasi</div>
                  <div class="mp-setting-row">
                    <div class="min-w-0">
                      <div class="font-medium text-sm">Email</div>
                      <div class="text-xs text-color-secondary">Ke email terdaftar</div>
                    </div>
                    <ToggleSwitch v-model="settingsForm.notif_email" />
                  </div>
                  <div class="mp-setting-row">
                    <div class="min-w-0">
                      <div class="font-medium text-sm">WhatsApp</div>
                      <div class="text-xs text-color-secondary">Ke nomor WhatsApp</div>
                    </div>
                    <ToggleSwitch v-model="settingsForm.notif_whatsapp" />
                  </div>
                </div>

                <div class="mp-settings-col">
                  <div class="mp-section-label">Tampilan</div>
                  <div class="mp-field">
                    <label for="mp-menu-layout">Tipe Menu</label>
                    <SelectButton
                      id="mp-menu-layout"
                      v-model="settingsForm.menu_layout"
                      :options="MENU_LAYOUT_OPTIONS"
                      option-label="label"
                      option-value="value"
                      size="small"
                      class="w-full mp-menu-layout-toggle"
                      aria-label="Tipe menu"
                    />
                  </div>
                  <div class="mp-field">
                    <label for="mp-dashboard">Dashboard</label>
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
                  <div class="mp-field">
                    <label for="mp-bahasa">Bahasa</label>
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

              <div v-if="can('data_update_settings')" class="mp-card-foot">
                <Button
                  label="Simpan Pengaturan"
                  icon="pi pi-check"
                  size="small"
                  :loading="savingSettings"
                  @click="saveSettings"
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="passwordDialogVisible"
      variant="primary"
      icon="pi pi-lock"
      title="Ubah Password"
      subtitle="Ganti password akun Anda"
      size="form"
      dialog-class="mp-password-dialog"
      :dismissable-mask="!savingPassword"
      @hide="resetPasswordForm"
    >
      <div class="mp-password-grid">
        <div class="mp-password-fields">
          <div class="mp-field">
            <label for="mp-pw-cur">Password Saat Ini</label>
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
          <div class="mp-field">
            <label for="mp-pw-new">Password Baru</label>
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
          <div class="mp-field">
            <label for="mp-pw-conf">Konfirmasi Password Baru</label>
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
        <div class="mp-password-info">
          <div class="mp-password-info-title">
            <i class="pi pi-shield" aria-hidden="true" />
            Ketentuan Password
          </div>
          <ul class="mp-password-info-list">
            <li>Minimal 6 karakter</li>
            <li>Gunakan kombinasi huruf dan angka</li>
            <li>Hindari password yang mudah ditebak (tanggal lahir, nama, dll.)</li>
            <li>Jangan gunakan password yang sama dengan akun lain</li>
            <li>Ganti password secara berkala untuk keamanan</li>
          </ul>
        </div>
      </div>
      <template #footer>
        <Button
          label="Batal"
          severity="secondary"
          outlined
          size="small"
          :disabled="savingPassword"
          @click="closePasswordDialog"
        />
        <Button
          label="Simpan Password"
          icon="pi pi-check"
          size="small"
          :loading="savingPassword"
          @click="savePassword"
        />
      </template>
    </AppModalDialog>
  </div>
</template>
