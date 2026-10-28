<script setup>
import { computed } from 'vue';
import Card from 'primevue/card';
import { useAuthStore } from '@/stores/auth';
import greetingsImg from '../../../img/greetings.webp';

const auth = useAuthStore();

/** Layar petunjuk khusus akun demo tanpa persona aktif. */
const showDemoHint = computed(
    () => auth.isDemoAccount && !auth.isDemoImpersonating,
);
</script>

<template>
    <div class="fw-welcome-hero-wrap w-full">
        <Card class="fw-welcome-card w-full surface-card border-1 surface-border shadow-none">
            <template #content>
                <section
                    v-if="showDemoHint"
                    class="fw-welcome-hero flex flex-column align-items-center text-center px-3 py-4 sm:px-6 sm:py-5"
                    aria-labelledby="fw-demo-welcome-title"
                >
                    <i
                        class="pi pi-user-edit fw-demo-welcome-icon mb-3"
                        aria-hidden="true"
                    />
                    <h1 id="fw-demo-welcome-title" class="fw-welcome-hero__title">
                        Mode Demo
                    </h1>
                    <p class="fw-demo-welcome-text">
                        Akun ini belum punya menu. Buka menu profil di pojok kanan atas,
                        lalu pilih user persona untuk mulai demo dengan hak akses user tersebut.
                    </p>
                    <p
                        v-if="!auth.demoPersonas.length"
                        class="fw-demo-welcome-text fw-demo-welcome-text--muted"
                    >
                        Daftar persona masih kosong. Minta admin menambahkan user lewat modul
                        Pengaturan Demo (menu Developer).
                    </p>
                </section>
                <section
                    v-else
                    class="fw-welcome-hero flex flex-column align-items-center text-center px-3 py-4 sm:px-6 sm:py-5"
                    aria-labelledby="fw-welcome-title"
                >
                    <img
                        :src="greetingsImg"
                        alt=""
                        class="fw-welcome-hero__img mb-4"
                        width="500"
                        height="500"
                        decoding="async"
                    />

                    <h1 id="fw-welcome-title" class="fw-welcome-hero__title">
                        Welcome to eOffice Management System
                    </h1>
                </section>
            </template>
        </Card>
    </div>
</template>

<style scoped>
.fw-welcome-hero-wrap {
    width: 100%;
}

.fw-welcome-card {
    border-radius: 0;
    box-shadow: none;
    background: var(--fw-bg2, #ffffff);
}

.fw-welcome-card :deep(.p-card) {
    width: 100%;
    background: var(--fw-bg2, #ffffff);
    border-radius: 0;
    box-shadow: none;
}

.fw-welcome-card :deep(.p-card-body),
.fw-welcome-card :deep(.p-card-content) {
    padding: 0;
}

.fw-welcome-hero {
    width: 100%;
}

.fw-welcome-hero__img {
    display: block;
    width: auto;
    max-width: 100%;
    height: 500px;
    margin-inline: auto;
    object-fit: contain;
}

.fw-welcome-hero__title {
    margin: 0;
    font-size: clamp(1.125rem, 2vw, 1.5rem);
    font-weight: 700;
    line-height: 1.25;
    letter-spacing: -0.02em;
    color: var(--fw-text, var(--p-text-color));
    text-wrap: balance;
}

.fw-demo-welcome-icon {
    font-size: 2.5rem;
    color: var(--p-primary-color, var(--fw-accent));
}

.fw-demo-welcome-text {
    margin: 0.75rem 0 0;
    max-width: 28rem;
    font-size: 0.95rem;
    line-height: 1.5;
    color: var(--fw-text, var(--p-text-color));
}

.fw-demo-welcome-text--muted {
    color: var(--fw-text-muted, var(--p-text-muted-color));
    font-size: 0.85rem;
}
</style>
