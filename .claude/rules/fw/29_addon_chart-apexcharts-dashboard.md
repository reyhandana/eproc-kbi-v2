---
description: Chart modul dashboard memakai ApexCharts (vue3-apexcharts), mengalahkan primevue/chart di rule 03, 05, dan 13.
globs: "apps/mod/**/*dashboard*.{vue,css},apps/mod/**/components/*Dashboard*.vue"
alwaysApply: true
---

# Chart dashboard — ApexCharts

**Untuk grafik di modul dashboard, rule ini mengalahkan bagian Chart di `13-dashboard-data-source.mdc` dan penyebutan `primevue/chart` + `chart.js` di `03-ui-primevue.mdc` serta `05-primevue-imports.mdc`.** Layout dashboard (tanpa shell, live/dummy) tetap rule 13.

Berlaku untuk modul `dashboard`, `dashboard-*`, dan `*-dashboard` di `apps/mod/`, termasuk komponen chart di folder itu. Modul lama yang masih `chart.js` tidak wajib diganti sampai layarnya disentuh.

## Paket

Di `apps/web`: `apexcharts` dan `vue3-apexcharts`. Jangan menambah Highcharts. Jangan memasang `chart.js` baru untuk dashboard.

## Pemakaian

Impor lokal di `<script setup>` modul. Jangan mendaftarkan komponen di `apps/web/resources/js/app.js`.

```vue
<script setup>
import VueApexCharts from 'vue3-apexcharts';

/** Seri dari payload stats_summary; sumbu dan label disiapkan di computed. */
const series = computed(() => [{ name: 'Paket', data: rows.value.map((r) => r.jumlah) }]);

/** Opsi ApexCharts. Warna dan mode ikut tema halaman. */
const options = computed(() => ({
  chart: {
    type: 'bar',
    fontFamily: 'inherit',
    toolbar: { show: false },
    background: 'transparent',
  },
  theme: { mode: document.documentElement.classList.contains('p-dark') ? 'dark' : 'light' },
  xaxis: { categories: rows.value.map((r) => r.label) },
  dataLabels: { enabled: false },
}));
</script>

<template>
  <VueApexCharts type="bar" height="280" :options="options" :series="series" />
</template>
```

- Jenis yang dipakai dashboard: `bar`, `line`, `area`, `donut`.
- `toolbar.show` tetap `false`. Unduh chart hanya bila SPEC modul meminta.
- Tinggi kartu chart sekitar `280`. Donut kecil boleh `220`.
- Warna seri memakai token yang sudah ada (`--p-primary-color`, `--fw-accent`) yang dibaca sekali saat opsi disusun, dengan fallback hex agar chart tetap terlihat.
- Label sumbu dan tooltip Bahasa Indonesia. Bulan: Jan–Des.
- Data chart datang dari `stats_summary` (live/dummy). Jangan hitung agregat bisnis di Vue.

## Jangan

- Jangan `import` dari `primevue/chart` atau `chart.js` pada modul dashboard yang baru atau yang sedang diubah chart-nya.
- Jangan menggambar ulang chart PrimeVue hanya untuk menyamai `dev-ref-dashboard-customer`; acuan layout tetap modul itu, mesin chart-nya ApexCharts.
