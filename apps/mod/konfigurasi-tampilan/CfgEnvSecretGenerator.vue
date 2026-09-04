<script setup>
// ── Generator rahasia konfigurasi (salin manual; tanpa nama variabel env) ──
import { ref, computed } from 'vue';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import {
    FW_ENV_SECRET_DEFS,
    generateEnvSecretForId,
    generateAllEnvSecrets,
    buildEnvSnippet,
} from '@/utils/fwEnvSecretGenerator';

const toast = useToast();
const { copyToClipboard } = useUtils();

/** Nilai yang digenerate per id internal. */
const values = ref({});
/** Tampilkan plain text (bukan mask). */
const reveal = ref(false);
/** Sedang generate / salin. */
const busy = ref(false);

/** Daftar definisi secret (label UI saja). */
const defs = FW_ENV_SECRET_DEFS;

/** Ada minimal satu nilai terisi. */
const hasAnyValue = computed(() =>
    defs.some((d) => String(values.value[d.id] ?? '').trim()),
);

/** Cuplikan siap salin (label + nilai, tanpa nama env). */
const snippet = computed(() => buildEnvSnippet(values.value));

/** Generate satu secret. */
function generateOne(id) {
    try {
        values.value = generateEnvSecretForId(id, values.value);
        const def = defs.find((d) => d.id === id);
        toast.success(`${def?.label || 'Secret'} digenerate`);
    } catch (e) {
        toast.error(e?.message || 'Gagal generate');
    }
}

/** Generate semua secret sekaligus. */
function generateAll() {
    busy.value = true;
    try {
        values.value = generateAllEnvSecrets();
        toast.success('Semua kunci digenerate');
    } catch (e) {
        toast.error(e?.message || 'Gagal generate');
    } finally {
        busy.value = false;
    }
}

/** Kosongkan semua nilai di panel. */
function clearAll() {
    values.value = {};
    toast.info('Nilai di panel dikosongkan');
}

/** Salin teks ke clipboard. */
async function copyText(text, okMsg) {
    const t = String(text ?? '').trim();
    if (!t) {
        toast.warning('Belum ada nilai untuk disalin');
        return;
    }
    const ok = await copyToClipboard(t);
    if (ok) {
        toast.success(okMsg || 'Disalin');
    } else {
        toast.error('Gagal menyalin ke clipboard');
    }
}

/** Salin hanya nilai. */
function copyValue(id) {
    const v = String(values.value[id] ?? '').trim();
    if (!v) {
        toast.warning('Generate dulu sebelum menyalin');
        return;
    }
    copyText(v, 'Nilai disalin');
}

/** Salin cuplikan multi-baris. */
function copySnippet() {
    copyText(snippet.value, 'Cuplikan disalin');
}
</script>

<template>
    <div class="cfg-env-secrets flex flex-column gap-3 w-full min-w-0">
        <div class="cfg-section-head">
            <div>
                <h2>Generate kunci rahasia</h2>
                <p class="m-0 mt-1 text-xs text-color-secondary">
                    Buat string acak untuk otentikasi dan enkripsi. Salin nilai ke file konfigurasi
                    secara manual — layar ini tidak menulis file environment.
                </p>
            </div>
            <div class="flex flex-wrap gap-2 shrink-0">
                <Button
                    label="Generate semua"
                    icon="pi pi-refresh"
                    size="small"
                    :loading="busy"
                    @click="generateAll"
                />
                <Button
                    label="Salin cuplikan"
                    icon="pi pi-copy"
                    severity="secondary"
                    variant="outlined"
                    size="small"
                    :disabled="!hasAnyValue"
                    @click="copySnippet"
                />
                <Button
                    label="Kosongkan"
                    icon="pi pi-trash"
                    severity="secondary"
                    variant="text"
                    size="small"
                    :disabled="!hasAnyValue"
                    @click="clearAll"
                />
            </div>
        </div>

        <Message severity="warn" variant="simple" size="small" class="w-full" icon="pi pi-exclamation-triangle">
            Jangan commit nilai rahasia ke git. Setelah mengubah kunci enkripsi, restart API dan
            rebuild frontend.
        </Message>

        <div class="flex align-items-center gap-2">
            <ToggleSwitch v-model="reveal" input-id="cfg-env-reveal" />
            <label for="cfg-env-reveal" class="text-sm cursor-pointer">Tampilkan nilai</label>
        </div>

        <div class="cfg-env-secrets__list flex flex-column gap-3">
            <div
                v-for="def in defs"
                :key="def.id"
                class="cfg-env-secret-card surface-card border-1 surface-border border-round p-3 flex flex-column gap-2"
            >
                <div class="flex flex-wrap align-items-start justify-content-between gap-2">
                    <div class="min-w-0 flex flex-column gap-1">
                        <span class="text-sm font-semibold">{{ def.label }}</span>
                        <p class="m-0 text-sm text-color-secondary">{{ def.description }}</p>
                        <p v-if="def.hint" class="m-0 text-xs text-color-secondary">{{ def.hint }}</p>
                    </div>
                    <div class="flex flex-wrap gap-1 shrink-0">
                        <Button
                            icon="pi pi-refresh"
                            label="Generate"
                            size="small"
                            severity="secondary"
                            @click="generateOne(def.id)"
                        />
                        <Button
                            icon="pi pi-copy"
                            size="small"
                            severity="secondary"
                            variant="outlined"
                            aria-label="Salin nilai"
                            :disabled="!String(values[def.id] || '').trim()"
                            @click="copyValue(def.id)"
                        />
                    </div>
                </div>
                <InputText
                    :id="`cfg-env-${def.id}`"
                    :model-value="values[def.id] || ''"
                    :type="reveal ? 'text' : 'password'"
                    size="small"
                    fluid
                    readonly
                    autocomplete="off"
                    placeholder="Belum digenerate"
                    :aria-label="def.label"
                />
            </div>
        </div>

        <div v-if="hasAnyValue" class="cfg-env-snippet flex flex-column gap-2">
            <label for="cfg-env-snippet" class="font-medium text-sm">Cuplikan siap salin</label>
            <Textarea
                id="cfg-env-snippet"
                :model-value="snippet"
                rows="6"
                readonly
                fluid
                class="font-mono text-xs"
                aria-label="Cuplikan kunci rahasia"
            />
        </div>
    </div>
</template>
