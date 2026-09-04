<script setup>
/**
 * Tabel daftar modul + expansion actions — pola DataTable native (dev-ref-customer).
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Tag from 'primevue/tag';
import ToggleSwitch from 'primevue/toggleswitch';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import AppHighlightText from '@/components/ui/AppHighlightText.vue';
import { useRbac } from '@/composables/useRbac';
import {
  iconSeverityToPrimeflexClass,
  parseIconField,
} from '@/utils/iconField';
/** Ilustrasi empty state tabel. */
import emptyTableImg from '@/assets/fw-empty-table.png';

const props = defineProps({
  /** Pesan error dari parent (opsional; prefer AppPageAlert di parent). */
  error: { type: String, default: '' },
  /** Keyword input pencarian. */
  keywordModules: { type: String, default: '' },
  /** Keyword yang diterapkan (untuk highlight). */
  appliedKeyword: { type: String, default: '' },
  /** Baris modul halaman ini. */
  modules: { type: Array, default: () => [] },
  /** Loading tabel modul. */
  loadingModules: { type: Boolean, default: false },
  /** Expanded rows DataTable. */
  expandedRows: { type: Object, default: () => ({}) },
  /** Halaman 1-based. */
  pageModules: { type: Number, required: true },
  /** Limit per halaman. */
  limitModules: { type: Number, required: true },
  /** Total record server. */
  totalModules: { type: Number, required: true },
  /** Map action per module_id. */
  actionsByModule: { type: Object, default: () => ({}) },
  /** Map loading action. */
  loadingActionsMap: { type: Object, default: () => ({}) },
  /** Map flag saving per modul. */
  moduleFlagSaving: { type: Object, default: () => ({}) },
  /** Opsi rows-per-page. */
  rowsPerPageValues: { type: Array, default: () => [10, 20, 50, 100] },
});

const emit = defineEmits([
  'update:keywordModules',
  'update:expandedRows',
  'search',
  'refresh',
  'import-json',
  'add-module',
  'page',
  'row-expand',
  'row-collapse',
  'toggle-module-flag',
  'open-module-edit',
  'copy-module',
  'export-sql',
  'export-json',
  'remove-module',
  'open-action-create',
  'open-action-edit',
  'copy-action',
  'remove-action',
]);

const { can } = useRbac('code-module');

/** Offset 0-based untuk AppPaginatorBar. */
const first = computed(() => (props.pageModules - 1) * props.limitModules);

/** Proxy expanded rows v-model. */
const expandedRowsProxy = computed({
  get: () => props.expandedRows,
  set: (v) => emit('update:expandedRows', v),
});

/**
 * Parse ikon modul untuk kolom tabel.
 * @param {unknown} raw
 */
function getModuleIconColumnAttrs(raw) {
  const { classNames, color, severity } = parseIconField(String(raw ?? ''));
  if (!classNames) return null;
  const cls = ['cm-module-icon', classNames];
  if (severity) {
    const sc = iconSeverityToPrimeflexClass(severity);
    if (sc) cls.push(sc);
  }
  return { class: cls, style: color ? { color } : undefined };
}

/** Event page dari AppPaginatorBar → bentuk { page, rows } 0-based page. */
function onPaginatorPage(event) {
  emit('page', event);
}

/** Cari dari toolbar. */
function searchModules() {
  emit('search');
}

/** Refresh tabel + pratinjau. */
function refreshModulesAndPreview() {
  emit('refresh');
}

/** Clear keyword + cari ulang. */
function clearKeyword() {
  emit('update:keywordModules', '');
  emit('search');
}
</script>

