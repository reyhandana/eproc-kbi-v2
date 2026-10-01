<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';
import UserAvatar from './UserAvatar.vue';
import { canCancelStatus, canDeleteStatus, canEditStatus, canSubmitStatus, polaLabel } from './procReqStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb modul. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Hasil proc_req_get (header, items, tahap, persyaratan, dokumen, tim, vendors, approval, aktivitas). */
  row: { type: Object, required: true },
  /** Sedang menjalankan aksi. */
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'edit', 'submit', 'cancel', 'delete']);

// ============================================================
// COMPOSABLES
// ============================================================
// RBAC modul ini + form entry, formatter tampilan
const { can } = useRbac(props.moduleId);
const { can: canEntry } = useRbac('procurement-request-edit');
const { formatDate, formatRupiah } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Menu popup Proses Lanjutan. */
const menuRef = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Status ProcReq saat ini. */
const status = computed(() => String(props.row.proc_req_status ?? ''));
/** Tombol Ubah hanya untuk draft/revisi dan akun dengan hak entry. */
const showEdit = computed(() => canEntry('proc_req_update') && canEditStatus(status.value));

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
  const items = [];
  if (can('proc_req_submit') && canSubmitStatus(status.value)) {
    items.push({
      label: status.value === 'dikembalikan' ? 'Ajukan ulang' : 'Ajukan persetujuan',
      icon: 'pi pi-send',
      command: () => emit('submit'),
    });
  }
  if (can('proc_req_cancel') && canCancelStatus(status.value)) {
    items.push({ label: 'Batalkan', icon: 'pi pi-ban', command: () => emit('cancel') });
  }
  if (can('proc_req_delete') && canDeleteStatus(status.value)) {
    if (items.length) items.push({ separator: true });
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => emit('delete') });
  }
  return items;
});

/** Daftar anak dari bundel. */
const items = computed(() => props.row.items ?? []);
const tahap = computed(() => props.row.tahap ?? []);
const persyaratan = computed(() => props.row.persyaratan ?? []);
const dokumen = computed(() => props.row.dokumen ?? []);
const vendors = computed(() => props.row.vendors ?? []);
const timUser = computed(() => (props.row.tim ?? []).filter((t) => t.peran === 'user'));
const timPengadaan = computed(() => (props.row.tim ?? []).filter((t) => t.peran === 'pengadaan'));
const aktivitas = computed(() => props.row.aktivitas ?? []);

/** Jumlah sumber berbeda (PR atau paket RUP) untuk kartu angka. */
const jumlahSumber = computed(() => {
  const set = new Set();
  for (const it of items.value) {
    for (const s of it.sources ?? []) set.add(s.request_id || s.plan_item_id || s.proc_req_item_source_id);
  }
  return set.size;
});
/** Tahun anggaran untuk subjudul hero. */
const tahun = computed(() => props.row.tahun_anggaran || (props.row.created_at ? new Date(props.row.created_at).getFullYear() : ''));
/** Catatan approver terakhir bila ditolak/dikembalikan. */
const catatanApprover = computed(() => {
  if (status.value !== 'dikembalikan' && status.value !== 'ditolak') return '';
  const steps = props.row.approval?.steps ?? [];
  const last = [...steps].reverse().find((s) => s.catatan && (s.status === 'dikembalikan' || s.status === 'ditolak'));
  return last ? `${last.approver_nama || 'Approver'}: ${last.catatan}` : '';
});

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Teks kosong → em dash. */
function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}

/** Tanggal panjang atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}

/** Daftar teks digabung koma atau strip. */
function list(val) {
  return Array.isArray(val) && val.length ? val.join(', ') : '—';
}

