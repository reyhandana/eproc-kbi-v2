<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import axios from 'axios';
import { AUTH_PERSIST_MODE_KEY, useAuthStore } from '@/stores/auth';
import { unwrapApiBody } from '@/utils/crypto';
import { useToast } from '@/composables/useToast';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import VendorRegisterDialog from '@/components/auth/VendorRegisterDialog.vue';
import {
    applyDocumentBranding,
    brandLoginBgSrc,
    brandShowsText,
    FW_BRANDING_DEFAULTS,
    normalizeBranding,
    resolveAppDisplayName,
} from '@/utils/fwBranding';
import { ensureFwGoogleFontFromCssVars } from '@/utils/fwGoogleFontLoader';

/** Modul gambar latar login (`bg-login-1.jpg`, `bg-login-2.jpg`, …). */
const loginBackgroundModules = import.meta.glob('../../img/bg-login-*.jpg', {
    eager: true,
    import: 'default',
});

/** Interval rotasi background login (ms). */
const LOGIN_BG_ROTATE_MS = 5000;

const router = useRouter();
const auth = useAuthStore();
const toast = useToast();

/** Nama fallback dari Vite bila branding belum memuat override. */
const envAppName = computed(() => {
    const n = import.meta.env.VITE_APP_NAME;
    if (typeof n === 'string' && n.trim() && !n.includes('${')) {
        return n.trim();
    }
    return 'Integra';
});

/** Tagline fallback dari Vite / teks default. */
const envAppTagline = computed(() => {
    const d = import.meta.env.VITE_APP_DESCRIPTION;
    if (typeof d === 'string' && d.trim() && !d.includes('${')) {
        return d.trim();
    }
    return 'Silakan masukkan username dan password untuk masuk ke aplikasi';
});

const currentYear = computed(() => new Date().getFullYear());

const username = ref('');
const password = ref('');
const rememberMe = ref(false);
const loading = ref(false);
const error = ref('');
const showPassword = ref(false);
const mounted = ref(false);

/** URL gambar latar bundel urut nomor file `bg-login-X.jpg`. */
const bundledLoginBackgroundUrls = computed(() =>
    Object.entries(loginBackgroundModules)
        .sort(([pathA], [pathB]) => {
            const fileNumber = (path) => Number(path.match(/bg-login-(\d+)\.jpg/)?.[1] ?? 0);
            return fileNumber(pathA) - fileNumber(pathB);
        })
        .map(([, url]) => url),
);

/** Indeks slide background yang sedang tampil. */
const activeBgIndex = ref(0);

/** Timer rotasi background login. */
let loginBgRotateTimer = null;

/** Registrasi vendor mandiri: tersedia + dialog terbuka. */
const vendorRegisterEnabled = ref(false);
const showVendorRegister = ref(false);

const captchaEnabled = ref(false);
const captchaQuestion = ref('');
const captchaToken = ref('');
const captchaAnswer = ref('');

/** Konfigurasi branding publik (logo, warna, copy, favicon). */
const loginBranding = ref({ ...FW_BRANDING_DEFAULTS });

/** Nama aplikasi di header/footer login. */
const appName = computed(() =>
    resolveAppDisplayName(loginBranding.value, envAppName.value),
);

/** Tagline kartu login. */
const appTagline = computed(() => {
    const custom = String(loginBranding.value.login_tagline ?? '').trim();
    return custom || envAppTagline.value;
});

/** Tampilkan teks brand di samping logo login. */
const showLoginBrandText = computed(() => brandShowsText(loginBranding.value.logo_login_display));

/** URL latar: kustom tunggal atau rotasi bundel. */
const loginBackgroundUrls = computed(() => {
    if (loginBranding.value.login_bg) {
        return [brandLoginBgSrc(loginBranding.value.login_bg)];
    }
    return bundledLoginBackgroundUrls.value;
});

