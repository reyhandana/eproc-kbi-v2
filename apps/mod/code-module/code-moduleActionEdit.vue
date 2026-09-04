<script setup>
import { ref, watch, computed } from 'vue';
import { useApi } from '@/composables/useApi';

const props = defineProps({
    action: {
        type: Object,
        default: null,
    },
    moduleId: {
        type: String,
        default: '',
    },
    visible: {
        type: Boolean,
        default: false,
    },
});

const emit = defineEmits(['saved', 'cancelled']);

const { module: apiModule } = useApi();

const form = ref({
    module_id: '',
    action_id: '',
    option: '',
    action: '',
    description: '',
    log: 0,
});

const loading = ref(false);
const error = ref('');

const title = computed(() => (props.action?.action_id ? 'Edit Action' : 'Tambah Action'));
const isEdit = computed(() => !!props.action?.action_id);

async function save() {
    if (!form.value.module_id) {
        error.value = 'Pilih modul terlebih dahulu';
        return;
    }
    if (!form.value.option || !form.value.action) {
        error.value = 'Option dan Action wajib diisi';
        return;
    }

    loading.value = true;
    error.value = '';

    try {
        await apiModule('code-module', 'action', 'update', {
            module_id: form.value.module_id,
            action_id: form.value.action_id || undefined,
            option: form.value.option,
            action: form.value.action,
            description: form.value.description || null,
            log: form.value.log ? 1 : 0,
        });
        emit('saved');
    } catch (e) {
        error.value = e.message ?? 'Gagal menyimpan action';
    } finally {
        loading.value = false;
    }
}

watch(
    () => [props.action, props.moduleId],
    ([a, mid]) => {
        if (!a) {
            form.value = {
                module_id: mid || '',
                action_id: '',
                option: '',
                action: '',
                description: '',
                log: 0,
            };
            return;
        }
        form.value = {
            module_id: a.module_id ?? mid ?? '',
            action_id: a.action_id ?? '',
            option: a.option ?? '',
            action: a.action ?? '',
            description: a.description ?? '',
            log: a.log ?? 0,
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
        :style="{ width: 'min(480px, 95vw)' }"
        :closable="true"
        class="code-module-action-edit-dialog"
        @update:visible="(v) => !v && emit('cancelled')"
    >
        <form class="edit-form" @submit.prevent="save">
            <div class="flex flex-column gap-3 p-3 code-module-action-form-body">
                <div class="p-field">
                    <FloatLabel variant="on">
                        <InputText
                            id="action-module-id"
                            v-model="form.module_id"
                            class="w-full"
                            placeholder=""
                            :readonly="!!moduleId"
                        />
                        <label for="action-module-id">Module ID</label>
                    </FloatLabel>
                </div>
                <div class="p-field" v-if="isEdit">
                    <FloatLabel variant="on">
                        <InputText id="action_id" v-model="form.action_id" class="w-full" placeholder="" readonly />
                        <label for="action_id">Action ID</label>
                    </FloatLabel>
                </div>
                <div class="p-field">
                    <FloatLabel variant="on">
                        <InputText id="option" v-model="form.option" class="w-full" placeholder="" required />
                        <label for="option">Option <span class="required-asterisk">*</span></label>
                    </FloatLabel>
                </div>
                <div class="p-field">
                    <FloatLabel variant="on">
                        <InputText id="action" v-model="form.action" class="w-full" placeholder="" required />
                        <label for="action">Action <span class="required-asterisk">*</span></label>
                    </FloatLabel>
                </div>
                <div class="p-field">
                    <FloatLabel variant="on">
                        <InputText id="description" v-model="form.description" class="w-full" placeholder="" />
                        <label for="description">Deskripsi</label>
                    </FloatLabel>
                </div>
                <div class="p-field">
                    <div class="flex align-items-center gap-2">
                        <ToggleSwitch
                            :model-value="!!form.log"
                            input-id="log"
                            @update:model-value="form.log = $event ? 1 : 0"
                        />
                        <label for="log" class="cursor-pointer font-medium">Log aktivitas</label>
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
.code-module-action-edit-dialog {
    font-size: var(--fw-font-size-base);
}

.code-module-action-form-body {
    background: var(--p-surface-50, var(--fw-bg2));
    border: 1px solid var(--p-surface-border, var(--fw-border));
    border-radius: var(--p-border-radius);
}

.required-asterisk {
    color: var(--p-danger-color);
}

:deep(.p-floatlabel) {
    width: 100%;
}
</style>
