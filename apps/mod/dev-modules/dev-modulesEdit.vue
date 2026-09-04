<script setup>
// ── 1. IMPORT ───────────────────────────────────────────
import { ref, watch, computed } from 'vue';
import { useApi } from '@/composables/useApi';

// ── 2. PROPS & EMITS ───────────────────────────────────
const props = defineProps({
    module: {
        type: Object,
        default: null,
    },
    visible: {
        type: Boolean,
        default: false,
    },
});

const emit = defineEmits(['saved', 'cancelled']);

// ── 3. COMPOSABLES ─────────────────────────────────────
const { module: apiModule } = useApi();

// ── 4. STATE ───────────────────────────────────────────
const form = ref({
    module_id: '',
    module: '',
    name: '',
    description: '',
    menu: '',
    icon: '',
    active: 1,
    onmenu: 1,
    onview: 'tabpanel',
    sort_order: 0,
});

const loading = ref(false);
const error = ref('');

const onviewOptions = [
    { value: 'tabpanel', label: 'Tab panel' },
    { value: 'panel', label: 'Panel' },
    { value: 'modal', label: 'Modal' },
    { value: 'iframe', label: 'Iframe' },
];

// ── 5. COMPUTED ───────────────────────────────────────
const title = computed(() => (props.module?.module_id ? 'Edit Modul' : 'Tambah Modul'));
const isEdit = computed(() => !!props.module?.module_id);

// ── 6. METHODS ─────────────────────────────────────────
async function save() {
    loading.value = true;
    error.value = '';

    try {
        await apiModule('dev-modules', 'module', 'update', {
            module_id: form.value.module_id || undefined,
            module: form.value.module,
            name: form.value.name,
            description: form.value.description || null,
            menu: form.value.menu || null,
            icon: form.value.icon || null,
            active: form.value.active ? 1 : 0,
            onmenu: form.value.onmenu ? 1 : 0,
            onview: form.value.onview,
            sort_order: Number(form.value.sort_order) || 0,
        });
        emit('saved');
    } catch (e) {
        error.value = e.message ?? 'Gagal menyimpan modul';
    } finally {
        loading.value = false;
    }
}

// ── 7. WATCHERS ────────────────────────────────────────
watch(
    () => props.module,
    (m) => {
        if (!m) {
            form.value = {
                module_id: '',
                module: '',
                name: '',
                description: '',
                menu: '',
                icon: '',
                active: 1,
                onmenu: 1,
                onview: 'tabpanel',
                sort_order: 0,
            };
            return;
        }
        form.value = {
            module_id: m.module_id ?? '',
            module: m.module ?? '',
            name: m.name ?? '',
            description: m.description ?? '',
            menu: m.menu ?? '',
            icon: m.icon ?? '',
            active: m.active ?? 1,
            onmenu: m.onmenu ?? 1,
            onview: m.onview ?? 'tabpanel',
            sort_order: m.sort_order ?? 0,
        };
    },
    { immediate: true },
);
</script>

