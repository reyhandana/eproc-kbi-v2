<script setup>
import { ref, watch, computed } from 'vue';
import CodeMirror from 'vue-codemirror6';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { resolveStorageUrlForBrowser } from '@/utils/storagePublicPath';

const props = defineProps({
    visible: {
        type: Boolean,
        default: false,
    },
    user: {
        type: Object,
        default: null,
    },
    groups: {
        type: Array,
        default: () => [],
    },
});

const emit = defineEmits(['saved', 'cancelled']);

/** Tutup dari header (X) memancarkan `update:visible` — orang tua harus turunkan `visible`; jangan hanya `@hide` (hide jalan setelah leave, yang butuh `visible` sudah false). */
function onDialogVisibleUpdate(visible) {
    if (!visible) {
        emit('cancelled');
    }
}

const { module, moduleWithFiles } = useApi();
const { formatUserFacingError } = useUtils();
const toast = useToast();
const auth = useAuthStore();
const theme = useThemeStore();

const jsonLang = json();
const jsonLinter = jsonParseLinter();

/** Validasi JSON meta (selaras pola profil di AppHeader — CodeMirror + pesan di bawah editor). */
const metaJsonError = ref('');

function emptyForm() {
    return {
        user_id: '',
        nama: '',
        username: '',
        email: '',
        password: '',
        no_hp: '',
        nik: '',
        avatar: '',
        metaJson: '',
        param01: '',
        param02: '',
        param03: '',
        param04: '',
        param05: '',
        param06: '',
        param07: '',
        param08: '',
        param09: '',
        param10: '',
        active: true,
        isadmin: false,
        group_ids: [],
    };
}

const form = ref(emptyForm());

const loading = ref(false);
const error = ref('');

/** Tab form: Biodata | Data Tambahan | Konfigurasi | Ganti Password — reset ke Biodata saat dialog dibuka. */
const editTabIndex = ref(0);

const title = computed(() => (props.user ? 'Edit User' : 'Tambah User'));

watch(
    () => props.visible,
    (open) => {
        if (open) {
            editTabIndex.value = 0;
            metaJsonError.value = '';
        }
    },
);

watch(
    () => form.value.metaJson,
    (raw) => {
        const t = typeof raw === 'string' ? raw.trim() : '';
        if (!t) {
            metaJsonError.value = '';

            return;
        }
        try {
            JSON.parse(t);
            metaJsonError.value = '';
        } catch (e) {
            metaJsonError.value = 'JSON tidak valid: ' + (e?.message || 'Format salah');
        }
    },
);

const avatarHovered = ref(false);
const showAvatarDialog = ref(false);
const avatarMode = ref('file');
const avatarModeOptions = [
    { label: 'Unggah file', value: 'file' },
    { label: 'URL', value: 'url' },
];
const avatarUrlDraft = ref('');
const pendingAvatarFile = ref(null);
const pendingAvatarFileName = ref('');
const avatarFileInputRef = ref(null);
const avatarUploadLoading = ref(false);
const avatarUrlApplyLoading = ref(false);
const avatarDeleteLoading = ref(false);
/** Pesan error khusus dialog avatar (bukan error muat/simpan form utama). */
const avatarDialogError = ref('');

const avatarInitials = computed(() => {
    const n = (form.value.nama || form.value.username || '?').trim();

    return n.slice(0, 2).toUpperCase();
});

/** URL yang dipakai <img> — PrimeVue Avatar hanya menampilkan gambar jika `label` kosong (prioritas: label > image). */
const avatarDisplayUrl = computed(() => resolveStorageUrlForBrowser(form.value.avatar));

function metaToJsonString(meta) {
    if (meta == null) {
        return '';
    }
    if (typeof meta === 'object' && meta !== null && Object.keys(meta).length === 0) {
        return '';
    }
    try {
        return JSON.stringify(meta, null, 2);
    } catch {
        return '';
    }
}