<template>
  <div class="cm-table-pane">
    <div class="cm-card cm-table-panel overflow-hidden flex flex-column flex-1 min-h-0">
      <div class="cm-toolbar px-3 py-2">
        <div class="flex flex-wrap gap-2 align-items-center">
          <IconField class="cm-toolbar-search" size="small">
            <InputIcon class="pi pi-search" />
            <InputText
              :model-value="keywordModules"
              placeholder="Cari ID atau nama…"
              class="w-full"
              size="small"
              @update:model-value="emit('update:keywordModules', $event)"
              @keyup.enter="searchModules"
            />
            <InputIcon
              v-if="keywordModules"
              class="pi pi-times"
              role="button"
              tabindex="0"
              aria-label="Hapus kata kunci"
              @click="clearKeyword"
              @keydown.enter.prevent="clearKeyword"
            />
          </IconField>
          <Button label="Cari" icon="pi pi-search" severity="secondary" size="small" @click="searchModules" />
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            rounded
            size="small"
            aria-label="Refresh tabel dan pratinjau menu"
            :loading="loadingModules"
            @click="refreshModulesAndPreview"
          />
          <div class="flex-1" aria-hidden="true"></div>
          <Button
            v-if="can('module_import_json')"
            label="Import JSON"
            icon="pi pi-upload"
            severity="secondary"
            outlined
            size="small"
            @click="emit('import-json')"
          />
        </div>
      </div>

      <div class="cm-table-scroll flex-1 min-h-0">
        <DataTable
          :value="modules"
          data-key="module_id"
          :loading="loadingModules"
          v-model:expandedRows="expandedRowsProxy"
          scrollable
          scroll-height="flex"
          class="p-datatable-sm cm-datatable"
          striped-rows
          show-gridlines
          @row-expand="emit('row-expand', $event)"
          @row-collapse="emit('row-collapse', $event)"
        >
          <Column expander style="width: 3rem" />
          <Column header="#" style="width: 4rem; text-align: center">
            <template #body="{ index }">
              {{ (pageModules - 1) * limitModules + index + 1 }}
            </template>
          </Column>
          <Column field="module_id" header="ID Module" style="min-width: 8rem" sortable>
            <template #body="{ data }">
              <AppHighlightText :text="data.module_id || ''" :keyword="appliedKeyword" />
            </template>
          </Column>
          <Column field="module" header="Module" style="min-width: 6rem" sortable>
            <template #body="{ data }">
              <AppHighlightText :text="data.module || ''" :keyword="appliedKeyword" />
            </template>
          </Column>
          <Column field="name" header="Name" style="min-width: 8rem" sortable>
            <template #body="{ data }">
              <span class="inline-flex align-items-center gap-2 min-w-0">
                <AppHighlightText :text="data.name || ''" :keyword="appliedKeyword" />
                <i
                  v-if="Number(data.active) === 0"
                  class="pi pi-ban text-xs flex-shrink-0"
                  style="color: var(--p-red-500, var(--p-danger-color, #ef4444))"
                  aria-hidden="true"
                  title="Modul nonaktif"
                />
              </span>
            </template>
          </Column>
          <Column field="description" header="Deskripsi" style="min-width: 8rem" sortable>
            <template #body="{ data }">
              <span class="cm-cell-ellipsis" :title="data.description || ''">{{ data.description || '—' }}</span>
            </template>
          </Column>
          <Column field="menu" header="Grup menu" style="min-width: 8rem" sortable>
            <template #body="{ data }">
              <span class="cm-cell-ellipsis font-mono text-xs" :title="data.menu || ''">{{
                data.menu || '—'
              }}</span>
            </template>
          </Column>
          <Column field="icon" header="Icon" style="width: 4rem">
            <template #body="{ data }">
              <template
                v-for="bind in [getModuleIconColumnAttrs(data.icon)]"
                :key="(data.module_id || '') + '-icon'"
              >
                <i v-if="bind" v-bind="bind" aria-hidden="true" />
                <span v-else class="text-color-secondary">—</span>
              </template>
            </template>
          </Column>
          <Column field="active" header="Active" style="width: 6rem" sortable>
            <template #body="{ data }">
              <div class="flex justify-content-center" @click.stop>
                <ToggleSwitch
                  :model-value="!!data.active"
                  :disabled="!can('module_update') || !!moduleFlagSaving[data.module_id]"
                  :input-id="'code-mod-active-' + data.module_id"
                  :aria-label="'Aktif: ' + (data.name || data.module_id)"
                  @update:model-value="(v) => emit('toggle-module-flag', data, 'active', v)"
                />
              </div>
            </template>
          </Column>
          <Column field="onmenu" header="Menu" style="width: 6rem" sortable>
            <template #body="{ data }">
              <div class="flex justify-content-center" @click.stop>
                <ToggleSwitch
                  :model-value="!!data.onmenu"
                  :disabled="!can('module_update') || !!moduleFlagSaving[data.module_id]"
                  :input-id="'code-mod-onmenu-' + data.module_id"
                  :aria-label="'Tampil di menu: ' + (data.name || data.module_id)"
                  @update:model-value="(v) => emit('toggle-module-flag', data, 'onmenu', v)"
                />
              </div>
            </template>
          </Column>
          <Column field="onview" header="Onview" style="width: 6rem" sortable>
            <template #body="{ data }">
              <Tag :value="data.onview || '—'" severity="info" />
            </template>
          </Column>
          <Column field="sort_order" header="Sort" style="width: 4rem" sortable />
          <Column header="Aksi" :style="{ width: '10rem', minWidth: '10rem' }">
            <template #body="{ data }">
              <div class="flex gap-1 flex-wrap">
                <Button
                  v-if="can('module_update')"
                  icon="pi pi-pencil"
                  severity="info"
                  text
                  rounded
                  size="small"
                  aria-label="Edit modul"
                  @click.stop="emit('open-module-edit', data)"
                />
                <Button
                  v-if="can('module_copy')"
                  icon="pi pi-copy"
                  severity="help"
                  text
                  rounded
                  size="small"
                  aria-label="Salin modul"
                  @click.stop="emit('copy-module', data)"
                />
                <Button
                  v-if="can('module_export_sql')"
                  icon="pi pi-file"
                  severity="secondary"
                  text
                  rounded
                  size="small"
                  aria-label="Export SQL"
                  @click.stop="emit('export-sql', data)"
                />
                <Button
                  v-if="can('module_export_json')"
                  icon="pi pi-code"
                  text
                  rounded
                  size="small"
                  severity="contrast"
                  aria-label="Export JSON"
                  @click.stop="emit('export-json', data)"
                />
                <Button
                  v-if="can('module_delete')"
                  icon="pi pi-trash"
                  text
                  rounded
                  size="small"
                  severity="danger"
                  aria-label="Hapus modul"
                  @click.stop="emit('remove-module', data)"
                />
              </div>
            </template>
          </Column>

          <template #expansion="{ data }">
            <div class="cm-expansion">
              <div class="flex justify-content-between align-items-center mb-2">
                <span class="font-medium text-sm">Actions — {{ data.module_id }}</span>
                <Button
                  v-if="can('action_update')"
                  label="Tambah Action"
                  icon="pi pi-plus"
                  size="small"
                  @click="emit('open-action-create', data)"
                />
              </div>
              <div v-if="loadingActionsMap[data.module_id]" class="p-3 text-center text-color-secondary">
                <i class="pi pi-spin pi-spinner" aria-hidden="true" /> Memuat action…
              </div>
              <DataTable
                v-else
                :value="actionsByModule[data.module_id] ?? []"
                data-key="action_id"
                class="p-datatable-sm cm-actions-table"
                show-gridlines
                size="small"
                scrollable
                scroll-height="200px"
              >
                <Column header="#" style="width: 3rem; text-align: center">
                  <template #body="{ index }">{{ index + 1 }}</template>
                </Column>
                <Column field="action_id" header="Action ID" style="min-width: 8rem" />
                <Column field="option" header="Option" style="min-width: 5rem" />
                <Column field="action" header="Action" style="min-width: 5rem" />
                <Column field="description" header="Deskripsi" style="min-width: 8rem">
                  <template #body="{ data: act }">
                    <span class="cm-cell-ellipsis" :title="act.description || ''">{{
                      act.description || '—'
                    }}</span>
                  </template>
                </Column>
                <Column field="log" header="Log" style="width: 4rem">
                  <template #body="{ data: act }">{{ act.log ? '1' : '0' }}</template>
                </Column>
                <Column header="Aksi" :style="{ width: '8rem' }">
                  <template #body="{ data: act }">
                    <div class="flex gap-1">
                      <Button
                        v-if="can('action_update')"
                        icon="pi pi-pencil"
                        text
                        rounded
                        severity="info"
                        size="small"
                        aria-label="Edit action"
                        @click="emit('open-action-edit', act)"
                      />
                      <Button
                        v-if="can('action_copy')"
                        icon="pi pi-copy"
                        text
                        rounded
                        severity="help"
                        size="small"
                        aria-label="Salin action"
                        @click="emit('copy-action', act)"
                      />
                      <Button
                        v-if="can('action_delete')"
                        icon="pi pi-trash"
                        text
                        rounded
                        size="small"
                        severity="danger"
                        aria-label="Hapus action"
                        @click="emit('remove-action', act)"
                      />
                    </div>
                  </template>
                </Column>
                <template #empty>
                  <div class="p-3 text-center text-color-secondary">Belum ada action. Klik Tambah Action.</div>
                </template>
              </DataTable>
            </div>
          </template>

          <template #empty>
            <div class="cm-empty">
              <img :src="emptyTableImg" alt="" class="cm-empty-illust" />
              <p class="cm-empty-title">{{ appliedKeyword ? 'Tidak ada modul yang cocok' : 'Belum ada modul' }}</p>
              <p class="cm-empty-desc">
                {{
                  appliedKeyword
                    ? 'Sesuaikan kata kunci pencarian, atau kosongkan filter.'
                    : 'Tambah modul baru atau import dari JSON.'
                }}
              </p>
            </div>
          </template>
        </DataTable>
      </div>
    </div>

    <footer class="cm-shell-footer-inline flex-shrink-0">
      <AppPaginatorBar
        :first="first"
        :rows="limitModules"
        :total-records="totalModules"
        :rows-per-page-options="rowsPerPageValues"
        record-label="modul"
        @page="onPaginatorPage"
      />
    </footer>
  </div>
