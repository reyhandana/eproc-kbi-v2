<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import Menu from 'primevue/menu';
import JabatanAvatar from './JabatanAvatar.vue';

/** Unit terpilih, baris jabatan, dan hak aksi jabatan. */
const props = defineProps({
  selectedOrg: { type: Object, default: null },
  selectedOrgLabel: { type: String, default: 'Pilih unit' },
  jabatanRows: { type: Array, default: () => [] },
  emptyHint: { type: String, default: 'Pilih unit untuk melihat jabatan.' },
  /** jabatan_id dari pencarian global — di-scroll & di-highlight. */
  focusJabatanId: { type: [String, Number], default: null },
  canJabInsert: { type: Boolean, default: false },
  canJabUpdate: { type: Boolean, default: false },
  canJabDelete: { type: Boolean, default: false },
  canAssign: { type: Boolean, default: false },
});

/** Aksi jabatan dari parent. */
const emit = defineEmits([
  'create-jab',
  'edit-jab',
  'delete-jab',
  'assign',
  'end-assign',
]);

/** Ref menu kebab. */
const rowMenuRef = ref(null);
/** Baris jabatan untuk menu kebab. */
const menuRow = ref(null);

/** Ada aksi baris jabatan. */
const showJabActions = computed(
  () => props.canJabUpdate || props.canJabDelete || props.canAssign,
);

/** Jabatan kepala unit (status_kepala = 1). */
const kepalaRow = computed(() =>
  (props.jabatanRows || []).find((r) => Number(r.status_kepala) === 1) || null,
);

/**
 * Baris tampilan jabatan non-kepala: 1 pejabat = 1 baris.
 * Jabatan tanpa pejabat tetap 1 baris (lowong).
 */
const listRows = computed(() => {
  const out = [];
  for (const row of props.jabatanRows || []) {
    if (Number(row.status_kepala) === 1) continue;
    const pejabat = Array.isArray(row.pejabat) ? row.pejabat : [];
    if (!pejabat.length) {
      out.push({ key: `${row.jabatan_id}-vacant`, jabatan: row, pejabat: null });
      continue;
    }
    for (const p of pejabat) {
      out.push({
        key: `${row.jabatan_id}-${p.user_jabatan_id || p.user_id}`,
        jabatan: row,
        pejabat: p,
      });
    }
  }
  return out;
});

/** Item menu kebab. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (props.canJabUpdate) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => emit('edit-jab', r) });
  }
  if (props.canAssign) {
    items.push({ label: 'Tugaskan pejabat', icon: 'pi pi-user-plus', command: () => emit('assign', r) });
  }
  if (props.canJabDelete) {
    items.push({
      label: 'Hapus',
      icon: 'pi pi-trash',
      class: 'pl-menu-danger',
      command: () => emit('delete-jab', r),
    });
  }
  return items;
});

/** Buka menu kebab. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Nama pejabat pertama di baris kepala, atau fallback. */
function displayName(row, emptyLabel = 'Belum ditugaskan') {
  const list = Array.isArray(row?.pejabat) ? row.pejabat : [];
  if (list.length) return String(list[0].nama || list[0].user_id || emptyLabel);
  return emptyLabel;
}

/** Nama untuk inisial avatar (pejabat atau nama jabatan). */
function avatarName(row) {
  const list = Array.isArray(row?.pejabat) ? row.pejabat : [];
  if (list.length) return String(list[0].nama || list[0].user_id || '');
  return String(row?.jabatan_nama || row?.jabatan_kode || '?');
}

/** Nama pejabat pada baris list (satu orang). */
function listPejabatName(item) {
  if (item?.pejabat) return String(item.pejabat.nama || item.pejabat.user_id || '—');
  return 'Belum ditugaskan';
}

/** Avatar baris list. */
function listAvatarName(item) {
  if (item?.pejabat) return String(item.pejabat.nama || item.pejabat.user_id || '');
  return String(item?.jabatan?.jabatan_nama || item?.jabatan?.jabatan_kode || '?');
}

/** Apakah baris sedang difokus dari pencarian. */
function isFocusedJabatan(jabatanId) {
  if (props.focusJabatanId == null || jabatanId == null) return false;
  return String(props.focusJabatanId) === String(jabatanId);
}