watch(
    () => props.user,
    (u) => {
        if (!u) {
            form.value = emptyForm();

            return;
        }

        form.value = {
            user_id: u.user_id,
            nama: u.nama ?? '',
            username: u.username ?? '',
            email: u.email ?? '',
            password: '',
            no_hp: u.no_hp ?? '',
            nik: u.nik ?? '',
            avatar: u.avatar ?? '',
            metaJson: metaToJsonString(u.meta),
            param01: u.param01 ?? '',
            param02: u.param02 ?? '',
            param03: u.param03 ?? '',
            param04: u.param04 ?? '',
            param05: u.param05 ?? '',
            param06: u.param06 ?? '',
            param07: u.param07 ?? '',
            param08: u.param08 ?? '',
            param09: u.param09 ?? '',
            param10: u.param10 ?? '',
            active: !!u.active,
            isadmin: !!u.isadmin,
            group_ids: (u.groups || []).map((g) => g.group_id),
        };
    },
    { immediate: true },
);

function openAvatarDialog() {
    avatarUrlDraft.value = form.value.avatar || '';
    pendingAvatarFile.value = null;
    pendingAvatarFileName.value = '';
    avatarDialogError.value = '';
    avatarMode.value = 'file';
    showAvatarDialog.value = true;
}

function onPickAvatarFileClick() {
    avatarFileInputRef.value?.click();
}

function onAvatarFileChange(event) {
    const f = event.target?.files?.[0];
    event.target.value = '';
    avatarDialogError.value = '';
    if (!f || !f.type.startsWith('image/')) {
        pendingAvatarFile.value = null;
        pendingAvatarFileName.value = '';
        avatarDialogError.value = 'Pilih file gambar (JPEG, PNG, GIF, atau WebP).';

        return;
    }
    if (f.size > 2048 * 1024) {
        pendingAvatarFile.value = null;
        pendingAvatarFileName.value = '';
        avatarDialogError.value = 'Ukuran gambar maksimal 2 MB.';

        return;
    }
    pendingAvatarFile.value = f;
    pendingAvatarFileName.value = f.name;
}

async function submitAvatarUpload() {
    if (!form.value.user_id || !pendingAvatarFile.value) {
        return;
    }
    avatarDialogError.value = '';
    avatarUploadLoading.value = true;
    const previousAvatar = String(form.value.avatar ?? '').trim();
    try {
        const res = await moduleWithFiles(
            'dev-user-groups',
            'user',
            'update',
            { user_id: form.value.user_id },
            { user_avatar: pendingAvatarFile.value },
        );
        const row = res.result?.result ?? res.result ?? {};
        const url = String(row.avatar ?? '').trim();
        if (!url) {
            avatarDialogError.value = 'Avatar tidak tersimpan. Coba file lain atau hubungi administrator.';
            toast.error(avatarDialogError.value);

            return;
        }
        if (url === previousAvatar) {
            avatarDialogError.value = 'Avatar tidak berubah. Coba file lain.';
            toast.error(avatarDialogError.value);

            return;
        }
        form.value.avatar = url;
        pendingAvatarFile.value = null;
        pendingAvatarFileName.value = '';
        toast.success('Avatar berhasil diunggah.');
        showAvatarDialog.value = false;
    } catch (e) {
        avatarDialogError.value = formatUserFacingError(e);
        toast.error(avatarDialogError.value);
    } finally {
        avatarUploadLoading.value = false;
    }
}

async function applyAvatarUrl() {
    const url = avatarUrlDraft.value.trim();
    avatarDialogError.value = '';

    if (!form.value.user_id) {
        form.value.avatar = url;
        toast.success(url ? 'URL avatar akan disimpan bersama data user.' : 'Avatar dikosongkan.');
        showAvatarDialog.value = false;

        return;
    }

    avatarUrlApplyLoading.value = true;
    try {
        const res = await module('dev-user-groups', 'user', 'update', {
            user_id: form.value.user_id,
            avatar: url,
        });
        const row = res.result?.result ?? res.result ?? {};
        const saved = String(row.avatar ?? url).trim();
        form.value.avatar = saved;
        toast.success(url ? 'URL avatar berhasil diterapkan.' : 'Avatar berhasil dihapus.');
        showAvatarDialog.value = false;
    } catch (e) {
        avatarDialogError.value = formatUserFacingError(e);
        toast.error(avatarDialogError.value);
    } finally {
        avatarUrlApplyLoading.value = false;
    }
}

