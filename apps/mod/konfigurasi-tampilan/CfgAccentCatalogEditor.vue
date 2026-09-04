<script setup>
/**
 * Editor katalog aksen kustom — grid kartu (id, label, token, soft preview).
 */
import { computed, nextTick, ref } from 'vue';
import {
    TW_TOKEN_OPTIONS,
    normalizeAccentId,
} from '@/utils/fwAccentAppearance';
import CfgTwTokenField from './CfgTwTokenField.vue';

const props = defineProps({
    /** Daftar entri katalog. */
    modelValue: { type: Array, default: () => [] },
    /** Map id → { solid, soft } untuk swatch live. */
    swatchColors: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['update:modelValue']);

/** Ref input label per indeks (fokus dari tombol edit). */
const labelInputRefs = ref({});

/** Salinan reaktif aman. */
const entries = computed({
    get() {
        return Array.isArray(props.modelValue) ? props.modelValue : [];
    },
    set(v) {
        emit('update:modelValue', v);
    },
});

/** Patch satu field pada indeks. */
function patch(index, key, val) {
    const next = entries.value.map((row, i) => {
        if (i !== index) {
            return { ...row };
        }
        const updated = { ...row, [key]: val };
        if (key === 'id') {
            updated.id = normalizeAccentId(val);
        }
        return updated;
    });
    entries.value = next;
}

/** Tambah aksen kosong. */
function addEntry() {
    const base = `accent-${entries.value.length + 1}`;
    let id = normalizeAccentId(base);
    const used = new Set(entries.value.map((e) => e.id));
    let n = 1;
    while (used.has(id)) {
        id = normalizeAccentId(`${base}-${n}`);
        n += 1;
    }
    entries.value = [
        ...entries.value,
        { id, label: 'Aksen baru', token: 'violet-600', soft: '' },
    ];
}

/** Hapus baris. */
function removeEntry(index) {
    entries.value = entries.value.filter((_, i) => i !== index);
}

/** Fokus field label (aksi ikon edit). */
async function focusEdit(index) {
    await nextTick();
    const el = labelInputRefs.value[index];
    const input = el?.$el ?? el;
    if (input && typeof input.focus === 'function') {
        input.focus();
        return;
    }
    if (input instanceof HTMLElement) {
        input.querySelector?.('input')?.focus?.() ?? input.focus?.();
    }
}

/** Simpan ref InputText label. */
function setLabelRef(index, el) {
    if (el) {
        labelInputRefs.value[index] = el;
    } else {
        delete labelInputRefs.value[index];
    }
}

/** Field palsu untuk CfgTwTokenField (token). */
function tokenField(index) {
    return {
        meta_key: `accent-token-${index}`,
        label: 'Warna',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: 'violet-600',
    };
}

defineExpose({ addEntry });
</script>

<template>
    <div class="cfg-accent-catalog">
        <div
            v-if="!entries.length"
            class="cfg-tema-empty text-sm text-color-secondary"
        >
            Belum ada aksen tambahan. Klik Tambah aksen untuk membuat warna khusus status/badge.
        </div>

        <div v-else class="cfg-accent-grid">
            <article
                v-for="(row, index) in entries"
                :key="`acc-${index}-${row.id}`"
                class="cfg-accent-card"
            >
                <div class="cfg-accent-card__head">
                    <h3 class="cfg-accent-card__title truncate">
                        {{ row.label || row.id || `Aksen ${index + 1}` }}
                    </h3>
                    <div class="cfg-accent-card__actions shrink-0">
                        <Button
                            icon="pi pi-pencil"
                            text
                            rounded
                            size="small"
                            severity="secondary"
                            aria-label="Edit aksen"
                            @click="focusEdit(index)"
                        />
                        <Button
                            icon="pi pi-trash"
                            severity="danger"
                            text
                            rounded
                            size="small"
                            aria-label="Hapus aksen"
                            @click="removeEntry(index)"
                        />
                    </div>
                </div>

                <div class="cfg-accent-card__fields flex flex-column gap-2 min-w-0">
                    <div class="flex flex-column gap-1 min-w-0">
                        <label :for="`acc-id-${index}`" class="font-medium text-sm m-0">Id</label>
                        <InputText
                            :id="`acc-id-${index}`"
                            :model-value="row.id"
                            class="w-full font-mono text-sm"
                            size="small"
                            fluid
                            placeholder="violet"
                            @update:model-value="patch(index, 'id', $event)"
                        />
                    </div>
                    <div class="flex flex-column gap-1 min-w-0">
                        <label :for="`acc-label-${index}`" class="font-medium text-sm m-0"
                            >Label</label
                        >
                        <InputText
                            :id="`acc-label-${index}`"
                            :ref="(el) => setLabelRef(index, el)"
                            :model-value="row.label"
                            class="w-full"
                            size="small"
                            fluid
                            @update:model-value="patch(index, 'label', $event)"
                        />
                    </div>
                    <CfgTwTokenField
                        hide-hint
                        :field="tokenField(index)"
                        :model-value="row.token"
                        @update:model-value="patch(index, 'token', $event)"
                    />
                    <div class="flex flex-column gap-1 min-w-0">
                        <span class="font-medium text-sm m-0">Soft</span>
                        <div
                            v-if="swatchColors[row.id]?.soft"
                            class="cfg-soft-preview"
                            :style="{
                                background: swatchColors[row.id].soft,
                                color: swatchColors[row.id].solid,
                            }"
                            aria-hidden="true"
                        >
                            <span
                                class="cfg-soft-preview__dot"
                                :style="{ background: swatchColors[row.id].solid }"
                            />
                            <span class="cfg-soft-preview__text">{{
                                row.label || row.id
                            }}</span>
                        </div>
                    </div>
                </div>
            </article>
        </div>
    </div>
</template>
