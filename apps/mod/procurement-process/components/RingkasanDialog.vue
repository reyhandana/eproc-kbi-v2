<script setup>
/**
 * Dialog "Ringkasan Pengadaan" — panduan singkat untuk PIC: posisi tahapan, perhatian, angka kunci, dan fakta penting.
 * Detail lengkap tetap di Detail Paket.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import ProgressBar from 'primevue/progressbar';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** Visibilitas dialog (v-model:visible). */
  visible: { type: Boolean, default: false },
  /** Header paket: { paket_kode, paket_judul, metode_nama }. */
  paket: { type: Object, default: null },
  /** Bundel ringkasan dari proses_get. */
  ringkasan: { type: Object, default: null },
});

const emit = defineEmits(['update:visible', 'open-detail']);

// Formatter tampilan bersama.
const { formatDate, formatRupiah, formatNumber } = useUtils();

/** Nama status tahap untuk pengguna. */
const STATUS_LABEL = { pending: 'Menunggu', ongoing: 'Sedang berjalan', closed: 'Selesai', skipped: 'Dilewati' };

/** Ubah slug/kode jadi label tampilan ("harga-satuan" → "Harga satuan"). */
function humanize(v) {
  if (v == null || v === '') return null;
  const s = String(v).replace(/[_-]+/g, ' ').trim();
  if (!s) return null;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Tanggal singkat atau em dash. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}

/** Rupiah atau em dash bila kosong. */
function rp(v) {
  return v == null ? '—' : formatRupiah(v);
}

/** Rentang tanggal tahap. */
function rentang(t) {
  if (!t || (!t.mulai && !t.selesai)) return 'Jadwal belum diisi';
  return `${tgl(t.mulai)} – ${tgl(t.selesai)}`;
}

