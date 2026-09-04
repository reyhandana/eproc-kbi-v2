<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { ref, onMounted } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import CodeMirror from 'vue-codemirror6';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { sql, MySQL } from '@codemirror/lang-sql';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { bootModuleSidebarFields } from '@/composables/useMenuTree';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useThemeStore } from '@/stores/theme';
import { useAuthStore } from '@/stores/auth';
import CodeModuleEdit from './code-moduleEdit.vue';
import CodeModuleActionEdit from './code-moduleActionEdit.vue';
import CodeModuleMenuTree from './code-module-menu-tree.vue';
import CodeModuleModulesTable from './code-module-modules-table.vue';
import { moduleRowToUpdatePayload } from './code-module-helpers.js';
import './code-module.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'code-module';

const jsonLang = json();
const jsonLinter = jsonParseLinter();
const sqlLang = sql({ dialect: MySQL });

const theme = useThemeStore();
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const swal = useSwal();
const toast = useToast();
const auth = useAuthStore();
const { formatUserFacingError } = useUtils();

/**
 * Sinkronkan field modul ke auth.modules (sidebar).
 * @param {string} moduleId
 * @param {Record<string, unknown>} patch
 */
function patchAuthModuleForSidebar(moduleId, patch) {
  if (patch == null || typeof patch !== 'object') return;
  auth.patchModulesEntry(moduleId, patch);
}

// ============================================================
// LOCAL STATE
// ============================================================
/** Ref pratinjau pohon menu. */
const menuTreeRef = ref(null);
/** Loading list modul. */
const loadingModules = ref(false);
/** Map loading action per module_id. */
const loadingActionsMap = ref({});
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Baris modul halaman ini. */
const modules = ref([]);
/** Map action list per module_id. */
const actionsByModule = ref({});
/** Total modul server. */
const totalModules = ref(0);
/** Halaman 1-based. */
const pageModules = ref(1);
/** Limit per halaman. */
const limitModules = ref(20);
/** Keyword input. */
const keywordModules = ref('');
/** Keyword diterapkan ke API + highlight. */
const appliedKeywordModules = ref('');
/** Expanded rows tabel. */
const expandedRows = ref({});
/** Modul terpilih saat create/edit action. */
const selectedModuleForAction = ref(null);
/** Dialog edit modul. */
const showModuleEdit = ref(false);
/** Baris modul yang diedit (null = create). */
const editingModule = ref(null);
/** Dialog edit action. */
const showActionEdit = ref(false);
/** Baris action yang diedit. */
const editingAction = ref(null);
/** Dialog copy modul. */
const showCopyModule = ref(false);
/** Sumber copy modul. */
const copyModuleSource = ref(null);
/** Module ID baru untuk copy. */
const copyModuleNewId = ref('');
/** Dialog import JSON. */
const showImportJson = ref(false);
/** Payload JSON import. */
const importJsonPayload = ref('');
/** Dialog export SQL. */
const showExportSql = ref(false);
/** Konten SQL export. */
const exportSqlContent = ref('');
/** Dialog export JSON. */
const showExportJson = ref(false);
/** Konten JSON export. */
const exportJsonContent = ref('');
/** Opsi baris per halaman. */
const rowsPerPageValues = [10, 20, 50, 100];
/** Tampilan utama: tree | table. */
const codeModuleMainView = ref('tree');
/** Map saving flag active/onmenu. */
const moduleFlagSaving = ref({});

/** Muat daftar modul (paginated). */
async function loadModules() {
  loadingModules.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'module', 'list', {
      keyword: keywordModules.value,
      page: pageModules.value,
      limit: limitModules.value,
    });
    const payload = res.result ?? {};
    if (Array.isArray(payload)) {
      modules.value = payload;
      totalModules.value = res.total ?? payload.length;
    } else {
      modules.value = payload.result ?? [];
      totalModules.value = payload.total ?? res.total ?? modules.value.length;
    }
    appliedKeywordModules.value = String(keywordModules.value ?? '').trim();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loadingModules.value = false;
  }
}

async function refreshModulesAndPreview() {
    await Promise.all([
        loadModules(),
        menuTreeRef.value?.loadMenuPreviewModules?.() ?? Promise.resolve(),
    ]);
}

async function loadActionsForModule(moduleId) {
    if (actionsByModule.value[moduleId]) {
        return;
    }

    loadingActionsMap.value = { ...loadingActionsMap.value, [moduleId]: true };
    try {
        const res = await module(MODULE_ID, "action", "list", {
            module_id: moduleId,
            limit: 500,
        });
        const data = res.result ?? {};
        const items = Array.isArray(data) ? data : (data.result ?? []);
        actionsByModule.value = { ...actionsByModule.value, [moduleId]: items };
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        const { [moduleId]: _, ...rest } = loadingActionsMap.value;
        loadingActionsMap.value = rest;
    }
}

