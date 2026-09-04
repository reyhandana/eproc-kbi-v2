<script setup>
/**
 * Editor path kolom `menu` — segmen visual (urut + label) alih-alih string mentah.
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import { parseMenuPath, serializeMenuPath } from '@/composables/useMenuTree';

const props = defineProps({
  /** Nilai kolom menu (string path, biasanya diakhiri `/`). */
  modelValue: { type: String, default: '' },
  /** Path yang sudah ada (untuk pilih cepat / template). */
  existingPaths: { type: Array, default: () => [] },
  /** Nonaktifkan seluruh editor. */
  disabled: { type: Boolean, default: false },
  /** Id untuk a11y label. */
  inputId: { type: String, default: 'cm-menu-path' },
});

const emit = defineEmits(['update:modelValue']);

/** Mode: visual (segmen) atau raw (teks lanjutan). */
const editMode = ref('visual');
/** Draft teks raw saat mode advanced. */
const rawDraft = ref('');
/** Segmen path yang sedang diedit. */
const segments = ref([]);
/** Cegah loop sync dari parent. */
const syncingFromParent = ref(false);

/**
 * Normalisasi satu segmen ke bentuk UI.
 * @param {{ sort?: string, label?: string, icon?: string|null }|null|undefined} seg
 */
function normalizeSeg(seg) {
  let sortRaw = String(seg?.sort ?? '000').trim();
  if (sortRaw === '') sortRaw = '000';
  const urut = /^\d+$/.test(sortRaw) ? sortRaw.padStart(3, '0') : sortRaw;
  return {
    sort: urut,
    label: String(seg?.label ?? '').trim(),
    icon: seg?.icon != null && String(seg.icon).trim() !== '' ? String(seg.icon).trim() : null,
  };
}

/** Parse modelValue → segments. */
function loadFromModel(value) {
  const segs = parseMenuPath(String(value ?? ''));
  segments.value = segs.map(normalizeSeg);
  rawDraft.value = String(value ?? '');
}

/** Susun string kolom menu dari segments. */
function buildMenuString() {
  const cleaned = segments.value
    .map(normalizeSeg)
    .filter((s) => s.label !== '');
  if (cleaned.length === 0) return '';
  return serializeMenuPath(cleaned);
}

/** Emit nilai ke parent. */
function emitValue(next) {
  emit('update:modelValue', next);
}

watch(
  () => props.modelValue,
  (v) => {
    if (editMode.value === 'raw' && rawDraft.value === String(v ?? '')) return;
    const built = buildMenuString();
    if (editMode.value === 'visual' && built === String(v ?? '')) return;
    syncingFromParent.value = true;
    loadFromModel(v);
    syncingFromParent.value = false;
  },
  { immediate: true },
);

watch(
  segments,
  () => {
    if (syncingFromParent.value || editMode.value !== 'visual') return;
    const next = buildMenuString();
    if (next !== String(props.modelValue ?? '')) {
      rawDraft.value = next;
      emitValue(next);
    }
  },
  { deep: true },
);

/** Error validasi path (wajib diakhiri `/` jika terisi). */
const pathError = computed(() => {
  const m = String(props.modelValue ?? '').trim();
  if (m === '') return '';
  if (!m.endsWith('/')) {
    return 'Path menu harus diakhiri dengan / (contoh: 010;Grup/020;Folder/).';
  }
  return '';
});

/** Preview ramah: [010] Grup › [020] Folder */
const pathPreview = computed(() => {
  const segs = segments.value.filter((s) => String(s.label ?? '').trim() !== '');
  if (!segs.length) return '(kosong — judul modul memakai kolom Nama)';
  return segs
    .map((s) => {
      const num = String(s.sort ?? '000').trim() || '000';
      const lab = String(s.label ?? '').trim() || '—';
      return num === '000' ? lab : `[${num}] ${lab}`;
    })
    .join(' › ');
});

/**
 * Urut path hanya berdasarkan label (locale id).
 * @param {string} a
 * @param {string} b
 */
function compareMenuPathByLabelOnly(a, b) {
  const segsA = parseMenuPath(String(a));
  const segsB = parseMenuPath(String(b));
  const len = Math.max(segsA.length, segsB.length);
  for (let i = 0; i < len; i += 1) {
    const sa = segsA[i];
    const sb = segsB[i];
    if (!sa && !sb) break;
    if (!sa) return -1;
    if (!sb) return 1;
    const la = String(sa.label ?? '').localeCompare(String(sb.label ?? ''), 'id', {
      sensitivity: 'base',
    });
    if (la !== 0) return la;
  }
  return String(a).localeCompare(String(b), 'id');
}

/** Label opsi Select path existing. */
function formatPathOptionLabel(menuValue) {
  const raw = String(menuValue ?? '').trim();
  if (raw === '') return '(kosong)';
  const segs = parseMenuPath(raw);
  if (!segs.length) return raw.length > 80 ? `${raw.slice(0, 77)}…` : raw;
  const parts = segs.map((s) => {
    const num = String(s.sort ?? '000').trim() || '000';
    const lab = String(s.label ?? '').trim() || '—';
    return num === '000' ? lab : `[${num}] ${lab}`;
  });
  const formatted = parts.join(' › ');
  return formatted.length > 100 ? `${formatted.slice(0, 97)}…` : formatted;
}

