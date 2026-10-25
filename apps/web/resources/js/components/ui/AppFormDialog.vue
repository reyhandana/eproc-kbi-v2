<script setup>
/**
 * Dialog input standar FW-Integra (form dua kolom): header putih + tile ikon + badge, isi form di kiri,
 * panel "Ringkasan Data" (kelengkapan, ringkasan isian, status validasi, info) di kanan, footer Batal · Draft · Simpan.
 * Global: terdaftar di app.js. Gaya di css/fw-form-dialog.css (dialog di-teleport keluar root modul).
 * Skill: .claude/skills/fw-form-dialog-standard/SKILL.md
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import Message from 'primevue/message';

const props = defineProps({
  /** Visibilitas dialog (v-model:visible). */
  visible: { type: Boolean, default: false },
  /** Judul header, mis. "Tambah Nomor Induk Berusaha (NIB)". */
  title: { type: String, default: '' },
  /** Subjudul di bawah judul. */
  subtitle: { type: String, default: '' },
  /** Kelas ikon tile header (PrimeIcons). */
  icon: { type: String, default: 'pi pi-file' },
  /** Pil kecil di samping judul, mis. "Data Baru" / "Ubah Data". */
  badge: { type: String, default: '' },
  /** Lebar dialog (CSS). */
  width: { type: String, default: 'min(66rem, 96vw)' },
  /** Sedang menyimpan (spinner pada tombol simpan, tombol lain nonaktif). */
  saving: { type: Boolean, default: false },
  /** Label tombol simpan utama. */
  saveLabel: { type: String, default: 'Simpan' },
  /** Tampilkan tombol Simpan Draft. */
  showDraft: { type: Boolean, default: false },
  /** Label tombol draft. */
  draftLabel: { type: String, default: 'Simpan Draft' },
  /** Nonaktifkan tombol simpan. */
  saveDisabled: { type: Boolean, default: false },
  /** Galat server/validasi yang tampil di atas form (bukan toast). */
  error: { type: String, default: '' },
  /** Judul + subjudul panel ringkasan kanan. */
  summaryTitle: { type: String, default: 'Ringkasan Data' },
  summarySubtitle: { type: String, default: 'Periksa kembali sebelum menyimpan.' },
  /** Baris ringkasan: [{ icon, label, value }]. */
  summaryRows: { type: Array, default: () => [] },
  /** Persen kelengkapan 0–100; null = sembunyikan bar. */
  percent: { type: Number, default: null },
  /** Status validasi: true = Valid, false = Belum lengkap, null = sembunyikan. */
  valid: { type: Boolean, default: null },
  /** Teks info (kotak biru) di bawah ringkasan; kosong = sembunyikan. */
  info: { type: String, default: '' },
  /** Kelas tambahan pada root dialog (mis. layout pratinjau lebar). */
  dialogClass: { type: String, default: '' },
});

const emit = defineEmits(['update:visible', 'save', 'draft', 'hide']);

/** Persen aman untuk lebar bar. */
const pct = computed(() => (props.percent == null ? null : Math.max(0, Math.min(100, Math.round(props.percent)))));

/** Tutup dialog (Batal / X / mask). */
function close() {
  emit('update:visible', false);
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    dismissable-mask
    :closable="true"
    :class="['afd', dialogClass].filter(Boolean)"
    :style="{ width }"
    :pt="{
      root: { class: ['afd', dialogClass].filter(Boolean).join(' ') },
      header: { class: 'afd__header' },
      content: { class: 'afd__content' },
      footer: { class: 'afd__footer' },
      closeButton: { class: 'afd__close' },
    }"
    @update:visible="(v) => emit('update:visible', v)"
    @hide="emit('hide')"
  >
    <template #header>
      <div class="afd__heading">
        <span class="afd__tile" aria-hidden="true"><i :class="icon"></i></span>
        <div class="min-w-0">
          <div class="afd__title-row">
            <span class="afd__title">{{ title }}</span>
            <span v-if="badge" class="afd__badge">{{ badge }}</span>
          </div>
          <div v-if="subtitle" class="afd__subtitle">{{ subtitle }}</div>
        </div>
      </div>
    </template>

    <div class="afd__body">
      <div class="afd__main">
        <Message v-if="error" severity="error" :closable="false" class="mb-2">{{ error }}</Message>
        <slot />
      </div>

      <aside class="afd__side" aria-label="Ringkasan data">
        <section class="afd-summary">
          <div class="afd-section-head">
            <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-clipboard"></i></span>
            <div>
              <h3 class="afd-section-title">{{ summaryTitle }}</h3>
              <p class="afd-section-hint">{{ summarySubtitle }}</p>
            </div>
          </div>

          <div v-if="pct !== null" class="afd-progress">
            <div class="afd-progress__head"><span>Kelengkapan</span><strong>{{ pct }}%</strong></div>
            <div class="afd-bar" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100"><span :style="{ width: `${pct}%` }"></span></div>
          </div>

          <dl class="afd-rows">
            <div v-for="r in summaryRows" :key="r.label" class="afd-row">
              <dt><i :class="r.icon || 'pi pi-circle'" aria-hidden="true"></i>{{ r.label }}</dt>
              <dd>{{ r.value || '—' }}</dd>
            </div>
            <div v-if="valid !== null" class="afd-row">
              <dt><i class="pi pi-shield" aria-hidden="true"></i>Status Validasi</dt>
              <dd>
                <span class="afd-chip" :class="valid ? 'afd-chip--ok' : 'afd-chip--warn'">
                  <i :class="valid ? 'pi pi-check-circle' : 'pi pi-exclamation-circle'" aria-hidden="true"></i>{{ valid ? 'Valid' : 'Belum lengkap' }}
                </span>
              </dd>
            </div>
          </dl>
          <slot name="summary-extra" />
          <p v-if="info" class="afd-info"><i class="pi pi-info-circle" aria-hidden="true"></i><span>{{ info }}</span></p>
        </section>
      </aside>
    </div>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined :disabled="saving" @click="close" />
      <span class="afd__spacer"></span>
      <Button v-if="showDraft" :label="draftLabel" icon="pi pi-file" outlined :disabled="saving || saveDisabled" @click="emit('draft')" />
      <Button :label="saveLabel" icon="pi pi-check" :loading="saving" :disabled="saveDisabled" @click="emit('save')" />
    </template>
  </Dialog>
</template>
