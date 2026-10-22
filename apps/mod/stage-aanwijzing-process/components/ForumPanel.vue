<script setup>
/**
 * Chat forum E-Aanwijzing bergaya WhatsApp: bubble, pesan saya di kanan, orang lain di kiri,
 * avatar (logo penyedia / inisial panitia). Aktif hanya saat sesi dibuka (live via poll di parent).
 */
import { computed, nextTick, ref, watch } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import ChatAvatar from './ChatAvatar.vue';

const props = defineProps({
  /** Butir forum (satu butir = pertanyaan penyedia + jawaban panitia opsional). */
  items: { type: Array, default: () => [] },
  /** Boleh ajukan pertanyaan (hak akses + sesi dibuka). */
  canTanya: { type: Boolean, default: false },
  /** Boleh jawab (panitia + sesi dibuka). */
  canJawab: { type: Boolean, default: false },
  /** Boleh kirim pesan bebas (panitia + sesi dibuka). */
  canPesan: { type: Boolean, default: false },
  /** Pesan bebas panitia (`{ aanwijzing_pesan_id, teks, oleh, oleh_nama, created_at }`). */
  pesanPanitia: { type: Array, default: () => [] },
  /** Status sesi: belum | dibuka | ditutup. */
  sesi: { type: String, default: 'belum' },
  /** Riwayat periode sesi (`{ sesi_ke, dibuka_pada, ditutup_pada }`) → chip penanda di alur chat. */
  sesiRiwayat: { type: Array, default: () => [] },
  /** Identitas pemirsa: `{ user_id, vendor_id }` — menentukan bubble kanan/kiri. */
  saya: { type: Object, default: () => ({}) },
  /** Peserta online di ruang (untuk penghitung di header). */
  online: { type: Array, default: () => [] },
  /** Sedang kirim. */
  busy: { type: Boolean, default: false },
});

const emit = defineEmits(['tanya', 'jawab', 'pesan']);

// Formatter tanggal-jam SSOT
const { formatDate } = useUtils();

/** Draft pesan di kotak input. */
const draft = ref('');
/** Butir yang sedang dibalas panitia (null = bukan mode balas). */
const balasKe = ref(null);
/** Elemen daftar pesan (untuk gulir otomatis ke bawah). */
const listEl = ref(null);

/** Waktu singkat bubble (tanggal + jam) atau kosong. */
function waktu(v) {
  return v ? formatDate(v, 'DM3Y_JAM') : '';
}

/** Id vendor pemirsa (null bila bukan penyedia). */
const sayaVendorId = computed(() => String(props.saya?.vendor_id ?? '') || null);

/** Pemirsa adalah penyedia: kotak input = ajukan pertanyaan. */
const sebagaiPenyedia = computed(() => sayaVendorId.value !== null);

/** Daftar bubble kronologis (pertanyaan, jawaban, pesan panitia), sisi kanan/kiri menurut pemirsa. */
const pesan = computed(() => {
  const out = [];
  for (const f of props.items) {
    const id = f.aanwijzing_tanya_jawab_id;
    out.push({
      key: `q-${id}`,
      id,
      jenis: 'tanya',
      mine: sayaVendorId.value !== null && String(f.vendor_id ?? '') === sayaVendorId.value,
      nama: f.vendor_nama || 'Peserta',
      logo: f.vendor_logo_url || '',
      teks: f.aanwijzing_pertanyaan,
      waktu: f.created_at,
      belumDijawab: !f.aanwijzing_jawaban,
    });
    if (f.aanwijzing_jawaban) {
      out.push({
        key: `a-${id}`,
        id,
        jenis: 'jawab',
        mine: String(f.aanwijzing_dijawab_oleh ?? '') !== '' && String(f.aanwijzing_dijawab_oleh) === String(props.saya?.user_id ?? ''),
        nama: f.dijawab_oleh_nama || 'Panitia',
        logo: '',
        teks: f.aanwijzing_jawaban,
        waktu: f.aanwijzing_dijawab_pada || f.created_at,
        belumDijawab: false,
      });
    }
  }
  for (const p of props.pesanPanitia) {
    out.push({
      key: `p-${p.aanwijzing_pesan_id}`,
      id: p.aanwijzing_pesan_id,
      jenis: 'pesan',
      mine: String(p.oleh ?? '') !== '' && String(p.oleh) === String(props.saya?.user_id ?? ''),
      nama: p.oleh_nama || 'Panitia',
      logo: '',
      teks: p.teks,
      waktu: p.created_at,
      belumDijawab: false,
    });
  }
  // Penanda buka/tutup tiap periode sesi di alur waktu chat.
  for (const r of props.sesiRiwayat) {
    if (r.dibuka_pada) out.push({ key: `s-${r.sesi_ke}-buka`, jenis: 'chip', icon: 'pi pi-play-circle', teks: `Sesi #${r.sesi_ke} dibuka`, waktu: r.dibuka_pada });
    if (r.ditutup_pada) out.push({ key: `s-${r.sesi_ke}-tutup`, jenis: 'chip', icon: 'pi pi-lock', teks: `Sesi #${r.sesi_ke} ditutup`, waktu: r.ditutup_pada });
  }
  // Urut menurut waktu kirim (sort stabil: pertanyaan tetap sebelum jawabannya).
  const t = (m) => (m.waktu ? new Date(m.waktu).getTime() : 0);
  return out.sort((a, b) => t(a) - t(b));
});

/** Pesan yang sedang dibalas (untuk kutipan di atas input). */
const kutipan = computed(() => (balasKe.value ? pesan.value.find((m) => m.jenis === 'tanya' && m.id === balasKe.value) ?? null : null));