/** Opsi pilih path existing. */
const pathPickOptions = computed(() => {
  const set = new Set();
  for (const p of props.existingPaths || []) {
    if (p != null && String(p).trim() !== '') set.add(String(p).trim());
  }
  const cur = String(props.modelValue ?? '').trim();
  if (cur) set.add(cur);
  const paths = [...set].sort(compareMenuPathByLabelOnly);
  return [
    { label: '(kosong — hanya judul di kolom Nama)', value: '' },
    ...paths.map((value) => ({
      label: formatPathOptionLabel(value),
      value,
    })),
  ];
});

/** Tambah segmen kosong di akhir. */
function addSegment() {
  const n = segments.value.length + 1;
  const sort = String(n * 10).padStart(3, '0');
  segments.value = [...segments.value, { sort, label: '', icon: null }];
}

/** Hapus segmen pada index. */
function removeSegment(index) {
  segments.value = segments.value.filter((_, i) => i !== index);
}

/** Geser segmen naik. */
function moveSegmentUp(index) {
  if (index <= 0) return;
  const next = [...segments.value];
  const tmp = next[index - 1];
  next[index - 1] = next[index];
  next[index] = tmp;
  segments.value = next;
}

/** Geser segmen turun. */
function moveSegmentDown(index) {
  if (index >= segments.value.length - 1) return;
  const next = [...segments.value];
  const tmp = next[index + 1];
  next[index + 1] = next[index];
  next[index] = tmp;
  segments.value = next;
}

/** Terapkan path dari Select existing. */
function applyPickedPath(value) {
  loadFromModel(value ?? '');
  emitValue(String(value ?? ''));
}

/** Beralih ke mode raw; sinkron draft. */
function switchToRaw() {
  rawDraft.value = String(props.modelValue ?? '');
  editMode.value = 'raw';
}

/** Beralih ke visual; parse raw draft dulu. */
function switchToVisual() {
  const raw = String(rawDraft.value ?? '').trim();
  let normalized = raw;
  if (normalized !== '' && !normalized.endsWith('/')) {
    normalized = `${normalized}/`;
  }
  loadFromModel(normalized);
  emitValue(normalized);
  editMode.value = 'visual';
}

/** Simpan draft raw ke model. */
function commitRaw() {
  let raw = String(rawDraft.value ?? '').trim();
  if (raw !== '' && !raw.endsWith('/')) {
    raw = `${raw}/`;
    rawDraft.value = raw;
  }
  loadFromModel(raw);
  emitValue(raw);
}

/** Update field sort di segmen. */
function onSortInput(index, value) {
  const v = String(value ?? '').replace(/\D/g, '').slice(0, 4);
  const next = [...segments.value];
  next[index] = { ...next[index], sort: v || '000' };
  segments.value = next;
}

/** Update label segmen. */
function onLabelInput(index, value) {
  const next = [...segments.value];
  next[index] = { ...next[index], label: String(value ?? '') };
  segments.value = next;
}

defineExpose({ pathError });
</script>