async function clearAvatar() {
    avatarDialogError.value = '';
    if (!form.value.user_id) {
        form.value.avatar = '';

        return;
    }
    avatarDeleteLoading.value = true;
    try {
        await module('dev-user-groups', 'user', 'update', {
            user_id: form.value.user_id,
            avatar: '',
        });
        form.value.avatar = '';
        toast.success('Avatar berhasil dihapus.');
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        avatarDeleteLoading.value = false;
    }
}

function parseMetaPayload() {
    const raw = form.value.metaJson?.trim();
    if (!raw) {
        metaJsonError.value = '';

        return null;
    }
    try {
        const parsed = JSON.parse(raw);
        metaJsonError.value = '';

        return parsed;
    } catch (e) {
        const msg = 'Meta harus berupa JSON valid (objek/array).';
        metaJsonError.value = msg;
        throw new Error(msg);
    }
}

async function save() {
    loading.value = true;
    error.value = '';

    if (!form.value.user_id && !String(form.value.password || '').trim()) {
        error.value = 'Password wajib untuk user baru.';
        editTabIndex.value = 3;
        loading.value = false;

        return;
    }

    let metaPayload;
    try {
        metaPayload = parseMetaPayload();
    } catch (e) {
        error.value = e.message || 'Meta tidak valid';
        editTabIndex.value = 2;
        loading.value = false;

        return;
    }

    try {
        const payload = {
            user_id: form.value.user_id,
            nama: form.value.nama,
            username: form.value.username,
            email: form.value.email,
            password: form.value.password,
            no_hp: form.value.no_hp,
            nik: form.value.nik,
            avatar: form.value.avatar,
            meta: metaPayload,
            param01: form.value.param01,
            param02: form.value.param02,
            param03: form.value.param03,
            param04: form.value.param04,
            param05: form.value.param05,
            param06: form.value.param06,
            param07: form.value.param07,
            param08: form.value.param08,
            param09: form.value.param09,
            param10: form.value.param10,
            active: form.value.active ? 1 : 0,
            isadmin: form.value.isadmin ? 1 : 0,
        };

        const res = await module('dev-user-groups', 'user', 'update', payload);

        const savedUserId = res.result?.user_id ?? res.user_id ?? form.value.user_id;

        const desired = new Set(form.value.group_ids);
        const previous = new Set((props.user?.groups || []).map((g) => g.group_id));

        for (const gid of desired) {
            await module('dev-user-groups', 'group', 'adduser', {
                group_id: gid,
                user_id: savedUserId,
            });
        }
        for (const gid of previous) {
            if (!desired.has(gid)) {
                await module('dev-user-groups', 'group', 'deluser', {
                    group_id: gid,
                    user_id: savedUserId,
                });
            }
        }

        emit('saved');
    } catch (e) {
        error.value = e.message || 'Gagal menyimpan user';
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <Dialog
        :header="title"
        :visible="props.visible"
        modal
        :style="{ width: 'min(640px, 95vw)' }"
        :closable="true"
        @update:visible="onDialogVisibleUpdate"
    >
        <form class="flex flex-column gap-3 dev-user-groups-edit-form" @submit.prevent="save">
            <div class="flex flex-column align-items-center gap-2 mb-1">
                <div class="avatar-editor" @mouseenter="avatarHovered = true" @mouseleave="avatarHovered = false">
                    <Avatar
                        :image="avatarDisplayUrl || undefined"
                        :label="avatarDisplayUrl ? undefined : avatarInitials"
                        shape="circle"
                        size="xlarge"
                        class="avatar-editor__img"
                    />
                    <div
                        class="avatar-editor__overlay"
                        :class="{ 'avatar-editor__overlay--visible': avatarHovered }"
                        role="presentation"
                        @click="openAvatarDialog"
                    >
                        <Button
                            type="button"
                            icon="pi pi-pencil"
                            rounded
                            text
                            severity="secondary"
                            size="small"
                            class="avatar-editor__btn"
                            aria-label="Ubah avatar"
                            @click.stop="openAvatarDialog"
                        />
                        <Button
                            v-if="avatarDisplayUrl"
                            type="button"
                            icon="pi pi-trash"
                            rounded
                            text
                            severity="danger"
                            size="small"
                            class="avatar-editor__btn"
                            aria-label="Hapus avatar"
                            :disabled="avatarDeleteLoading"
                            @click.stop="clearAvatar"
                        />
                    </div>
                </div>
            </div>

            <Dialog
                v-model:visible="showAvatarDialog"
                header="Avatar"
                modal
                :style="{ width: 'min(400px, 92vw)' }"
                append-to="body"
                @hide="pendingAvatarFile = null; pendingAvatarFileName = ''; avatarDialogError = ''"
            >
                <div class="flex flex-column gap-3">
                    <Message
                        v-if="avatarDialogError"
                        severity="error"
                        variant="simple"
                        size="small"
                        :closable="false"
                    >
                        {{ avatarDialogError }}
                    </Message>
                    <SelectButton
                        v-model="avatarMode"
                        :options="avatarModeOptions"
                        option-label="label"
                        option-value="value"
                        class="w-full"
                        size="small"
                    />
                    <Message v-if="!form.user_id" severity="info" :closable="false" class="text-sm">
                        Simpan user terlebih dahulu untuk mengunggah file. Anda bisa menempel URL di tab URL.
                    </Message>

                    <template v-if="avatarMode === 'file'">
                        <input
                            ref="avatarFileInputRef"
                            type="file"
                            class="sr-only"
                            accept="image/jpeg,image/png,image/gif,image/webp"
                            @change="onAvatarFileChange"
                        />
                        <div class="flex flex-column gap-2">
                            <Button
                                type="button"
                                label="Pilih gambar"
                                icon="pi pi-image"
                                size="small"
                                severity="secondary"
                                outlined
                                :disabled="!form.user_id"
                                @click="onPickAvatarFileClick"
                            />
                            <span v-if="pendingAvatarFileName" class="text-sm text-color-secondary">{{
                                pendingAvatarFileName
                            }}</span>
                        </div>
                        <Button
                            type="button"
                            label="Unggah &amp; terapkan"
                            icon="pi pi-upload"
                            size="small"
                            :loading="avatarUploadLoading"
                            :disabled="!form.user_id || !pendingAvatarFile || avatarUploadLoading"
                            @click="submitAvatarUpload"
                        />
                    </template>

                    <template v-else>
                        <div>
                            <label class="block mb-1 font-medium" for="avatar-url-input">URL gambar</label>
                            <InputText
                                id="avatar-url-input"
                                v-model="avatarUrlDraft"
                                class="w-full"
                                size="small"
                                placeholder="https://..."
                                maxlength="255"
                            />
                        </div>
                        <Button
                            type="button"
                            label="Terapkan"
                            icon="pi pi-check"
                            size="small"
                            :loading="avatarUrlApplyLoading"
                            :disabled="avatarUrlApplyLoading"
                            @click="applyAvatarUrl"
                        />
                    </template>
                </div>
                <template #footer>
                    <Button label="Tutup" severity="secondary" size="small" @click="showAvatarDialog = false" />
                </template>
            </Dialog>

            <TabView v-model:activeIndex="editTabIndex" class="fw-profile-tabs w-full">
                <TabPanel header="Biodata">
                    <div class="fw-profile-section">
                        <div class="fw-profile-section-title">
                            <i class="pi pi-user" aria-hidden="true"></i>
                            Informasi Dasar
                        </div>
                        <div class="fw-profile-grid">
                            <div v-if="form.user_id" class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <InputText id="dug-user-id" :model-value="form.user_id" class="w-full" size="small" readonly />
                                    <label for="dug-user-id">User ID</label>
                                </FloatLabel>
                                <span class="fw-profile-hint">Primary key di fw_users (tidak diubah).</span>
                            </div>
                            <div class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <InputText
                                        id="dug-nama"
                                        v-model="form.nama"
                                        class="w-full"
                                        size="small"
                                        required
                                        maxlength="100"
                                    />
                                    <label for="dug-nama">Nama</label>
                                </FloatLabel>
                            </div>
                            <div class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <InputText
                                        id="dug-username"
                                        v-model="form.username"
                                        class="w-full"
                                        size="small"
                                        required
                                        autocomplete="username"
                                    />
                                    <label for="dug-username">Username</label>
                                </FloatLabel>
                            </div>
                            <div class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <InputGroup>
                                        <InputText
                                            id="dug-email"
                                            v-model="form.email"
                                            type="email"
                                            class="w-full"
                                            size="small"
                                            placeholder=""
                                            autocomplete="email"
                                        />
                                        <InputGroupAddon>
                                            <i class="pi pi-envelope" aria-hidden="true"></i>
                                        </InputGroupAddon>
                                        <label for="dug-email">Email</label>
                                    </InputGroup>
                                </FloatLabel>
                            </div>
                        </div>
                        <div class="fw-profile-row">
                            <div class="fw-profile-field fw-profile-field-half">
                                <FloatLabel variant="on">
                                    <InputText id="dug-no-hp" v-model="form.no_hp" class="w-full" size="small" maxlength="50" />
                                    <label for="dug-no-hp">No. HP</label>
                                </FloatLabel>
                            </div>
                            <div class="fw-profile-field fw-profile-field-half">
                                <FloatLabel variant="on">
                                    <InputText id="dug-nik" v-model="form.nik" class="w-full" size="small" maxlength="50" />
                                    <label for="dug-nik">NIK</label>
                                </FloatLabel>
                            </div>
                        </div>
                        <div class="fw-profile-field">
                            <span class="fw-profile-label">
                                <i class="pi pi-check-square" aria-hidden="true"></i>
                                Status &amp; hak
                            </span>
                            <div class="flex gap-3 align-items-center flex-wrap">
                                <div class="flex align-items-center gap-2">
                                    <Checkbox v-model="form.active" :binary="true" input-id="dug-chk-active" />
                                    <label for="dug-chk-active">Aktif</label>
                                </div>
                                <div v-if="auth.isAdmin" class="flex align-items-center gap-2">
                                    <Checkbox v-model="form.isadmin" :binary="true" input-id="dug-chk-admin" />
                                    <label for="dug-chk-admin">Administrator</label>
                                </div>
                            </div>
                        </div>
                        <div class="fw-profile-field">
                            <span class="fw-profile-label">
                                <i class="pi pi-users" aria-hidden="true"></i>
                                Groups
                            </span>
                            <div class="flex flex-wrap gap-3">
                                <div v-for="g in groups" :key="g.group_id" class="flex align-items-center gap-2">
                                    <Checkbox
                                        :model-value="form.group_ids.includes(g.group_id)"
                                        :input-id="`dug-chk-grp-${g.group_id}`"
                                        :binary="true"
                                        @update:model-value="(checked) => {
                                            if (checked) form.group_ids = [...form.group_ids, g.group_id];
                                            else form.group_ids = form.group_ids.filter((id) => id !== g.group_id);
                                        }"
                                    />
                                    <label :for="`dug-chk-grp-${g.group_id}`" class="cursor-pointer">{{ g.name }}</label>
                                </div>
                            </div>
                        </div>
                    </div>
                </TabPanel>
                <TabPanel header="Data Tambahan">
                    <div class="fw-profile-section">
                        <div class="fw-profile-section-title">
                            <i class="pi pi-list" aria-hidden="true"></i>
                            Parameter Tambahan (Param01–Param10)
                        </div>
                        <div class="fw-profile-param-grid">
                            <div v-for="n in 10" :key="n" class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <InputText
                                        :id="`dug-param-${n}`"
                                        v-model="form['param' + String(n).padStart(2, '0')]"
                                        class="w-full"
                                        size="small"
                                        maxlength="255"
                                    />
                                    <label :for="`dug-param-${n}`">{{ 'param' + String(n).padStart(2, '0') }}</label>
                                </FloatLabel>
                            </div>
                        </div>
                        <p class="fw-profile-meta-desc">
                            Kolom ekstensi di <code>fw_users</code> (varchar 255).
                            <strong>param02</strong> = parameter opsional aplikasi (teks bebas, sesuai kebutuhan produk).
                        </p>
                    </div>
                </TabPanel>
                <TabPanel header="Konfigurasi">
                    <div class="fw-profile-section">
                        <div class="fw-profile-section-title">
                            <i class="pi pi-code" aria-hidden="true"></i>
                            Metadata JSON
                        </div>
                        <p class="fw-profile-meta-desc">
                            Kolom <code>meta</code> di fw_users. Kosongkan untuk NULL.
                        </p>
                        <div class="fw-profile-field">
                            <CodeMirror
                                v-model="form.metaJson"
                                :basic="true"
                                :lang="jsonLang"
                                :linter="jsonLinter"
                                :gutter="true"
                                :dark="theme.mode === 'dark'"
                                placeholder="{}"
                                class="fw-json-editor"
                            />
                            <Message v-if="metaJsonError" severity="error" variant="simple" size="small" class="mt-2">{{
                                metaJsonError
                            }}</Message>
                        </div>
                    </div>
                </TabPanel>
                <TabPanel header="Ganti Password">
                    <div class="fw-profile-section">
                        <div class="fw-profile-section-title">
                            <i class="pi pi-lock" aria-hidden="true"></i>
                            Ubah Password
                        </div>
                        <div class="fw-password-grid">
                            <div class="fw-password-col-input">
                                <div class="fw-profile-field">
                                    <FloatLabel variant="on">
                                        <Password
                                            id="dug-password"
                                            v-model="form.password"
                                            class="w-full"
                                            size="small"
                                            :feedback="false"
                                            toggle-mask
                                            input-class="w-full"
                                            :placeholder="form.user_id ? '(kosongkan jika tidak diubah)' : ''"
                                            :input-props="{ autocomplete: 'new-password' }"
                                        />
                                        <label for="dug-password">Password</label>
                                    </FloatLabel>
                                </div>
                                <div class="fw-profile-password-hint mt-2">
                                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                                    <span v-if="form.user_id">Kosongkan jika tidak ingin mengubah password pengguna.</span>
                                    <span v-else>Password wajib diisi untuk akun baru.</span>
                                </div>
                            </div>
                            <div class="fw-password-col-info">
                                <div class="fw-password-info-card">
                                    <div class="fw-password-info-title">
                                        <i class="pi pi-shield" aria-hidden="true"></i>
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
                    </div>
                </TabPanel>
            </TabView>

            <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
        </form>
        <template #footer>
            <Button label="Batal" severity="secondary" size="small" @click="emit('cancelled')" />
            <Button label="Simpan" size="small" :loading="loading" :disabled="loading" @click="save" />
        </template>
    </Dialog>
</template>

<style scoped>
.dev-user-groups-edit-form {
    max-height: min(72vh, 680px);
    overflow-y: auto;
    padding-right: 0.25rem;
    font-size: var(--fw-font-size-md);
}

/* Selaras layout tab profil (AppHeader) */
.fw-profile-tabs :deep(.p-tablist) {
    margin-bottom: 1rem;
}

.fw-profile-tabs :deep(.p-tabpanel-content) {
    padding: 0;
}

.fw-profile-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.fw-profile-section-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-md);
    font-weight: 600;
    color: var(--fw-text);
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--fw-border);
}

