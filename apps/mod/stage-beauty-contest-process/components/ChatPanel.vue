<script setup>
/**
 * Chat ruang E-Beauty Contest bergaya WhatsApp: bubble, pesan saya di kanan, lawan bicara di kiri.
 * Penyedia bertanya; panitia menjawab (Balas) atau mengirim pesan bebas. Aktif hanya saat sesi berlangsung.
 */
import { computed, nextTick, ref, watch } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import ChatAvatar from './ChatAvatar.vue';

const props = defineProps({
  /** Pesan chat (`{ beauty_contest_pesan_id, jenis, teks, balas_ke, oleh, oleh_nama, created_at }`). */
  items: { type: Array, default: () => [] },
  /** Penyedia boleh bertanya (hak akses + chat aktif). */
  canTanya: { type: Boolean, default: false },
  /** Panitia boleh menjawab (hak akses + chat aktif). */
  canJawab: { type: Boolean, default: false },
  /** Panitia boleh kirim pesan bebas (hak akses + chat aktif). */
  canPesan: { type: Boolean, default: false },
  /** Keadaan chat dari server: aktif | belum | selesai | dibatalkan | tidak_tersedia. */
  state: { type: String, default: 'belum' },
  /** Waktu sesi dimulai/selesai aktual → chip penanda di alur chat. */
  sesiDimulai: { type: [String, Date], default: null },
  sesiSelesai: { type: [String, Date], default: null },
  /** Identitas pemirsa `{ user_id, vendor_id }` — menentukan bubble kanan/kiri. */
  saya: { type: Object, default: () => ({}) },
  /** Nama + logo penyedia pemilik sesi (avatar penanya). */
  vendorNama: { type: String, default: '' },
  vendorLogo: { type: String, default: '' },
  /** Peserta online di ruang (penghitung header). */
  online: { type: Array, default: () => [] },
  /** Sedang kirim. */
  busy: { type: Boolean, default: false },
});

const emit = defineEmits(['tanya', 'jawab', 'pesan']);

// Formatter tanggal-jam SSOT
const { formatDate } = useUtils();

/** Draft pesan di kotak input. */
const draft = ref('');
/** Id pertanyaan yang sedang dibalas panitia (null = bukan mode balas). */
const balasKe = ref(null);
/** Elemen daftar pesan (gulir otomatis ke bawah). */
const listEl = ref(null);

/** Waktu singkat bubble (tanggal + jam) atau kosong. */
function waktu(v) {
  return v ? formatDate(v, 'DM3Y_JAM') : '';
}

/** Pemirsa adalah penyedia: kotak input = ajukan pertanyaan. */
const sebagaiPenyedia = computed(() => String(props.saya?.vendor_id ?? '') !== '');

/** Id pertanyaan yang sudah dijawab. */
const sudahDijawab = computed(() => new Set(props.items.filter((p) => p.jenis === 'jawab' && p.balas_ke).map((p) => p.balas_ke)));

/** Daftar bubble kronologis (pertanyaan, jawaban, pesan panitia) + chip awal/akhir sesi. */
const pesan = computed(() => {
  const uid = String(props.saya?.user_id ?? '');
  const teksTanya = new Map(props.items.filter((p) => p.jenis === 'tanya').map((p) => [p.beauty_contest_pesan_id, p.teks]));
  const out = props.items.map((p) => {
    const id = p.beauty_contest_pesan_id;
    if (p.jenis === 'tanya') {
      return {
        key: `m-${id}`, id, jenis: 'tanya',
        mine: sebagaiPenyedia.value,
        nama: props.vendorNama || p.oleh_nama || 'Penyedia',
        logo: props.vendorLogo,
        teks: p.teks, waktu: p.created_at,
        belumDijawab: !sudahDijawab.value.has(id),
        kutip: '',
      };
    }
    return {
      key: `m-${id}`, id, jenis: p.jenis,
      mine: String(p.oleh ?? '') !== '' && String(p.oleh) === uid,
      nama: p.oleh_nama || 'Panitia',
      logo: '',
      teks: p.teks, waktu: p.created_at,
      belumDijawab: false,
      kutip: p.jenis === 'jawab' && p.balas_ke ? String(teksTanya.get(p.balas_ke) ?? '') : '',
    };
  });
  // Penanda awal/akhir sesi di alur waktu chat.
  if (props.sesiDimulai) out.push({ key: 's-mulai', jenis: 'chip', icon: 'pi pi-play-circle', teks: 'Sesi dimulai', waktu: props.sesiDimulai });
  if (props.sesiSelesai) out.push({ key: 's-selesai', jenis: 'chip', icon: 'pi pi-lock', teks: 'Sesi selesai', waktu: props.sesiSelesai });
  // Urut menurut waktu kirim (sort stabil).
  const t = (m) => (m.waktu ? new Date(m.waktu).getTime() : 0);
  return out.sort((a, b) => t(a) - t(b));
});

