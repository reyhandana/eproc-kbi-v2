<script setup>
/**
 * Penjelajah berkas paket: folder Unit kerja dan Vendor, pratinjau di kanan.
 */
import { computed, ref, watch } from 'vue';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';

const props = defineProps({
  /** Akar pohon dari repo_list. */
  nodes: { type: Array, default: () => [] },
  /** Sedang memuat pohon. */
  loading: { type: Boolean, default: false },
  /** Pesan gagal muat. */
  error: { type: String, default: '' },
});

/** Folder yang sedang dibuka, dari akar ke dalam. */
const jejak = ref([]);
/** Kata kunci di folder yang sedang dibuka. */
const kata = ref('');
/** Berkas yang ditampilkan di pratinjau. */
const terpilih = ref(null);

/** Folder aktif; kosong berarti daftar akar. */
const folderAktif = computed(() => jejak.value[jejak.value.length - 1] ?? null);

/** Isi folder aktif, berkas disaring kata kunci. */
const isi = computed(() => {
  const anak = folderAktif.value ? folderAktif.value.anak || [] : props.nodes;
  const q = kata.value.trim().toLowerCase();
  return anak.filter((node) => {
    if (node.jenis === 'folder') return true;
    if (!q) return true;
    return String(node.nama || '').toLowerCase().includes(q);
  });
});

/** Kembali ke akar dan kosongkan pilihan. */
function resetJejak() {
  jejak.value = [];
  kata.value = '';
  terpilih.value = null;
}

/** Buka folder dan pilih berkas pertama di dalamnya. */
function bukaFolder(node) {
  jejak.value = [...jejak.value, node];
  kata.value = '';
  terpilih.value = (node.anak || []).find((anak) => anak.jenis === 'berkas') ?? null;
}

/** Lompat ke remah roti. Indeks -1 adalah akar. */
function keJejak(index) {
  jejak.value = index < 0 ? [] : jejak.value.slice(0, index + 1);
  kata.value = '';
  const folder = jejak.value[jejak.value.length - 1];
  terpilih.value = folder ? (folder.anak || []).find((anak) => anak.jenis === 'berkas') ?? null : null;
}

/** Tampilkan berkas di panel kanan. */
function pilihBerkas(node) {
  terpilih.value = node;
}

/** Pohon baru mengembalikan penjelajah ke akar. */
watch(
  () => props.nodes,
  () => {
    resetJejak();
  },
);
</script>

<template>
  <div class="ppv-repo">
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <div v-else-if="loading" class="ppv-repo-state">
      <ProgressSpinner style="width: 2rem; height: 2rem" stroke-width="4" />
      <span>Memuat berkas…</span>
    </div>
    <div v-else-if="!nodes.length" class="ppv-repo-state">Belum ada berkas pada paket ini.</div>
    <div v-else class="ppv-repo-split">
      <section class="ppv-repo-nav" aria-label="Folder berkas">
        <nav class="ppv-repo-crumb" aria-label="Jalur folder">
          <button type="button" @click="keJejak(-1)">Repositori</button>
          <template v-for="(folder, index) in jejak" :key="folder.id">
            <span aria-hidden="true">/</span>
            <button type="button" @click="keJejak(index)">{{ folder.nama }}</button>
          </template>
        </nav>
        <input
          v-model="kata"
          type="search"
          class="ppv-repo-search"
          placeholder="Cari berkas di folder ini"
          aria-label="Cari berkas di folder ini"
        />
        <ul class="ppv-repo-list">
          <li v-for="node in isi" :key="node.id">
            <button
              v-if="node.jenis === 'folder'"
              type="button"
              class="ppv-repo-item"
              @click="bukaFolder(node)"
            >
              <i class="pi pi-folder" aria-hidden="true"></i>
              <span>{{ node.nama }}</span>
            </button>
            <button
              v-else
              type="button"
              class="ppv-repo-item"
              :class="{ 'is-on': terpilih?.id === node.id }"
              @click="pilihBerkas(node)"
            >
              <i class="pi pi-file" aria-hidden="true"></i>
              <span>{{ node.nama }}</span>
            </button>
          </li>
          <li v-if="!isi.length" class="ppv-repo-empty">Tidak ada berkas yang cocok.</li>
        </ul>
      </section>
      <aside class="ppv-repo-preview" aria-label="Pratinjau berkas">
        <header v-if="terpilih" class="ppv-repo-preview-head">
          <strong>{{ terpilih.nama }}</strong>
          <span v-if="terpilih.sumber">{{ terpilih.sumber }}</span>
        </header>
        <AppFilePreview :url="terpilih?.url || ''" :file-name="terpilih?.nama || ''" height="100%" />
      </aside>
    </div>
  </div>
</template>
