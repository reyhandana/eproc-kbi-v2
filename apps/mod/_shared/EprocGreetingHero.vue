<script setup>
// ============================================================
// IMPORTS
// ============================================================
import './eprocGreetingHero.css';

// ============================================================
// PROPS
// ============================================================
defineProps({
    /** Teks aksesibilitas section sapaan. */
    ariaLabel: { type: String, required: true },
    /** Label kecil di atas judul (mis. Portal pengadaan). */
    eyebrow: { type: String, required: true },
    /** Nama user untuk baris sapaan. */
    userNama: { type: String, default: '' },
    /** Subjudul (unit, vendor, dll.). */
    subtitle: { type: String, default: '' },
    /** Tanggal «Hari ini» yang diformat. */
    todayLabel: { type: String, default: '' },
});
</script>

<template>
    <section
        class="eproc-greet"
        :aria-label="ariaLabel"
    >
        <div
            class="eproc-greet-gradient"
            aria-hidden="true"
        />
        <div
            class="eproc-greet-ripples"
            aria-hidden="true"
        />
        <img
            class="eproc-greet-building"
            src="/assets/greeting/building.png"
            alt=""
            aria-hidden="true"
            decoding="async"
        >
        <aside class="eproc-greet-date-card">
            <span
                class="eproc-greet-date-icon"
                aria-hidden="true"
            ><i class="pi pi-calendar" /></span>
            <div class="eproc-greet-date-text">
                <span class="eproc-greet-aside-label">Hari ini</span>
                <strong class="eproc-greet-aside-value">{{ todayLabel }}</strong>
            </div>
        </aside>
        <div class="eproc-greet-body">
            <div class="eproc-greet-copy">
                <p class="eproc-greet-eyebrow">
                    <span
                        class="eproc-greet-eyebrow-mark"
                        aria-hidden="true"
                    />
                    {{ eyebrow }}
                </p>
                <p class="eproc-greet-welcome">
                    Selamat datang,
                </p>
                <h1 class="eproc-greet-name">
                    {{ userNama }}
                </h1>
                <p class="eproc-greet-desc">
                    {{ subtitle }}
                </p>
                <slot name="extra" />
            </div>
        </div>
    </section>
</template>