/** CSS vars warna/font dari branding publik. */
const loginRootStyle = computed(() => ({
    '--login-accent': loginBranding.value.login_accent || '#8a7ef0',
    '--login-accent-hover': loginBranding.value.login_accent || '#8a7ef0',
    '--login-surface': loginBranding.value.login_panel_bg || '#ffffff',
    '--fw-font': loginBranding.value.font_family || FW_BRANDING_DEFAULTS.font_family,
    fontFamily: loginBranding.value.font_family || FW_BRANDING_DEFAULTS.font_family,
}));

/** Muat branding publik (logo, login theme, favicon). */
const loadBranding = async () => {
    try {
        const res = await axios.get('/api/auth/branding');
        const body = await unwrapApiBody(res.data);
        loginBranding.value = normalizeBranding(body);
    } catch {
        loginBranding.value = { ...FW_BRANDING_DEFAULTS };
    }
    applyDocumentBranding(loginBranding.value, envAppName.value);
    ensureFwGoogleFontFromCssVars({
        '--fw-font': loginBranding.value.font_family || FW_BRANDING_DEFAULTS.font_family,
    });
    // Restart rotasi setelah URL latar mungkin berubah
    stopLoginBackgroundRotation();
    activeBgIndex.value = 0;
    startLoginBackgroundRotation();
};

/** Muat captcha login bila diaktifkan di server. */
const loadCaptcha = async () => {
    try {
        const res = await axios.get('/api/auth/login-captcha');
        const body = await unwrapApiBody(res.data);
        if (!body?.enabled) {
            captchaEnabled.value = false;
            captchaQuestion.value = '';
            captchaToken.value = '';
            captchaAnswer.value = '';

            return;
        }
        captchaEnabled.value = true;
        captchaQuestion.value = body.question ?? '';
        captchaToken.value = body.token ?? '';
        captchaAnswer.value = '';
    } catch {
        captchaEnabled.value = false;
    }
};

/** Muat konfigurasi registrasi vendor (tombol hanya tampil bila aktif). */
const loadVendorRegisterConfig = async () => {
    try {
        const res = await axios.get('/api/auth/vendor-register-config');
        const body = await unwrapApiBody(res.data);
        vendorRegisterEnabled.value = Boolean(body?.enabled);
    } catch {
        vendorRegisterEnabled.value = false;
    }
};

/** Setelah registrasi: isi kolom username dengan email baru. */
const onVendorRegistered = (email) => {
    username.value = email;
    password.value = '';
};

/** Hentikan timer rotasi latar login. */
const stopLoginBackgroundRotation = () => {
    if (loginBgRotateTimer != null) {
        clearInterval(loginBgRotateTimer);
        loginBgRotateTimer = null;
    }
};

/** Mulai rotasi background bila ada lebih dari satu gambar. */
const startLoginBackgroundRotation = () => {
    stopLoginBackgroundRotation();
    if (loginBackgroundUrls.value.length <= 1) {
        return;
    }
    loginBgRotateTimer = window.setInterval(() => {
        activeBgIndex.value = (activeBgIndex.value + 1) % loginBackgroundUrls.value.length;
    }, LOGIN_BG_ROTATE_MS);
};

onMounted(() => {
    requestAnimationFrame(() => {
        mounted.value = true;
    });
    loadCaptcha();
    void loadVendorRegisterConfig();
    void loadBranding();
});

onBeforeUnmount(() => {
    stopLoginBackgroundRotation();
});

/** Submit kredensial ke auth store lalu arahkan ke aplikasi. */
const submit = async () => {
    loading.value = true;
    error.value = '';

    try {
        sessionStorage.setItem(
            AUTH_PERSIST_MODE_KEY,
            rememberMe.value ? 'local' : 'session',
        );
        const captcha =
            captchaEnabled.value && captchaToken.value
                ? { token: captchaToken.value, answer: captchaAnswer.value }
                : null;
        await auth.login(username.value, password.value, captcha);
        await auth.boot();
        await router.push({ name: 'app' });
    } catch (e) {
        error.value = e.response?.data?.message || 'Login gagal';
        if (captchaEnabled.value) {
            await loadCaptcha();
        }
    } finally {
        loading.value = false;
    }
};