function onPageModules(event) {
    pageModules.value = event.page + 1;
    limitModules.value = event.rows;
    loadModules();
}

function searchModules() {
    pageModules.value = 1;
    loadModules();
}

function onRowExpand(event) {
    const mod = event.data;
    if (mod?.module_id) {
        loadActionsForModule(mod.module_id);
    }
}

function onRowCollapse() {
    // Optional: clear selection when collapse
}

function openModuleCreate() {
    editingModule.value = null;
    showModuleEdit.value = true;
}

function openModuleEdit(row) {
    editingModule.value = { ...row };
    showModuleEdit.value = true;
}

function openActionCreate(mod) {
    selectedModuleForAction.value = mod;
    editingAction.value = null;
    showActionEdit.value = true;
}

function openActionEdit(row) {
    selectedModuleForAction.value = { module_id: row.module_id };
    editingAction.value = { ...row };
    showActionEdit.value = true;
}

async function removeModule(row) {
    if (!can("module_delete")) {
        return;
    }
    const ok = await swal.confirm(
        "Hapus modul?",
        `Modul "${row.name}" dan semua action-nya akan dihapus permanen.`,
    );
    if (!ok) {
        return;
    }

    try {
        await module(MODULE_ID, "module", "delete", {
            module_id: row.module_id,
        });
        delete actionsByModule.value[row.module_id];
        delete expandedRows.value[row.module_id];
        await loadModules();
        await menuTreeRef.value?.loadMenuPreviewModules?.();
        menuTreeRef.value?.clearDetailIfRemoved?.(row.module_id);
        toast.success("Modul dihapus");
    } catch (e) {
        const msg = formatUserFacingError(e);
        pageError.value = msg;
        toast.error(msg);
    }
}

async function removeAction(row) {
    if (!can("action_delete")) {
        return;
    }
    const ok = await swal.confirm(
        "Hapus action?",
        `Action "${row.action_id}" akan dihapus.`,
    );
    if (!ok) {
        return;
    }

    try {
        await module(MODULE_ID, "action", "delete", {
            module_id: row.module_id,
            action_id: row.action_id,
        });
        const list = actionsByModule.value[row.module_id] ?? [];
        const filtered = list.filter((a) => a.action_id !== row.action_id);
        actionsByModule.value = {
            ...actionsByModule.value,
            [row.module_id]: filtered,
        };
        toast.success("Action dihapus");
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    }
}

function openCopyModule(row) {
    copyModuleSource.value = row;
    copyModuleNewId.value = `${row.module_id}-copy`;
    showCopyModule.value = true;
}

async function doCopyModule() {
    if (!copyModuleSource.value || !copyModuleNewId.value.trim()) {
        return;
    }

    try {
        await module(MODULE_ID, "module", "copy", {
            source_module_id: copyModuleSource.value.module_id,
            new_module_id: copyModuleNewId.value.trim(),
        });
        showCopyModule.value = false;
        copyModuleSource.value = null;
        copyModuleNewId.value = "";
        await loadModules();
        await menuTreeRef.value?.loadMenuPreviewModules?.();
        toast.success("Modul berhasil dicopy");
    } catch (e) {
        const msg = formatUserFacingError(e);
        pageError.value = msg;
        toast.error(msg);
    }
}

async function doCopyAction(row) {
    const newId = `${row.action_id}-copy`;
    try {
        await module(MODULE_ID, "action", "copy", {
            source_module_id: row.module_id,
            source_action_id: row.action_id,
            target_module_id: row.module_id,
            new_action_id: newId,
        });
        delete actionsByModule.value[row.module_id];
        await loadActionsForModule(row.module_id);
        toast.success("Action berhasil dicopy");
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    }
}

async function doExportSql(row) {
    try {
        const res = await module(MODULE_ID, "module", "export_sql", {
            module_id: row.module_id,
        });
        const data = res.result ?? res;
        exportSqlContent.value = data.sql ?? "";
        showExportSql.value = true;
    } catch (e) {
        const msg = formatUserFacingError(e);
        pageError.value = msg;
        toast.error(msg);
    }
}

