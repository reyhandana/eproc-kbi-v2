<script setup>
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useModulesStore } from '@/stores/modules';

defineProps({
    payload: { type: Object, default: null },
});

const { can } = useRbac('dev-sample-main');
const toast = useToast();
const modulesStore = useModulesStore();
const severities = [
    { label: 'primary', value: null },
    { label: 'secondary', value: 'secondary' },
    { label: 'success', value: 'success' },
    { label: 'info', value: 'info' },
    { label: 'warn', value: 'warn' },
    { label: 'help', value: 'help' },
    { label: 'danger', value: 'danger' },
    { label: 'contrast', value: 'contrast' },
];

function demo(label) {
    toast.info(label);
}
</script>

<template>
    <div class="module-dev-sample-main">
        <Card>
            <template #title>
                <span class="flex align-items-center gap-2">
                    <i class="pi pi-th-large" aria-hidden="true"></i>
                    Katalog tombol PrimeVue
                </span>
            </template>
            <template #subtitle>
                <span class="text-color-secondary text-sm">Varian (<code>severity</code>, <code>variant</code>) dan ukuran (<code>size</code>)</span>
            </template>
            <template #content>
                <Message v-if="!can('data_list')" severity="warn" :closable="false" class="mb-3">
                    Anda tidak punya izin membuka modul ini.
                </Message>

                <div v-else class="flex flex-column gap-3">
                    <Panel header="Ukuran">
                        <div class="flex flex-wrap align-items-center gap-2">
                            <Button
                                label="Modal Form (size=form)"
                                severity="info"
                                size="small"
                                @click="modulesStore.openModule('dev-sample-customer', true, { cid: 6 }, false, { size: 'form', maximizable: true })"
                            />
                            <Button
                                label="Modal sm"
                                severity="secondary"
                                size="small"
                                outlined
                                @click="modulesStore.openModule('dev-sample-customer', true, { cid: 6 }, false, { size: 'sm' })"
                            />
                            <Button
                                label="Modal width custom"
                                severity="secondary"
                                size="small"
                                outlined
                                @click="modulesStore.openModule('dev-sample-customer', true, { cid: 6 }, false, { width: 'min(720px, 94vw)' })"
                            />
                            <Button label="Open Data Sample" size="small" @click="modulesStore.openModule('dev-data-sample')" />
                            <Button label="Open Form Customer" @click="modulesStore.openModule('dev-sample-customer')" />
                            <Button label="Open Code Module" size="large" @click="modulesStore.openModule('code-module')" />
                        </div>
                        <p class="text-sm text-color-secondary mt-2 mb-0">
                            Modal modul: arg ke-5 <code>{ size, width, maximizable }</code> atau <code>meta.modalSize</code> / <code>meta.modalWidth</code>.
                        </p>
                    </Panel>

                    <Panel header="Severity — filled (default)">
                        <div class="flex flex-wrap gap-2">
                            <Button
                                v-for="s in severities"
                                :key="'f-' + String(s.value ?? 'primary')"
                                :label="s.label"
                                :severity="s.value"
                                size="small"
                                @click="demo(`filled / ${s.label}`)"
                            />
                        </div>
                    </Panel>

                    <Panel header="Variant — outlined">
                        <div class="flex flex-wrap gap-2">
                            <Button
                                v-for="s in severities"
                                :key="'o-' + String(s.value ?? 'primary')"
                                :label="s.label"
                                :severity="s.value"
                                variant="outlined"
                                size="small"
                                @click="demo(`outlined / ${s.label}`)"
                            />
                        </div>
                    </Panel>

                    <Panel header="Variant — text">
                        <div class="flex flex-wrap gap-2">
                            <Button
                                v-for="s in severities"
                                :key="'t-' + String(s.value ?? 'primary')"
                                :label="s.label"
                                :severity="s.value"
                                variant="text"
                                size="small"
                                @click="demo(`text / ${s.label}`)"
                            />
                        </div>
                    </Panel>

                    <Panel header="Dengan ikon">
                        <div class="flex flex-wrap align-items-center gap-2">
                            <Button label="Simpan" icon="pi pi-check" size="small" @click="demo('icon + label')" />
                            <Button label="Unggah" icon="pi pi-upload" severity="secondary" variant="outlined" size="small" @click="demo('outlined + icon')" />
                            <Button icon="pi pi-refresh" severity="secondary" variant="text" rounded size="small" aria-label="Muat ulang" @click="demo('icon-only')" />
                            <Button icon="pi pi-trash" severity="danger" variant="text" rounded size="small" aria-label="Hapus" @click="demo('danger icon')" />
                        </div>
                    </Panel>

                    <Panel header="Rounded & link-style">
                        <div class="flex flex-wrap gap-2">
                            <Button label="Rounded" rounded size="small" @click="demo('rounded')" />
                            <Button label="Outlined rounded" rounded variant="outlined" severity="secondary" size="small" @click="demo('rounded outlined')" />
                            <Button as="a" href="#" label="Sebagai tautan" link size="small" @click.prevent="demo('as link')" />
                        </div>
                    </Panel>

                    <Panel header="Status">
                        <div class="flex flex-wrap gap-2">
                            <Button label="Loading" size="small" loading @click="demo('loading')" />
                            <Button label="Disabled" size="small" disabled @click="demo('disabled')" />
                        </div>
                    </Panel>
                </div>
            </template>
        </Card>
    </div>
</template>

<style scoped>
.module-dev-sample-main {
    font-size: var(--fw-font-size-md);
    padding: 0.5rem;
    min-height: 0;
}

.module-dev-sample-main code {
    font-size: 0.85em;
    color: var(--p-primary-color);
}
</style>