/** Tampilkan petunjuk bantuan login melalui toast. */
const showLoginHelp = () => {
    toast.info('Hubungi administrator sistem jika Anda lupa kata sandi atau butuh akun baru.');
};

/** Toggle persistensi sesi perangkat. */
const toggleRemember = () => {
    if (!loading.value) {
        rememberMe.value = !rememberMe.value;
    }
};

</script>

<template>
    <div
        class="login-brand relative flex min-h-screen min-h-dvh w-full flex-col overflow-hidden antialiased"
        :class="{ 'login-brand--mounted': mounted }"
        :style="loginRootStyle"
    >
        <!-- Gambar latar full viewport (kustom tunggal atau rotasi bg-login-*.jpg) -->
        <div class="login-brand__media" aria-hidden="true">
            <div
                v-for="(url, index) in loginBackgroundUrls"
                :key="url"
                class="login-brand__slide"
                :class="{ 'login-brand__slide--active': index === activeBgIndex }"
            >
                <img
                    class="login-brand__image"
                    :src="url"
                    alt=""
                    decoding="async"
                    :fetchpriority="index === 0 ? 'high' : 'low'"
                />
            </div>
            <div class="login-brand__glow login-brand__glow--left" />
            <div class="login-brand__glow login-brand__glow--right" />
        </div>

        <!-- Header -->
        <header class="login-brand__header relative z-[3] flex shrink-0 items-center justify-center px-5 pb-2 pt-5 sm:px-8 sm:pt-6">
                <div class="login-brand__logo login-brand__anim flex min-w-0 items-center justify-center gap-3" style="--d: 0.05s">
                    <AppBrandLogo
                        variant="login"
                        :logo-path="loginBranding.logo_login"
                        :width="loginBranding.logo_login_width"
                        :height="loginBranding.logo_login_height"
                        wrapper-class="login-brand__logo-mark"
                    >
                        <template #fallback>
                            <div class="login-brand__logo-mark" aria-hidden="true">
                                <svg
                                    width="20"
                                    height="20"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                >
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                </svg>
                            </div>
                        </template>
                    </AppBrandLogo>
                    <span v-if="showLoginBrandText" class="login-brand__logo-text truncate">{{ appName }}</span>
                </div>
            </header>

        <!-- Konten utama: kartu login di tengah halaman -->
        <main class="login-brand__main relative z-[2] flex flex-1 items-center justify-center px-5 py-6 sm:px-8">
                <section
                    class="login-brand__card login-brand__anim w-full max-w-[26rem] shrink-0 sm:max-w-[28rem] lg:max-w-[400px]"
                    style="--d: 0.2s"
                    aria-labelledby="login-page-title"
                >
                    <header class="mb-4 text-center">
                        <h2 id="login-page-title" class="login-brand__card-title">
                            Selamat datang kembali
                        </h2>
                        <p class="login-brand__card-subtitle">
                            {{ appTagline }}
                        </p>
                    </header>

                    <form class="flex flex-col gap-3" @submit.prevent="submit">
                        <div>
                            <label for="login-username" class="login-brand__label">Nama Pengguna</label>
                            <div class="relative">
                                <input
                                    id="login-username"
                                    v-model="username"
                                    type="text"
                                    name="username"
                                    autocomplete="username"
                                    placeholder="nama.pengguna"
                                    :disabled="loading"
                                    :aria-invalid="!!error"
                                    class="login-brand__input login-brand__input--trailing"
                                />
                                <span class="login-brand__input-trail" aria-hidden="true">
                                    <i class="pi pi-at" />
                                </span>
                            </div>
                        </div>

                        <div>
                            <label for="login-password" class="login-brand__label">Kata Sandi</label>
                            <div class="relative">
                                <input
                                    id="login-password"
                                    v-model="password"
                                    :type="showPassword ? 'text' : 'password'"
                                    name="password"
                                    autocomplete="current-password"
                                    placeholder="••••••••"
                                    :disabled="loading"
                                    :aria-invalid="!!error"
                                    class="login-brand__input login-brand__input--trailing login-brand__input--password"
                                    :class="{ 'login-brand__input--pw-mask': !showPassword }"
                                />
                                <button
                                    type="button"
                                    class="login-brand__input-trail login-brand__input-trail--btn"
                                    :aria-label="showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'"
                                    :disabled="loading"
                                    @click="showPassword = !showPassword"
                                >
                                    <i :class="showPassword ? 'pi pi-eye-slash' : 'pi pi-eye'" />
                                </button>
                            </div>
                        </div>

                        <div
                            v-if="captchaEnabled"
                            class="login-brand__captcha rounded-2xl px-4 py-3.5"
                        >
                            <label class="login-brand__label mb-2" :for="'login-captcha'">
                                Verifikasi: berapa hasil dari
                                <strong class="text-[var(--login-accent)]">{{ captchaQuestion }}</strong>
                                ?
                            </label>
                            <input
                                :id="'login-captcha'"
                                v-model="captchaAnswer"
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                placeholder="Jawaban Anda"
                                :disabled="loading"
                                class="login-brand__input"
                                aria-label="Jawaban captcha"
                            />
                        </div>

                        <p class="login-brand__legal text-xs leading-relaxed">
                            Dengan masuk, Anda menyetujui
                            <button type="button" class="login-brand__link" @click="showLoginHelp">
                                ketentuan penggunaan
                            </button>
                            sistem ini.
                        </p>

                        <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
                            <button
                                type="submit"
                                class="login-brand__submit flex h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl border-0 text-[15px] font-semibold text-white transition-all duration-200 enabled:hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-85"
                                :disabled="loading"
                            >
                                <span
                                    v-if="loading"
                                    class="login-brand__spinner h-[18px] w-[18px] rounded-full border-2 border-white/30 border-t-white"
                                    aria-hidden="true"
                                />
                                <span>{{ loading ? 'Memproses…' : 'Masuk' }}</span>
                                <i v-if="!loading" class="pi pi-arrow-right text-sm" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                class="login-brand__forgot inline-flex items-center justify-center gap-1.5 border-0 bg-transparent p-0 text-sm font-medium"
                                @click="showLoginHelp"
                            >
                                <i class="pi pi-question-circle text-xs" aria-hidden="true" />
                                Lupa kata sandi?
                            </button>
                        </div>

                        <div class="flex items-center gap-2.5 pt-0.5">
                            <button
                                id="login-remember"
                                type="button"
                                role="switch"
                                :aria-checked="rememberMe"
                                class="login-brand__switch"
                                :class="{ 'login-brand__switch--on': rememberMe }"
                                :disabled="loading"
                                @click="toggleRemember"
                            >
                                <span class="login-brand__switch-knob">
                                    <i v-if="rememberMe" class="pi pi-check text-[10px] text-[var(--login-accent)]" aria-hidden="true" />
                                </span>
                            </button>
                            <label
                                for="login-remember"
                                class="cursor-pointer select-none text-[13px] font-medium text-[#64748b]"
                            >
                                Ingat saya di perangkat ini
                            </label>
                        </div>

                        <div
                            v-if="error"
                            class="login-brand__error flex items-start gap-2.5 rounded-2xl px-4 py-3"
                            role="alert"
                        >
                            <i class="pi pi-exclamation-circle mt-px shrink-0 text-[var(--fw-error,#dc2626)]" aria-hidden="true" />
                            <span class="text-[13px] font-medium leading-snug text-[var(--fw-error,#dc2626)]">
                                {{ error }}
                            </span>
                        </div>
                    </form>

                    <p class="login-brand__signup mt-4 text-center text-[13px] leading-relaxed text-[#64748b]">
                        Belum punya akun?
                        <button
                            v-if="vendorRegisterEnabled"
                            type="button"
                            class="login-brand__link font-semibold"
                            @click="showVendorRegister = true"
                        >
                            Registrasi Vendor
                        </button>
                        <button v-else type="button" class="login-brand__link font-semibold" @click="showLoginHelp">
                            Hubungi administrator
                        </button>
                    </p>
                    <VendorRegisterDialog
                        v-if="vendorRegisterEnabled"
                        v-model:visible="showVendorRegister"
                        :captcha="captchaEnabled"
                        @registered="onVendorRegistered"
                    />
                </section>
            </main>

        <!-- Footer -->
        <footer class="login-brand__footer relative z-[3] shrink-0">
            <div class="login-brand__footer-inner">
                <div class="login-brand__footer-left hidden md:flex">
                    <div class="login-brand__support">
                        <div class="login-brand__support-avatar" aria-hidden="true">
                            <i class="pi pi-headphones text-lg" />
                        </div>
                        <div class="min-w-0">
                            <p class="login-brand__support-name">{{ loginBranding.login_support_title }}</p>
                            <p class="login-brand__support-time">Siap membantu Anda</p>
                            <p class="login-brand__support-msg">
                                {{ loginBranding.login_support_text }}
                            </p>
                        </div>
                    </div>
                </div>
                <div class="login-brand__footer-right">
                    <p class="login-brand__footer-social">
                        <a
                            :href="loginBranding.login_footer_url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="login-brand__footer-link"
                        >
                            {{ loginBranding.login_footer_label }}
                        </a>
                    </p>
                    <p class="login-brand__footer-copy">
                        © {{ currentYear }} {{ appName }}. Hak cipta dilindungi.
                    </p>
                </div>
            </div>
        </footer>
    </div>