async function doExportJson(row) {
    try {
        const res = await module(MODULE_ID, "module", "export_json", {
            module_id: row.module_id,
        });
        const data = res.result ?? res;
        exportJsonContent.value = JSON.stringify(
            { module: data.module, actions: data.actions ?? [] },
            null,
            2,
        );
        showExportJson.value = true;
    } catch (e) {
        const msg = formatUserFacingError(e);
        pageError.value = msg;
        toast.error(msg);
    }
}

async function copyToClipboard(text) {
    const str = String(text ?? "");
    if (str === "") {
        toast.warning("Tidak ada teks untuk disalin");
        return;
    }

    const fallbackCopy = () => {
        const ta = document.createElement("textarea");
        ta.value = str;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        ta.style.top = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        let ok = false;
        try {
            ok = document.execCommand("copy");
        } finally {
            document.body.removeChild(ta);
        }
        if (!ok) {
            throw new Error("copy failed");
        }
    };

    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(str);
        } else {
            fallbackCopy();
        }
        toast.success("Disalin ke clipboard");
    } catch {
        try {
            fallbackCopy();
            toast.success("Disalin ke clipboard");
        } catch {
            toast.error("Gagal menyalin ke clipboard");
        }
    }
}

async function doImportJson() {
    const payload = importJsonPayload.value.trim();
    if (!payload) {
        pageError.value = "JSON tidak boleh kosong";
        return;
    }

    try {
        const res = await module(MODULE_ID, "module", "import_json", {
            payload,
        });
        const data = res.result ?? res;
        showImportJson.value = false;
        importJsonPayload.value = "";
        await loadModules();
        await menuTreeRef.value?.loadMenuPreviewModules?.();
        toast.success(`Modul "${data.module_id ?? "baru"}" berhasil diimport`);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    }
}

async function toggleModuleFlag(row, field, boolValue) {
    if (!can("module_update")) {
        return;
    }
    const nextInt = boolValue ? 1 : 0;
    const prevInt = row[field] ? 1 : 0;
    if (prevInt === nextInt) {
        return;
    }
    const idx = modules.value.findIndex((m) => m.module_id === row.module_id);
    if (idx === -1) {
        return;
    }
    const snapshot = { ...modules.value[idx] };
    const updated = { ...modules.value[idx], [field]: nextInt };
    modules.value[idx] = updated;

    moduleFlagSaving.value = {
        ...moduleFlagSaving.value,
        [row.module_id]: true,
    };
    try {
        await module(
            MODULE_ID,
            "module",
            "update",
            moduleRowToUpdatePayload(updated),
        );
        menuTreeRef.value?.patchMenuPreviewModule?.(row.module_id, {
            [field]: nextInt,
        });
        patchAuthModuleForSidebar(row.module_id, { [field]: nextInt });
        toast.success(
            field === "active"
                ? "Status aktif diperbarui"
                : "Tampilan di menu diperbarui",
        );
    } catch (e) {
        modules.value[idx] = snapshot;
        const msg = formatUserFacingError(e);
        pageError.value = msg;
        toast.error(msg);
    } finally {
        const { [row.module_id]: _, ...rest } = moduleFlagSaving.value;
        moduleFlagSaving.value = rest;
    }
}

async function onModuleSaved(savedPayload) {
    const savedId = editingModule.value?.module_id;
    showModuleEdit.value = false;
    toast.success("Modul berhasil disimpan");

    if (
        savedId &&
        savedPayload &&
        typeof savedPayload === "object" &&
        savedPayload.module_id
    ) {
        const bootPatch = bootModuleSidebarFields({
            ...savedPayload,
            module_id: savedId,
        });
        if (bootPatch) {
            patchAuthModuleForSidebar(savedId, bootPatch);
        }
    }

    await loadModules();
    await menuTreeRef.value?.loadMenuPreviewModules?.();

    if (savedId) {
        const row =
            modules.value.find((x) => x.module_id === savedId) ??
            (savedPayload && typeof savedPayload === "object"
                ? { ...savedPayload, module_id: savedId }
                : null);
        const bootPatch = row ? bootModuleSidebarFields(row) : null;
        if (bootPatch) {
            patchAuthModuleForSidebar(savedId, bootPatch);
        }
    }

    menuTreeRef.value?.afterModuleSavedFromDialog?.(savedId);
}

async function onActionSaved() {
    showActionEdit.value = false;
    const mid =
        selectedModuleForAction.value?.module_id ??
        editingAction.value?.module_id;
    if (mid) {
        delete actionsByModule.value[mid];
        await loadActionsForModule(mid);
    }
    toast.success("Action berhasil disimpan");
}

