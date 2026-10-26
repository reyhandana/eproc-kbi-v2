<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import axios from 'axios';
import { AUTH_PERSIST_MODE_KEY, useAuthStore } from '@/stores/auth';
import { unwrapApiBody } from '@/utils/crypto';
import {
    applyDocumentBranding,
    FW_BRANDING_DEFAULTS,
    normalizeBranding,
    resolveAppDisplayName,
} from '@/utils/fwBranding';
import { ensureFwGoogleFontFromCssVars } from '@/utils/fwGoogleFontLoader';
import { resolveLoginMediaPreviewUrl } from '@/utils/previewUrl';
import welcomeArt from '../../img/Welcoming Business Professional Illustration.png';

/** Interval rotasi slideshow latar login (ms). Hanya jalan bila ada unggahan. */
const LOGIN_BG_ROTATE_MS = 5000;

/** true: tautan kembali membuka portal /front. */
const usePublicPage = String(import.meta.env.USE_PUBLIC_PAGE ?? '').trim().toLowerCase() === 'true';

const router = useRouter();
const auth = useAuthStore();

/** Nama fallback dari Vite bila branding belum memuat override. */
const envAppName = computed(() => {
    const n = import.meta.env.VITE_APP_NAME;
    if (typeof n === 'string' && n.trim() && !n.includes('${')) {
        return n.trim();
    }
    return 'i-Procurement';
});

/** Tahun pada kaki halaman. */
const currentYear = computed(() => new Date().getFullYear());

/** Nama pengguna yang dikirim ke login. */
const username = ref('');
/** Kata sandi yang dikirim ke login. */
const password = ref('');
/** Simpan sesi di perangkat bila dicentang. */
const rememberMe = ref(false);
/** Form sedang mengirim kredensial. */
const loading = ref(false);
/** Tampilkan isi kata sandi. */
const showPassword = ref(false);
/** Pesan di atas formulir. */
const notice = ref('');
/** Nada pesan: err atau ok. */
const noticeType = ref('err');

/** Captcha login aktif. */
const captchaEnabled = ref(false);
/** Soal captcha dari server. */
const captchaQuestion = ref('');
/** Token captcha yang dikirim bersama login. */
const captchaToken = ref('');
/** Jawaban captcha pengguna. */
const captchaAnswer = ref('');

/** Konfigurasi branding publik (favicon dan nama). */
const loginBranding = ref({ ...FW_BRANDING_DEFAULTS });
/** Media slideshow dari unggahan admin. Kosong = ilustrasi bawaan. */
const remoteLoginMedia = ref([]);
/** Indeks slide yang sedang tampil. */
const activeBgIndex = ref(0);
/** Timer rotasi slideshow. */
let loginBgRotateTimer = null;

/** Nama aplikasi pada kaki halaman. */
const appName = computed(() =>
    resolveAppDisplayName(loginBranding.value, envAppName.value),
);

/** Slide dari unggahan. Kosong berarti halaman tetap memakai ilustrasi bawaan. */
const loginSlides = computed(() =>
    remoteLoginMedia.value.map((row) => ({
        url: resolveLoginMediaPreviewUrl(row.name),
        type: row.type === 'video' ? 'video' : 'image',
        key: row.name,
    })),
);

/** Slide aktif, atau null bila tidak ada unggahan. */
const activeSlide = computed(() => loginSlides.value[activeBgIndex.value] ?? null);

/** Hentikan rotasi slideshow. */
function stopLoginBackgroundRotation() {
    if (loginBgRotateTimer != null) {
        clearInterval(loginBgRotateTimer);
        loginBgRotateTimer = null;
    }
}

/** Putar slide bila ada lebih dari satu berkas. */
function startLoginBackgroundRotation() {
    stopLoginBackgroundRotation();
    if (loginSlides.value.length <= 1) {
        return;
    }
    loginBgRotateTimer = setInterval(() => {
        activeBgIndex.value = (activeBgIndex.value + 1) % loginSlides.value.length;
    }, LOGIN_BG_ROTATE_MS);
}

/** Muat daftar media latar. Gagal atau kosong tidak mengubah ilustrasi bawaan. */
const loadLoginMedia = async () => {
    try {
        const res = await axios.get('/api/auth/login-media');
        const body = await unwrapApiBody(res.data);
        const items = Array.isArray(body?.items) ? body.items : [];
        remoteLoginMedia.value = items.filter((row) => row?.name);
        activeBgIndex.value = 0;
    } catch {
        remoteLoginMedia.value = [];
    }
    startLoginBackgroundRotation();
};

/** Muat branding publik agar favicon dan nama dokumen ikut konfigurasi. */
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

