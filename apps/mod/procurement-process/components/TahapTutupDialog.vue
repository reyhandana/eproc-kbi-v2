<script setup>
/**
 * Dialog penyelesaian tahap generik: checklist (wajib / disarankan) + catatan + Selesaikan Tahap.
 * Item `required !== false` yang belum terpenuhi memblokir tombol; item `required: false` hanya saran.
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Judul dialog (nama tahap / varian metode). */
  title: { type: String, default: 'Tutup tahap' },
  /** Ikon header dialog. */
  icon: { type: String, default: 'pi pi-check-circle' },
  /** Item checklist: { id, label, hint?, done, required? }. */
  checklist: { type: Array, default: () => [] },
  /** Info singkat di samping lencana status (mis. metode). */
  info: { type: String, default: '' },
  /** Catatan kecil di footer (mis. kebutuhan berita acara). */
  footerNote: { type: String, default: '' },
  /** Indeks tahap 1-based. */
  tahapNomor: { type: Number, default: 1 },
  /** Total tahap paket. */
  tahapTotal: { type: Number, default: 1 },
  /** Nama tahap berikutnya yang akan dibuka. */
  bukaBerikutnya: { type: String, default: '' },
  /** Sedang mengirim. */
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['update:visible', 'confirm']);

/** Catatan penutupan (opsional). */
const catatan = ref('');

/** Item wajib yang belum terpenuhi (memblokir). */
const blocking = computed(() => props.checklist.filter((c) => c.required !== false && !c.done));
/** Semua item wajib terpenuhi. */
const canSubmit = computed(() => blocking.value.length === 0);
/** Ada saran yang belum terpenuhi (hanya peringatan lunak). */
const softPending = computed(() => props.checklist.some((c) => c.required === false && !c.done));

/** Label eyebrow tahap. */
const tahapLabel = computed(() => {
  const n = Math.max(1, Number(props.tahapNomor) || 1);
  const t = Math.max(n, Number(props.tahapTotal) || 1);
  return `Tahap ${n} dari ${t}`;
});

watch(
  () => props.visible,
  (open) => {
    if (open) catatan.value = '';
  },
);

/** Tutup dialog. */
function close() {
  if (props.loading) return;
  emit('update:visible', false);
}

