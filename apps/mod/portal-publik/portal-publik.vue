<script setup>
import './portal-publik.css';

/** Identitas modul. Halaman pengunjung tidak dibuka dari menu ini. */
const MODULE_ID = 'portal-publik';

/** Path halaman publik. */
const publicPath = '/front';
</script>

<template>
    <div class="module-portal-publik" :data-module="MODULE_ID">
        <h1>Portal publik</h1>
        <p>Informasi pengadaan untuk pengunjung ada di halaman tersendiri, tanpa login.</p>
        <a :href="publicPath">Buka {{ publicPath }}</a>
    </div>
</template>
