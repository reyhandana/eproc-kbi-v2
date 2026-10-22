<script setup>
/**
 * Forum tanya-jawab E-Aanwijzing (live via poll di parent).
 */
import { ref } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** Butir forum. */
  items: { type: Array, default: () => [] },
  /** Boleh ajukan pertanyaan. */
  canTanya: { type: Boolean, default: false },
  /** Boleh jawab (panitia). */
  canJawab: { type: Boolean, default: false },
  /** Sedang kirim. */
  busy: { type: Boolean, default: false },
});

const emit = defineEmits(['tanya', 'jawab']);

/** Draft pertanyaan baru. */
const pertanyaan = ref('');
/** Draft jawaban per id. */
const jawabDraft = ref({});

/** Kirim pertanyaan. */
function submitTanya() {
  const t = String(pertanyaan.value || '').trim();
  if (!t) return;
  emit('tanya', t);
  pertanyaan.value = '';
}

/** Kirim jawaban satu butir. */
function submitJawab(row) {
  const id = row.aanwijzing_tanya_jawab_id;
  const j = String(jawabDraft.value[id] || '').trim();
  if (!j) return;
  emit('jawab', { aanwijzing_tanya_jawab_id: id, jawaban: j });
}
</script>

<template>
  <section class="sap-panel sap-panel--forum">
    <header class="sap-panel-head">
      <h3><i class="pi pi-comments" aria-hidden="true"></i> Forum</h3>
      <span class="sap-muted">{{ items.length }} butir</span>
    </header>

    <div v-if="canTanya" class="sap-tanya-box">
      <Textarea v-model="pertanyaan" rows="2" class="w-full" placeholder="Tulis pertanyaan…" :disabled="busy" />
      <Button label="Kirim" icon="pi pi-send" size="small" :loading="busy" :disabled="!pertanyaan.trim()" @click="submitTanya" />
    </div>

    <ul v-if="items.length" class="sap-forum-list">
      <li v-for="f in items" :key="f.aanwijzing_tanya_jawab_id">
        <div class="sap-forum-q">
          <strong>{{ f.vendor_nama || 'Peserta' }}</strong>
          <p>{{ f.aanwijzing_pertanyaan }}</p>
        </div>
        <div v-if="f.aanwijzing_jawaban" class="sap-forum-a">
          <span class="sap-pill">Jawaban</span>
          <p>{{ f.aanwijzing_jawaban }}</p>
        </div>
        <div v-else-if="canJawab" class="sap-forum-reply">
          <Textarea
            v-model="jawabDraft[f.aanwijzing_tanya_jawab_id]"
            rows="2"
            class="w-full"
            placeholder="Tulis jawaban…"
            :disabled="busy"
          />
          <Button label="Jawab" size="small" :loading="busy" @click="submitJawab(f)" />
        </div>
        <p v-else class="sap-muted">Menunggu jawaban panitia.</p>
      </li>
    </ul>
    <p v-else class="sap-empty">Belum ada pertanyaan di forum.</p>
  </section>
</template>