/** Kembali ke beranda portal publik. */
const goFront = () => {
    void router.push({ name: 'front' });
};

/** Buka formulir daftar vendor di portal publik. */
const goDaftar = () => {
    void router.push({ name: 'front', params: { halaman: 'daftar' } });
};

/** Reset kata sandi belum terhubung ke layanan autentikasi. */
const forgot = () => {
    noticeType.value = 'ok';
    notice.value = 'Hubungi administrator sistem jika Anda lupa kata sandi atau butuh akun baru.';
};

onMounted(() => {
    loadCaptcha();
    void loadBranding();
    void loadLoginMedia();
});

onUnmounted(() => {
    stopLoginBackgroundRotation();
});

/** Submit kredensial ke auth store lalu arahkan ke aplikasi. */
const submit = async () => {
    loading.value = true;
    notice.value = '';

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
        noticeType.value = 'err';
        notice.value = e.response?.data?.message || 'Login gagal';
        if (captchaEnabled.value) {
            await loadCaptcha();
        }
    } finally {
        loading.value = false;
    }
};
</script>

<template>
    <div class="login-portal">
        <div class="layout">
            <section class="showcase">
                <header>
                    <div class="brand">
                        <div class="brand-symbol" aria-hidden="true">
                            <svg viewBox="0 0 32 32" fill="none">
                                <path d="M7 25V7h11c6 0 8 8 2 11l-7 4" stroke="white" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" />
                                <path d="m12 16 3 3 8-9" stroke="#052E61" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
                            </svg>
                        </div>
                        <span><span>i</span>-Procurement</span>
                    </div>
                    <div class="top-link">Integrated Digital Procurement Platform</div>
                </header>
                <div class="hero">
                    <div class="eyebrow"><i></i> ONE PLATFORM, SMARTER PROCUREMENT</div>
                    <h1>Pengadaan lebih mudah, <em>transparan</em> dan terhubung.</h1>
                </div>
                <div class="benefits">
                    <span><b>✓</b> Proses transparan</span>
                    <span><b>✓</b> Kolaborasi vendor</span>
                    <span><b>✓</b> Monitoring real-time</span>
                </div>
                <footer class="show-bottom">
                    <div>© {{ currentYear }} i-Procurement. All rights reserved.</div>
                    <div class="mark">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                            <path d="m9 12 2 2 4-4" />
                        </svg>
                        Secure procurement platform
                    </div>
                </footer>
                <div class="host" aria-hidden="true">
                    <img v-if="!activeSlide" class="art" :src="welcomeArt" alt="" />
                    <video
                        v-else-if="activeSlide.type === 'video'"
                        class="art art-media"
                        :src="activeSlide.url"
                        muted
                        autoplay
                        loop
                        playsinline
                    />
                    <img v-else class="art art-media" :src="activeSlide.url" alt="" />
                </div>
            </section>

            <main class="side">
                <button v-if="usePublicPage" type="button" class="back" @click="goFront">← Kembali ke portal publik</button>
                <div class="login">
                    <div class="hello">SELAMAT DATANG KEMBALI</div>
                    <h2>Masuk ke akun Anda</h2>
                    <p class="lead">Silakan masuk untuk mengakses dashboard dan mengelola aktivitas pengadaan Anda.</p>
                    <div v-if="notice" class="alert" :class="noticeType" role="status">{{ notice }}</div>
                    <form novalidate @submit.prevent="submit">
                        <div class="field">
                            <div class="field-head">
                                <label for="login-username">Email atau username</label>
                            </div>
                            <div class="input-wrap">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                                    <rect x="3" y="5" width="18" height="14" rx="3" />
                                    <path d="m3 7 9 6 9-6" />
                                </svg>
                                <input
                                    id="login-username"
                                    v-model.trim="username"
                                    autocomplete="username"
                                    type="text"
                                    name="username"
                                    placeholder="Masukkan email atau username"
                                    :disabled="loading"
                                    required
                                />
                            </div>
                        </div>
                        <div class="field">
                            <div class="field-head">
                                <label for="login-password">Password</label>
                            </div>
                            <div class="input-wrap">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                                    <rect x="4" y="10" width="16" height="11" rx="2" />
                                    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                                </svg>
                                <input
                                    id="login-password"
                                    v-model="password"
                                    autocomplete="current-password"
                                    :type="showPassword ? 'text' : 'password'"
                                    name="password"
                                    placeholder="Masukkan password"
                                    :disabled="loading"
                                    required
                                />
                                <button
                                    class="eye"
                                    type="button"
                                    :aria-label="showPassword ? 'Sembunyikan password' : 'Tampilkan password'"
                                    :disabled="loading"
                                    @click="showPassword = !showPassword"
                                >
                                    <svg v-if="!showPassword" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                                        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
                                        <circle cx="12" cy="12" r="3" />
                                    </svg>
                                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                                        <path d="m3 3 18 18M10.6 5.1A10.5 10.5 0 0 1 12 5c6 0 10 7 10 7a15 15 0 0 1-3.3 3.8M6.2 6.3C3.5 8.1 2 12 2 12s4 7 10 7c1.5 0 2.9-.4 4.2-1.1" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                        <div v-if="captchaEnabled" class="field">
                            <div class="field-head">
                                <label for="login-captcha">Verifikasi: {{ captchaQuestion }}</label>
                            </div>
                            <div class="input-wrap">
                                <input
                                    id="login-captcha"
                                    v-model="captchaAnswer"
                                    type="text"
                                    inputmode="numeric"
                                    autocomplete="off"
                                    placeholder="Jawaban Anda"
                                    :disabled="loading"
                                    aria-label="Jawaban captcha"
                                />
                            </div>
                        </div>
                        <div class="between">
                            <label class="remember">
                                <input v-model="rememberMe" type="checkbox" :disabled="loading" />
                                Ingat saya
                            </label>
                            <span class="secure-note">Akses aman &amp; terenkripsi</span>
                        </div>
                        <button type="submit" class="submit" :disabled="loading">
                            <span v-if="loading" class="spin" aria-hidden="true" />
                            <span>{{ loading ? 'Memproses…' : 'Masuk ke Dashboard' }}</span>
                            <svg v-if="!loading" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                                <path d="M4 12h16m-6-6 6 6-6 6" />
                            </svg>
                        </button>
                        <button type="button" class="small-link" @click="forgot">Lupa password?</button>
                    </form>
                    <div class="separator">BELUM MEMILIKI AKUN?</div>
                    <div class="register">
                        Ingin menjadi mitra pengadaan?
                        <button type="button" class="register-link" @click="goDaftar"><strong>Daftar sebagai Vendor →</strong></button>
                    </div>
                    <div class="support">
                        <div class="help">
                            <div class="help-ico" aria-hidden="true">☏</div>
                            <div>
                                <h4>Butuh bantuan?</h4>
                                <p>Tim support siap membantu Anda.</p>
                            </div>
                        </div>
                        <a :href="loginBranding.login_footer_url" target="_blank" rel="noopener noreferrer">Hubungi support ↗</a>
                    </div>
                    <div class="mobile-foot">© {{ currentYear }} {{ appName }} · Privacy &amp; Terms</div>
                </div>
            </main>
        </div>
    </div>
