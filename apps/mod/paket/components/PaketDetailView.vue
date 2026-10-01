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
import RefStatusTag from './RefStatusTag.vue';
import UserAvatar from './UserAvatar.vue';
import { canCancelStatus, canEditStatus, canPublishStatus, canRetenderStatus, statusLabel } from './paketStatus.js';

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
  /** Hasil paket_get (header, detail, tahapan, dokumen, item, ProcReq sumber, riwayat, lineage, aktivitas). */
  row: { type: Object, required: true },
  /** Sedang menjalankan aksi. */
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'edit', 'publish', 'cancel', 'retender', 'open-paket']);

// ============================================================
// COMPOSABLES
// ============================================================
// RBAC modul ini + form entry, formatter tampilan
const { can } = useRbac(props.moduleId);
const { can: canEntry } = useRbac('paket-edit');
const { formatDate, formatRupiah } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Menu popup Proses Lanjutan. */
const menuRef = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Status paket saat ini. */
const status = computed(() => String(props.row.paket_status ?? ''));
/** Tombol Ubah hanya untuk draft dan akun dengan hak entry. */
const showEdit = computed(() => canEntry('paket_update') && canEditStatus(status.value));

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
  const items = [];
  if (can('paket_publish') && canPublishStatus(status.value)) {
    items.push({ label: 'Umumkan paket', icon: 'pi pi-megaphone', command: () => emit('publish') });
  }
  if (can('paket_retender') && canRetenderStatus(status.value)) {
    items.push({ label: 'Tender ulang', icon: 'pi pi-refresh', command: () => emit('retender') });
  }
  if (can('paket_cancel') && canCancelStatus(status.value)) {
    if (items.length) items.push({ separator: true });
    items.push({ label: 'Batalkan paket', icon: 'pi pi-ban', class: 'pl-menu-danger', command: () => emit('cancel') });
  }
  return items;
});

/** Daftar anak dari bundel. */
const items = computed(() => props.row.items ?? []);
const procReqs = computed(() => props.row.proc_reqs ?? []);
const tahapan = computed(() => props.row.tahapan ?? []);
const persyaratan = computed(() => props.row.persyaratan ?? []);
const dokumen = computed(() => props.row.dokumen ?? []);
const vendors = computed(() => props.row.vendors ?? []);
const tim = computed(() => props.row.tim ?? []);
const riwayat = computed(() => props.row.history ?? []);
const aktivitas = computed(() => props.row.aktivitas ?? []);
const children = computed(() => props.row.children ?? []);
/** Tahun anggaran untuk subjudul hero. */
const tahun = computed(() => props.row.tahun_anggaran || (props.row.created_at ? new Date(props.row.created_at).getFullYear() : ''));
/** Tanggal mulai/selesai/umum dari paket_detail. */
const periode = computed(() => props.row.detail ?? {});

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

