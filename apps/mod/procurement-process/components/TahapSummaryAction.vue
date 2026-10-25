<script setup>
/**
 * Tombol Ringkasan + dialog baca untuk tahap yang sudah ditutup:
 * checklist, catatan penutupan, dan waktu aktual buka/tutup.
 */
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** Nama tahap di judul dialog. */
  title: { type: String, default: 'Ringkasan tahap' },
  /** Ikon header dialog. */
  icon: { type: String, default: 'pi pi-align-left' },
  /** Item checklist saat tahap ditutup. */
  checklist: { type: Array, default: () => [] },
  /** Info singkat di samping lencana Selesai. */
  info: { type: String, default: '' },
  /** Catatan penutupan (`paket_tahap_keterangan`). */
  catatan: { type: String, default: '' },
  /** Waktu aktual tahap dibuka. */
  dibukaPada: { type: [String, Date], default: null },
  /** Waktu aktual tahap ditutup. */
  ditutupPada: { type: [String, Date], default: null },
  /** Indeks tahap 1-based. */
  tahapNomor: { type: Number, default: 1 },
  /** Total tahap paket. */
  tahapTotal: { type: Number, default: 1 },
});

// Formatter tanggal tampilan.
const { formatDate } = useUtils();

/** Dialog ringkasan terbuka. */
const visible = ref(false);

/** Label eyebrow tahap. */
const tahapLabel = computed(() => {
  const n = Math.max(1, Number(props.tahapNomor) || 1);
  const t = Math.max(n, Number(props.tahapTotal) || 1);
  return `Tahap ${n} dari ${t}`;
});

/** Catatan penutupan yang sudah di-trim. */
const catatanTampil = computed(() => String(props.catatan || '').trim());

/** Tanggal singkat atau em dash. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y_JAM') : '—';
}

/** Buka dialog ringkasan. */
function open() {
  visible.value = true;
}
</script>

<template>
  <Button
    label="Ringkasan"
    icon="pi pi-align-left"
    size="small"
    outlined
    severity="secondary"
    aria-label="Lihat ringkasan tahap"
    @click="open"
  />

  <AppModalDialog
    v-model:visible="visible"
    :title="title"
    :subtitle="tahapLabel"
    :icon="icon"
    variant="success"
    size="md"
    width="min(32rem, 96vw)"
    dialog-class="pp-tahap-summary"
  >
    <div class="pp-tahap-summary-body">
      <div class="pp-tahap-summary-status-row">
        <span class="pp-tahap-summary-badge">Selesai</span>
        <span v-if="info" class="pp-tahap-summary-hint">{{ info }}</span>
      </div>

      <dl class="pp-tahap-summary-waktu">
        <div>
          <dt>Dibuka</dt>
          <dd>{{ tgl(dibukaPada) }}</dd>
        </div>
        <div>
          <dt>Ditutup</dt>
          <dd>{{ tgl(ditutupPada) }}</dd>
        </div>
      </dl>

      <section v-if="checklist.length" class="pp-tahap-summary-section" aria-label="Checklist tahap">
        <h3 class="pp-tahap-summary-h">Checklist tahap</h3>
        <ul class="pp-tahap-summary-check">
          <li v-for="it in checklist" :key="it.id" :class="{ 'pp-tahap-summary-check--done': it.done }">
            <span class="pp-tahap-summary-check-ico" aria-hidden="true">
              <i :class="it.done ? 'pi pi-check' : 'pi pi-circle'" />
            </span>
            <span>
              {{ it.label }}
              <em v-if="it.required === false" class="pp-tahap-summary-soft">disarankan</em>
              <small v-if="it.hint && !it.done" class="pp-tahap-summary-hint-line">{{ it.hint }}</small>
            </span>
          </li>
        </ul>
      </section>

      <section class="pp-tahap-summary-section" aria-label="Catatan penutupan tahap">
        <h3 class="pp-tahap-summary-h">Catatan penutupan</h3>
        <p v-if="catatanTampil" class="pp-tahap-summary-catatan">{{ catatanTampil }}</p>
        <p v-else class="pp-tahap-summary-hint">Tidak ada catatan penutupan.</p>
      </section>
    </div>

    <template #footer>
      <Button label="Tutup" severity="secondary" outlined size="small" @click="visible = false" />
    </template>
  </AppModalDialog>