/** Scroll ke jabatan hasil pencarian. */
async function scrollToFocusedJabatan() {
  const id = props.focusJabatanId;
  if (id == null) return;
  await nextTick();
  const el = document.querySelector(`[data-jabatan-id="${CSS.escape(String(id))}"]`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

watch(
  () => [props.focusJabatanId, props.jabatanRows],
  () => {
    void scrollToFocusedJabatan();
  },
);
</script>

<template>
  <section class="pl-table-card mo-jabatan-card" aria-label="Daftar jabatan unit">
    <div class="pl-pane-head">
      <div class="min-w-0">
        <h2 class="pl-pane-title" style="padding: 0">{{ selectedOrgLabel }}</h2>
        <p v-if="selectedOrg?.organisasi_kode" class="pl-pane-sub" style="padding: 0">
          {{ selectedOrg.organisasi_kode }}
        </p>
      </div>
      <div v-if="selectedOrg && canJabInsert" class="pl-actions">
        <button
          type="button"
          class="pl-icon-btn"
          aria-label="Tambah jabatan"
          title="Tambah jabatan"
          @click="emit('create-jab')"
        >
          <i class="pi pi-plus" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    <div class="mo-pane-body">
      <template v-if="!selectedOrg">
        <div class="pl-empty">
          <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
          <p>{{ emptyHint }}</p>
        </div>
      </template>

      <template v-else-if="!jabatanRows.length">
        <div class="pl-empty">
          <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
          <p>Belum ada jabatan pada unit ini.</p>
        </div>
      </template>

      <template v-else>
        <!-- Kepala unit -->
        <div
          v-if="kepalaRow"
          class="mo-kepala-card"
          :class="{ 'mo-jab-focus': isFocusedJabatan(kepalaRow.jabatan_id) }"
          :data-jabatan-id="kepalaRow.jabatan_id"
        >
          <div v-if="showJabActions" class="mo-kepala-card__actions">
            <button
              v-if="canJabUpdate"
              type="button"
              class="pl-icon-btn"
              aria-label="Ubah jabatan kepala"
              @click="emit('edit-jab', kepalaRow)"
            >
              <i class="pi pi-pencil" aria-hidden="true"></i>
            </button>
            <button
              type="button"
              class="pl-icon-btn"
              aria-label="Aksi lainnya"
              aria-haspopup="true"
              @click="openRowMenu($event, kepalaRow)"
            >
              <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
            </button>
          </div>
          <JabatanAvatar :name="avatarName(kepalaRow)" size="lg" />
          <p class="mo-kepala-card__nama">{{ displayName(kepalaRow) }}</p>
          <p class="mo-kepala-card__jabatan">{{ kepalaRow.jabatan_nama || 'Kepala unit' }}</p>
          <p class="mo-kepala-card__kode">{{ kepalaRow.jabatan_kode || '—' }}</p>
          <div v-if="(kepalaRow.pejabat || []).length" class="mo-kepala-card__pejabat-actions">
            <button
              v-for="p in kepalaRow.pejabat"
              :key="p.user_jabatan_id"
              type="button"
              class="pl-icon-btn pl-icon-btn--danger"
              :aria-label="'Akhiri ' + (p.nama || '')"
              title="Akhiri penugasan"
              @click="emit('end-assign', p)"
            >
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          </div>
        </div>
        <div v-else class="mo-kepala-empty">
          <span class="mo-avatar mo-avatar--lg mo-avatar--empty" aria-hidden="true">
            <i class="pi pi-user"></i>
          </span>
          <p>Belum ada jabatan kepala untuk unit ini.</p>
        </div>

        <!-- Jabatan selain kepala: 1 pejabat = 1 baris -->
        <div class="mo-bawahan">
          <ul v-if="listRows.length" class="mo-bawahan__list">
            <li
              v-for="item in listRows"
              :key="item.key"
              class="mo-bawahan__item"
              :class="{ 'mo-jab-focus': isFocusedJabatan(item.jabatan.jabatan_id) }"
              :data-jabatan-id="item.jabatan.jabatan_id"
            >
              <JabatanAvatar :name="listAvatarName(item)" size="md" />
              <div class="mo-bawahan__meta min-w-0">
                <div class="mo-bawahan__nama">{{ listPejabatName(item) }}</div>
                <div class="mo-bawahan__sub">
                  <span>{{ item.jabatan.jabatan_nama || '—' }}</span>
                  <span v-if="item.jabatan.jabatan_kode" class="mo-bawahan__kode">
                    · {{ item.jabatan.jabatan_kode }}
                  </span>
                </div>
              </div>
              <div class="mo-bawahan__actions pl-actions">
                <button
                  v-if="item.pejabat"
                  type="button"
                  class="pl-icon-btn pl-icon-btn--danger"
                  :aria-label="'Akhiri ' + listPejabatName(item)"
                  title="Akhiri penugasan"
                  @click="emit('end-assign', item.pejabat)"
                >
                  <i class="pi pi-times" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canJabUpdate"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Ubah jabatan"
                  @click="emit('edit-jab', item.jabatan)"
                >
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button
                  v-if="showJabActions"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Aksi lainnya"
                  aria-haspopup="true"
                  @click="openRowMenu($event, item.jabatan)"
                >
                  <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                </button>
              </div>
            </li>
          </ul>
          <p v-else class="mo-bawahan__empty">Belum ada jabatan lain pada unit ini.</p>
        </div>
      </template>
    </div>

    <Menu ref="rowMenuRef" :model="rowMenuItems" popup />
  </section>
</template>
