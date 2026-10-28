<script setup>
/**
 * Riwayat aktivitas ala timeline, dikelompokkan per orang.
 */
import { computed } from 'vue';
import { useUtils } from '@/composables/useUtils';
import { groupActivityFeed } from '../requestActivityFeed.ts';
import UserAvatar from './UserAvatar.vue';

const props = defineProps({
  /** Daftar aktivitas (judul, aksi, aktor, waktu). */
  items: { type: Array, default: () => [] },
});

/** Formatter tanggal singkat. */
const { formatDate } = useUtils();

/** Kelompok lama → baru per aktor berurutan. */
const groups = computed(() => groupActivityFeed(props.items));

/** Waktu aktivitas: hari, tanggal, jam seperti sebelumnya. */
function tglWaktu(v) {
  return formatDate(v, 'HARI_DM3Y_JAM');
}
</script>

<template>
  <div class="rv-act">
    <p v-if="!groups.length" class="rv-flow-empty">Belum ada aktivitas.</p>
    <ol v-else class="rv-act-groups">
      <li v-for="(g, gi) in groups" :key="`${g.aktor}-${gi}`" class="rv-act-group">
        <div class="rv-act-rail" aria-hidden="true">
          <UserAvatar :name="g.aktor" size="sm" />
          <span v-if="gi < groups.length - 1" class="rv-act-stem" />
        </div>
        <div class="rv-act-card">
          <h3 class="rv-act-aktor">{{ g.aktor }}</h3>
          <ul class="rv-act-lines">
            <li v-for="(line, li) in g.lines" :key="`${gi}-${li}`" class="rv-act-line">
              <span class="rv-act-bullet" aria-hidden="true" />
              <span class="rv-act-text">{{ line.text }}</span>
              <time v-if="line.dateLabel" class="rv-act-date">{{ tglWaktu(line.dateLabel) }}</time>
            </li>
          </ul>
        </div>
      </li>
    </ol>
  </div>
</template>