/** Mode kotak input: jawab (membalas pertanyaan), pesan (panitia mengetik sendiri), tanya (penyedia), atau null. */
const mode = computed(() => {
  if (kutipan.value && props.canJawab) return 'jawab';
  if (props.canPesan) return 'pesan';
  if (props.canTanya && sebagaiPenyedia.value) return 'tanya';
  return null;
});

/** Teks petunjuk di kotak input menurut mode/sesi. */
const placeholder = computed(() => {
  if (mode.value === 'jawab') return 'Tulis jawaban…';
  if (mode.value === 'tanya') return 'Tulis pertanyaan…';
  return 'Tulis pesan…';
});

/** Pesan pengunci saat sesi tidak aktif. */
const kunci = computed(() => {
  if (props.sesi === 'belum') return 'Sesi belum dibuka. Chat dapat dipakai setelah panitia membuka sesi.';
  if (props.sesi === 'ditutup') return 'Sesi sedang ditutup. Chat aktif kembali saat panitia membuka sesi lagi.';
  return '';
});

/** Input aktif hanya bila ada mode kirim. */
const inputAktif = computed(() => mode.value !== null && !props.busy);

/** Mulai membalas satu pertanyaan (panitia). */
function mulaiBalas(m) {
  balasKe.value = m.id;
}

/** Batalkan mode balas. */
function batalBalas() {
  balasKe.value = null;
}

/** Kirim isi draft sesuai mode. */
function kirim() {
  const t = String(draft.value || '').trim();
  if (!t || !mode.value) return;
  if (mode.value === 'jawab') {
    emit('jawab', { aanwijzing_tanya_jawab_id: balasKe.value, jawaban: t });
    balasKe.value = null;
  } else if (mode.value === 'pesan') {
    emit('pesan', t);
  } else {
    emit('tanya', t);
  }
  draft.value = '';
}

/** Gulir daftar ke pesan terbaru. */
function keBawah() {
  nextTick(() => {
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight;
  });
}

// Pesan baru / berganti → gulir ke bawah (seperti aplikasi chat).
watch(() => pesan.value.length, keBawah, { immediate: true, flush: 'post' });
// Sesi ditutup/dibuka → bubble balasan yang belum relevan dilepas.
watch(() => props.sesi, (s) => { if (s !== 'dibuka') balasKe.value = null; });
</script>

<template>
  <section class="sap-panel sap-panel--forum sap-chat">
    <header class="sap-chat-head">
      <h3><i class="pi pi-comments" aria-hidden="true"></i> Forum</h3>
      <span class="sap-muted">
        <span class="sap-dot sap-dot--on" aria-hidden="true"></span>
        {{ online.length }} online · {{ items.length }} pertanyaan
      </span>
    </header>

    <!-- Daftar bubble -->
    <div ref="listEl" class="sap-chat-list" role="log" aria-live="polite">
      <p v-if="!pesan.length" class="sap-chat-empty">
        <i class="pi pi-comment" aria-hidden="true"></i>
        Belum ada pesan di forum.
      </p>

 <template v-for="m in pesan" :key="m.key">
      <div v-if="m.jenis === 'chip'" class="sap-chat-chip"><i :class="m.icon" aria-hidden="true"></i> {{ m.teks }} · {{ waktu(m.waktu) }}</div>
      <div v-else class="sap-msg" :class="m.mine ? 'sap-msg--mine' : 'sap-msg--other'">
        <ChatAvatar :name="m.nama" :src="m.logo" :icon="m.jenis === 'jawab' ? 'pi pi-user' : ''" />
        <div class="sap-bubble">
          <div class="sap-bubble-who">
            <strong>{{ m.nama }}</strong>
            <span v-if="m.jenis !== 'tanya'" class="sap-bubble-tag">Panitia</span>
          </div>
          <p class="sap-bubble-text">{{ m.teks }}</p>
          <div class="sap-bubble-foot">
            <button
              v-if="canJawab && m.jenis === 'tanya' && m.belumDijawab"
              type="button"
              class="sap-bubble-reply"
              :class="{ 'is-on': balasKe === m.id }"
              @click="mulaiBalas(m)"
            >
              <i class="pi pi-reply" aria-hidden="true"></i> Balas
            </button>
            <span v-else-if="m.jenis === 'tanya' && m.belumDijawab" class="sap-bubble-wait">Menunggu jawaban</span>
            <time class="sap-bubble-time">{{ waktu(m.waktu) }}</time>
          </div>
        </div>
      </div>
      </template>
    </div>

    <!-- Kotak input (atau kunci saat sesi tidak aktif) -->
    <footer class="sap-chat-foot">
      <div v-if="kunci" class="sap-chat-lock"><i class="pi pi-lock" aria-hidden="true"></i> {{ kunci }}</div>
      <template v-else>
        <div v-if="kutipan" class="sap-chat-quote">
          <div>
            <strong>Membalas {{ kutipan.nama }}</strong>
            <span>{{ kutipan.teks }}</span>
          </div>
          <Button icon="pi pi-times" text rounded size="small" severity="secondary" aria-label="Batal membalas" @click="batalBalas" />
        </div>
        <div class="sap-chat-input">
          <Textarea
            v-model="draft"
            rows="1"
            auto-resize
            class="sap-chat-textarea"
            :placeholder="placeholder"
            :disabled="!inputAktif"
            @keydown.enter.exact.prevent="kirim"
          />
          <Button
            icon="pi pi-send"
            rounded
            :loading="busy"
            :disabled="!inputAktif || !draft.trim()"
            aria-label="Kirim pesan"
            @click="kirim"
          />
        </div>
      </template>
    </footer>
  </section>
</template>
