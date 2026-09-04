<script setup>
import Card from 'primevue/card';
import greetingsImg from '../../../img/greetings.webp';
</script>

<template>
    <div class="fw-welcome-hero-wrap w-full">
        <Card class="fw-welcome-card w-full surface-card border-1 surface-border shadow-sm">
            <template #content>
                <section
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
    border-radius: var(--fw-radius, 0.75rem);
    background: var(--fw-bg2, #ffffff);
}

.fw-welcome-card :deep(.p-card) {
    width: 100%;
    background: var(--fw-bg2, #ffffff);
    border-radius: inherit;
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
</style>