<template>
    <Dialog
        :visible="visible"
        :header="title"
        modal
        :style="{ width: 'min(720px, 95vw)' }"
        :closable="true"
        class="dev-modules-edit-dialog"
        @update:visible="(v) => !v && emit('cancelled')"
    >
        <form id="dev-modules-edit-form" class="edit-form" @submit.prevent="save">
            <div class="flex flex-column gap-4">
                <!-- Layout 2 kolom: Identitas | Tampilan -->
                <div class="form-grid">
                    <!-- Kolom kiri: Identitas Modul -->
                    <div class="form-section form-col">
                        <div class="section-header">
                            <i class="pi pi-id-card section-icon" />
                            <span class="section-title">Identitas Modul</span>
                        </div>
                        <div class="flex flex-column gap-3">
                            <div class="p-field">
                                <label for="module_id" class="block mb-1 font-medium">Module ID</label>
                                <InputText
                                    id="module_id"
                                    v-model="form.module_id"
                                    placeholder="contoh: dev-modules"
                                    class="w-full"
                                    :readonly="isEdit"
                                />
                                <small class="text-color-secondary block mt-1">Kebab-case. Kosongkan untuk modul baru (auto dari name)</small>
                            </div>
                            <div class="p-field">
                                <label for="module" class="block mb-1 font-medium">Class PHP</label>
                                <InputText
                                    id="module"
                                    v-model="form.module"
                                    placeholder="contoh: DevModules"
                                    class="w-full"
                                />
                                <small class="text-color-secondary block mt-1">PascalCase, nama class handler</small>
                            </div>
                            <div class="p-field">
                                <label for="name" class="block mb-1 font-medium">Nama <span class="required-asterisk">*</span></label>
                                <InputText id="name" v-model="form.name" placeholder="Nama tampilan modul" class="w-full" required />
                            </div>
                            <div class="p-field">
                                <label for="description" class="block mb-1 font-medium">Deskripsi</label>
                                <Textarea
                                    id="description"
                                    v-model="form.description"
                                    placeholder="Deskripsi singkat modul (bisa beberapa baris)"
                                    class="w-full"
                                    rows="3"
                                    auto-resize
                                />
                            </div>
                        </div>
                    </div>

                    <!-- Kolom kanan: Tampilan & Menu -->
                    <div class="form-section form-col">
                        <div class="section-header">
                            <i class="pi pi-palette section-icon" />
                            <span class="section-title">Tampilan & Menu</span>
                        </div>
                        <div class="flex flex-column gap-3">
                            <div class="p-field">
                                <label for="menu" class="block mb-1 font-medium">Menu</label>
                                <Textarea
                                    id="menu"
                                    v-model="form.menu"
                                    placeholder="010;Developer/ atau 020;Sub/"
                                    class="w-full"
                                    rows="2"
                                    auto-resize
                                />
                                <small class="text-color-secondary block mt-1">Format: 010;Folder/020;Sub/ (satu baris per item)</small>
                            </div>
                            <div class="p-field">
                                <AppIconPicker
                                    v-model="form.icon"
                                    label="Icon"
                                    placeholder="pi pi-home atau fa fa-home"
                                />
                            </div>
                            <div class="p-field">
                                <label for="onview" class="block mb-1 font-medium">Tipe Tampilan</label>
                                <Dropdown
                                    id="onview"
                                    v-model="form.onview"
                                    :options="onviewOptions"
                                    option-label="label"
                                    option-value="value"
                                    placeholder="Pilih tipe tampilan"
                                    class="w-full"
                                />
                            </div>
                            <div class="p-field">
                                <label for="sort_order" class="block mb-1 font-medium">Urutan</label>
                                <InputText
                                    id="sort_order"
                                    v-model="form.sort_order"
                                    type="number"
                                    min="0"
                                    placeholder="0"
                                    class="w-full"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Section: Status (full width) -->
                <div class="form-section">
                    <div class="section-header">
                        <i class="pi pi-cog section-icon" />
                        <span class="section-title">Status</span>
                    </div>
                    <div class="flex flex-wrap gap-4 p-3 status-box">
                        <div class="flex align-items-center gap-2">
                            <InputSwitch
                                :model-value="!!form.active"
                                input-id="active"
                                @update:model-value="form.active = $event ? 1 : 0"
                            />
                            <label for="active" class="cursor-pointer font-medium">Aktif</label>
                        </div>
                        <div class="flex align-items-center gap-2">
                            <InputSwitch
                                :model-value="!!form.onmenu"
                                input-id="onmenu"
                                @update:model-value="form.onmenu = $event ? 1 : 0"
                            />
                            <label for="onmenu" class="cursor-pointer font-medium">Tampil di menu</label>
                        </div>
                    </div>
                </div>

                <Message v-if="error" severity="error" :closable="false" variant="simple" size="small" class="mb-0">
                    {{ error }}
                </Message>
            </div>
        </form>
        <template #footer>
            <div class="flex justify-content-end gap-2">
                <Button label="Batal" severity="secondary" variant="outlined" icon="pi pi-times" @click="emit('cancelled')" />
                <Button label="Simpan" icon="pi pi-check" :loading="loading" @click="save" />
            </div>
        </template>
    </Dialog>
</template>

<style scoped>
.dev-modules-edit-dialog {
    font-size: var(--fw-font-size-base);
}

.edit-form {
    max-height: 70vh;
    overflow-y: auto;
}

.form-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.5rem;
}

@media (max-width: 768px) {
    .form-grid {
        grid-template-columns: 1fr;
    }
}

.form-section {
    padding-bottom: 0.5rem;
}

.form-section.form-col {
    padding: 1rem;
    background: var(--p-surface-50, var(--fw-bg2));
    border: 1px solid var(--p-surface-border);
    border-radius: var(--p-border-radius);
}

.form-section:not(.form-col) {
    border-bottom: none;
}

.section-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
    padding-bottom: 0.5rem;
}

.section-icon {
    color: var(--p-primary-color);
    font-size: var(--fw-font-size-base);
}

.section-title {
    font-weight: 600;
    font-size: var(--fw-font-size-base);
    color: var(--p-text-color);
}

.p-field small {
    font-size: var(--fw-font-size-md);
}

.required-asterisk {
    color: var(--p-danger-color);
}

.status-box {
    background: var(--p-surface-50, var(--fw-bg2));
    border: 1px solid var(--p-surface-border);
    border-radius: var(--p-border-radius);
}

:deep(.p-dropdown) {
    width: 100%;
}

:deep(.p-textarea) {
    width: 100%;
}
</style>