</template>

<style scoped>
.cm-table-pane {
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.cm-toolbar-search {
  min-width: 14rem;
  flex: 1 1 14rem;
  max-width: 24rem;
}

.cm-table-scroll {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.cm-table-scroll :deep(.p-datatable) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.cm-table-scroll :deep(.p-datatable-table-container),
.cm-table-scroll :deep(.p-datatable-wrapper) {
  flex: 1;
  min-height: 12rem;
}

.cm-datatable :deep(.p-datatable-thead > tr > th) {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--cm-surface, var(--fw-bg2));
  box-shadow: 0 1px 0 0 var(--cm-border, var(--fw-border));
}

.cm-module-icon {
  font-size: 1.125rem;
}

.cm-cell-ellipsis {
  max-width: 10rem;
  display: inline-block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}

.cm-expansion {
  padding: 0.5rem 1rem 1rem 3rem;
  background: var(--cm-page-bg, var(--fw-bg2));
  border-left: 3px solid var(--cm-primary, var(--fw-accent));
}

.cm-expansion :deep(.p-datatable) {
  font-size: var(--fw-font-size-sm);
}

.cm-shell-footer-inline {
  padding: 0.2rem 0.5rem 0;
  border-top: 1px solid var(--cm-border, var(--fw-border));
  background: var(--cm-surface, var(--fw-bg2));
}
</style>
