<script setup>
// ── 1. IMPORT ───────────────────────────────────────────
import { ref, onMounted } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import { useApi } from '@/composables/useApi';

// ── 2. COMPOSABLES ─────────────────────────────────────
const { module } = useApi();

// ── 3. STATE ───────────────────────────────────────────
const MOD = 'dev-module-user';

/** Kata kunci pencarian daftar modul untuk dropdown. */
const modKeyword = ref('');
/** Opsi Select: label tampilan + module_id. */
const moduleOptions = ref([]);
/** module_id terpilih — sinkron dengan laporan. */
const pickedModuleId = ref(null);
const loadingMods = ref(false);
const loadingReport = ref(false);
const error = ref('');
/** Payload laporan dari API (`module`, `groups`, `users`, `actions_count`). */
const report = ref(null);

// ── 4. METHODS ──────────────────────────────────────────
/** Memuat halaman pertama daftar modul untuk dropdown (opsional filter kata kunci). */
async function loadModuleOptions() {
    loadingMods.value = true;
    error.value = '';
    try {
        const res = await module(MOD, 'data', 'list', {
            keyword: modKeyword.value,
            page: 1,
            limit: 500,
        });
        const data = res.result ?? {};
        const rows = Array.isArray(data) ? data : (data.result ?? []);
        moduleOptions.value = rows.map((m) => ({
            module_id: m.module_id,
            name: m.name,
            label: `${m.name} — ${m.module_id}`,
        }));
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat daftar modul';
    } finally {
        loadingMods.value = false;
    }
}

/** Memuat ringkasan grup & pengguna untuk modul terpilih. */
async function loadReport() {
    const mid = pickedModuleId.value;
    if (mid == null || String(mid).trim() === '') {
        report.value = null;
        return;
    }
    loadingReport.value = true;
    error.value = '';
    try {
        const res = await module(MOD, 'data', 'list', { module_id: String(mid).trim() });
        const r = res.result ?? {};
        report.value = {
            module: r.module ?? {},
            groups: Array.isArray(r.groups) ? r.groups : [],
            users: Array.isArray(r.users) ? r.users : [],
            actions_count: r.actions_count ?? 0,
        };
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat laporan';
        report.value = null;
    } finally {
        loadingReport.value = false;
    }
}

/** Enter di kotak pencarian memuat ulang opsi modul. */
function onSearchMods() {
    loadModuleOptions();
}

/** Saat modul dipilih dari Select, muat laporan. */
function onPickModule() {
    loadReport();
}

/** Tag severity untuk kolom boolean akses. */
function accessTagSeverity(on) {
    return on ? 'success' : 'secondary';
}

// ── 5. LIFECYCLE ───────────────────────────────────────
onMounted(() => {
    loadModuleOptions();
});
</script>

