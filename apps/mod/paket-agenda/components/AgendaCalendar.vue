<script setup>
/**
 * FullCalendar v5 di-mount manual ke elemen; plugin daygrid/timegrid/list/interaction.
 */
// VDOM harus di-load dulu (Vite memecah chunk; plugin butuh global FullCalendarVDom).
import '@fullcalendar/core/vdom';
import { Calendar } from '@fullcalendar/core';
import idLocale from '@fullcalendar/core/locales/id';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import '@fullcalendar/common/main.css';
import '@fullcalendar/daygrid/main.css';
import '@fullcalendar/timegrid/main.css';
import '@fullcalendar/list/main.css';

const props = defineProps({
  /** Event siap FullCalendar dari action data.list. */
  events: { type: Array, default: () => [] },
  /** Boleh pilih rentang tanggal untuk membuat kegiatan baru (agenda_insert). */
  selectable: { type: Boolean, default: false },
  /** Boleh seret/ubah ukuran kegiatan manual (agenda_update). */
  editable: { type: Boolean, default: false },
});
const emit = defineEmits(['dates-set', 'event-click', 'date-select', 'event-drop', 'event-resize']);

/** Elemen root kalender. */
const el = ref(null);
/** Instance Calendar (non-reaktif agar tidak di-proxy Vue). */
let cal = null;

/** Salin event ke objek polos agar FullCalendar tidak memegang proxy reaktif. */
function plainEvents(list) {
  return (list ?? []).map((e) => ({ ...e, extendedProps: { ...(e.extendedProps ?? {}) } }));
}

onMounted(() => {
  cal = new Calendar(el.value, {
    plugins: [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin],
    locale: idLocale,
    initialView: 'dayGridMonth',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
    },
    height: 'auto',
    dayMaxEvents: true,
    selectable: props.selectable,
    // Editable global; kunci per event lewat properti `editable` dari server (tahap = false).
    editable: props.editable,
    events: plainEvents(props.events),
    datesSet(info) {
      emit('dates-set', { start: info.startStr, end: info.endStr });
    },
    eventClick(info) {
      emit('event-click', info.event);
    },
    select(info) {
      emit('date-select', { start: info.startStr, end: info.endStr, allDay: info.allDay });
      cal?.unselect();
    },
    eventDrop(info) {
      emit('event-drop', info.event, info.revert);
    },
    eventResize(info) {
      emit('event-resize', info.event, info.revert);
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

// Sinkronkan hak pilih rentang / seret saat izin berubah.
watch(
  () => [props.selectable, props.editable],
  ([sel, edit]) => {
    if (!cal) return;
    cal.setOption('selectable', sel);
    cal.setOption('editable', edit);
  },
);

onBeforeUnmount(() => {
  cal?.destroy();
  cal = null;
});
</script>

<template>
  <div ref="el" class="pa-fc" />
</template>
