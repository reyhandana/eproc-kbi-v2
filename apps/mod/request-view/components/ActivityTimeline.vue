<script setup>
/**
 * Timeline vertikal riwayat perjalanan PR → paket sampai tahap saat ini (lama → baru).
 */
import { computed } from 'vue';
import Tag from 'primevue/tag';
import { useUtils } from '@/composables/useUtils';
import UserAvatar from './UserAvatar.vue';

const props = defineProps({
  /** Daftar aktivitas (judul, ikon, nada, aktor, waktu, fase). */
  items: { type: Array, default: () => [] },
});

// Formatter tanggal
const { formatDate } = useUtils();

/** Daftar terurut lama → baru agar terbaca sebagai perjalanan. */
const rows = computed(() => {
  const ms = (x) => {
    const t = Date.parse(String(x?.waktu ?? ''));
    return Number.isFinite(t) ? t : 0;
  };
  return [...(Array.isArray(props.items) ? props.items : [])].sort((a, b) => ms(a) - ms(b));
});

/** Label badge fase. */
function faseLabel(fase) {
  if (fase === 'pr') return 'PR';
  if (fase === 'paket') return 'Paket';
  return '';
}

/** Severity PrimeVue Tag per fase. */
function faseSeverity(fase) {
  return fase === 'paket' ? 'info' : 'secondary';
}
</script>

<template>
  <div class="rv-act">
    <p v-if="!rows.length" class="rv-flow-empty">Belum ada aktivitas.</p>
    <ol v-else class="rv-act-list">
      <li
        v-for="(a, i) in rows"
        :key="`${a.waktu || i}-${a.judul || i}`"
        class="rv-act-item"
        :class="`rv-act-item--${a.nada || 'info'}`"
      >
        <div class="rv-act-rail" aria-hidden="true">
          <span class="rv-act-dot"><i :class="a.ikon || 'pi pi-circle'" /></span>
          <span v-if="i < rows.length - 1" class="rv-act-line" />
        </div>
        <div class="rv-act-card">
          <div class="rv-act-head">
            <strong class="rv-act-title">{{ a.judul || 'Aktivitas' }}</strong>
            <Tag v-if="faseLabel(a.fase)" :value="faseLabel(a.fase)" :severity="faseSeverity(a.fase)" rounded />
          </div>
          <div class="rv-act-who">
            <UserAvatar :name="a.aktor_nama || 'Sistem'" size="sm" />
            <div class="rv-act-who-text">
              <span>Oleh {{ a.aktor_nama || 'Sistem' }}</span>
              <time v-if="a.waktu" class="rv-act-meta">{{ formatDate(a.waktu, 'HARI_DM3Y_JAM') }}</time>
            </div>
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>
