<script setup>
/**
 * Dialog pilih penyedia: daftar + detail info di panel ringkasan.
 * Mode single = satu; multi/tender = beberapa (checkbox).
 */
import { computed, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import MultiSelect from 'primevue/multiselect';
import RadioButton from 'primevue/radiobutton';
import SelectButton from 'primevue/selectbutton';

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** Opsi penyedia aktif (objek detail). */
  options: { type: Array, default: () => [] },
  /** Id yang sudah dipilih di luar dialog. */
  selectedIds: { type: Array, default: () => [] },
  /** single | multi | tender */
  mode: { type: String, default: 'multi' },
  /** Opsi KBLI untuk filter (tender). */
  kbliOptions: { type: Array, default: () => [] },
  /** KBLI paket (default filter). */
  paketKbli: { type: Array, default: () => [] },
  /** True bila boleh mengubah. */
  editable: { type: Boolean, default: true },
});

const emit = defineEmits(['update:visible', 'confirm', 'filter-change']);

/** Mode filter tender. */
const FILTER_OPTS = [
  { label: 'Semua aktif', value: 'semua' },
  { label: 'Sesuai KBLI', value: 'kbli' },
  { label: 'Syarat lain', value: 'syarat' },
];

/** Kata kunci cari di dialog. */
const keyword = ref('');
/** Filter mode tender. */
const filterMode = ref('semua');
/** Kode KBLI filter. */
const filterKbli = ref([]);
/** Id terpilih di dialog. */
const draftIds = ref([]);
/** Baris yang sedang ditinjau (klik). */
const previewId = ref(null);
/** Galat dialog. */
const error = ref('');

watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    keyword.value = '';
    filterMode.value = props.mode === 'tender' && (props.paketKbli?.length ?? 0) > 0 ? 'kbli' : 'semua';
    filterKbli.value = [...(props.paketKbli ?? [])];
    draftIds.value = [...(props.selectedIds ?? []).map(String)];
    previewId.value = draftIds.value[0] || null;
    error.value = '';
    emitFilter();
  },
);

/** Apakah mode satu penyedia. */
const isSingle = computed(() => props.mode === 'single');
/** Apakah tampilkan filter tender. */
const showTenderFilter = computed(() => props.mode === 'tender');

/** Baris terfilter lokal (keyword + optional kategori teks). */
const filteredRows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  let rows = props.options ?? [];
  if (filterMode.value === 'syarat' && kw) {
    // Syarat lain: cocokkan kata kunci ke nama/kategori/klasifikasi/alamat.
    rows = rows.filter((r) => rowMatches(r, kw));
  } else if (kw) {
    rows = rows.filter((r) => rowMatches(r, kw));
  }
  return rows;
});

/** Vendor yang sedang dipratinjau. */
const preview = computed(() => {
  const id = previewId.value;
  if (!id) return null;
  return (props.options ?? []).find((o) => String(o.value) === String(id)) ?? null;
});

/** Valid untuk konfirmasi. */
const valid = computed(() => {
  if (isSingle.value) return draftIds.value.length === 1;
  return draftIds.value.length >= 1;
});

/** Ringkasan AppFormDialog. */
const summaryRows = computed(() => {
  const p = preview.value;
  if (!p) {
    return [
      { icon: 'pi pi-building', label: 'Penyedia', value: 'Pilih baris untuk melihat detail' },
      { icon: 'pi pi-check-square', label: 'Dipilih', value: String(draftIds.value.length) },
    ];
  }
  return [
    { icon: 'pi pi-building', label: 'Nama', value: p.vendor_nama || '—' },
    { icon: 'pi pi-hashtag', label: 'Kode / NPWP', value: [p.vendor_kode, p.vendor_npwp].filter((x) => x && x !== '—').join(' · ') || '—' },
    { icon: 'pi pi-envelope', label: 'Email', value: p.vendor_email || '—' },
    { icon: 'pi pi-phone', label: 'Telepon', value: p.vendor_telp || '—' },
    { icon: 'pi pi-map-marker', label: 'Lokasi', value: p.vendor_lokasi || '—' },
    { icon: 'pi pi-tags', label: 'Kategori', value: p.vendor_kategori || '—' },
    { icon: 'pi pi-check-square', label: 'Dipilih', value: String(draftIds.value.length) },
  ];
});

/** Judul dialog. */
const title = computed(() => (isSingle.value ? 'Pilih Vendor' : 'Pilih Vendor'));
/** Subjudul. */
const subtitle = computed(() => {
  if (isSingle.value) return 'Pilih satu penyedia. Detail tampil di panel kanan.';
  if (showTenderFilter.value) return 'Filter calon penyedia lalu pilih satu atau lebih. Detail tampil di panel kanan.';
  return 'Centang satu atau lebih penyedia. Klik baris untuk melihat detail.';
});

/** Cocokkan baris dengan kata kunci. */
function rowMatches(r, kw) {
  const blob = [
    r.vendor_nama,
    r.vendor_kode,
    r.vendor_npwp,
    r.vendor_email,
    r.vendor_telp,
    r.vendor_kategori,
    r.vendor_jenis,
    r.vendor_klasifikasi,
    r.vendor_alamat,
    r.vendor_lokasi,
    r.label,
  ]
    .map((x) => String(x ?? '').toLowerCase())
    .join(' ');
  return blob.includes(kw);
}

/** Emit filter ke parent (untuk reload picklist KBLI). */
function emitFilter() {
  emit('filter-change', {
    filter_mode: filterMode.value,
    kbli: filterMode.value === 'kbli' ? [...filterKbli.value] : [],
    keyword: keyword.value.trim() || undefined,
  });
}

