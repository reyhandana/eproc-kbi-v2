<script setup>
/**
 * Dialog registrasi vendor mandiri (halaman login): tipe Badan Usaha / Perorangan dengan isian berbeda.
 * Sukses → akun (email + password acak) dikirim ke email; bila email tak terkirim, password tampil sekali.
 * Memakai AppFormDialog (standar dialog input — skill fw-form-dialog-standard).
 */
import { computed, ref, watch } from 'vue';
import axios from 'axios';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import RadioButton from 'primevue/radiobutton';
import Textarea from 'primevue/textarea';
import { buildPublicBody } from '@/utils/publicRequest';
import { unwrapApiBody } from '@/utils/crypto';
import { formatUserFacingError } from '@/utils/userErrors';
import { useToast } from '@/composables/useToast';

const props = defineProps({
  /** Visibilitas (v-model:visible). */
  visible: { type: Boolean, default: false },
  /** Captcha login aktif di server. */
  captcha: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible', 'registered']);

const toast = useToast();

/** Isian form (kunci = payload API). */
const form = ref(emptyForm());
/** Sedang mengirim + galat di dalam dialog. */
const saving = ref(false);
const error = ref('');
/** Captcha: pertanyaan, token, jawaban. */
const captchaQuestion = ref('');
const captchaToken = ref('');
const captchaAnswer = ref('');
/** Dialog sukses + hasil (email_sent, password cadangan). */
const showSuccess = ref(false);
const result = ref({ email: '', email_sent: true, password: '', resent: false });
/** Dialog teks kebijakan / syarat ketentuan. */
const showPolicy = ref(false);
const policyKind = ref('policy');

/** Isian awal. */
function emptyForm() {
  return {
    tipe: 'badan',
    pj_nama: '',
    pj_telp: '',
    perusahaan_nama: '',
    perusahaan_alamat: '',
    perusahaan_telp: '',
    email: '',
    setuju_policy: false,
    setuju_terms: false,
    website: '',
  };
}

/** Badan Usaha memuat isian perusahaan. */
const isBadan = computed(() => form.value.tipe === 'badan');

/** Isian wajib per tipe (untuk kelengkapan & validasi awal). */
const requiredKeys = computed(() =>
  isBadan.value
    ? ['pj_nama', 'pj_telp', 'perusahaan_nama', 'perusahaan_alamat', 'perusahaan_telp', 'email']
    : ['pj_nama', 'pj_telp', 'email'],
);
/** Persen kelengkapan: isian wajib + dua persetujuan. */
const percent = computed(() => {
  const keys = requiredKeys.value;
  const done = keys.filter((k) => String(form.value[k]).trim() !== '').length + (form.value.setuju_policy ? 1 : 0) + (form.value.setuju_terms ? 1 : 0);
  return Math.round((done / (keys.length + 2)) * 100);
});
/** Semua wajib terisi + persetujuan + captcha bila aktif. */
const valid = computed(() => percent.value === 100 && (!props.captcha || String(captchaAnswer.value).trim() !== ''));

/** Baris ringkasan kanan. */
const summaryRows = computed(() => [
  { icon: 'pi pi-briefcase', label: 'Tipe Vendor', value: isBadan.value ? 'Badan Usaha' : 'Perorangan' },
  { icon: 'pi pi-user', label: 'Penanggung Jawab', value: form.value.pj_nama },
  ...(isBadan.value ? [{ icon: 'pi pi-building', label: 'Perusahaan', value: form.value.perusahaan_nama }] : []),
  { icon: 'pi pi-envelope', label: 'Email', value: form.value.email },
]);

/** Muat captcha login bila aktif. */
async function loadCaptcha() {
  if (!props.captcha) return;
  try {
    const res = await axios.get('/api/auth/login-captcha');
    const body = await unwrapApiBody(res.data);
    captchaQuestion.value = body?.question ?? '';
    captchaToken.value = body?.token ?? '';
    captchaAnswer.value = '';
  } catch {
    captchaQuestion.value = '';
  }
}

/** Reset form setiap dialog dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (v) {
      form.value = emptyForm();
      error.value = '';
      void loadCaptcha();
    }
  },
);

/** Buka teks kebijakan / syarat ketentuan. */
function openPolicy(kind) {
  policyKind.value = kind;
  showPolicy.value = true;
}

/** Kirim registrasi. */
async function submit() {
  error.value = '';
  if (!valid.value) {
    error.value = 'Lengkapi semua isian wajib dan setujui vendor policy serta terms & conditions.';
    return;
  }
  saving.value = true;
  try {
    const inner = { ...form.value };
    if (props.captcha) {
      inner.captcha_token = captchaToken.value;
      inner.captcha_answer = captchaAnswer.value;
    }
    const res = await axios.post('/api/auth/register-vendor', await buildPublicBody(inner), { withCredentials: true });
    const body = await unwrapApiBody(res.data);
    result.value = { email: body.email, email_sent: Boolean(body.email_sent), password: body.password ?? '', resent: Boolean(body.resent) };
    emit('update:visible', false);
    showSuccess.value = true;
    emit('registered', body.email);
  } catch (e) {
    error.value = formatUserFacingError(e.response?.data ?? e);
    if (props.captcha) await loadCaptcha();
  } finally {
    saving.value = false;
  }
}

/** Salin password cadangan. */
async function copyPassword() {
  try {
    await navigator.clipboard.writeText(result.value.password);
    toast.success('Password disalin.');
  } catch {
    toast.info('Salin manual password di atas.');
  }
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-user-plus"
    title="Registrasi Vendor"
    badge="Akun Baru"
    subtitle="Isi data singkat — kredensial masuk dikirim ke email Anda."
    save-label="Daftar"
    :saving="saving"
    :error="error"
    :percent="percent"
    :valid="valid"
    :summary-rows="summaryRows"
    summary-title="Ringkasan Registrasi"
    summary-subtitle="Periksa kembali sebelum mendaftar."
    info="Setelah mendaftar, masuk dengan email dan password yang dikirim, lalu lengkapi data penyedia (NIB, izin, dokumen) untuk diverifikasi."
    width="min(60rem, 96vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="submit"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-briefcase"></i></span>
        <div>
          <h3 class="afd-section-title">Tipe Vendor</h3>
          <p class="afd-section-hint">Pilih sesuai bentuk usaha Anda.</p>
        </div>
      </div>
      <div class="afd-check" role="radiogroup" aria-label="Tipe vendor" style="gap: 1.5rem">
        <div class="afd-check"><RadioButton v-model="form.tipe" input-id="vr-badan" value="badan" /><label for="vr-badan">Badan Usaha</label></div>
        <div class="afd-check"><RadioButton v-model="form.tipe" input-id="vr-orang" value="perorangan" /><label for="vr-orang">Perorangan</label></div>
      </div>
    </section>

    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-user"></i></span>
        <div>
          <h3 class="afd-section-title">Informasi Pribadi</h3>
          <p class="afd-section-hint">Penanggung jawab akun.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="vr-pj-nama">Nama Penanggung Jawab <span class="afd-req">*</span></label>
          <InputText id="vr-pj-nama" v-model="form.pj_nama" size="small" class="w-full" autocomplete="name" />
        </div>
        <div class="afd-field">
          <label for="vr-pj-telp">No. Telp Penanggung Jawab <span class="afd-req">*</span></label>
          <InputText id="vr-pj-telp" v-model="form.pj_telp" size="small" class="w-full" inputmode="tel" autocomplete="tel" />
        </div>
        <div v-if="!isBadan" class="afd-field afd-span-2">
          <label for="vr-email">Alamat Email <span class="afd-req">*</span></label>
          <InputText id="vr-email" v-model="form.email" type="email" size="small" class="w-full" autocomplete="email" />
          <small class="afd-hint">Email dipakai sebagai nama pengguna untuk masuk.</small>
        </div>
      </div>
    </section>

    <section v-if="isBadan" class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-building"></i></span>
        <div>
          <h3 class="afd-section-title">Informasi Perusahaan</h3>
          <p class="afd-section-hint">Data perusahaan penyedia.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="vr-pr-nama">Nama Perusahaan <span class="afd-req">*</span></label>
          <InputText id="vr-pr-nama" v-model="form.perusahaan_nama" size="small" class="w-full" autocomplete="organization" />
        </div>
        <div class="afd-field">
          <label for="vr-pr-telp">No. Telp Perusahaan <span class="afd-req">*</span></label>
          <InputText id="vr-pr-telp" v-model="form.perusahaan_telp" size="small" class="w-full" inputmode="tel" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="vr-pr-alamat">Alamat Perusahaan <span class="afd-req">*</span></label>
          <Textarea id="vr-pr-alamat" v-model="form.perusahaan_alamat" rows="2" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="vr-email-b">Alamat Email <span class="afd-req">*</span></label>
          <InputText id="vr-email-b" v-model="form.email" type="email" size="small" class="w-full" autocomplete="email" />
          <small class="afd-hint">Email dipakai sebagai nama pengguna untuk masuk.</small>
        </div>
      </div>
    </section>

    <section class="afd-section">
      <div class="afd-check mb-2">
        <Checkbox v-model="form.setuju_policy" binary input-id="vr-policy" />
        <label for="vr-policy">Saya sudah membaca, memahami dan menyetujui <button type="button" class="afd-link" @click="openPolicy('policy')">vendor policy</button></label>
      </div>
      <div class="afd-check">
        <Checkbox v-model="form.setuju_terms" binary input-id="vr-terms" />
        <label for="vr-terms">Saya sudah membaca, memahami dan menyetujui <button type="button" class="afd-link" @click="openPolicy('terms')">terms &amp; conditions</button></label>
      </div>
      <div v-if="captcha" class="afd-field mt-3">
        <label for="vr-captcha">Verifikasi: {{ captchaQuestion || 'memuat…' }} <span class="afd-req">*</span></label>
        <InputText id="vr-captcha" v-model="captchaAnswer" size="small" class="w-full" autocomplete="off" />
      </div>
      <!-- Kolom perangkap bot: disembunyikan dari pengguna. -->
      <input v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position: absolute; left: -9999px; height: 0; width: 0; opacity: 0" />
    </section>
  </AppFormDialog>

  <!-- Teks vendor policy / terms (placeholder — ganti dengan teks resmi). -->
  <AppModalDialog v-model:visible="showPolicy" variant="info" icon="pi pi-file" :title="policyKind === 'policy' ? 'Vendor Policy' : 'Terms & Conditions'" subtitle="Ringkasan ketentuan" size="form">
    <div class="text-sm" style="line-height: 1.6">
      <template v-if="policyKind === 'policy'">
        <p>Penyedia wajib memberikan data yang benar, lengkap, dan dapat dipertanggungjawabkan, serta bersedia diverifikasi oleh perusahaan.</p>
        <p>Penyedia menjaga kerahasiaan dokumen pengadaan, tidak melakukan kolusi, dan mematuhi kode etik pengadaan.</p>
      </template>
      <template v-else>
        <p>Dengan mendaftar, Anda menyetujui penggunaan data untuk proses verifikasi dan pengadaan di sistem ini.</p>
        <p>Akun bersifat pribadi; Anda bertanggung jawab atas kerahasiaan password dan seluruh aktivitas pada akun.</p>
      </template>
    </div>
    <template #footer><Button label="Tutup" @click="showPolicy = false" /></template>
  </AppModalDialog>

  <!-- Hasil registrasi. -->
  <AppModalDialog v-model:visible="showSuccess" variant="success" icon="pi pi-check-circle" title="Registrasi Berhasil" subtitle="Akun vendor Anda sudah dibuat" size="md">
    <p v-if="result.email_sent" class="text-sm" style="line-height: 1.6">
      <template v-if="result.resent">Email <strong>{{ result.email }}</strong> sudah pernah mendaftar tetapi belum dipakai masuk, jadi akun yang sama dipakai dan <strong>password baru</strong> telah dikirim ulang.</template>
      <template v-else>Kredensial masuk telah dikirim ke <strong>{{ result.email }}</strong>.</template>
      Periksa kotak masuk (atau folder spam), lalu masuk dengan email dan password tersebut.
    </p>
    <template v-else>
      <p class="text-sm" style="line-height: 1.6">
        Email belum dapat dikirim. Simpan data masuk berikut — <strong>password hanya tampil sekali</strong>.
      </p>
      <div class="afd-section mt-2">
        <div><small>Email</small><div><strong>{{ result.email }}</strong></div></div>
        <div class="mt-2"><small>Password</small><div><strong style="font-family: monospace; font-size: 1.1rem">{{ result.password }}</strong></div></div>
        <Button label="Salin password" icon="pi pi-copy" size="small" severity="secondary" outlined class="mt-2" @click="copyPassword" />
      </div>
    </template>
    <template #footer><Button label="Mengerti" @click="showSuccess = false" /></template>
  </AppModalDialog>
</template>
