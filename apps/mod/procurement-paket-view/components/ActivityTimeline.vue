<script setup>
/**
 * Timeline vertikal riwayat aktivitas (perjalanan PR → paket).
 */
import { computed } from 'vue';
import Tag from 'primevue/tag';
import { useUtils } from '@/composables/useUtils';
import UserAvatar from './UserAvatar.vue';

const props = defineProps({
  /** Daftar aktivitas (judul, ikon, nada, aktor, waktu, fase). */
  items: { type: Array, default: () => [] },
  /**
   * Urutan tampilan:
   * - journey = lama → baru (narasi perjalanan)
   * - recent = baru → lama
   */
  order: { type: String, default: 'journey' },
});

const { formatDate } = useUtils();

/** Daftar terurut untuk timeline. */
const rows = computed(() => {
  const list = Array.isArray(props.items) ? [...props.items] : [];
  const ms = (x) => {
    const t = x instanceof Date ? x.getTime() : Date.parse(String(x?.waktu ?? ''));
    return Number.isFinite(t) ? t : 0;
  };
  list.sort((a, b) => (props.order === 'recent' ? ms(b) - ms(a) : ms(a) - ms(b)));
  return list;
});

/** Label fase badge. */
function faseLabel(fase) {
  if (fase === 'pr') return 'PR';
  if (fase === 'paket') return 'Paket';
  return '';
}

/** Severity PrimeVue Tag per fase. */
function faseSeverity(fase) {
  if (fase === 'pr') return 'secondary';
  if (fase === 'paket') return 'info';
  return 'secondary';
}
</script>

<template>
  <div class="ppv-act">
    <p v-if="!rows.length" class="ppv-act-empty">Belum ada aktivitas tercatat.</p>
    <ol v-else class="ppv-act-list">
      <li
        v-for="(a, i) in rows"
        :key="`${a.waktu || i}-${a.judul || i}`"
        class="ppv-act-item"
        :class="`ppv-act-item--${a.nada || 'info'}`"
      >
        <div class="ppv-act-rail" aria-hidden="true">
          <span class="ppv-act-dot">
            <i :class="a.ikon || 'pi pi-circle'" />
          </span>
          <span v-if="i < rows.length - 1" class="ppv-act-line" />
        </div>
        <div class="ppv-act-card">
          <div class="ppv-act-head">
            <strong class="ppv-act-title">{{ a.judul || 'Aktivitas' }}</strong>
            <Tag
              v-if="faseLabel(a.fase)"
              :value="faseLabel(a.fase)"
              :severity="faseSeverity(a.fase)"
              rounded
            />
          </div>
          <div class="ppv-act-who">
            <UserAvatar :name="a.aktor_nama || 'Sistem'" size="sm" />
            <div class="ppv-act-who-text">
              <span>Oleh {{ a.aktor_nama || 'Sistem' }}</span>
              <time v-if="a.waktu" class="ppv-act-meta">{{ formatDate(a.waktu, 'HARI_DM3Y_JAM') }}</time>
            </div>
          </div>
          <p v-if="a.sumber_label && a.fase === 'pr'" class="ppv-act-note">
            Sumber: {{ a.sumber_label }}
          </p>
          <p v-if="a.catatan" class="ppv-act-note">“{{ a.catatan }}”</p>
        </div>
      </li>
    </ol>
  </div>
</template>