<template>
  <div class="cm-menu-path-editor" :class="{ 'cm-menu-path-editor--disabled': disabled }">
    <div class="flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
      <label :for="inputId" class="font-medium m-0">Path menu (kolom menu)</label>
      <div class="flex align-items-center gap-1">
        <Button
          label="Visual"
          size="small"
          :severity="editMode === 'visual' ? 'primary' : 'secondary'"
          :variant="editMode === 'visual' ? undefined : 'text'"
          :disabled="disabled"
          aria-label="Mode editor visual"
          @click="switchToVisual"
        />
        <Button
          label="Teks"
          size="small"
          :severity="editMode === 'raw' ? 'primary' : 'secondary'"
          :variant="editMode === 'raw' ? undefined : 'text'"
          :disabled="disabled"
          aria-label="Mode teks mentah"
          @click="switchToRaw"
        />
      </div>
    </div>

    <div class="cm-menu-path-preview mb-2">
      <span class="text-xs text-color-secondary mr-1">Pratinjau:</span>
      <span class="font-medium line-height-3">{{ pathPreview }}</span>
    </div>

    <template v-if="editMode === 'visual'">
      <div v-if="pathPickOptions.length > 1" class="mb-3">
        <label :for="inputId + '-pick'" class="block text-xs font-medium mb-1">Salin dari path yang ada</label>
        <Select
          :id="inputId + '-pick'"
          :model-value="modelValue"
          :options="pathPickOptions"
          option-label="label"
          option-value="value"
          filter
          show-clear
          reset-filter-on-hide
          :filter-fields="['label', 'value']"
          filter-placeholder="Cari path…"
          placeholder="Pilih path existing…"
          size="small"
          class="w-full"
          :disabled="disabled"
          panel-class="cm-menu-path-pick-panel"
          @update:model-value="applyPickedPath"
        >
          <template #option="{ option: menuOpt }">
            <div v-if="menuOpt.value === ''" class="py-1">{{ menuOpt.label }}</div>
            <div v-else class="flex flex-column gap-1 min-w-0">
              <span class="font-medium line-height-3 white-space-normal">{{ menuOpt.label }}</span>
              <span class="text-xs text-color-secondary font-mono white-space-normal break-all opacity-90">{{
                menuOpt.value
              }}</span>
            </div>
          </template>
        </Select>
      </div>

      <div class="flex flex-column gap-2">
        <div
          v-for="(seg, index) in segments"
          :key="'seg-' + index"
          class="cm-menu-path-seg flex flex-wrap align-items-end gap-2"
        >
          <Tag :value="String(index + 1)" severity="secondary" class="cm-menu-path-seg-idx flex-shrink-0" />
          <div class="cm-menu-path-seg-sort">
            <label :for="inputId + '-sort-' + index" class="block text-xs mb-1">Urut</label>
            <InputText
              :id="inputId + '-sort-' + index"
              :model-value="seg.sort"
              class="w-full font-mono"
              size="small"
              maxlength="4"
              placeholder="010"
              :disabled="disabled"
              aria-label="Nomor urut segmen"
              @update:model-value="onSortInput(index, $event)"
            />
          </div>
          <div class="cm-menu-path-seg-label flex-1 min-w-0">
            <label :for="inputId + '-label-' + index" class="block text-xs mb-1">Label folder</label>
            <InputText
              :id="inputId + '-label-' + index"
              :model-value="seg.label"
              class="w-full"
              size="small"
              placeholder="Nama grup / folder"
              :disabled="disabled"
              @update:model-value="onLabelInput(index, $event)"
            />
          </div>
          <div class="flex align-items-center gap-1 flex-shrink-0 pb-0">
            <Button
              icon="pi pi-arrow-up"
              text
              rounded
              size="small"
              severity="secondary"
              :disabled="disabled || index === 0"
              aria-label="Geser segmen ke atas"
              @click="moveSegmentUp(index)"
            />
            <Button
              icon="pi pi-arrow-down"
              text
              rounded
              size="small"
              severity="secondary"
              :disabled="disabled || index >= segments.length - 1"
              aria-label="Geser segmen ke bawah"
              @click="moveSegmentDown(index)"
            />
            <Button
              icon="pi pi-trash"
              text
              rounded
              size="small"
              severity="danger"
              :disabled="disabled"
              aria-label="Hapus segmen"
              @click="removeSegment(index)"
            />
          </div>
        </div>

        <div v-if="segments.length === 0" class="text-sm text-color-secondary py-2">
          Belum ada folder. Tambah segmen, atau pilih path existing di atas.
        </div>

        <Button
          label="Tambah folder"
          icon="pi pi-plus"
          size="small"
          severity="secondary"
          outlined
          class="align-self-start"
          :disabled="disabled"
          @click="addSegment"
        />
      </div>
    </template>

    <template v-else>
      <InputText
        :id="inputId"
        v-model="rawDraft"
        class="w-full font-mono"
        size="small"
        placeholder="010;Grup/020;Folder/"
        :disabled="disabled"
        :invalid="!!pathError"
        @blur="commitRaw"
        @keydown.enter.prevent="commitRaw"
      />
      <small class="block mt-1 text-xs text-color-secondary">
        Format: <span class="font-mono">urut;label/</span> per segmen. Tekan Enter atau blur untuk menerapkan.
      </small>
    </template>

    <small v-if="pathError" class="cm-menu-path-error block mt-1" role="alert">{{ pathError }}</small>

    <Message v-if="editMode === 'visual' && modelValue" severity="secondary" variant="simple" size="small" class="mt-2 mb-0">
      <span class="font-mono text-xs break-all">{{ modelValue }}</span>
    </Message>
  </div>
</template>

<style scoped>
.cm-menu-path-editor {
  min-width: 0;
}

.cm-menu-path-editor--disabled {
  opacity: 0.72;
  pointer-events: none;
}

.cm-menu-path-preview {
  padding: 0.45rem 0.65rem;
  border-radius: var(--fw-radius, 0.5rem);
  border: 1px dashed var(--fw-border, var(--p-content-border-color));
  background: color-mix(in srgb, var(--fw-bg, var(--p-surface-ground)) 70%, transparent);
  font-size: var(--fw-font-size-sm, 0.8125rem);
}

.cm-menu-path-seg {
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--fw-border, var(--p-content-border-color));
  border-radius: var(--fw-radius, 0.5rem);
  background: var(--fw-bg2, var(--p-surface-50));
}

.cm-menu-path-seg-idx {
  margin-bottom: 0.15rem;
}

.cm-menu-path-seg-sort {
  width: 4.5rem;
  flex-shrink: 0;
}

.cm-menu-path-error {
  color: var(--p-red-500, #ef4444);
  font-size: var(--fw-font-size-sm, 0.8125rem);
}
</style>

<style>
.cm-menu-path-pick-panel {
  min-width: min(100vw - 2rem, 22rem);
  max-width: min(100vw - 2rem, 42rem);
}
</style>