</template>

<style scoped>
.login-brand {
    --login-deep: #1a104a;
    --login-deep-soft: #241456;
    --login-accent: #8a7ef0;
    --login-accent-hover: #7a6ee8;
    --login-surface: #ffffff;
    --login-border: #e8edf5;
    --login-muted: #94a3b8;
    --login-error-soft: color-mix(in srgb, var(--fw-error, #dc2626) 12%, transparent);
    background: var(--login-deep);
    font-family: var(--fw-font);
}

.login-brand__media {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
}

.login-brand__slide {
    position: absolute;
    inset: 0;
    z-index: 0;
    opacity: 0;
    filter: blur(12px);
    transition:
        opacity 2.2s ease-in-out,
        filter 2.2s ease-in-out;
    will-change: opacity, filter;
}

.login-brand__slide--active {
    z-index: 1;
    opacity: 1;
    filter: blur(0);
}

.login-brand__image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center center;
    transform: scale(1.02);
}

@media (min-width: 1024px) {
    .login-brand__image {
        object-position: 55% center;
    }
}

.login-brand__glow {
    position: absolute;
    border-radius: 50%;
    pointer-events: none;
    filter: blur(60px);
}

.login-brand__glow--left {
    top: 12%;
    left: -8%;
    width: 320px;
    height: 320px;
    background: rgb(138 126 240 / 0.28);
}

.login-brand__glow--right {
    right: 8%;
    bottom: 18%;
    width: 280px;
    height: 280px;
    background: rgb(99 102 241 / 0.2);
}

.login-brand__header {
    color: #fff;
}

.login-brand__main {
    flex: 1 1 auto;
    width: 100%;
    min-height: 0;
}

.login-brand__logo-mark {
    display: flex;
    width: 40px;
    height: 40px;
    align-items: center;
    justify-content: center;
    border-radius: 12px;
    background: rgb(255 255 255 / 0.12);
    color: #fff;
    backdrop-filter: blur(8px);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14);
}