/** Selesaikan — kirim catatan + waktu aktual sekarang. */
function submit() {
  if (!canSubmit.value || props.loading) return;
  emit('confirm', {
    ditutup_pada: new Date().toISOString(),
    catatan: String(catatan.value || '').trim() || null,
  });
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    :title="title"
    :subtitle="tahapLabel"
    :icon="icon"
    variant="primary"
    size="md"
    width="min(32rem, 96vw)"
    dialog-class="pp-tutup-peng"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <div class="pp-tutup-peng-body">
      <div class="pp-tutup-peng-status-row">
        <span class="pp-tutup-peng-badge">Dalam Proses</span>
        <span v-if="info" class="pp-tutup-peng-hint">{{ info }}</span>
      </div>

      <section v-if="checklist.length" class="pp-tutup-peng-section" aria-label="Checklist tahap">
        <h3 class="pp-tutup-peng-h">Checklist tahap</h3>
        <ul class="pp-tutup-peng-check">
          <li v-for="it in checklist" :key="it.id" :class="{ 'pp-tutup-peng-check--done': it.done }">
            <span class="pp-tutup-peng-check-ico" aria-hidden="true">
              <i :class="it.done ? 'pi pi-check' : 'pi pi-circle'" />
            </span>
            <span>
              {{ it.label }}
              <em v-if="it.required === false" class="pp-tutup-peng-soft">disarankan</em>
              <small v-if="it.hint && !it.done" class="pp-tutup-peng-hint-line">{{ it.hint }}</small>
            </span>
          </li>
        </ul>
        <p v-if="!canSubmit" class="pp-tutup-peng-warn">
          Lengkapi item wajib sebelum menyelesaikan tahap.
        </p>
        <p v-else-if="softPending" class="pp-tutup-peng-soft-note">
          Ada item yang disarankan belum terpenuhi. Tahap tetap dapat diselesaikan.
        </p>
      </section>

      <section class="pp-tutup-peng-section" aria-label="Catatan penutupan tahap">
        <h3 class="pp-tutup-peng-h">Catatan penutupan tahap</h3>
        <Textarea
          v-model="catatan"
          rows="3"
          class="w-full"
          maxlength="2000"
          placeholder="Catatan tambahan (opsional)"
          :disabled="loading"
          aria-label="Catatan penutupan tahap"
        />
      </section>

      <p v-if="bukaBerikutnya" class="pp-tutup-peng-next">
        Setelah selesai, tahap «{{ bukaBerikutnya }}» akan dibuka.
      </p>
    </div>

    <template #footer>
      <span v-if="footerNote" class="pp-tutup-peng-ba"><i class="pi pi-info-circle" aria-hidden="true" /> {{ footerNote }}</span>
      <div class="pp-tutup-peng-foot-actions">
        <Button label="Batal" severity="secondary" outlined size="small" :disabled="loading" @click="close" />
        <Button
          label="Selesaikan Tahap"
          icon="pi pi-check"
          size="small"
          class="pp-tutup-peng-submit"
          :loading="loading"
          :disabled="!canSubmit"
          @click="submit"
        />
      </div>
    </template>
  </AppModalDialog>
</template>

<style scoped>
.pp-tutup-peng-body { display: flex; flex-direction: column; gap: 1.1rem; }
.pp-tutup-peng-status-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; }
.pp-tutup-peng-badge {
  display: inline-flex; align-items: center; padding: 0.2rem 0.7rem; border-radius: 999px;
  border: 1px solid var(--p-orange-400, #fb923c); color: var(--p-orange-500, #f97316);
  font-size: 0.75rem; font-weight: 600;
}
.pp-tutup-peng-hint { font-size: 0.78rem; color: var(--p-text-muted-color, var(--fw-text-muted, #64748b)); }
.pp-tutup-peng-hint-line { display: block; font-size: 0.75rem; color: var(--p-text-muted-color, var(--fw-text-muted, #64748b)); }
.pp-tutup-peng-section { display: flex; flex-direction: column; gap: 0.55rem; }
.pp-tutup-peng-h { margin: 0; font-size: 0.95rem; font-weight: 700; }
.pp-tutup-peng-check { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.55rem; }
.pp-tutup-peng-check li {
  display: flex; align-items: flex-start; gap: 0.55rem; font-size: 0.88rem;
  color: var(--p-text-muted-color, var(--fw-text-muted, #64748b));
}
.pp-tutup-peng-check--done { color: var(--p-text-color, var(--fw-text, #0f172a)) !important; }
.pp-tutup-peng-check-ico {
  flex: 0 0 auto; display: inline-grid; place-items: center; width: 1.35rem; height: 1.35rem; margin-top: 0.05rem;
  border-radius: 50%; border: 1.5px solid var(--p-surface-border, #cbd5e1); font-size: 0.7rem;
}
.pp-tutup-peng-check--done .pp-tutup-peng-check-ico {
  border-color: var(--p-text-color, #0f172a); background: var(--p-text-color, #0f172a); color: var(--p-surface-0, #fff);
}
html.p-dark .pp-tutup-peng-check--done .pp-tutup-peng-check-ico,
html[data-theme='dark'] .pp-tutup-peng-check--done .pp-tutup-peng-check-ico {
  background: var(--p-surface-0, #f8fafc); border-color: var(--p-surface-0, #f8fafc); color: var(--p-surface-950, #0f172a);
}
.pp-tutup-peng-soft {
  margin-left: 0.35rem; padding: 0.05rem 0.4rem; border-radius: 999px; font-style: normal; font-size: 0.68rem;
  background: color-mix(in srgb, var(--p-text-muted-color, #64748b) 14%, transparent);
}
.pp-tutup-peng-warn { margin: 0; font-size: 0.8rem; color: var(--p-orange-600, #ea580c); }
.pp-tutup-peng-soft-note { margin: 0; font-size: 0.8rem; color: var(--p-text-muted-color, var(--fw-text-muted, #64748b)); }
.pp-tutup-peng-next { margin: 0; font-size: 0.8rem; color: var(--p-text-muted-color, var(--fw-text-muted, #64748b)); }
.pp-tutup-peng-ba {
  display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.35rem 0.75rem; border-radius: 999px;
  border: 1px solid var(--p-content-border-color, #e2e8f0); font-size: 0.75rem;
  color: var(--p-text-muted-color, #64748b); margin-right: auto;
}
.pp-tutup-peng-foot-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.pp-tutup-peng-submit { font-weight: 600; }
</style>

<!-- Footer layout dialog (teleport) -->
<style>
.pp-tutup-peng.fw-modal .fw-modal__footer,
.p-dialog.pp-tutup-peng .p-dialog-footer {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; justify-content: flex-end;
}
</style>