/** Inisial nama untuk avatar kecil. */
function inisial(nama) {
  const parts = String(nama || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Selisih hari (bulat) dari hari ini ke tanggal; negatif = sudah lewat. */
function selisihHari(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

/** Bagian ringkasan (aman bila belum dimuat). */
const r = computed(() => props.ringkasan ?? {});
/** Tahap aktif / berikutnya. */
const aktif = computed(() => r.value.jadwal?.aktif ?? null);
const berikut = computed(() => r.value.jadwal?.berikut ?? null);
/** PIC utama tim. */
const picUtama = computed(() => (r.value.tim ?? []).find((t) => t.pic_utama) ?? null);

/** Persen tahap selesai. */
const progressPct = computed(() => {
  const total = Number(r.value.jadwal?.total_tahap ?? 0);
  const done = Number(r.value.jadwal?.selesai ?? 0);
  return total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
});

/** Subjudul dialog: kode · metode · unit. */
const subtitle = computed(() => {
  const parts = [
    props.paket?.paket_kode,
    props.paket?.metode_nama,
    r.value.identitas?.jenis_pengadaan_nama,
    r.value.identitas?.unit_nama,
  ].filter(Boolean);
  return parts.join(' · ') || 'Panduan singkat untuk PIC pengadaan';
});

/** Teks sisa waktu tahap aktif. */
const sisaWaktu = computed(() => {
  const d = selisihHari(aktif.value?.selesai);
  if (d == null) return null;
  if (d < 0) return { text: `Terlambat ${Math.abs(d)} hari`, tone: 'danger' };
  if (d === 0) return { text: 'Berakhir hari ini', tone: 'warn' };
  return { text: `Berakhir ${d} hari lagi`, tone: d <= 2 ? 'warn' : 'ok' };
});

/** Hal yang perlu diperhatikan PIC (maks. 4, urut kepentingan). */
const perhatian = computed(() => {
  const out = [];
  const d = r.value;
  if (!d.jadwal) return out;
  if (!d.jadwal.total_tahap) out.push({ tone: 'warn', text: 'Paket belum memiliki jadwal tahapan.' });
  if (sisaWaktu.value?.tone === 'danger' && aktif.value) {
    out.push({ tone: 'danger', text: `Tahap “${aktif.value.tahap_nama}” terlambat — segera tuntaskan atau sesuaikan jadwal.` });
  } else if (sisaWaktu.value?.tone === 'warn' && aktif.value) {
    out.push({ tone: 'warn', text: `Tahap “${aktif.value.tahap_nama}” ${sisaWaktu.value.text.toLowerCase()}.` });
  }
  if (!picUtama.value) out.push({ tone: 'warn', text: 'PIC utama pengadaan belum ditetapkan.' });
  if (!d.anggaran?.hps) out.push({ tone: 'warn', text: 'HPS belum terisi.' });
  if (!d.lingkup?.jumlah_item) out.push({ tone: 'warn', text: 'Belum ada item pengadaan.' });
  if (d.jadwal.total_tahap && d.jadwal.selesai === 0 && !(d.penyedia?.diundang || d.penyedia?.mendaftar)) {
    out.push({ tone: 'info', text: 'Belum ada penyedia yang diundang atau mendaftar.' });
  }
  return out.slice(0, 4);
});

/** Empat angka kunci untuk strip KPI. */
const kpis = computed(() => [
  { label: 'HPS', value: rp(r.value.anggaran?.hps), hint: r.value.anggaran?.pagu != null ? `Pagu ${rp(r.value.anggaran.pagu)}` : null },
  {
    label: 'Item',
    value: String(r.value.lingkup?.jumlah_item ?? 0),
    hint: `${formatNumber(r.value.lingkup?.total_qty ?? 0)} unit`,
  },
  {
    label: 'Penyedia',
    value: String(r.value.penyedia?.diundang ?? 0),
    hint: `${r.value.penyedia?.mendaftar ?? 0} mendaftar`,
  },
  {
    label: 'Progres',
    value: `${progressPct.value}%`,
    hint: `${r.value.jadwal?.selesai ?? 0} dari ${r.value.jadwal?.total_tahap ?? 0} tahap`,
  },
]);

/** Baris fakta penting (label / nilai), hanya yang terisi. */
const fakta = computed(() => {
  const id = r.value.identitas ?? {};
  const rows = [
    { label: 'Jenis kontrak', value: humanize(id.jenis_kontrak) },
    { label: 'Lokasi', value: id.lokasi },
    { label: 'Sumber anggaran', value: id.sumber_anggaran },
    { label: 'Kode anggaran', value: id.kode_anggaran },
    { label: 'TKDN', value: r.value.anggaran?.tkdn != null ? `${r.value.anggaran.tkdn}%` : null },
    { label: 'Klasifikasi usaha', value: id.klasifikasi_usaha },
    {
      label: 'Persyaratan',
      value: r.value.persyaratan?.total
        ? `${r.value.persyaratan.total} dipilih (${r.value.persyaratan.wajib} wajib)`
        : 'Belum dipilih',
    },
    {
      label: 'Dokumen',
      value: r.value.dokumen?.total ? `${r.value.dokumen.total} terlampir` : 'Belum ada',
    },
    { label: 'Tahun anggaran', value: id.tahun_anggaran ? `TA ${id.tahun_anggaran}` : null },
    { label: 'Tender ulang', value: id.tender_ke > 1 ? `Ke-${id.tender_ke}` : null },
  ];
  return rows.filter((x) => x.value != null && x.value !== '');
});

/** Item lingkup (maks. 3) untuk daftar ringkas. */
const itemPreview = computed(() => (r.value.lingkup?.item ?? []).slice(0, 3));

/** Judul tahap aktif untuk hero. */
const panduanJudul = computed(() => {
  if (!r.value.jadwal?.total_tahap) return 'Belum ada tahapan';
  if (!aktif.value) return 'Semua tahapan selesai';
  return aktif.value.tahap_nama;
});

/** Tutup dialog. */
function close() {
  emit('update:visible', false);
}

/** Buka detail paket lalu tutup dialog. */
function openDetail() {
  emit('open-detail');
  close();
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="primary"
    icon="pi pi-compass"
    title="Ringkasan Pengadaan"
    :subtitle="subtitle"
    width="min(40rem, 96vw)"
    dialog-class="pp-rs-dialog"
    @update:visible="emit('update:visible', $event)"
  >
    <div v-if="!ringkasan" class="pp-rs-empty">Ringkasan belum tersedia.</div>

    <div v-else class="pp-rs">
      <!-- Hero: posisi tahap -->
      <section class="pp-rs-hero" aria-label="Posisi tahapan">
        <div class="pp-rs-hero-top">
          <div class="pp-rs-hero-text">
            <span class="pp-rs-eyebrow">
              <template v-if="aktif">Tahap {{ aktif.no }} dari {{ ringkasan.jadwal.total_tahap }} · {{ STATUS_LABEL[aktif.status] || aktif.status }}</template>
              <template v-else>Posisi tahapan</template>
            </span>
            <h3 class="pp-rs-hero-title">{{ panduanJudul }}</h3>
            <p v-if="aktif" class="pp-rs-hero-sub">
              <i class="pi pi-calendar" aria-hidden="true"></i>
              <span>{{ rentang(aktif) }}</span>
              <span v-if="sisaWaktu" class="pp-rs-chip" :class="`pp-rs-chip--${sisaWaktu.tone}`">{{ sisaWaktu.text }}</span>
            </p>
            <p v-if="berikut" class="pp-rs-hero-next">
              Berikutnya: <strong>{{ berikut.tahap_nama }}</strong>
              <span class="pp-rs-muted"> · {{ rentang(berikut) }}</span>
            </p>
          </div>
          <div class="pp-rs-hero-pct" :title="`${ringkasan.jadwal.selesai} dari ${ringkasan.jadwal.total_tahap} tahap selesai`">
            <strong>{{ progressPct }}%</strong>
            <span>selesai</span>
          </div>
        </div>
        <ProgressBar :value="progressPct" :show-value="false" class="pp-rs-bar" />
      </section>

      <!-- Perhatian -->
      <section v-if="perhatian.length" class="pp-rs-attn" aria-label="Perlu diperhatikan">
        <div class="pp-rs-attn-head">
          <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
          <span>Perlu diperhatikan</span>
        </div>
        <ul>
          <li v-for="(p, i) in perhatian" :key="i" :class="`pp-rs-attn-li--${p.tone}`">{{ p.text }}</li>
        </ul>
      </section>

      <!-- KPI strip -->
      <section class="pp-rs-kpi" aria-label="Angka kunci">
        <article v-for="(k, i) in kpis" :key="i" class="pp-rs-kpi-item">
          <span class="pp-rs-eyebrow">{{ k.label }}</span>
          <strong>{{ k.value }}</strong>
          <span v-if="k.hint" class="pp-rs-muted">{{ k.hint }}</span>
        </article>
      </section>

      <!-- Fakta + item + tim -->
      <div class="pp-rs-body">
        <section v-if="fakta.length" class="pp-rs-block">
          <h4 class="pp-rs-block-title">Informasi penting</h4>
          <dl class="pp-rs-dl">
            <div v-for="(f, i) in fakta" :key="i">
              <dt>{{ f.label }}</dt>
              <dd>{{ f.value }}</dd>
            </div>
          </dl>
        </section>

        <section v-if="itemPreview.length" class="pp-rs-block">
          <h4 class="pp-rs-block-title">Lingkup item</h4>
          <ul class="pp-rs-items">
            <li v-for="(it, i) in itemPreview" :key="i">
              <span class="pp-rs-item-name">{{ it.nama }}</span>
              <span v-if="it.qty != null" class="pp-rs-muted">{{ formatNumber(it.qty) }} {{ it.satuan || '' }}</span>
            </li>
          </ul>
          <p v-if="(ringkasan.lingkup?.jumlah_item ?? 0) > itemPreview.length" class="pp-rs-more">
            +{{ ringkasan.lingkup.jumlah_item - itemPreview.length }} item lainnya — lihat Detail Paket
          </p>
        </section>

        <section class="pp-rs-block">
          <h4 class="pp-rs-block-title">Tim pengadaan</h4>
          <ul v-if="ringkasan.tim?.length" class="pp-rs-people">
            <li v-for="(u, i) in ringkasan.tim" :key="i">
              <span class="pp-rs-av" aria-hidden="true">{{ inisial(u.nama) }}</span>
              <span class="pp-rs-person">
                <strong>{{ u.nama }}</strong>
                <span class="pp-rs-muted">{{ u.pic_utama ? 'PIC utama' : humanize(u.peran) || 'Anggota' }}</span>
              </span>
            </li>
          </ul>
          <p v-else class="pp-rs-muted">Belum ada anggota tim.</p>
        </section>

        <section v-if="ringkasan.identitas?.deskripsi || ringkasan.identitas?.catatan" class="pp-rs-block">
          <h4 class="pp-rs-block-title">Catatan</h4>
          <p v-if="ringkasan.identitas.deskripsi" class="pp-rs-note">{{ ringkasan.identitas.deskripsi }}</p>
          <p v-if="ringkasan.identitas.catatan" class="pp-rs-note">{{ ringkasan.identitas.catatan }}</p>
        </section>
      </div>
    </div>

    <template #footer>
      <Button label="Tutup" severity="secondary" outlined size="small" @click="close" />
      <Button label="Buka Detail Paket" icon="pi pi-eye" size="small" @click="openDetail" />
    </template>
  </AppModalDialog>
</template>
