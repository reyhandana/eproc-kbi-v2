<script setup>
/**
 * Dokumentasi teknis boilerplate FW-Integra — hanya dibundel saat Vite mode development.
 */
import { ref } from 'vue';
import Card from 'primevue/card';
import Tabs from 'primevue/tabs';
import TabList from 'primevue/tablist';
import Tab from 'primevue/tab';
import TabPanels from 'primevue/tabpanels';
import TabPanel from 'primevue/tabpanel';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import Panel from 'primevue/panel';
import Divider from 'primevue/divider';
import AppTable from '@/components/ui/AppTable.vue';
import Column from 'primevue/column';
import {
    API_CONTRACT,
    DB_ARTEFACTS,
    DOC_TABS,
    MODULE_CLUSTERS,
    MODULE_FILES,
    OVERVIEW_PRINCIPLES,
    OVERVIEW_STATS,
    RBAC_MODEL,
    START_STEPS,
    TECH_STACK,
    VERSION_HISTORY,
} from './doc-teknis-data.js';
import '~modules/doc-teknis/doc-teknis.css';

/** Tab dokumentasi yang aktif. */
const activeTab = ref('ringkasan');

/** Baris datatable inventaris modul (flat dari semua cluster). */
const moduleTableRows = MODULE_CLUSTERS.flatMap((cluster) =>
    cluster.modules.map((mod) => ({
        clusterId: cluster.id,
        clusterLabel: cluster.label,
        clusterSeverity: cluster.severity,
        moduleId: mod.id,
        name: mod.name,
        functional: mod.functional.join(' · '),
        technical: mod.technical.join(' · '),
    })),
);
</script>

