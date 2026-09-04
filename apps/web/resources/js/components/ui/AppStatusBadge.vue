<script setup>
import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { normalizeAccentId } from '@/utils/fwAccentAppearance';

const props = defineProps({
    /** Teks badge. */
    label: { type: String, default: '' },
    /** Palet warna soft badge Tailwind (legacy). */
    tone: {
        type: String,
        default: '',
    },
    /**
     * Id aksen dari katalog (`ui_accent_catalog`) atau role framework
     * (primary/secondary/success/danger/warn/info) — memakai CSS var --fw-accent-*.
     */
    accent: { type: String, default: '' },
    /** Alias selaras PrimeVue Tag / legacy `status_color`. */
    severity: { type: String, default: '' },
    /** Di dalam sel AppTable — badge + teks rata tengah horizontal di cell. */
    inCell: { type: Boolean, default: false },
});

const auth = useAuthStore();

/** Kelas warna per tone (background, border, teks) + dark mode. */
const TONE_STYLES = {
    red: 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-800 dark:text-red-400',
    blue: 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-400',
    green: 'bg-green-50 border-green-200 text-green-700 dark:bg-green-950/40 dark:border-green-800 dark:text-green-400',
    amber: 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-400',
    orange: 'bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-950/40 dark:border-orange-800 dark:text-orange-400',
    cyan: 'bg-cyan-50 border-cyan-200 text-cyan-700 dark:bg-cyan-950/40 dark:border-cyan-800 dark:text-cyan-400',
    gray: 'bg-gray-50 border-gray-200 text-gray-600 dark:bg-gray-900/50 dark:border-gray-700 dark:text-gray-400',
};

/** Map severity / role framework → CSS var solid (bukan katalog). */
const FRAMEWORK_ACCENT_VAR = {
    primary: '--fw-accent',
    secondary: '--fw-secondary',
    success: '--fw-success',
    danger: '--fw-danger',
    warn: '--fw-warn',
    warning: '--fw-warn',
    info: '--fw-info',
};

/** Map severity PrimeVue / warna legacy ke tone Tailwind. */
function resolveTone(tone, severity) {
    if (tone && TONE_STYLES[tone]) {
        return tone;
    }
    const key = String(severity ?? '').toLowerCase();
    const fromSeverity = {
        danger: 'red',
        warn: 'amber',
        warning: 'amber',
        info: 'cyan',
        success: 'green',
        secondary: 'gray',
        primary: 'blue',
        dark: 'gray',
        red: 'red',
        blue: 'blue',
        green: 'green',
        amber: 'amber',
        orange: 'orange',
        cyan: 'cyan',
        gray: 'gray',
    };
    if (tone && fromSeverity[tone]) {
        return fromSeverity[tone];
    }
    return fromSeverity[key] ?? 'blue';
}

/** Katalog aksen dari boot (auth.config). */
const catalogIds = computed(() => {
    const list = auth.config?.ui_accent_catalog;
    if (!Array.isArray(list)) {
        return new Set();
    }
    return new Set(list.map((e) => normalizeAccentId(e?.id)).filter(Boolean));
});

/**
 * Id aksen CSS-var efektif (katalog atau role framework), atau null → pakai tone Tailwind.
 */
const cssAccentId = computed(() => {
    const fromAccent = normalizeAccentId(props.accent);
    if (fromAccent) {
        if (FRAMEWORK_ACCENT_VAR[fromAccent] || catalogIds.value.has(fromAccent)) {
            return fromAccent;
        }
    }
    const sev = String(props.severity ?? props.tone ?? '')
        .trim()
        .toLowerCase();
    if (FRAMEWORK_ACCENT_VAR[sev]) {
        return sev === 'warning' ? 'warn' : sev;
    }
    if (catalogIds.value.has(normalizeAccentId(sev))) {
        return normalizeAccentId(sev);
    }
    return null;
});

/** Tone Tailwind fallback bila bukan aksen CSS-var. */
const effectiveTone = computed(() => resolveTone(props.tone, props.severity));

/** Style inline dari CSS var aksen (soft bg + solid text/border). */
const accentInlineStyle = computed(() => {
    const id = cssAccentId.value;
    if (!id) {
        return null;
    }
    /** Map role framework → pasangan solid/soft. */
    const framework = {
        primary: { solid: 'var(--fw-accent)', soft: 'var(--fw-accent-soft)' },
        secondary: { solid: 'var(--fw-secondary)', soft: 'var(--fw-secondary-soft)' },
        success: { solid: 'var(--fw-success)', soft: 'var(--fw-success-soft)' },
        danger: { solid: 'var(--fw-danger)', soft: 'var(--fw-danger-soft)' },
        warn: { solid: 'var(--fw-warn)', soft: 'var(--fw-warn-soft)' },
        info: { solid: 'var(--fw-info)', soft: 'var(--fw-info-soft)' },
    };
    const pair = framework[id] ?? {
        solid: `var(--fw-accent-${id})`,
        soft: `var(--fw-accent-${id}-soft)`,
    };
    return {
        background: pair.soft,
        borderColor: pair.solid,
        color: pair.solid,
    };
});

/** Kelas badge kotak dengan sudut sedikit membulat. */
const badgeClass = computed(() => {
    const base =
        'inline-block max-w-full text-center leading-snug rounded border px-2.5 py-0.5 text-xs font-medium';
    if (accentInlineStyle.value) {
        return base;
    }
    return `${base} ${TONE_STYLES[effectiveTone.value] ?? TONE_STYLES.blue}`;
});
</script>

<template>
    <div v-if="inCell" class="flex justify-center w-full min-w-0">
        <span :class="badgeClass" :style="accentInlineStyle || undefined">
            <slot>{{ label }}</slot>
        </span>
    </div>
    <span v-else :class="badgeClass" :style="accentInlineStyle || undefined">
        <slot>{{ label }}</slot>
    </span>
</template>