/** Pertanyaan yang sedang dibalas (kutipan di atas input). */
const kutipan = computed(() => (balasKe.value ? pesan.value.find((m) => m.jenis === 'tanya' && m.id === balasKe.value) ?? null : null));

/** Mode kotak input: jawab, pesan (panitia), tanya (penyedia), atau null. */
const mode = computed(() => {
  if (kutipan.value && props.canJawab) return 'jawab';
  if (props.canPesan) return 'pesan';
  if (props.canTanya && sebagaiPenyedia.value) return 'tanya';
  return null;
});

/** Teks petunjuk di kotak input menurut mode. */
const placeholder = computed(() => {
  if (mode.value === 'jawab') return 'Tulis jawaban…';
  if (mode.value === 'tanya') return 'Tulis pertanyaan…';
  return 'Tulis pesan…';
});

/** Pesan pengunci saat chat tidak aktif. */
const kunci = computed(() => {
  if (props.state === 'belum') return 'Sesi belum dimulai. Chat dapat dipakai setelah panitia memulai sesi.';
  if (props.state === 'selesai') return 'Sesi sudah selesai. Chat hanya dapat dibaca.';
  if (props.state === 'dibatalkan') return 'Sesi dibatalkan. Chat tidak dapat dipakai.';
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
    emit('jawab', { balas_ke: balasKe.value, pesan: t });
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

// Pesan baru → gulir ke bawah (seperti aplikasi chat).
watch(() => pesan.value.length, keBawah, { immediate: true, flush: 'post' });
// Chat tidak aktif lagi → lepas mode balas.
watch(() => props.state, (s) => { if (s !== 'aktif') balasKe.value = null; });
</script>

<template>
  <section class="sbp-panel sbp-panel--forum sbp-chat">
    <header class="sbp-chat-head">
      <h3><i class="pi pi-comments" aria-hidden="true"></i> Chat Sesi</h3>
      <span class="sbp-muted">
        <span class="sbp-dot sbp-dot--on" aria-hidden="true"></span>
        {{ online.length }} online
      </span>
    </header>

    <!-- Daftar bubble -->
    <div ref="listEl" class="sbp-chat-list" role="log" aria-live="polite">
      <p v-if="!pesan.length" class="sbp-chat-empty">
        <i class="pi pi-comment" aria-hidden="true"></i>
        Belum ada pesan di chat.
      </p>

      <template v-for="m in pesan" :key="m.key">
        <div v-if="m.jenis === 'chip'" class="sbp-chat-chip"><i :class="m.icon" aria-hidden="true"></i> {{ m.teks }} · {{ waktu(m.waktu) }}</div>
        <div v-else class="sbp-msg" :class="m.mine ? 'sbp-msg--mine' : 'sbp-msg--other'">
          <ChatAvatar :name="m.nama" :src="m.logo" :icon="m.jenis === 'tanya' ? '' : 'pi pi-user'" />
          <div class="sbp-bubble">
            <div class="sbp-bubble-who">
              <strong>{{ m.nama }}</strong>
              <span v-if="m.jenis !== 'tanya'" class="sbp-bubble-tag">Panitia</span>
            </div>
            <p v-if="m.kutip" class="sbp-bubble-quote">{{ m.kutip }}</p>
            <p class="sbp-bubble-text">{{ m.teks }}</p>
            <div class="sbp-bubble-foot">
              <button
                v-if="canJawab && m.jenis === 'tanya' && m.belumDijawab"
                type="button"
                class="sbp-bubble-reply"
                :class="{ 'is-on': balasKe === m.id }"
                @click="mulaiBalas(m)"
              >
                <i class="pi pi-reply" aria-hidden="true"></i> Balas
              </button>
              <span v-else-if="m.jenis === 'tanya' && m.belumDijawab" class="sbp-bubble-wait">Menunggu jawaban</span>
              <time class="sbp-bubble-time">{{ waktu(m.waktu) }}</time>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- Kotak input (atau kunci saat chat tidak aktif) -->
    <footer class="sbp-chat-foot">
      <div v-if="kunci" class="sbp-chat-lock"><i class="pi pi-lock" aria-hidden="true"></i> {{ kunci }}</div>
      <template v-else>
        <div v-if="kutipan" class="sbp-chat-quote">
          <div>
            <strong>Membalas {{ kutipan.nama }}</strong>
            <span>{{ kutipan.teks }}</span>
          </div>
          <Button icon="pi pi-times" text rounded size="small" severity="secondary" aria-label="Batal membalas" @click="batalBalas" />
        </div>
        <div class="sbp-chat-input">
          <Textarea
            v-model="draft"
            rows="1"
            auto-resize
            maxlength="2000"
            class="sbp-chat-textarea"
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