<template>
    <div class="module-doc-teknis" style="font-size: var(--fw-font-size-md)">
        <Card class="doc-teknis-card">
            <template #title>
                <span class="inline-flex align-items-center gap-2">
                    <i class="pi pi-file" aria-hidden="true" />
                    Dokumentasi teknis
                </span>
            </template>
            <template #subtitle>
                Referensi modul boilerplate FW-Integra (Node + Vue) — fungsional &amp; teknis
            </template>
            <template #content>
                <Message severity="info" :closable="false" class="doc-teknis-intro mb-3">
                    Boilerplate ini berisi <strong>22 modul inti</strong> (framework, developer tools, sample).
                    Modul domain bisnis produk ditambahkan per proyek di
                    <code>modules/{module_id}/</code> dengan skrip SQL registrasi RBAC.
                </Message>

                <Tabs v-model:value="activeTab" class="doc-teknis-tabs flex flex-column min-h-0">
                    <TabList>
                        <Tab v-for="tab in DOC_TABS" :key="tab.value" :value="tab.value">
                            <span class="inline-flex align-items-center gap-2">
                                <i :class="tab.icon" aria-hidden="true" />
                                {{ tab.label }}
                            </span>
                        </Tab>
                    </TabList>

                    <TabPanels class="doc-teknis-tabpanels flex-1 min-h-0">
                        <!-- Ringkasan -->
                        <TabPanel value="ringkasan" class="doc-teknis-tabpanel">
                            <div class="flex flex-wrap gap-2 mb-4">
                                <div
                                    v-for="stat in OVERVIEW_STATS"
                                    :key="stat.label"
                                    class="doc-teknis-stat surface-card border-1 surface-border border-round px-3 py-2 text-center flex-1"
                                    style="min-width: 7rem"
                                >
                                    <div class="text-xl font-bold text-primary">{{ stat.value }}</div>
                                    <div class="text-xs text-color-secondary uppercase">{{ stat.label }}</div>
                                </div>
                            </div>

                            <div class="grid mb-4">
                                <div
                                    v-for="item in OVERVIEW_PRINCIPLES"
                                    :key="item.title"
                                    class="col-12 md:col-6 lg:col-3"
                                >
                                    <div
                                        class="surface-card border-1 surface-border border-round p-3 h-full doc-teknis-principle"
                                    >
                                        <i :class="item.icon" class="text-primary mb-2" aria-hidden="true" />
                                        <div class="font-semibold text-sm mb-1">{{ item.title }}</div>
                                        <p class="text-sm text-color-secondary m-0 line-height-3">{{ item.text }}</p>
                                    </div>
                                </div>
                            </div>

                            <Panel header="Stack teknologi" toggleable collapsed>
                                <AppTable
                                    :items="TECH_STACK"
                                    data-key="komponen"
                                    striped-rows
                                    show-gridlines
                                    class="p-datatable-sm"
                                >
                                    <template #empty>Tidak ada data</template>
                                    <Column field="komponen" header="Komponen" style="min-width: 8rem" />
                                    <Column field="teknologi" header="Teknologi" style="min-width: 14rem" />
                                    <Column field="lokasi" header="Lokasi">
                                        <template #body="{ data: row }">
                                            <code class="text-xs">{{ row.lokasi }}</code>
                                        </template>
                                    </Column>
                                </AppTable>
                            </Panel>

                            <Divider />

                            <Panel header="Memulai proyek dari boilerplate" toggleable>
                                <ol class="doc-teknis-list m-0 pl-3">
                                    <li v-for="(step, idx) in START_STEPS" :key="idx" class="mb-2 text-sm">
                                        {{ step }}
                                    </li>
                                </ol>
                                <p class="text-xs text-color-secondary mt-3 mb-0">
                                    Detail: README.md, AGENTS.md, docs/init-project-baru.md
                                </p>
                            </Panel>
                        </TabPanel>

                        <!-- Modul -->
                        <TabPanel value="modul" class="doc-teknis-tabpanel">
                            <AppTable
                                :items="moduleTableRows"
                                data-key="moduleId"
                                striped-rows
                                show-gridlines
                                scrollable
                                scroll-height="flex"
                                class="p-datatable-sm doc-teknis-module-table flex-1 min-h-0"
                            >
                                <template #empty>Tidak ada modul</template>
                                <Column header="No." style="width: 3.5rem">
                                    <template #body="{ index }">{{ index + 1 }}</template>
                                </Column>
                                <Column header="Kelompok" style="min-width: 9rem">
                                    <template #body="{ data: row }">
                                        <Tag :severity="row.clusterSeverity" :value="row.clusterLabel" class="text-xs" />
                                    </template>
                                </Column>
                                <Column field="moduleId" header="module_id" style="min-width: 11rem">
                                    <template #body="{ data: row }">
                                        <code class="text-xs">{{ row.moduleId }}</code>
                                    </template>
                                </Column>
                                <Column field="name" header="Nama" style="min-width: 12rem" />
                                <Column field="functional" header="Fungsional" style="min-width: 16rem">
                                    <template #body="{ data: row }">
                                        <span class="text-sm line-height-3">{{ row.functional }}</span>
                                    </template>
                                </Column>
                                <Column field="technical" header="Teknis" style="min-width: 16rem">
                                    <template #body="{ data: row }">
                                        <span class="text-sm text-color-secondary line-height-3">{{ row.technical }}</span>
                                    </template>
                                </Column>
                            </AppTable>

                            <Divider />

                            <div class="flex flex-column gap-3">
                                <Panel
                                    v-for="cluster in MODULE_CLUSTERS"
                                    :key="cluster.id"
                                    :header="cluster.label"
                                    toggleable
                                    collapsed
                                >
                                    <div
                                        v-for="mod in cluster.modules"
                                        :key="mod.id"
                                        class="doc-teknis-mod-block border-bottom-1 surface-border pb-3 mb-3"
                                    >
                                        <div class="flex flex-wrap align-items-center gap-2 mb-2">
                                            <code class="text-xs">{{ mod.id }}</code>
                                            <span class="font-semibold text-sm">{{ mod.name }}</span>
                                        </div>
                                        <div class="grid">
                                            <div class="col-12 md:col-6">
                                                <div class="text-xs font-semibold text-primary mb-1">Fungsional</div>
                                                <ul class="doc-teknis-list m-0 pl-3 text-sm">
                                                    <li v-for="(line, i) in mod.functional" :key="'f' + i">{{ line }}</li>
                                                </ul>
                                            </div>
                                            <div class="col-12 md:col-6">
                                                <div class="text-xs font-semibold text-primary mb-1">Teknis</div>
                                                <ul class="doc-teknis-list m-0 pl-3 text-sm text-color-secondary">
                                                    <li v-for="(line, i) in mod.technical" :key="'t' + i">{{ line }}</li>
                                                </ul>
                                            </div>
                                        </div>
                                    </div>
                                </Panel>
                            </div>
                        </TabPanel>

                        <!-- Arsitektur teknis -->
                        <TabPanel value="teknis" class="doc-teknis-tabpanel">
                            <Panel header="API dispatcher" toggleable class="mb-3">
                                <AppTable
                                    :items="API_CONTRACT"
                                    data-key="bagian"
                                    striped-rows
                                    show-gridlines
                                    class="p-datatable-sm"
                                >
                                    <template #empty>Tidak ada data</template>
                                    <Column field="bagian" header="Bagian" style="min-width: 7rem" />
                                    <Column field="contoh" header="Contoh">
                                        <template #body="{ data: row }">
                                            <code class="text-xs">{{ row.contoh }}</code>
                                        </template>
                                    </Column>
                                    <Column field="keterangan" header="Keterangan" style="min-width: 14rem" />
                                </AppTable>
                            </Panel>

                            <Panel header="RBAC &amp; autentikasi" toggleable class="mb-3">
                                <AppTable
                                    :items="RBAC_MODEL"
                                    data-key="item"
                                    striped-rows
                                    show-gridlines
                                    class="p-datatable-sm"
                                >
                                    <template #empty>Tidak ada data</template>
                                    <Column field="item" header="Komponen">
                                        <template #body="{ data: row }">
                                            <code class="text-xs">{{ row.item }}</code>
                                        </template>
                                    </Column>
                                    <Column field="peran" header="Peran" />
                                </AppTable>
                                <Message severity="warn" :closable="false" class="mt-3 text-sm">
                                    Modul baru: skrip SQL idempoten di
                                    <code>docs/database/script/</code> — wajib assign grup
                                    <strong>developer</strong> + grup bisnis. Minimal action
                                    <code>data_list</code>.
                                </Message>
                            </Panel>

                            <Panel header="Struktur folder modul" toggleable class="mb-3">
                                <AppTable
                                    :items="MODULE_FILES"
                                    data-key="file"
                                    striped-rows
                                    show-gridlines
                                    class="p-datatable-sm"
                                >
                                    <template #empty>Tidak ada data</template>
                                    <Column field="file" header="File">
                                        <template #body="{ data: row }">
                                            <code class="text-xs">{{ row.file }}</code>
                                        </template>
                                    </Column>
                                    <Column field="wajib" header="Wajib" style="width: 6rem" />
                                    <Column field="fungsi" header="Fungsi" />
                                </AppTable>
                                <Message severity="info" :closable="false" class="mt-3 text-sm">
                                    Modul Vue hanya memanggil
                                    <code>useApi().module()</code> ke
                                    <strong>module_id</strong> folder modul itu sendiri. Build handler:
                                    <code>npm run build --prefix backend</code>.
                                </Message>
                            </Panel>

                            <Panel header="Database PostgreSQL" toggleable>
                                <AppTable
                                    :items="DB_ARTEFACTS"
                                    data-key="artefak"
                                    striped-rows
                                    show-gridlines
                                    class="p-datatable-sm"
                                >
                                    <template #empty>Tidak ada data</template>
                                    <Column field="artefak" header="Artefak">
                                        <template #body="{ data: row }">
                                            <code class="text-xs">{{ row.artefak }}</code>
                                        </template>
                                    </Column>
                                    <Column field="isi" header="Isi" />
                                </AppTable>
                            </Panel>
                        </TabPanel>

                        <!-- Version history -->
                        <TabPanel value="versi" class="doc-teknis-tabpanel">
                            <Message severity="info" :closable="false" class="mb-3 text-sm">
                                Entri lengkap ada di
                                <code>docs/VERSION-HISTORY.md</code>
                                · detail implementasi checklist:
                                <code>docs/implementasi-checklist-fitur-v1.1.0.md</code>
                            </Message>
                            <div class="flex flex-column gap-3">
                                <Panel
                                    v-for="entry in VERSION_HISTORY"
                                    :key="entry.versi"
                                    :header="`v${entry.versi} — ${entry.tanggal}`"
                                    toggleable
                                >
                                    <p class="m-0 mb-2 text-sm">{{ entry.ringkasan }}</p>
                                    <div class="flex flex-wrap gap-2 mb-2">
                                        <Tag
                                            v-for="pt in entry.checklist"
                                            :key="pt"
                                            :value="pt"
                                            severity="secondary"
                                            class="text-xs"
                                        />
                                    </div>
                                    <p v-if="entry.dokumen" class="m-0 text-xs text-color-secondary">
                                        Dokumen:
                                        <code>{{ entry.dokumen }}</code>
                                    </p>
                                </Panel>
                            </div>
                        </TabPanel>
                    </TabPanels>
                </Tabs>
            </template>
        </Card>
    </div>
</template>
