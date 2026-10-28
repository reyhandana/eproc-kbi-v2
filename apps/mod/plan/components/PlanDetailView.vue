<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { durationDays, relativeDays, utilisasiPersen } from '../../_shared/eprocDetailRules.ts';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';
import UserAvatar from './UserAvatar.vue';
import { canCreateRequestStatus, canDeleteStatus, canEditStatus, canSubmitStatus } from './planStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb modul (mis. "RUP"). */
  breadcrumbCurrent: { type: String, default: '' },
  /** Detail paket dari plan_get (termasuk `approval` dan `aktivitas`). */
  row: { type: Object, required: true },
  /** Sedang menjalankan aksi (kirim/hapus). */
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'edit', 'submit', 'delete', 'request']);

// ============================================================
// COMPOSABLES
// ============================================================
// RBAC modul ini + formatter tampilan
const { can } = useRbac(props.moduleId);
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
const status = computed(() => String(props.row.plan_item_status ?? ''));
/** Ubah hanya untuk draft/revisi (disetujui hanya lihat). */
const showEdit = computed(() => can('plan_update') && canEditStatus(status.value));

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
  const items = [];
  if (can('plan_submit') && canSubmitStatus(status.value)) {
    items.push({
      label: status.value === 'dikembalikan' ? 'Ajukan ulang' : 'Kirim Approval',
      icon: 'pi pi-send',
      command: () => emit('submit'),
    });
  }
  if (canCreateRequestStatus(status.value)) {
    items.push({ label: 'Buat Purchase Request', icon: 'pi pi-file-plus', command: () => emit('request') });
  }
  if (can('plan_delete') && canDeleteStatus(status.value)) {
    if (items.length) items.push({ separator: true });
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => emit('delete') });
  }
  return items;
});

/** Pagu yang sudah dipakai permintaan pengadaan dan utilisasinya. */
const terpakai = computed(() => Number(props.row.plan_item_pagu ?? 0) - Number(props.row.plan_item_saldo ?? 0));
const utilisasi = computed(() => utilisasiPersen(props.row.plan_item_pagu, props.row.plan_item_saldo));

/** Durasi jadwal (hari) dan teks relatif tiap target. */
const tglSelesaiPengadaan = computed(
  () => props.row.plan_item_tgl_selesai_pengadaan || props.row.plan_item_tgl_target_kontrak,
);
const durasi = computed(() => durationDays(props.row.plan_item_tgl_mulai_pengadaan, tglSelesaiPengadaan.value));
const mulaiRelatif = computed(() => relativeDays(props.row.plan_item_tgl_mulai_pengadaan));
const selesaiRelatif = computed(() => relativeDays(tglSelesaiPengadaan.value));
const kontrakRelatif = computed(() => relativeDays(props.row.plan_item_tgl_target_kontrak));

/** Aktivitas terakhir dari audit. */
const aktivitas = computed(() => props.row.aktivitas ?? []);

/** Catatan approver terakhir bila paket dikembalikan atau ditolak. */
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

/** Tanggal panjang atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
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
      <strong>Detail Paket</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ row.plan_item_nama }}</h1>
          <p v-if="row.plan_item_kode" class="pl-d-kode">{{ row.plan_item_kode }}</p>
          <p class="pl-d-sub">{{ row.plan_item_unit || 'Unit belum diisi' }}<span aria-hidden="true"> • </span>Tahun {{ row.plan_tahun }}</p>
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
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-database" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(row.plan_item_pagu) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-wallet" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Terpakai</span><strong>{{ money(terpakai) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-chart-pie" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Saldo</span><strong>{{ money(row.plan_item_saldo) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-chart-bar" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Utilisasi</span><strong>{{ utilisasi }}%</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="catatanApprover" severity="warn" :closable="false">
      {{ status === 'ditolak' ? 'Paket ditolak.' : 'Paket dikembalikan untuk revisi.' }} {{ catatanApprover }}
    </Message>
    <Message v-else-if="status === 'menunggu_approval'" severity="info" :closable="false">
      Paket sedang menunggu persetujuan dan tidak dapat diubah sampai ada keputusan.
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Paket</h2>
          <dl class="pl-d-dl">
            <dt>Jenis Pengadaan</dt><dd>{{ row.jenis_pengadaan_nama || '—' }}</dd>
            <dt>Saran Metode Pengadaan</dt><dd>{{ row.metode_nama || '—' }}</dd>
            <dt>Sumber Anggaran</dt><dd>{{ row.plan_item_sumber_anggaran || '—' }}</dd>
            <dt>Penanggung Jawab</dt>
            <dd class="pl-d-person">
              <template v-if="row.plan_item_pic"><UserAvatar :name="row.plan_item_pic" size="sm" />{{ row.plan_item_pic }}</template>
              <template v-else>—</template>
            </dd>
            <dt>Target Mulai Pengadaan</dt><dd class="pl-d-date"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(row.plan_item_tgl_mulai_pengadaan) }}</dd>
            <dt>Target Selesai Pengadaan</dt><dd class="pl-d-date"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(row.plan_item_tgl_selesai_pengadaan) }}</dd>
            <dt>Target Kontrak</dt><dd class="pl-d-date"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(row.plan_item_tgl_target_kontrak) }}</dd>
          </dl>
          <div class="pl-d-uraian">
            <span class="pl-d-uraian-label"><i class="pi pi-file-edit" aria-hidden="true"></i>Uraian</span>
            <p>{{ row.plan_item_uraian || '—' }}</p>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal Pengadaan</h2>
          <div class="pl-d-tiles">
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Target Mulai Pengadaan</span>
                <strong>{{ tgl(row.plan_item_tgl_mulai_pengadaan) }}</strong>
                <span class="pl-d-tile-sub">{{ mulaiRelatif }}</span>
              </div>
            </div>
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Target Selesai Pengadaan</span>
                <strong>{{ tgl(row.plan_item_tgl_selesai_pengadaan) }}</strong>
                <span class="pl-d-tile-sub">{{ selesaiRelatif }}</span>
              </div>
            </div>
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Target Kontrak</span>
                <strong>{{ tgl(row.plan_item_tgl_target_kontrak) }}</strong>
                <span class="pl-d-tile-sub">{{ kontrakRelatif }}</span>
              </div>
            </div>
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-clock" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Durasi pengadaan</span>
                <strong>{{ durasi == null ? '—' : `${durasi} hari` }}</strong>
                <span class="pl-d-tile-sub">Dari mulai hingga kontrak</span>
              </div>
            </div>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pendukung</h2>
          <div class="pl-d-empty">
            <i class="pi pi-folder-open" aria-hidden="true"></i>
            <p>Belum ada dokumen pendukung.</p>
            <span>Fitur melampirkan dokumen (TOR, spesifikasi teknis, estimasi harga) akan tersedia menyusul.</span>
          </div>
        </section>
      </div>

      <!-- ── Kolom kanan ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat Persetujuan</h2>
          <ApprovalTimeline :approval="row.approval" />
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
