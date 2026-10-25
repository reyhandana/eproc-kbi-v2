<script setup>
/** Panel detail statistik, penawaran, acuan kontrak, dan disclaimer. */
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Message from 'primevue/message';

/** Kontrak detail dari orkestrator. */
defineProps({
  detail: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  formatRupiah: { type: Function, required: true },
});
</script>

<template>
  <section class="dh-card dh-detail">
    <header>
      <div>
        <h2>Detail Item per Wilayah</h2>
        <p v-if="detail">{{ detail.item.nama }} · {{ detail.item.satuan }} · {{ detail.item.wilayah }}</p>
        <p v-else>Pilih batang atau ringkasan wilayah pada panel perbandingan.</p>
      </div>
    </header>
    <div v-if="loading" class="dh-panel-loading">Memuat detail item…</div>
    <template v-else-if="detail">
      <div class="dh-detail-stats">
        <article><small>Minimum</small><strong>{{ formatRupiah(detail.statistik?.minimum) }}</strong><span>{{ detail.statistik?.vendor_minimum || '—' }}</span></article>
        <article><small>Median</small><strong>{{ formatRupiah(detail.statistik?.median) }}</strong><span>Nilai tengah harga positif</span></article>
        <article><small>Maksimum</small><strong>{{ formatRupiah(detail.statistik?.maksimum) }}</strong><span>{{ detail.statistik?.vendor_maksimum || '—' }}</span></article>
        <article>
          <small>Acuan kontrak</small>
          <strong v-if="detail.contract_reference">{{ formatRupiah(detail.contract_reference.rata_rata) }}</strong>
          <strong v-else>—</strong>
          <span>{{ detail.contract_reference ? `${detail.contract_reference.jumlah} item kontrak` : detail.contract_message }}</span>
        </article>
      </div>
      <Message severity="warn" :closable="false">{{ detail.disclaimer }}</Message>
      <Message severity="info" :closable="false">{{ detail.caution }}</Message>
      <div class="dh-table-scroll">
        <DataTable :value="detail.penawaran ?? []" size="small">
          <template #empty><div class="dh-table-empty">Belum ada daftar penawaran untuk item dan wilayah ini.</div></template>
          <Column field="vendor_nama" header="Penyedia" />
          <Column field="paket_judul" header="Paket" />
          <Column header="Harga"><template #body="{ data }"><strong>{{ formatRupiah(data.harga) }}</strong></template></Column>
        </DataTable>
      </div>
    </template>
  </section>
</template>
