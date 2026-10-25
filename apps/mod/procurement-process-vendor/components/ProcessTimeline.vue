<script setup>
/**
 * Tab tahapan pengadaan model timeline horizontal: pil tanggal mulai (warna menurut status) + garis penghubung + nama.
 */
import { nextTick, onMounted, ref, watch } from 'vue';

const props = defineProps({
  /** Tahap berurutan: { paket_tahap_id, tahap_nama, status, wajib, mulai, selesai }. */
  items: { type: Array, default: () => [] },
  /** paket_tahap_id yang sedang dibuka. */
  modelValue: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue']);

/** Elemen nav timeline (kontainer scroll horizontal). */
const navRef = ref(null);

/** Label status tahap untuk pengguna. */
const STATUS_LABEL = { pending: 'Menunggu', ongoing: 'Berjalan', closed: 'Selesai', skipped: 'Dilewati' };

/**
 * Tanggal singkat untuk pil, mis. "31 Okt"; "—" bila kosong.
 * @param {string|null|undefined} v Tanggal (ISO/timestamp) dari API.
 */
function tglSingkat(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }).replace('.', '');
}

/**
 * Tanggal yang ditampilkan di pil: utamakan aktual (dibuka), fallback jadwal mulai.
 * @param {{ status?: string, mulai?: unknown, dibuka_pada?: unknown, ditutup_pada?: unknown, selesai?: unknown }} t
 */
function tglPil(t) {
  if (t.status === 'closed' || t.status === 'skipped') {
    return tglSingkat(t.ditutup_pada || t.selesai || t.dibuka_pada || t.mulai);
  }
  if (t.status === 'ongoing') return tglSingkat(t.dibuka_pada || t.mulai);
  return tglSingkat(t.mulai);
}

/** Tooltip pil: bedakan jadwal vs aktual. */
function tipPil(t) {
  const parts = [];
  if (t.mulai || t.selesai) parts.push(`Jadwal ${tglSingkat(t.mulai)} – ${tglSingkat(t.selesai)}`);
  if (t.dibuka_pada) parts.push(`Aktual dibuka ${tglSingkat(t.dibuka_pada)}`);
  if (t.ditutup_pada) parts.push(`Aktual ditutup ${tglSingkat(t.ditutup_pada)}`);
  return parts.join(' · ') || undefined;
}

/** Tahap sebelum indeks ini sudah dilalui (selesai/dilewati) → garis penghubung berwarna. */
function lineDone(idx) {
  const prev = props.items[idx - 1];
  return !!prev && (prev.status === 'closed' || prev.status === 'skipped');
}

/**
 * Gulir horizontal agar tahap terpilih berada di tengah kontainer.
 * @param {boolean} smooth Animasi halus (false saat pemuatan awal).
 */
function centerActive(smooth = true) {
  const nav = navRef.value;
  const el = nav?.querySelector('[aria-selected="true"]');
  if (!nav || !el) return;
  const target = el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2;
  const max = nav.scrollWidth - nav.clientWidth;
  nav.scrollTo({ left: Math.max(0, Math.min(target, max)), behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
}

/** Pengguna meminta tanpa animasi. */
function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Tahap terpilih berubah (klik, panah, tombol sebelumnya/berikutnya) → pusatkan.
watch(() => props.modelValue, async () => {
  await nextTick();
  centerActive(true);
});

// Daftar tahap baru dimuat → pusatkan tanpa animasi.
watch(() => props.items.length, async () => {
  await nextTick();
  centerActive(false);
});

onMounted(() => nextTick(() => centerActive(false)));

/** Pilih tahap (tab). */
function pick(t) {
  emit('update:modelValue', t.paket_tahap_id);
}

/** Navigasi panah kiri/kanan antar tab (aksesibilitas). */
function onKey(ev, idx) {
  const dir = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
  if (!dir) return;
  const next = props.items[idx + dir];
  if (next) {
    ev.preventDefault();
    pick(next);
    // Fokus ikut berpindah ke tab berikutnya.
    const btn = ev.currentTarget.parentElement?.children?.[idx + dir];
    btn?.focus?.();
  }
}
</script>

<template>
  <nav ref="navRef" class="pp-timeline" role="tablist" aria-label="Tahapan pengadaan">
    <div v-if="!items.length" class="pp-timeline-empty">Paket ini belum memiliki jadwal tahapan.</div>
    <button
      v-for="(t, idx) in items"
      :key="t.paket_tahap_id"
      type="button"
      role="tab"
      class="pp-step"
      :class="[`pp-step--${t.status}`, { 'pp-step--on': modelValue === t.paket_tahap_id, 'pp-step--line-done': lineDone(idx) }]"
      :aria-selected="modelValue === t.paket_tahap_id"
      :tabindex="modelValue === t.paket_tahap_id ? 0 : -1"
      @click="pick(t)"
      @keydown="onKey($event, idx)"
    >
      <span class="pp-step-rail" aria-hidden="true">
        <span class="pp-step-line pp-step-line--before"></span>
        <span class="pp-step-dot" :title="tipPil(t)">{{ tglPil(t) }}</span>
        <span class="pp-step-line pp-step-line--after"></span>
      </span>
      <span class="pp-step-name" :title="t.tahap_nama">{{ t.tahap_nama }}</span>
      <span v-if="t.status !== 'pending'" class="pp-step-status">{{ STATUS_LABEL[t.status] || t.status }}</span>
    </button>
  </nav>
</template>