/** Terapkan hasil edit inline action ke cache tabel tanpa request list tambahan. */
function onActionInlineSaved(savedAction) {
    const moduleId = savedAction?.module_id;
    const previousActionId = savedAction?.previous_action_id;
    if (!moduleId || !previousActionId) {
        return;
    }
    const current = actionsByModule.value[moduleId] ?? [];
    const next = current
        .map((row) =>
            row.action_id === previousActionId
                ? {
                      ...row,
                      action_id: savedAction.action_id,
                      option: savedAction.option,
                      action: savedAction.action,
                      description: savedAction.description,
                      log: savedAction.log,
                  }
                : row,
        )
        .sort((left, right) =>
            `${left.option ?? ''}_${left.action ?? ''}`.localeCompare(
                `${right.option ?? ''}_${right.action ?? ''}`,
            ),
        );
    actionsByModule.value = {
        ...actionsByModule.value,
        [moduleId]: next,
    };
}

onMounted(() => {
    loadModules();
});

/** Error dari child (tree) → AppPageAlert. */
function onChildSetError(msg) {
    pageError.value = String(msg ?? '');
}
</script>

<template>
  <div class="module-code-module">
    <AppPageAlert v-if="pageError" class="mb-2 shrink-0">{{ pageError }}</AppPageAlert>

    <div class="cm-shell">
      <header class="cm-shell-header">
        <div class="cm-shell-header-text">
          <h1 class="cm-page-title">
            <i
              :class="codeModuleMainView === 'tree' ? 'pi pi-sitemap' : 'pi pi-th-large'"
              aria-hidden="true"
            />
            <span>{{ codeModuleMainView === 'tree' ? 'Pratinjau menu' : 'Daftar Modul' }}</span>
          </h1>
          <p class="cm-page-subtitle">
            {{
              codeModuleMainView === 'tree'
                ? 'Kelola struktur menu sidebar: urutan, path folder, dan status modul.'
                : 'Kelola registrasi modul, action RBAC, export/import, dan salin folder.'
            }}
          </p>
        </div>
        <div class="cm-shell-header-actions flex flex-wrap align-items-center gap-2">
          <div class="cm-view-toggle" role="group" aria-label="Pilih tampilan">
            <Button
              icon="pi pi-sitemap"
              rounded
              size="small"
              :severity="codeModuleMainView === 'tree' ? 'primary' : 'secondary'"
              :variant="codeModuleMainView === 'tree' ? undefined : 'text'"
              aria-label="Pratinjau pohon menu"
              :aria-pressed="codeModuleMainView === 'tree'"
              @click="codeModuleMainView = 'tree'"
            />
            <Button
              icon="pi pi-th-large"
              rounded
              size="small"
              :severity="codeModuleMainView === 'table' ? 'primary' : 'secondary'"
              :variant="codeModuleMainView === 'table' ? undefined : 'text'"
              aria-label="Tabel modul"
              :aria-pressed="codeModuleMainView === 'table'"
              @click="codeModuleMainView = 'table'"
            />
          </div>
          <Button
            v-if="codeModuleMainView === 'table' && can('module_update')"
            label="Tambah Module"
            icon="pi pi-plus"
            size="small"
            @click="openModuleCreate"
          />
        </div>
      </header>

      <div class="cm-shell-body">
        <div
          v-show="codeModuleMainView === 'tree'"
          class="cm-view-pane"
        >
          <CodeModuleMenuTree
            ref="menuTreeRef"
            v-model:modules="modules"
            v-model:module-flag-saving="moduleFlagSaving"
            :actions-by-module="actionsByModule"
            :loading-actions-map="loadingActionsMap"
            @refresh-table="loadModules"
            @set-error="onChildSetError"
            @open-module-edit="openModuleEdit"
            @export-sql="doExportSql"
            @export-json="doExportJson"
            @copy-module="openCopyModule"
            @remove-module="removeModule"
            @load-actions="loadActionsForModule"
            @action-inline-saved="onActionInlineSaved"
            @open-action-create="openActionCreate"
            @open-action-edit="openActionEdit"
            @copy-action="doCopyAction"
            @remove-action="removeAction"
          />
        </div>
        <div
          v-show="codeModuleMainView === 'table'"
          class="cm-view-pane"
        >
          <CodeModuleModulesTable
            v-model:keyword-modules="keywordModules"
            v-model:expanded-rows="expandedRows"
            :applied-keyword="appliedKeywordModules"
            :modules="modules"
            :loading-modules="loadingModules"
            :page-modules="pageModules"
            :limit-modules="limitModules"
            :total-modules="totalModules"
            :actions-by-module="actionsByModule"
            :loading-actions-map="loadingActionsMap"
            :module-flag-saving="moduleFlagSaving"
            :rows-per-page-values="rowsPerPageValues"
            @search="searchModules"
            @refresh="refreshModulesAndPreview"
            @import-json="showImportJson = true"
            @add-module="openModuleCreate"
            @page="onPageModules"
            @row-expand="onRowExpand"
            @row-collapse="onRowCollapse"
            @toggle-module-flag="(data, field, v) => toggleModuleFlag(data, field, v)"
            @open-module-edit="openModuleEdit"
            @copy-module="openCopyModule"
            @export-sql="doExportSql"
            @export-json="doExportJson"
            @remove-module="removeModule"
            @open-action-create="openActionCreate"
            @open-action-edit="openActionEdit"
            @copy-action="doCopyAction"
            @remove-action="removeAction"
          />
        </div>
      </div>
      <footer v-if="codeModuleMainView === 'tree'" class="cm-shell-footer">
        <p class="cm-footer-hint">
          Seret ikon garis untuk mengubah urutan. Klik nama modul atau gerigi untuk membuka detail.
        </p>
      </footer>
    </div>

    <CodeModuleEdit
      :module="editingModule"
      :visible="showModuleEdit"
      :existing-menu-paths="modules.map((m) => m.menu).filter(Boolean)"
      @saved="onModuleSaved"
      @cancelled="showModuleEdit = false"
    />

    <CodeModuleActionEdit
      :action="editingAction"
      :module-id="selectedModuleForAction?.module_id ?? editingAction?.module_id ?? ''"
      :visible="showActionEdit"
      @saved="onActionSaved"
      @cancelled="showActionEdit = false"
    />

    <AppModalDialog
      v-model:visible="showCopyModule"
      variant="primary"
      icon="pi pi-copy"
      title="Salin modul"
      subtitle="Registrasi, action, dan folder kode ikut tersalin"
      size="md"
    >
      <div v-if="copyModuleSource" class="flex flex-column gap-3">
        <p class="m-0 line-height-3">
          Salin <strong>{{ copyModuleSource.name }}</strong> beserta action dan berkas modulnya.
          Pengenal di berkas disesuaikan agar tidak bentrok dengan sumber.
        </p>
        <div>
          <label for="copy_new_id" class="block mb-1 font-medium">Module ID baru</label>
          <InputText id="copy_new_id" v-model="copyModuleNewId" placeholder="nama-module-copy" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" variant="outlined" @click="showCopyModule = false" />
        <Button label="Salin" icon="pi pi-copy" :disabled="!copyModuleNewId?.trim()" @click="doCopyModule" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showImportJson"
      variant="primary"
      icon="pi pi-upload"
      title="Import modul dari JSON"
      subtitle="Tempel objek module dan daftar action"
      size="form"
    >
      <div class="flex flex-column gap-3">
        <p class="text-color-secondary text-sm m-0">
          Format: <code>{ "module": {…}, "actions": […] }</code>
        </p>
        <Textarea
          v-model="importJsonPayload"
          rows="12"
          class="w-full"
          placeholder='{"module":{"module_id":"..."},"actions":[]}'
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" variant="outlined" @click="showImportJson = false" />
        <Button label="Import" icon="pi pi-upload" @click="doImportJson" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showExportSql"
      variant="info"
      icon="pi pi-database"
      title="Export SQL INSERT"
      size="form"
      maximizable
    >
      <div class="flex flex-column gap-2">
        <Button
          label="Salin ke papan klip"
          icon="pi pi-copy"
          severity="secondary"
          size="small"
          @click="copyToClipboard(exportSqlContent)"
        />
        <CodeMirror
          v-model="exportSqlContent"
          :basic="true"
          :lang="sqlLang"
          :gutter="true"
          wrap
          readonly
          class="fw-sql-editor"
          :dark="theme.mode === 'dark'"
          placeholder="Query SQL ..."
        />
      </div>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showExportJson"
      variant="info"
      icon="pi pi-code"
      title="Export JSON"
      size="form"
      maximizable
    >
      <div class="flex flex-column gap-2">
        <Button
          label="Salin ke papan klip"
          icon="pi pi-copy"
          severity="secondary"
          size="small"
          @click="copyToClipboard(exportJsonContent)"
        />
        <CodeMirror
          v-model="exportJsonContent"
          :basic="true"
          :lang="jsonLang"
          :linter="jsonLinter"
          :gutter="true"
          :dark="theme.mode === 'dark'"
          placeholder="{}"
          class="fw-json-editor"
        />
      </div>
    </AppModalDialog>
  </div>
</template>