.fw-profile-section-title i {
    color: var(--fw-accent);
}

.fw-profile-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 1rem;
}

.fw-profile-param-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 1rem;
}

@media (max-width: 480px) {
    .fw-profile-param-grid {
        grid-template-columns: 1fr;
    }
}

.fw-profile-meta-desc {
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
    margin: 0 0 0.75rem 0;
}

.fw-profile-meta-desc code {
    font-family: ui-monospace, monospace;
    font-size: 0.85em;
    padding: 0.15rem 0.35rem;
    background: var(--fw-accent-soft);
    border-radius: 4px;
}

.fw-json-editor {
    font-family: ui-monospace, 'Cascadia Code', 'Fira Code', monospace !important;
    font-size: 12px !important;
    line-height: 1.5 !important;
    min-height: 240px;
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
    overflow: hidden;
}

.fw-json-editor :deep(.cm-editor) {
    min-height: 238px;
}

.fw-json-editor :deep(.cm-scroller) {
    min-height: 238px;
}

.fw-json-editor :deep(.cm-content) {
    padding: 0.75rem;
}

.fw-profile-field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.fw-profile-field-half {
    flex: 1;
    min-width: 0;
}

.fw-profile-row {
    display: flex;
    gap: 1rem;
}

@media (max-width: 480px) {
    .fw-profile-row {
        flex-direction: column;
    }
}