</template>

<style scoped>
.pp-tahap-summary-body { display: flex; flex-direction: column; gap: 1.1rem; }
.pp-tahap-summary-status-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; }
.pp-tahap-summary-badge {
  display: inline-flex; align-items: center; padding: 0.2rem 0.7rem; border-radius: 999px;
  border: 1px solid var(--p-green-400, #4ade80); color: var(--p-green-600, #16a34a);
  font-size: 0.75rem; font-weight: 600;
}
.pp-tahap-summary-hint { font-size: 0.78rem; color: var(--p-text-muted-color, var(--fw-text-muted, #64748b)); }
.pp-tahap-summary-hint-line { display: block; font-size: 0.75rem; color: var(--p-text-muted-color, var(--fw-text-muted, #64748b)); }
.pp-tahap-summary-waktu {
  display: grid; grid-template-columns: 1fr 1fr; gap: 0.65rem 1rem; margin: 0;
}
.pp-tahap-summary-waktu dt {
  margin: 0; font-size: 0.7rem; font-weight: 700; color: var(--p-text-muted-color, var(--fw-text-muted, #64748b));
}
.pp-tahap-summary-waktu dd { margin: 0.15rem 0 0; font-size: 0.88rem; font-weight: 600; }
.pp-tahap-summary-section { display: flex; flex-direction: column; gap: 0.55rem; }
.pp-tahap-summary-h { margin: 0; font-size: 0.95rem; font-weight: 700; }
.pp-tahap-summary-check { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.55rem; }
.pp-tahap-summary-check li {
  display: flex; align-items: flex-start; gap: 0.55rem; font-size: 0.88rem;
  color: var(--p-text-muted-color, var(--fw-text-muted, #64748b));
}
.pp-tahap-summary-check--done { color: var(--p-text-color, var(--fw-text, #0f172a)) !important; }
.pp-tahap-summary-check-ico {
  flex: 0 0 auto; display: inline-grid; place-items: center; width: 1.35rem; height: 1.35rem; margin-top: 0.05rem;
  border-radius: 50%; border: 1.5px solid var(--p-surface-border, #cbd5e1); font-size: 0.7rem;
}
.pp-tahap-summary-check--done .pp-tahap-summary-check-ico {
  border-color: var(--p-text-color, #0f172a); background: var(--p-text-color, #0f172a); color: var(--p-surface-0, #fff);
}
html.p-dark .pp-tahap-summary-check--done .pp-tahap-summary-check-ico,
html[data-theme='dark'] .pp-tahap-summary-check--done .pp-tahap-summary-check-ico {
  background: var(--p-surface-0, #f8fafc); border-color: var(--p-surface-0, #f8fafc); color: var(--p-surface-950, #0f172a);
}
.pp-tahap-summary-soft {
  margin-left: 0.35rem; padding: 0.05rem 0.4rem; border-radius: 999px; font-style: normal; font-size: 0.68rem;
  background: color-mix(in srgb, var(--p-text-muted-color, #64748b) 14%, transparent);
}
.pp-tahap-summary-catatan {
  margin: 0; padding: 0.65rem 0.75rem; border-radius: 0.55rem; font-size: 0.88rem; line-height: 1.45; white-space: pre-wrap;
  background: color-mix(in srgb, var(--p-text-muted-color, #64748b) 8%, transparent);
  border: 1px solid var(--p-content-border-color, var(--fw-border, #e2e8f0));
}
</style>