</template>

<style scoped>
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Manrope:wght@400;500;600;700;800&display=swap');

.login-portal {
    --navy: #062b60;
    --blue: #086ed2;
    --ink: #122748;
    --line: #e1e9f2;
    height: 100%;
    min-height: 0;
    overflow: auto;
    background: #f6f9fd;
    color: var(--ink);
    font-family: 'DM Sans', sans-serif;
}

.login-portal button,
.login-portal input {
    font: inherit;
}

.login-portal button {
    cursor: pointer;
}

.login-portal a {
    color: inherit;
    text-decoration: none;
}

.layout {
    min-height: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1.12fr) minmax(465px, 0.88fr);
}

.showcase {
    background:
        radial-gradient(ellipse 60% 56% at 55% 44%, #1478c8 0%, transparent 70%),
        linear-gradient(135deg, #041b3e 0%, #063c7c 57%, #075bad 100%);
    color: white;
    position: relative;
    overflow: hidden;
    padding: 39px clamp(30px, 4.7vw, 82px) 29px;
    display: flex;
    flex-direction: column;
    isolation: isolate;
}

.showcase::before {
    content: '';
    position: absolute;
    width: 660px;
    height: 660px;
    border: 1px solid #ffffff16;
    border-radius: 50%;
    top: 21%;
    left: 5%;
    box-shadow: 0 0 0 96px #ffffff06, 0 0 0 195px #ffffff04;
    z-index: -1;
}

.showcase::after {
    content: '';
    position: absolute;
    width: 500px;
    height: 260px;
    border-radius: 50%;
    filter: blur(90px);
    background: #00ddd126;
    bottom: -145px;
    right: -60px;
}

.brand {
    display: flex;
    align-items: center;
    gap: 11px;
    font: 800 24px/1 Manrope, 'Plus Jakarta Sans', sans-serif;
    letter-spacing: -1.15px;
}

.brand-symbol {
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: 12px;
    background: linear-gradient(130deg, #04e4d3, #1282f2 80%);
    box-shadow: 0 8px 24px #001b4569;
}

.brand-symbol svg {
    width: 27px;
    height: 27px;
}

.brand span span {
    color: #5af4e1;
}

.top-link {
    font-size: 12px;
    color: #bdd5eb;
    margin-top: 13px;
}
.showcase > header,
.showcase > .hero,
.showcase > .benefits,
.showcase > .show-bottom {
    position: relative;
    z-index: 1;
}

.hero {
    margin: 28px 0 auto;
    max-width: 720px;
    max-width: 720px;
}

.eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    border: 1px solid #ffffff30;
    border-radius: 24px;
    background: #ffffff12;
    color: #ddf9ff;
    padding: 9px 14px;
    font-size: 11px;
    letter-spacing: 1.15px;
    font-weight: 800;
}

.eyebrow i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #3af6db;
    box-shadow: 0 0 0 4px #3af6db23;
}

.hero h1 {
    font: 800 clamp(32px, 3.2vw, 53px) / 1.16 Manrope, 'Plus Jakarta Sans', sans-serif;
    letter-spacing: -1.9px;
    margin: 29px 0 15px;
    max-width: 690px;
}

.hero h1 em {
    font-style: normal;
    color: #45eedc;
}

.hero p {
    font-size: 15px;
    line-height: 1.85;
    color: #c0d5ec;
    max-width: 530px;
    margin: 0;
}
.host {
    position: absolute;
    top: 21%;
    left: 5%;
    width: 660px;
    height: 660px;
    overflow: hidden;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    pointer-events: none;
    z-index: 0;
}

.art {
    width: 126%;
    height: auto;
    max-width: none;
    flex: none;
    margin-top: 72px;
    display: block;
    filter: drop-shadow(0 18px 28px #00163755);
}

.art-media {
    width: 100%;
    height: 100%;
    margin-top: 0;
    object-fit: cover;
    filter: none;
}

.benefits {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 0 0 18px;
}

.benefits span {
    border: 1px solid #ffffff2b;
    background: #ffffff10;
    color: #e2f5ff;
    padding: 8px 12px;
    border-radius: 8px;
    font-weight: 600;
    font-size: 11px;
}

.benefits b {
    color: #55f0d8;
    margin-right: 5px;
}

.show-bottom {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: #9dbce0;
    gap: 20px;
    border-top: 1px solid #ffffff24;
    padding-top: 21px;
}

.show-bottom .mark {
    display: flex;
    align-items: center;
    gap: 7px;
}

.show-bottom .mark svg {
    width: 16px;
    height: 16px;
    color: #5bf6e5;
}

.side {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    padding: 48px clamp(25px, 5vw, 84px);
    position: relative;
    background: #f6f9fd;
}

.login-portal .back {
    position: absolute;
    right: 28px;
    top: 22px;
    font-size: 11px;
    color: #506580;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 4px;
    border: 0;
    background: transparent;
    line-height: 1;
}

.login-portal .back:hover {
    color: var(--blue);
}

.login {
    width: 100%;
    max-width: 416px;
}

.hello {
    font-size: 12px;
    font-weight: 800;
    color: var(--blue);
    letter-spacing: 1.5px;
    margin-bottom: 13px;
}

.login h2 {
    font: 800 clamp(29px, 2.65vw, 40px) / 1.2 Manrope, 'Plus Jakarta Sans', sans-serif;
    letter-spacing: -1.5px;
    margin: 0 0 12px;
}

.lead {
    color: #7a8a9f;
    line-height: 1.8;
    font-size: 14px;
    margin: 0 0 34px;
}

.field {
    margin-bottom: 20px;
}

.field-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 9px;
}

.field label {
    font-size: 12px;
    font-weight: 800;
    color: #263d5b;
}

.input-wrap {
    height: 53px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: white;
    display: flex;
    align-items: center;
    padding: 0 15px;
    gap: 11px;
    transition: 0.2s;
    box-shadow: 0 1px 2px #20395703;
}

.input-wrap:focus-within {
    border-color: #147fd6;
    box-shadow: 0 0 0 4px #0e8cdd12;
}

.input-wrap svg {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    color: #8b9caf;
}

.input-wrap input {
    outline: 0;
    border: 0;
    background: none;
    width: 100%;
    font-size: 13px;
    color: var(--ink);
}

.input-wrap input::placeholder {
    color: #a6b1c0;
}

.input-wrap input:disabled {
    opacity: 0.7;
}

.eye {
    border: 0;
    background: transparent;
    display: grid;
    place-items: center;
    padding: 4px;
}

.eye svg {
    color: #6c839e;
}

.login-portal .small-link {
    display: block;
    width: 100%;
    margin-top: 12px;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.2;
    color: #086ed2;
    text-align: center;
    border: 0;
    background: transparent;
    padding: 0;
}

.login-portal .small-link:hover {
    text-decoration: underline;
}

.between {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    margin: 4px 0 27px;
}

.remember {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 12px;
    color: #61758e;
    cursor: pointer;
}

.remember input {
    accent-color: #096fd4;
    width: 15px;
    height: 15px;
}

.secure-note {
    color: #9daaba;
    font-size: 11px;
}

.submit {
    width: 100%;
    background: linear-gradient(105deg, #0756bd, #088cdd);
    color: white;
    border: 0;
    border-radius: 12px;
    padding: 16px;
    font-weight: 800;
    font-size: 13px;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 10px;
    box-shadow: 0 12px 25px #0872d327;
    transition: transform 0.2s, box-shadow 0.2s;
}

.submit:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 16px 28px #0872d339;
}

.submit:disabled {
    opacity: 0.75;
    cursor: default;
}

.submit svg {
    width: 17px;
    height: 17px;
}

.spin {
    width: 16px;
    height: 16px;
    border: 2px solid #ffffff55;
    border-top-color: #fff;
    border-radius: 50%;
    animation: spin 1s linear infinite;
}

.alert {
    border-radius: 9px;
    padding: 12px 14px;
    font-size: 12px;
    line-height: 1.65;
    margin-bottom: 19px;
}

.alert.err {
    border: 1px solid #ffcece;
    background: #fff1f0;
    color: #a52e2e;
}

.alert.ok {
    border: 1px solid #a5e6d8;
    background: #eaffe9;
    color: #126e55;
}

.separator {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 27px 0;
    color: #a6b2c3;
    font-size: 11px;
}

.separator::before,
.separator::after {
    content: '';
    height: 1px;
    background: #e0e6f0;
    flex: 1;
}

.register {
    background: white;
    border: 1px solid #dbe6f0;
    border-radius: 11px;
    padding: 15px;
    text-align: center;
    font-size: 12px;
    color: #73859c;
}

.register strong {
    color: #086ed2;
}

.register-link {
    border: 0;
    background: transparent;
    padding: 0;
    color: inherit;
    font-weight: 700;
}

.register-link:hover {
    text-decoration: underline;
}

.support {
    margin-top: 38px;
    padding-top: 20px;
    border-top: 1px solid var(--line);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.support .help {
    display: flex;
    align-items: center;
    gap: 10px;
}

.help-ico {
    width: 35px;
    height: 35px;
    background: #e5f2fc;
    color: #1378ce;
    border-radius: 10px;
    display: grid;
    place-items: center;
    font-size: 18px;
}

.support h4 {
    font-size: 12px;
    margin: 0 0 3px;
}

.support p {
    color: #8a9aab;
    font-size: 11px;
    margin: 0;
}

.support a {
    font-size: 11px;
    font-weight: 800;
    color: #0871d3;
    white-space: nowrap;
}

.mobile-foot {
    color: #8d9eb0;
    font-size: 11px;
    margin-top: 30px;
}

@keyframes spin {
    to {
        transform: rotate(360deg);
    }
}

@media (max-width: 1050px) {
    .layout {
        grid-template-columns: 1fr 1fr;
    }

    .showcase {
        padding: 38px 32px 28px;
    }

    .hero h1 {
        font-size: 34px;
    }
    .showcase::before,
    .host {
        width: min(520px, 92%);
        height: min(520px, 68vh);
    }

    .side {
        padding: 60px 35px;
    }
}

@media (max-width: 760px) {
    .layout {
        display: block;
    }

    .showcase {
        min-height: unset;
        padding: 20px 24px 25px;
    }

    .showcase .hero,
    .showcase .benefits,
    .showcase .show-bottom,
    .showcase .host {
        display: none;
    }

    .brand {
        font-size: 21px;
    }

    .brand-symbol {
        width: 34px;
        height: 34px;
    }

    .top-link {
        display: none;
    }

    .side {
        min-height: calc(100vh - 79px);
        padding: 80px 25px 25px;
        justify-content: flex-start;
    }

    .login-portal .back {
        top: 16px;
        right: 18px;
        font-size: 10px;
    }

    .login h2 {
        font-size: 30px;
    }

    .lead {
        margin-bottom: 26px;
    }
}

@media (max-width: 380px) {
    .side {
        padding-left: 18px;
        padding-right: 18px;
    }

    .back {
        right: 18px;
    }
}
</style>