/** Pilih baris untuk pratinjau (+ radio single). */
function onRowClick(row) {
  const id = String(row.value);
  previewId.value = id;
  if (isSingle.value) {
    draftIds.value = [id];
  }
}

/** Toggle checkbox multi. */
function toggleId(id, checked) {
  const sid = String(id);
  const set = new Set(draftIds.value.map(String));
  if (checked) set.add(sid);
  else set.delete(sid);
  draftIds.value = [...set];
  previewId.value = sid;
}

/** Apakah id tercentang. */
function isChecked(id) {
  return draftIds.value.map(String).includes(String(id));
}

/** Pilih satu (mode penunjukan). */
function selectSingle(id) {
  const sid = String(id);
  draftIds.value = [sid];
  previewId.value = sid;
}

/** Konfirmasi pilihan. */
function onSave() {
  error.value = '';
  if (isSingle.value && draftIds.value.length !== 1) {
    error.value = 'Pilih tepat satu penyedia.';
    return;
  }
  if (!isSingle.value && draftIds.value.length < 1) {
    error.value = 'Pilih minimal satu penyedia.';
    return;
  }
  emit('confirm', [...draftIds.value.map(String)]);
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-building"
    :title="title"
    badge="Pilih Data"
    :subtitle="subtitle"
    save-label="Terapkan"
    :save-disabled="!valid || !editable"
    :error="error"
    :valid="valid"
    :summary-rows="summaryRows"
    summary-title="Informasi Vendor"
    summary-subtitle="Detail penyedia yang dipilih / ditinjau"
    width="min(72rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm"><i class="pi pi-search" aria-hidden="true" /></span>
        <div>
          <h3 class="afd-section-title">Cari &amp; pilih</h3>
          <p class="afd-section-hint">Klik baris untuk melihat informasi di panel kanan.</p>
        </div>
      </div>

      <div v-if="showTenderFilter" class="afd-grid" style="margin-bottom: 0.75rem">
        <div class="afd-field afd-span-2">
          <label>Filter calon penyedia</label>
          <SelectButton
            v-model="filterMode"
            :options="FILTER_OPTS"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            size="small"
            @update:model-value="emitFilter"
          />
        </div>
        <div v-if="filterMode === 'kbli'" class="afd-field afd-span-2">
          <label for="vpd-kbli">KBLI</label>
          <MultiSelect
            id="vpd-kbli"
            v-model="filterKbli"
            :options="kbliOptions"
            option-label="label"
            option-value="value"
            filter
            display="chip"
            placeholder="Pilih kode KBLI"
            size="small"
            class="w-full"
            @update:model-value="emitFilter"
          />
          <small class="afd-hint">Hanya menampilkan penyedia yang memiliki salah satu KBLI terpilih.</small>
        </div>
        <div v-else-if="filterMode === 'syarat'" class="afd-field afd-span-2">
          <Message severity="info" :closable="false">
            Ketik kata kunci syarat (nama, kategori, klasifikasi, lokasi) pada kotak pencarian di bawah.
          </Message>
        </div>
      </div>

      <div class="afd-field">
        <label for="vpd-kw">Cari</label>
        <InputText
          id="vpd-kw"
          v-model="keyword"
          size="small"
          class="w-full"
          placeholder="Nama, NPWP, email, lokasi…"
          @keydown.enter.prevent="emitFilter"
        />
      </div>

      <div class="bp-table-scroll" style="margin-top: 0.75rem; max-height: 22rem; overflow: auto">
        <DataTable
          :value="filteredRows"
          data-key="value"
          size="small"
          selection-mode="single"
          :meta-key-selection="false"
          @row-click="(e) => onRowClick(e.data)"
        >
          <template #empty>
            <div class="afd-hint">Tidak ada penyedia yang cocok. Ubah filter atau kata kunci.</div>
          </template>
          <Column v-if="isSingle" header="" style="width: 3rem">
            <template #body="{ data }">
              <RadioButton
                :model-value="draftIds[0]"
                :input-id="`vpd-r-${data.value}`"
                :value="String(data.value)"
                @update:model-value="selectSingle"
              />
            </template>
          </Column>
          <Column v-else header="" style="width: 3rem">
            <template #body="{ data }">
              <Checkbox
                :model-value="isChecked(data.value)"
                binary
                :input-id="`vpd-c-${data.value}`"
                @update:model-value="(v) => toggleId(data.value, v)"
              />
            </template>
          </Column>
          <Column header="Penyedia" style="min-width: 12rem">
            <template #body="{ data }">
              <strong>{{ data.vendor_nama || '—' }}</strong>
              <span class="afd-hint" style="display:block">{{ data.vendor_kode || data.vendor_npwp || '' }}</span>
            </template>
          </Column>
          <Column header="Lokasi" style="min-width: 8rem">
            <template #body="{ data }">{{ data.vendor_lokasi || '—' }}</template>
          </Column>
          <Column header="Kategori" style="min-width: 8rem">
            <template #body="{ data }">{{ data.vendor_kategori || '—' }}</template>
          </Column>
        </DataTable>
      </div>

      <div v-if="preview" class="afd-field afd-span-2" style="margin-top: 0.75rem">
        <label>Alamat</label>
        <Message severity="secondary" :closable="false">{{ preview.vendor_alamat || '—' }}</Message>
      </div>
    </section>
  </AppFormDialog>
</template>
