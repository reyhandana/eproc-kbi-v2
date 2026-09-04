import { defineStore } from 'pinia';

/** Flag localStorage: user sudah memilih tema sendiri (jangan ditimpa default org). */
export const FW_THEME_USER_CHOSEN_KEY = 'fw-theme-user-chosen';

/** Tandai preferensi tema sebagai pilihan user. */
export function markThemeUserChosen() {
    try {
        localStorage.setItem(FW_THEME_USER_CHOSEN_KEY, '1');
    } catch {
        /* private mode / blocked */
    }
}

/** Apakah user sudah pernah memilih tema. */
export function hasThemeUserChosen() {
    try {
        return localStorage.getItem(FW_THEME_USER_CHOSEN_KEY) === '1';
    } catch {
        return false;
    }
}

/** Resolve light/dark dari nilai org (termasuk system). */
export function resolveThemeMode(mode) {
    const s = String(mode ?? 'light').trim().toLowerCase();
    if (s === 'system') {
        try {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        } catch {
            return 'light';
        }
    }
    return s === 'dark' ? 'dark' : 'light';
}

export const useThemeStore = defineStore('theme', {
    state: () => ({
        mode: 'light',
        style: 'standard',
    }),
    actions: {
        setMode(mode) {
            this.mode = mode;
            document.documentElement.setAttribute('data-theme', mode);
            document.documentElement.setAttribute('data-bs-theme', mode);
            if (mode === 'dark') {
                document.documentElement.classList.add('p-dark');
            } else {
                document.documentElement.classList.remove('p-dark');
            }
            /* Iframe (mis. landingpage.html / doc-teknis): sinkron tema tanpa menunggu polling */
            try {
                document.querySelectorAll('iframe').forEach((f) => {
                    try {
                        f.contentWindow?.postMessage({ type: 'fw-theme', mode }, '*');
                    } catch {
                        /* cross-origin */
                    }
                });
            } catch {
                /* ignore */
            }
        },
        setStyle(style) {
            this.style = style;
            document.documentElement.setAttribute('data-style', style);
        },
        toggle() {
            markThemeUserChosen();
            this.setMode(this.mode === 'light' ? 'dark' : 'light');
        },
        /**
         * Init tema: default organisasi dipakai hanya jika user belum pernah memilih.
         * @param {string|undefined} envMode theme_mode dari env/boot
         * @param {string|undefined} style theme_style
         * @param {string|undefined} orgDefaultMode light|dark|system dari ui_defaults
         */
        init(envMode, style, orgDefaultMode) {
            if (!hasThemeUserChosen()) {
                const preferred = orgDefaultMode || envMode || this.mode || 'light';
                this.setMode(resolveThemeMode(preferred));
            }
            this.setStyle(style || this.style);
        },
    },
    persist: true,
});
