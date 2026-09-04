<script setup>
import { ref, watch, computed } from 'vue';
import { useApi } from '@/composables/useApi';
import { metaConfirmOnCloseEnabled, normalizeMetaObject } from './code-module-helpers.js';
import CodeModuleMenuPathEditor from './components/CodeModuleMenuPathEditor.vue';

const props = defineProps({
  module: {
    type: Object,
    default: null,
  },
  visible: {
    type: Boolean,
    default: false,
  },
  /** Path menu existing untuk pilih cepat di editor. */
  existingMenuPaths: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(['saved', 'cancelled']);

const { module: apiModule } = useApi();

/** Ref editor path menu (validasi). */
const menuPathEditorRef = ref(null);

const form = ref({
  module_id: '',
  /** Opaque ID dispatcher — hanya tampilan saat edit. */
  slug: '',
  module: '',
  name: '',
  description: '',
  menu: '',
  icon: '',
  active: 1,
  onmenu: 1,
  onview: 'tabpanel',
  sort_order: 0,
  meta: null,
});

/** Selaras `meta.confirmOnClose` 1/0 — default ON jika kunci tidak ada / null / kosong. */
const confirmOnClose = computed({
  get() {
    return metaConfirmOnCloseEnabled(form.value.meta);
  },
  set(v) {
    const next = { ...normalizeMetaObject(form.value.meta), confirmOnClose: v ? 1 : 0 };
    form.value.meta = Object.keys(next).length ? next : null;
  },
});

const loading = ref(false);
const error = ref('');

const onviewOptions = [
  { value: 'tabpanel', label: 'Tab panel' },
  { value: 'tab-no-close', label: 'Tab panel (tanpa tombol tutup)' },
  { value: 'panel', label: 'Panel' },
  { value: 'modal', label: 'Modal' },
  { value: 'iframe', label: 'Iframe' },
];

const title = computed(() => (props.module?.module_id ? 'Edit Modul' : 'Tambah Modul'));
const isEdit = computed(() => !!props.module?.module_id);

async function save() {
  const pathErr = menuPathEditorRef.value?.pathError;
  if (pathErr) {
    error.value = pathErr;
    return;
  }
  loading.value = true;
  error.value = '';

  try {
    const metaMerged = { ...normalizeMetaObject(form.value.meta), confirmOnClose: confirmOnClose.value ? 1 : 0 };
    const payload = {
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
      meta: metaMerged,
    };
    await apiModule('code-module', 'module', 'update', payload);
    emit('saved', payload);
  } catch (e) {
    error.value = e.message ?? 'Gagal menyimpan modul';
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.module,
  (m) => {
    if (!m) {
      form.value = {
        module_id: '',
        slug: '',
        module: '',
        name: '',
        description: '',
        menu: '',
        icon: '',
        active: 1,
        onmenu: 1,
        onview: 'tabpanel',
        sort_order: 0,
        meta: null,
      };
      return;
    }
    const metaNorm = normalizeMetaObject(m.meta);
    form.value = {
      module_id: m.module_id ?? '',
      slug: m.slug != null && String(m.slug).trim() !== '' ? String(m.slug).trim() : '',
      module: m.module ?? '',
      name: m.name ?? '',
      description: m.description ?? '',
      menu: m.menu ?? '',
      icon: m.icon ?? '',
      active: m.active ?? 1,
      onmenu: m.onmenu ?? 1,
      onview: m.onview ?? 'tabpanel',
      sort_order: m.sort_order ?? 0,
      meta: Object.keys(metaNorm).length ? metaNorm : null,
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
    :style="{ width: 'min(760px, 95vw)' }"
    :closable="true"
    class="code-module-edit-dialog"
    @update:visible="(v) => !v && emit('cancelled')"
  >
    <form class="edit-form" @submit.prevent="save">
      <div class="flex flex-column gap-4">
        <div class="form-grid">
          <div class="form-section form-col">
            <div class="section-header">
              <i class="pi pi-id-card section-icon" aria-hidden="true" />
              <span class="section-title">Identitas Modul</span>
            </div>
            <div class="flex flex-column gap-3">
              <div v-if="!isEdit" class="p-field flex flex-column gap-1">
                <FloatLabel variant="on">
                  <InputText
                    id="module_id"
                    v-model="form.module_id"
                    class="w-full"
                    placeholder=""
                  />
                  <label for="module_id">Module ID</label>
                </FloatLabel>
                <small class="text-color-secondary">Kebab-case. Kosongkan untuk modul baru (auto dari name)</small>
              </div>
              <div v-else class="code-module-edit-id-box" role="group" aria-label="Identitas tetap">
                <div class="code-module-edit-id-row">
                  <span class="code-module-edit-id-label">Module ID</span>
                  <code class="code-module-edit-id-mono" :title="form.module_id">{{ form.module_id || '—' }}</code>
                </div>
                <div class="code-module-edit-id-row">
                  <span class="code-module-edit-id-label" title="Opaque ID path dispatcher">Slug</span>
                  <code
                    class="code-module-edit-id-mono"
                    :class="{ 'code-module-edit-id-mono--muted': !form.slug }"
                    :title="form.slug || 'Belum ada slug'"
                  >{{ form.slug || '—' }}</code>
                </div>
              </div>
              <div class="p-field">
                <FloatLabel variant="on">
                  <InputText id="module" v-model="form.module" class="w-full" placeholder="" />
                  <label for="module">ClassName</label>
                </FloatLabel>
              </div>
              <div class="p-field">
                <FloatLabel variant="on">
                  <InputText id="name" v-model="form.name" class="w-full" placeholder="" required />
                  <label for="name">Nama <span class="required-asterisk">*</span></label>
                </FloatLabel>
              </div>
              <div class="p-field">
                <FloatLabel variant="on">
                  <Textarea
                    id="description"
                    v-model="form.description"
                    class="w-full"
                    rows="3"
                    auto-resize
                    placeholder=""
                  />
                  <label for="description">Deskripsi</label>
                </FloatLabel>
              </div>
            </div>
          </div>
          <div class="form-section form-col">
            <div class="section-header">
              <i class="pi pi-palette section-icon" aria-hidden="true" />
              <span class="section-title">Tampilan</span>
            </div>
            <div class="flex flex-column gap-3">
              <div class="p-field fw-floatlabel-icon-picker">
                <FloatLabel variant="on" class="w-full fw-floatlabel-icon-picker-inner">
                  <AppIconPicker v-model="form.icon" label="" placeholder="" />
                  <label>Icon</label>
                </FloatLabel>
              </div>
              <div class="p-field">
                <FloatLabel variant="on">
                  <Select
                    id="onview"
                    v-model="form.onview"
                    :options="onviewOptions"
                    option-label="label"
                    option-value="value"
                    placeholder=""
                    class="w-full"
                  />
                  <label for="onview">Tipe Tampilan</label>
                </FloatLabel>
              </div>
              <div class="p-field">
                <FloatLabel variant="on">
                  <InputText
                    id="sort_order"
                    v-model="form.sort_order"
                    type="number"
                    min="0"
                    class="w-full"
                    placeholder=""
                  />
                  <label for="sort_order">Urutan</label>
                </FloatLabel>
              </div>
            </div>
          </div>
        </div>
        <div class="form-section form-col">
          <div class="section-header">
            <i class="pi pi-sitemap section-icon" aria-hidden="true" />
            <span class="section-title">Path menu</span>
          </div>
          <CodeModuleMenuPathEditor
            ref="menuPathEditorRef"
            v-model="form.menu"
            :existing-paths="existingMenuPaths"
            input-id="edit-menu-path"
          />
        </div>
        <div class="form-section">
          <div class="section-header">
            <i class="pi pi-cog section-icon" aria-hidden="true" />
            <span class="section-title">Status</span>
          </div>
          <div class="flex flex-wrap gap-4 p-3 status-box">
            <div class="flex align-items-center gap-2">
              <ToggleSwitch
                :model-value="!!form.active"
                input-id="active"
                @update:model-value="form.active = $event ? 1 : 0"
              />
              <label for="active" class="cursor-pointer font-medium">Aktif</label>
            </div>
            <div class="flex align-items-center gap-2">
              <ToggleSwitch
                :model-value="!!form.onmenu"
                input-id="onmenu"
                @update:model-value="form.onmenu = $event ? 1 : 0"
              />
              <label for="onmenu" class="cursor-pointer font-medium">Tampil di menu</label>
            </div>
            <div class="flex align-items-center gap-2">
              <ToggleSwitch
                :model-value="confirmOnClose"
                input-id="confirm-on-close"
                @update:model-value="confirmOnClose = $event"
              />
              <label for="confirm-on-close" class="cursor-pointer font-medium">Konfirmasi ketika tutup modul</label>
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
.code-module-edit-dialog {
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

.section-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
  padding-bottom: 0.5rem;
}

.section-icon {
  color: var(--p-primary-color);
}

.section-title {
  font-weight: 600;
}

.required-asterisk {
  color: var(--p-danger-color);
}

.status-box {
  background: var(--p-surface-50, var(--fw-bg2));
  border: 1px solid var(--p-surface-border);
  border-radius: var(--p-border-radius);
}

:deep(.p-floatlabel) {
  width: 100%;
}

:deep(.p-dropdown),
:deep(.p-textarea) {
  width: 100%;
}

.fw-floatlabel-icon-picker :deep(.p-floatlabel) {
  display: block;
}

.fw-floatlabel-icon-picker-inner :deep(.app-icon-picker) {
  width: 100%;
}

.code-module-edit-id-box {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.6rem 0.75rem;
  border: 1px dashed var(--p-surface-border, var(--fw-border));
  border-radius: var(--p-border-radius, var(--fw-radius));
  background: color-mix(in srgb, var(--fw-bg, var(--p-surface-0, #fff)) 55%, transparent);
}

.code-module-edit-id-row {
  display: grid;
  grid-template-columns: 5.5rem minmax(0, 1fr);
  gap: 0.5rem;
  align-items: center;
  min-width: 0;
}

.code-module-edit-id-label {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.code-module-edit-id-mono {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.75rem;
  line-height: 1.35;
}

.code-module-edit-id-mono--muted {
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
  font-style: italic;
}
</style>