.login-brand__logo-mark:has(.fw-brand-logo__img) {
    background: transparent;
    box-shadow: none;
    backdrop-filter: none;
}

.login-brand__logo-text {
    font-size: 1.125rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #fff;
}

.login-brand__card {
    padding: 1.65rem 1.75rem;
    border-radius: 1.75rem;
    background: var(--login-surface);
    box-shadow:
        0 24px 60px rgb(15 23 42 / 0.18),
        0 0 0 1px rgb(255 255 255 / 0.65);
}

@media (min-width: 640px) {
    .login-brand__card {
        padding: 1.6rem 1.85rem;
    }
}

.login-brand__card-title {
    margin-bottom: 0.35rem;
    font-family: var(--fw-font), system-ui, sans-serif;
    font-size: 1.65rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: #111827;
}

.login-brand__card-subtitle {
    font-size: 0.875rem;
    line-height: 1.6;
    color: #64748b;
    text-wrap: pretty;
}

.login-brand__label {
    display: block;
    margin-bottom: 0.45rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: #334155;
}

.login-brand__input {
    display: block;
    width: 100%;
    height: 48px;
    padding: 0 1rem;
    border: 1.5px solid var(--login-border);
    border-radius: 0.9rem;
    background: #fafbfd;
    font-family: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    color: #0f172a;
    outline: none;
    transition:
        border-color 0.2s ease,
        box-shadow 0.2s ease,
        background-color 0.2s ease;
}

