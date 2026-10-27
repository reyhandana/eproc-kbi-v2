<script setup>
/**
 * FullCalendar v5 baca-saja (tanpa pilih rentang / seret); plugin daygrid/timegrid/list.
 */
// VDOM harus di-load dulu (Vite memecah chunk; plugin butuh global FullCalendarVDom).
import '@fullcalendar/core/vdom';
import { Calendar } from '@fullcalendar/core';
import idLocale from '@fullcalendar/core/locales/id';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import '@fullcalendar/common/main.css';
import '@fullcalendar/daygrid/main.css';
import '@fullcalendar/timegrid/main.css';
import '@fullcalendar/list/main.css';

const props = defineProps({
  /** Event siap FullCalendar dari action data.list. */
  events: { type: Array, default: () => [] },
});
const emit = defineEmits(['dates-set', 'event-click']);

/** Elemen root kalender. */
const el = ref(null);
/** Instance Calendar (non-reaktif agar tidak di-proxy Vue). */
let cal = null;

/** Salin event ke objek polos agar FullCalendar tidak memegang proxy reaktif. */
function plainEvents(list) {
  return (list ?? []).map((e) => ({ ...e, editable: false, extendedProps: { ...(e.extendedProps ?? {}) } }));
}

onMounted(() => {
  cal = new Calendar(el.value, {
    plugins: [dayGridPlugin, timeGridPlugin, listPlugin],
    locale: idLocale,
    initialView: 'dayGridMonth',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
    },
    height: 'auto',
    dayMaxEvents: true,
    selectable: false,
    editable: false,
    events: plainEvents(props.events),
    datesSet(info) {
      emit('dates-set', { start: info.startStr, end: info.endStr });
    },
    eventClick(info) {
      emit('event-click', info.event);
    },
  });
  cal.render();
});

// Sinkronkan event saat data dimuat ulang (ganti sumber, bukan menumpuk addEventSource).
watch(
  () => props.events,
  (ev) => {
    if (!cal) return;
    cal.setOption('events', plainEvents(ev));
  },
  { deep: true },
);

onBeforeUnmount(() => {
  cal?.destroy();
  cal = null;
});
</script>

<template>
  <div ref="el" class="va-fc" />
</template>