.fw-profile-label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-sm);
    font-weight: 600;
    color: var(--fw-text);
}

.fw-profile-label i {
    font-size: 0.875rem;
    color: var(--fw-accent);
    opacity: 0.9;
}

.fw-profile-hint {
    font-size: 11px;
    color: var(--fw-text-muted);
    margin-top: 0.25rem;
}

.fw-password-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.5rem;
    align-items: start;
}

.fw-password-grid :deep(.p-inputtext) {
    width: 100%;
}

@media (max-width: 600px) {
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
    background: var(--fw-bg2);
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
}

.fw-password-info-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-md);
    font-weight: 600;
    color: var(--fw-text);
    margin-bottom: 0.75rem;
}

.fw-password-info-title i {
    color: var(--fw-accent);
}

.fw-password-info-list {
    margin: 0;
    padding-left: 1.25rem;
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
    line-height: 1.7;
}

.fw-password-info-list li {
    margin-bottom: 0.35rem;
}

.fw-password-info-list li:last-child {
    margin-bottom: 0;
}

.fw-profile-password-hint {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
    padding: 0.75rem;
    background: var(--fw-accent-soft);
    border-radius: var(--fw-radius);
}

.fw-profile-password-hint i {
    flex-shrink: 0;
    margin-top: 0.1rem;
}

.avatar-editor {
    position: relative;
    width: 5.5rem;
    height: 5.5rem;
    border-radius: 50%;
    overflow: hidden;
    box-shadow: 0 0 0 1px var(--fw-border, var(--p-content-border-color));
}

.avatar-editor__img {
    width: 5.5rem !important;
    height: 5.5rem !important;
    font-size: var(--fw-font-size-lg) !important;
}

.avatar-editor__overlay {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    background: color-mix(in srgb, var(--fw-bg, var(--p-surface-0)) 35%, transparent);
    opacity: 0;
    transition: opacity 0.15s ease;
    pointer-events: none;
}

.avatar-editor__overlay--visible {
    opacity: 1;
    pointer-events: auto;
}

/* Perangkat sentuh: ikon selalu terlihat (tanpa hover) */
@media (hover: none) {
    .avatar-editor__overlay {
        opacity: 1;
        pointer-events: auto;
    }
}

.avatar-editor__btn {
    background: color-mix(in srgb, var(--fw-bg, var(--p-surface-0)) 88%, transparent) !important;
}

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}
</style>