.login-brand__input--trailing {
    padding-right: 2.75rem;
}

.login-brand__input--password {
    padding-right: 2.75rem;
}

.login-brand__input--pw-mask {
    letter-spacing: 0.1em;
}

.login-brand__input::placeholder {
    color: var(--login-muted);
}

.login-brand__input:hover:not(:disabled) {
    border-color: #cbd5e1;
}

.login-brand__input:focus {
    border-color: var(--login-accent);
    background: #fff;
    box-shadow: 0 0 0 3px rgb(138 126 240 / 0.18);
}

.login-brand__input:disabled {
    cursor: not-allowed;
    opacity: 0.65;
}

.login-brand__input-trail {
    position: absolute;
    top: 50%;
    right: 0.9rem;
    display: flex;
    color: var(--login-muted);
    pointer-events: none;
    transform: translateY(-50%);
}

.login-brand__input-trail--btn {
    padding: 0.2rem;
    border: none;
    background: none;
    pointer-events: auto;
    cursor: pointer;
    transition: color 0.2s ease;
}

.login-brand__input-trail--btn:hover:not(:disabled) {
    color: var(--login-accent);
}

.login-brand__input-trail--btn:disabled {
    cursor: not-allowed;
    opacity: 0.5;
}

.login-brand__captcha {
    border: 1px dashed rgb(138 126 240 / 0.45);
    background: rgb(138 126 240 / 0.06);
}

.login-brand__legal {
    color: #64748b;
}

.login-brand__link {
    border: none;
    padding: 0;
    background: none;
    color: var(--login-accent);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
}

.login-brand__link:hover {
    color: var(--login-accent-hover);
}

.login-brand__submit {
    background: linear-gradient(135deg, var(--login-accent) 0%, #6f63e8 100%);
    box-shadow: 0 12px 28px rgb(138 126 240 / 0.38);
}

.login-brand__submit:hover:not(:disabled) {
    box-shadow: 0 16px 34px rgb(138 126 240 / 0.48);
}

.login-brand__forgot {
    color: #64748b;
    white-space: nowrap;
    cursor: pointer;
    transition: color 0.2s ease;
}

.login-brand__forgot:hover {
    color: var(--login-accent);
}

.login-brand__switch {
    position: relative;
    width: 42px;
    height: 24px;
    flex-shrink: 0;
    padding: 0;
    border: none;
    border-radius: 12px;
    background: var(--login-border);
    cursor: pointer;
    transition: background 0.22s ease;
}

.login-brand__switch:disabled {
    cursor: not-allowed;
    opacity: 0.65;
}

.login-brand__switch--on {
    background: var(--login-accent);
    box-shadow: 0 0 10px rgb(138 126 240 / 0.35);
}

.login-brand__switch-knob {
    position: absolute;
    top: 3px;
    left: 3px;
    display: flex;
    width: 18px;
    height: 18px;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.18);
    transition: left 0.22s cubic-bezier(0.4, 0, 0.2, 1);
}

