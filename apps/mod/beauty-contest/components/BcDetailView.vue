<script setup>
/**
 * Halaman detail satu sesi beauty contest: hero (paket + status) + isi tab (BcSesiBody).
 */
import Button from 'primevue/button';
import BcSesiBody from './BcSesiBody.vue';
import BcStatusTag from './BcStatusTag.vue';

defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Grup menu + label breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Baris daftar yang dipilih (paket + sesi). */
  row: { type: Object, required: true },
});
const emit = defineEmits(['back', 'changed']);
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Beauty Contest</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-trophy" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ row.paket_judul }}</h1>
          <p v-if="row.paket_kode" class="pl-d-kode">{{ row.paket_kode }}</p>
          <p class="pl-d-sub">Beauty Contest<template v-if="row.tahun_anggaran"> • Tahun {{ row.tahun_anggaran }}</template></p>
          <BcStatusTag :status="row.sesi_status" />
        </div>
      </div>
      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
        </div>
      </div>
    </section>

    <section class="pl-d-card">
      <BcSesiBody :module-id="moduleId" :paket-tahap-id="row.paket_tahap_id" :paket-aktif="['published', 'berjalan', 'evaluasi'].includes(row.paket_status)" @changed="emit('changed')" />
    </section>
  </div>
</template>