<template>
    <div class="module-dev-module-user" :style="{ fontSize: 'var(--fw-font-size-md)' }">
        <Card>
            <template #title>
                <span class="font-semibold inline-flex align-items-center gap-2">
                    <i class="pi pi-sitemap" aria-hidden="true" />
                    Akses modul per grup &amp; pengguna
                </span>
            </template>
            <template #content>
                <Message v-if="error" severity="error" :closable="false" class="mb-3">
                    {{ error }}
                </Message>

                <div class="flex flex-column gap-3">
                    <Message severity="info" :closable="false">
                        Menampilkan siapa yang memiliki modul di menu (fw_group_has_modules / fw_user_has_modules) dan siapa
                        yang memiliki action API (fw_group_has_actions / fw_user_has_actions). Flag
                        <strong>admin framework</strong> (isadmin) dipakai untuk keperluan metadata/UI — otorisasi API
                        tetap mengikuti RBAC grup dan override per-user.
                    </Message>

                    <div class="grid grid-cols-12 gap-2 align-items-end">
                        <div class="col-12 md:col-8 flex flex-column gap-1">
                            <label for="dev-mu-search" class="font-medium">Cari modul</label>
                            <IconField class="w-full">
                                <InputIcon class="pi pi-search" />
                                <InputText
                                    id="dev-mu-search"
                                    v-model="modKeyword"
                                    placeholder="Nama, menu, atau module_id…"
                                    class="w-full"
                                    size="small"
                                    @keyup.enter="onSearchMods"
                                />
                            </IconField>
                        </div>
                        <div class="col-12 md:col-4 flex gap-2 flex-wrap">
                            <Button
                                label="Cari modul"
                                icon="pi pi-search"
                                size="small"
                                :loading="loadingMods"
                                @click="onSearchMods"
                            />
                            <Button
                                label="Muat ulang laporan"
                                icon="pi pi-refresh"
                                severity="secondary"
                                variant="outlined"
                                size="small"
                                :disabled="!pickedModuleId"
                                :loading="loadingReport"
                                @click="loadReport"
                            />
                        </div>
                    </div>

                    <div class="flex flex-column gap-1 max-w-full">
                        <label for="dev-mu-select" class="font-medium">Modul</label>
                        <Select
                            id="dev-mu-select"
                            v-model="pickedModuleId"
                            :options="moduleOptions"
                            option-label="label"
                            option-value="module_id"
                            filter
                            show-clear
                            placeholder="Pilih modul untuk melihat akses"
                            class="w-full"
                            size="small"
                            :loading="loadingMods"
                            @update:model-value="onPickModule"
                        />
                    </div>

                    <template v-if="report && report.module">
                        <div class="text-sm opacity-80 border-top-1 pt-3 border-top-solid surface-border">
                            <span class="font-semibold">{{ report.module.name }}</span>
                            <span class="mx-2">·</span>
                            <code class="text-xs">{{ report.module.module_id }}</code>
                            <span v-if="report.module.menu" class="ml-2">— menu: {{ report.module.menu }}</span>
                            <span class="ml-2">— {{ report.actions_count }} action terdaftar</span>
                        </div>

                        <TabView>
                            <TabPanel>
                                <template #header>
                                    <span class="inline-flex align-items-center gap-2">
                                        <i class="pi pi-users" aria-hidden="true" />
                                        Grup
                                    </span>
                                </template>
                                 <AppTable
                                 :items="report.groups"
                                    data-key="group_id"
                                    :loading="loadingReport"
                                    scrollable
                                    scroll-height="flex"
                                    class="p-datatable-sm"
                                    striped-rows
                                    show-gridlines
                                    size="small"
                                >
                                    <template #empty>
                                        <span class="text-sm">Tidak ada grup dengan akses menu atau action untuk modul ini.</span>
                                    </template>
                                    <Column
                                        header="#"
                                        style="width: 3.5rem; text-align: center"
                                        :pt="{ columnHeaderContent: { class: 'justify-content-center' } }"
                                    >
                                        <template #body="{ index }">
                                            {{ index + 1 }}
                                        </template>
                                    </Column>
                                    <Column field="group_id" header="Group ID" style="min-width: 10rem" />
                                    <Column field="name" header="Nama grup" style="min-width: 12rem" />
                                    <Column header="Menu (grup)" style="width: 9rem">
                                        <template #body="{ data }">
                                            <Tag
                                                class="text-xs"
                                                :severity="data.has_menu ? 'success' : 'secondary'"
                                            >
                                                {{ data.has_menu ? 'Ya' : 'Tidak' }}
                                            </Tag>
                                        </template>
                                    </Column>
                                    <Column header="Action (grup)" style="width: 9rem">
                                        <template #body="{ data }">
                                            <Tag
                                                class="text-xs"
                                                :severity="data.has_action ? 'success' : 'secondary'"
                                            >
                                                {{ data.has_action ? 'Ya' : 'Tidak' }}
                                            </Tag>
                                        </template>
                                    </Column>
                                </AppTable>
                            </TabPanel>

                            <TabPanel>
                                <template #header>
                                    <span class="inline-flex align-items-center gap-2">
                                        <i class="pi pi-user" aria-hidden="true" />
                                        Pengguna
                                    </span>
                                </template>
                                 <AppTable
                                 :items="report.users"
                                    data-key="user_id"
                                    :loading="loadingReport"
                                    scrollable
                                    scroll-height="flex"
                                    class="p-datatable-sm"
                                    striped-rows
                                    show-gridlines
                                    size="small"
                                >
                                    <template #empty>
                                        <span class="text-sm">Tidak ada pengguna terdaftar untuk modul ini.</span>
                                    </template>
                                    <Column
                                        header="#"
                                        style="width: 3.5rem; text-align: center"
                                        :pt="{ columnHeaderContent: { class: 'justify-content-center' } }"
                                    >
                                        <template #body="{ index }">
                                            {{ index + 1 }}
                                        </template>
                                    </Column>
                                    <Column field="nama" header="Nama" style="min-width: 10rem" sortable />
                                    <Column field="username" header="Username" style="min-width: 8rem" sortable />
                                    <Column field="email" header="Email" style="min-width: 12rem" />
                                    <Column field="user_id" header="User ID" style="min-width: 10rem" />
                                    <Column header="Admin" style="width: 6rem">
                                        <template #body="{ data }">
                                            <Tag
                                                v-if="Number(data.isadmin) === 1"
                                                class="text-xs"
                                                severity="warn"
                                                value="Ya"
                                            />
                                            <Tag v-else class="text-xs" severity="secondary" value="—" />
                                        </template>
                                    </Column>
                                    <Column header="Menu langsung" style="width: 8rem">
                                        <template #body="{ data }">
                                            <Tag
                                                class="text-xs"
                                                :severity="accessTagSeverity(data.menu_direct)"
                                            >
                                                {{ data.menu_direct ? 'Ya' : '—' }}
                                            </Tag>
                                        </template>
                                    </Column>
                                    <Column header="Action langsung" style="width: 8rem">
                                        <template #body="{ data }">
                                            <Tag
                                                class="text-xs"
                                                :severity="accessTagSeverity(data.action_direct)"
                                            >
                                                {{ data.action_direct ? 'Ya' : '—' }}
                                            </Tag>
                                        </template>
                                    </Column>
                                    <Column header="Menu via grup" style="width: 8rem">
                                        <template #body="{ data }">
                                            <Tag
                                                class="text-xs"
                                                :severity="accessTagSeverity(data.menu_via_group)"
                                            >
                                                {{ data.menu_via_group ? 'Ya' : '—' }}
                                            </Tag>
                                        </template>
                                    </Column>
                                    <Column header="Action via grup" style="width: 8rem">
                                        <template #body="{ data }">
                                            <Tag
                                                class="text-xs"
                                                :severity="accessTagSeverity(data.action_via_group)"
                                            >
                                                {{ data.action_via_group ? 'Ya' : '—' }}
                                            </Tag>
                                        </template>
                                    </Column>
                                </AppTable>
                            </TabPanel>
                        </TabView>
                    </template>
                </div>
            </template>
        </Card>
    </div>
</template>

<style scoped>
.module-dev-module-user :deep(.p-card-body) {
    padding-top: 0.75rem;
}
</style>