.login-brand__switch--on .login-brand__switch-knob {
    left: 21px;
}

.login-brand__error {
    border: 1px solid color-mix(in srgb, var(--fw-error, #dc2626) 28%, transparent);
    background: var(--login-error-soft);
}

.login-brand__signup {
    color: #64748b;
}

.login-brand__footer {
    pointer-events: none;
}

.login-brand__footer-inner {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
    padding: 0 1.25rem 1.25rem;
    pointer-events: auto;
}

@media (min-width: 768px) {
    .login-brand__footer-inner {
        grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
        align-items: end;
        gap: 1rem;
        padding: 0 2.5rem 1.5rem;
    }
}

.login-brand__footer-left {
    align-items: center;
    max-width: min(100%, 42rem);
    padding: 0.85rem 1.15rem;
    border-radius: 1rem;
    background: rgb(255 255 255 / 0.94);
    backdrop-filter: blur(12px);
    box-shadow: 0 8px 32px rgb(15 23 42 / 0.12);
}

@media (min-width: 768px) {
    .login-brand__footer-left {
        padding: 0.9rem 1.35rem;
    }
}

.login-brand__support {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    width: 100%;
    max-width: none;
}

.login-brand__support-avatar {
    display: flex;
    width: 2.25rem;
    height: 2.25rem;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    border-radius: 9999px;
    background: linear-gradient(135deg, var(--login-accent), #6f63e8);
    color: #fff;
    box-shadow: 0 8px 20px rgb(138 126 240 / 0.28);
}

.login-brand__support-name {
    margin: 0;
    font-size: 0.875rem;
    font-weight: 700;
    color: #111827;
}

.login-brand__support-time {
    margin: 0 0 0.2rem;
    font-size: 0.75rem;
    color: #94a3b8;
}

.login-brand__support-msg {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #475569;
}

.login-brand__footer-right {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
    padding: 0 0.25rem;
    text-align: left;
}

@media (min-width: 768px) {
    .login-brand__footer-right {
        align-items: flex-end;
        padding: 0;
        text-align: right;
    }
}

.login-brand__footer-social {
    margin: 0;
    font-size: 0.875rem;
    font-weight: 600;
}

.login-brand__footer-link {
    color: rgb(255 255 255 / 0.92);
    text-decoration: none;
    transition: color 0.2s ease;
}

.login-brand__footer-link:hover {
    color: #fff;
    text-decoration: underline;
}

.login-brand__footer-copy {
    margin: 0;
    font-size: 0.6875rem;
    line-height: 1.5;
    color: rgb(255 255 255 / 0.55);
}

.login-brand__anim {
    opacity: 0;
}

.login-brand--mounted .login-brand__anim {
    animation: login-brand-rise 0.7s cubic-bezier(0.22, 1, 0.36, 1) forwards var(--d, 0.2s);
}

.login-brand__spinner {
    animation: login-brand-spin 0.7s linear infinite;
}

@keyframes login-brand-rise {
    from {
        opacity: 0;
        transform: translateY(18px);
    }

    to {
        opacity: 1;
        transform: translateY(0);
    }
}

@keyframes login-brand-spin {
    to {
        transform: rotate(360deg);
    }
}

@media (max-width: 767px) {
    .login-brand__footer-inner {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .login-brand__footer-right {
        align-items: center;
        text-align: center;
    }
}
</style>