/** Sumber item sebagai teks: "PR-2026-0001 (3)" atau kode paket RUP. */
function sumberItem(it) {
  return (it.sources ?? [])
    .map((s) => `${s.request_nomor || s.plan_item_kode || s.plan_item_nama || 'Sumber'} (${Number(s.qty_alokasi)})`)
    .join(', ');
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Procurement Request</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-clipboard" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ row.proc_req_judul }}</h1>
          <p v-if="row.proc_req_nomor" class="pl-d-kode">{{ row.proc_req_nomor }}</p>
          <p class="pl-d-sub">
            {{ row.unit_nama || 'Unit belum diisi' }}<template v-if="tahun"><span aria-hidden="true"> • </span>Tahun {{ tahun }}</template><span aria-hidden="true"> • </span>{{ polaLabel(row.proc_req_pola) }}
          </p>
          <RefStatusTag :status="status" />
        </div>
      </div>

      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="emit('edit')" />
          <Button
            v-if="menuItems.length"
            label="Proses Lanjutan"
            icon="pi pi-angle-down"
            icon-pos="right"
            size="small"
            :loading="busy"
            aria-haspopup="true"
            @click="toggleMenu"
          />
          <Menu ref="menuRef" :model="menuItems" popup />
        </div>
        <div class="pl-d-stats">
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-calculator" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(row.hps) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-database" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(row.pagu) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-list" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Item</span><strong>{{ items.length }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-link" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Sumber</span><strong>{{ jumlahSumber }}</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="catatanApprover" severity="warn" :closable="false">
      {{ status === 'ditolak' ? 'Procurement Request ditolak.' : 'Procurement Request dikembalikan untuk revisi.' }} {{ catatanApprover }}
    </Message>
    <Message v-else-if="status === 'pending'" severity="info" :closable="false">
      Procurement Request sedang menunggu persetujuan dan tidak dapat diubah sampai ada keputusan.
    </Message>
    <Message v-else-if="status === 'dibatalkan' && row.proc_req_catatan" severity="warn" :closable="false">
      Dibatalkan. Alasan: {{ row.proc_req_catatan }}
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi</h2>
          <dl class="pl-d-dl">
            <dt>Pola Pembentukan</dt><dd>{{ polaLabel(row.proc_req_pola) }}</dd>
            <dt>Metode Pengadaan</dt><dd>{{ dash(row.metode_nama) }}</dd>
            <dt>Jenis Pengadaan</dt><dd>{{ dash(row.jenis_pengadaan_nama) }}</dd>
            <dt>Kategori</dt><dd>{{ dash(row.kategori) }}</dd>
            <dt>Jenis Kontrak</dt><dd>{{ dash(row.jenis_kontrak) }}</dd>
            <dt>Lokasi</dt><dd>{{ dash(row.lokasi) }}</dd>
            <dt>Sumber Anggaran</dt><dd>{{ dash(row.sumber_anggaran) }}</dd>
            <dt>Kode Anggaran</dt><dd>{{ dash(row.kode_anggaran) }}</dd>
            <dt>TKDN</dt><dd>{{ row.tkdn == null ? '—' : `${row.tkdn}%` }}</dd>
            <dt>KBLI</dt><dd>{{ list(row.kbli) }}</dd>
            <dt>Klasifikasi Usaha</dt><dd>{{ list(row.klasifikasi_usaha) }}</dd>
          </dl>
          <div class="pl-d-uraian">
            <span class="pl-d-uraian-label"><i class="pi pi-file-edit" aria-hidden="true"></i>Deskripsi</span>
            <p>{{ row.proc_req_deskripsi || '—' }}</p>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Sumber &amp; Item</h2>
          <div class="pl-table-scroll">
            <DataTable :value="items" data-key="proc_req_item_id" size="small">
              <template #empty><div class="pl-empty">Belum ada item.</div></template>
              <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
              <Column header="Item">
                <template #body="{ data }">
                  {{ data.nama }}
                  <span v-if="data.spesifikasi" class="pl-sub">{{ data.spesifikasi }}</span>
                </template>
              </Column>
              <Column header="Qty"><template #body="{ data }">{{ Number(data.qty) }} {{ data.satuan || '' }}</template></Column>
              <Column header="Harga Satuan"><template #body="{ data }">{{ money(data.harga_satuan) }}</template></Column>
              <Column header="Subtotal"><template #body="{ data }"><strong>{{ money(data.subtotal) }}</strong></template></Column>
              <Column header="Sumber"><template #body="{ data }"><span class="pl-sub">{{ sumberItem(data) || '—' }}</span></template></Column>
            </DataTable>
          </div>
          <p class="pl-d-lingkup-total">Total HPS: <strong>{{ money(row.hps) }}</strong></p>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal Tahapan</h2>
          <div class="pl-table-scroll">
            <DataTable :value="tahap" data-key="proc_req_tahap_id" size="small">
              <template #empty><div class="pl-empty">Belum ada jadwal tahapan.</div></template>
              <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
              <Column field="tahap_nama" header="Tahap" />
              <Column header="Mulai"><template #body="{ data }">{{ data.mulai ? formatDate(data.mulai, 'DMY_JAM') : '—' }}</template></Column>
              <Column header="Selesai"><template #body="{ data }">{{ data.selesai ? formatDate(data.selesai, 'DMY_JAM') : '—' }}</template></Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-check-square" aria-hidden="true"></i>Persyaratan</h2>
          <p v-if="!persyaratan.length" class="ap-timeline-empty">Belum ada persyaratan.</p>
          <ul v-else class="pl-d-files">
            <li v-for="s in persyaratan" :key="s.proc_req_persyaratan_id">
              <i :class="s.dipilih ? 'pi pi-check-circle' : 'pi pi-circle'" aria-hidden="true"></i>
              <div class="min-w-0">
                <strong>{{ s.nama }}</strong>
                <span class="pl-sub">{{ s.wajib ? 'Wajib' : 'Opsional' }}{{ s.keterangan ? ` • ${s.keterangan}` : '' }}</span>
              </div>
            </li>
          </ul>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pengadaan</h2>
          <div v-if="!dokumen.length" class="pl-d-empty">
            <i class="pi pi-folder-open" aria-hidden="true"></i>
            <p>Belum ada dokumen pengadaan.</p>
          </div>
          <ul v-else class="pl-d-files">
            <li v-for="d in dokumen" :key="d.proc_req_dokumen_id">
              <i class="pi pi-file" aria-hidden="true"></i>
              <div class="min-w-0">
                <strong>{{ d.nama || d.jenis }}</strong>
                <span class="pl-sub">{{ d.jenis }}{{ d.nomor ? ` • ${d.nomor}` : '' }}{{ d.publik ? ' • Publik' : '' }}</span>
              </div>
              <a v-if="d.url" :href="d.url" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Buka dokumen">
                <i class="pi pi-external-link" aria-hidden="true"></i>
              </a>
            </li>
          </ul>
        </section>
      </div>

      <!-- ── Kolom kanan ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat Persetujuan</h2>
          <ApprovalTimeline :approval="row.approval" />
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-users" aria-hidden="true"></i>Tim &amp; Penyedia Diundang</h2>
          <h3 class="pr-sub">Tim Pengadaan</h3>
          <p v-if="!timPengadaan.length" class="ap-timeline-empty">Belum ada anggota.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="t in timPengadaan" :key="t.proc_req_tim_id">
              <UserAvatar :name="t.nama || t.username || ''" size="md" />
              <div class="pl-d-act-main"><strong>{{ t.nama || t.username }}</strong></div>
            </li>
          </ul>
          <h3 class="pr-sub">Tim User</h3>
          <p v-if="!timUser.length" class="ap-timeline-empty">Belum ada anggota.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="t in timUser" :key="t.proc_req_tim_id">
              <UserAvatar :name="t.nama || t.username || ''" size="md" />
              <div class="pl-d-act-main"><strong>{{ t.nama || t.username }}</strong></div>
            </li>
          </ul>
          <h3 class="pr-sub">Penyedia Diundang</h3>
          <p v-if="!vendors.length" class="ap-timeline-empty">Belum ada penyedia diundang.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="v in vendors" :key="v.proc_req_vendor_id">
              <span class="pl-d-act-icon pl-d-act--info"><i class="pi pi-building" aria-hidden="true"></i></span>
              <div class="pl-d-act-main"><strong>{{ v.vendor_nama }}</strong><span>{{ v.vendor_npwp || '—' }}</span></div>
            </li>
          </ul>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Aktivitas Terakhir</h2>
          <p v-if="!aktivitas.length" class="ap-timeline-empty">Belum ada aktivitas.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="(a, i) in aktivitas" :key="i">
              <span class="pl-d-act-icon" :class="`pl-d-act--${a.nada}`"><i :class="a.ikon" aria-hidden="true"></i></span>
              <div class="pl-d-act-main">
                <strong>{{ a.judul }}</strong>
                <span>Oleh {{ a.aktor_nama || 'Sistem' }}</span>
              </div>
              <time class="pl-d-act-time">{{ formatDate(a.waktu, 'DMY_JAM') }}</time>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>