/** Label status tahap. */
function tahapLabel(s) {
  return { pending: 'Menunggu', ongoing: 'Berjalan', closed: 'Ditutup', skipped: 'Dilewati' }[s] || s || '—';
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
      <strong>Detail Paket Pengadaan</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-box" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ row.paket_judul }}</h1>
          <p v-if="row.paket_kode" class="pl-d-kode">{{ row.paket_kode }}<template v-if="Number(row.paket_tender_ke) > 1"> • Tender ke-{{ row.paket_tender_ke }}</template></p>
          <p class="pl-d-sub">
            {{ row.unit_nama || 'Unit belum diisi' }}<template v-if="tahun"><span aria-hidden="true"> • </span>Tahun {{ tahun }}</template><span aria-hidden="true"> • </span>{{ dash(row.metode?.metode_nama) }}
          </p>
          <RefStatusTag :status="status" />
        </div>
      </div>

      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="emit('edit')" />
          <Button v-if="menuItems.length" label="Proses Lanjutan" icon="pi pi-angle-down" icon-pos="right" size="small" :loading="busy" aria-haspopup="true" @click="toggleMenu" />
          <Menu ref="menuRef" :model="menuItems" popup />
        </div>
        <div class="pl-d-stats">
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-calculator" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(row.paket_hps) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-database" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(row.paket_pagu) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-list" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Item</span><strong>{{ items.length }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-link" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Procurement Request</span><strong>{{ procReqs.filter((p) => p.aktif).length }}</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="status === 'dibatalkan' && row.paket_alasan_batal" severity="warn" :closable="false">
      Paket dibatalkan. Alasan: {{ row.paket_alasan_batal }}
    </Message>
    <Message v-else-if="status === 'tender_ulang'" severity="info" :closable="false">
      Paket ini diganti dengan paket tender ulang<template v-if="row.paket_alasan_batal">. Alasan: {{ row.paket_alasan_batal }}</template>.
    </Message>
    <Message v-else-if="status === 'draft'" severity="info" :closable="false">
      Paket masih draft. Lengkapi data lalu umumkan lewat Proses Lanjutan agar tahapan pengadaan dapat dibuka.
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi</h2>
          <dl class="pl-d-dl">
            <dt>Metode Pengadaan</dt><dd>{{ dash(row.metode?.metode_nama) }}</dd>
            <dt>Jenis Pengadaan</dt><dd>{{ dash(row.jenis_pengadaan_nama) }}</dd>
            <dt>Kategori</dt><dd>{{ dash(row.kategori) }}</dd>
            <dt>Jenis Kontrak</dt><dd>{{ dash(row.jenis_kontrak) }}</dd>
            <dt>Lokasi</dt><dd>{{ dash(row.lokasi) }}</dd>
            <dt>Sumber Anggaran</dt><dd>{{ dash(row.sumber_anggaran) }}</dd>
            <dt>Kode Anggaran</dt><dd>{{ dash(row.kode_anggaran) }}</dd>
            <dt>TKDN</dt><dd>{{ row.paket_tkdn == null ? '—' : `${row.paket_tkdn}%` }}</dd>
            <dt>KBLI</dt><dd>{{ list(periode.paket_kbli) }}</dd>
            <dt>Mulai</dt><dd>{{ tgl(periode.paket_tanggal_mulai) }}</dd>
            <dt>Selesai</dt><dd>{{ tgl(periode.paket_tanggal_selesai) }}</dd>
            <dt>Diumumkan</dt><dd>{{ tgl(periode.paket_tanggal_publish) }}</dd>
          </dl>
          <div class="pl-d-uraian">
            <span class="pl-d-uraian-label"><i class="pi pi-file-edit" aria-hidden="true"></i>Deskripsi</span>
            <p>{{ row.paket_deskripsi || '—' }}</p>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-clipboard" aria-hidden="true"></i>Sumber Procurement Request</h2>
          <p v-if="!procReqs.length" class="ap-timeline-empty">Paket ini tidak dibentuk dari Procurement Request.</p>
          <ul v-else class="pl-d-files">
            <li v-for="p in procReqs" :key="p.proc_req_id">
              <i class="pi pi-clipboard" aria-hidden="true"></i>
              <div class="min-w-0">
                <strong>{{ p.proc_req_judul }}</strong>
                <span class="pl-sub">{{ p.proc_req_nomor }} • HPS {{ money(p.hps) }}{{ p.aktif ? '' : ' • Sudah dilepas dari paket ini' }}</span>
              </div>
            </li>
          </ul>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Item Pengadaan</h2>
          <div class="pl-table-scroll">
            <DataTable :value="items" data-key="paket_item_id" size="small">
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
            </DataTable>
          </div>
          <p class="pl-d-lingkup-total">Total HPS: <strong>{{ money(row.paket_hps) }}</strong></p>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal Tahapan</h2>
          <div class="pl-table-scroll">
            <DataTable :value="tahapan" data-key="paket_tahap_id" size="small">
              <template #empty><div class="pl-empty">Belum ada jadwal tahapan.</div></template>
              <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
              <Column header="Tahap"><template #body="{ data }">{{ data.stage_name || data.tahap_nama }}</template></Column>
              <Column header="Mulai"><template #body="{ data }">{{ data.paket_tahap_mulai ? formatDate(data.paket_tahap_mulai, 'DMY_JAM') : '—' }}</template></Column>
              <Column header="Selesai"><template #body="{ data }">{{ data.paket_tahap_selesai ? formatDate(data.paket_tahap_selesai, 'DMY_JAM') : '—' }}</template></Column>
              <Column header="Status"><template #body="{ data }">{{ tahapLabel(data.paket_tahap_status) }}</template></Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-check-square" aria-hidden="true"></i>Persyaratan</h2>
          <p v-if="!persyaratan.length" class="ap-timeline-empty">Belum ada persyaratan.</p>
          <ul v-else class="pl-d-files">
            <li v-for="s in persyaratan" :key="s.paket_persyaratan_id">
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
            <li v-for="d in dokumen" :key="d.paket_dokumen_id">
              <i class="pi pi-file" aria-hidden="true"></i>
              <div class="min-w-0">
                <strong>{{ d.paket_dokumen_nama || d.paket_dokumen_label || d.paket_dokumen_jenis }}</strong>
                <span class="pl-sub">{{ d.paket_dokumen_label || d.paket_dokumen_jenis }}{{ d.paket_dokumen_nomor ? ` • ${d.paket_dokumen_nomor}` : '' }}{{ d.paket_dokumen_rahasia ? ' • Rahasia' : '' }}</span>
              </div>
              <a v-if="d.paket_dokumen_url" :href="d.paket_dokumen_url" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Buka dokumen">
                <i class="pi pi-external-link" aria-hidden="true"></i>
              </a>
            </li>
          </ul>
        </section>
      </div>

      <!-- ── Kolom kanan ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat Status</h2>
          <p v-if="!riwayat.length" class="ap-timeline-empty">Belum ada riwayat status.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="h in riwayat" :key="h.paket_status_history_id || h.created_at">
              <span class="pl-d-act-icon pl-d-act--info"><i class="pi pi-flag" aria-hidden="true"></i></span>
              <div class="pl-d-act-main">
                <strong>{{ h.status_dari ? `${statusLabel(h.status_dari)} → ${statusLabel(h.status_ke)}` : statusLabel(h.status_ke) }}</strong>
                <span>Oleh {{ h.aktor_nama || 'Sistem' }}{{ h.catatan ? ` • ${h.catatan}` : '' }}</span>
              </div>
              <time class="pl-d-act-time">{{ formatDate(h.created_at, 'DMY_JAM') }}</time>
            </li>
          </ul>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-users" aria-hidden="true"></i>Tim &amp; Penyedia Diundang</h2>
          <h3 class="pk-sub">Tim</h3>
          <p v-if="!tim.length" class="ap-timeline-empty">Belum ada anggota.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="t in tim" :key="t.paket_tim_id || t.user_id">
              <UserAvatar :name="t.nama || t.username || ''" size="md" />
              <div class="pl-d-act-main"><strong>{{ t.nama || t.username }}</strong><span>{{ t.peran === 'user' ? 'Tim User' : 'Tim Pengadaan' }}</span></div>
            </li>
          </ul>
          <h3 class="pk-sub">Penyedia Diundang</h3>
          <p v-if="!vendors.length" class="ap-timeline-empty">Belum ada penyedia diundang.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="v in vendors" :key="v.paket_vendor_id || v.vendor_id">
              <span class="pl-d-act-icon pl-d-act--info"><i class="pi pi-building" aria-hidden="true"></i></span>
              <div class="pl-d-act-main"><strong>{{ v.vendor_nama }}</strong><span>{{ v.vendor_npwp || '—' }}</span></div>
            </li>
          </ul>
        </section>

        <section v-if="row.parent || children.length" class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Riwayat Tender</h2>
          <ul class="pl-d-files">
            <li v-if="row.parent">
              <i class="pi pi-arrow-up-left" aria-hidden="true"></i>
              <div class="min-w-0">
                <button type="button" class="pl-link" @click="emit('open-paket', row.parent)">{{ row.parent.paket_judul }}</button>
                <span class="pl-sub">Paket sebelumnya • {{ row.parent.paket_kode }} • {{ statusLabel(row.parent.paket_status) }}</span>
              </div>
            </li>
            <li v-for="c in children" :key="c.paket_id">
              <i class="pi pi-arrow-down-right" aria-hidden="true"></i>
              <div class="min-w-0">
                <button type="button" class="pl-link" @click="emit('open-paket', c)">{{ c.paket_judul }}</button>
                <span class="pl-sub">Tender ulang • {{ c.paket_kode }} • {{ statusLabel(c.paket_status) }}</span>
              </div>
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

    <!-- ── Proses Pengadaan (ruang kerja tahap) ── -->
    <slot name="workspace" />
  </div>
</template>
