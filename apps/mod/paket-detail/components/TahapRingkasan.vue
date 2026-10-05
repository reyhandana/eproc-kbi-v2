<script setup>
/**
 * Ringkasan data nyata satu tahap (hasil tahap_get) — tampilan baca; proses lengkap ada di modul proses.
 */
import { useUtils } from '@/composables/useUtils';

defineProps({
  /** Hasil tahap_get. */
  data: { type: Object, required: true },
});

// Formatter tampilan SSOT
const { formatDate, formatRupiah } = useUtils();

/** Tanggal pendek atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}
/** Tanggal + jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}
/** Rupiah atau strip. */
function rp(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}
/** Teks kosong → strip. */
function dash(v) {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}
</script>

<template>
  <!-- ── Pengumuman ── -->
  <div v-if="data.tahap_kode === 'pengumuman'">
    <dl class="pl-d-dl">
      <dt>Tanggal diumumkan</dt><dd>{{ tgl(data.detail?.paket_tanggal_publish) }}</dd>
      <dt>Mulai</dt><dd>{{ tgl(data.detail?.paket_tanggal_mulai) }}</dd>
      <dt>Selesai</dt><dd>{{ tgl(data.detail?.paket_tanggal_selesai) }}</dd>
      <dt>Deskripsi</dt><dd>{{ dash(data.deskripsi) }}</dd>
    </dl>
    <h3 class="pd-sub">Persyaratan</h3>
    <p v-if="!data.persyaratan?.length" class="pd-empty">Belum ada persyaratan.</p>
    <ul v-else class="pd-list">
      <li v-for="(p, i) in data.persyaratan" :key="i">{{ p.nama }}<small v-if="p.wajib"> (wajib)</small></li>
    </ul>
    <h3 class="pd-sub">Dokumen pengadaan</h3>
    <p v-if="!data.dokumen?.length" class="pd-empty">Belum ada dokumen yang dipublikasikan.</p>
    <ul v-else class="pd-list">
      <li v-for="d in data.dokumen" :key="d.paket_dokumen_id">{{ d.paket_dokumen_label || d.paket_dokumen_nama || d.paket_dokumen_jenis }}</li>
    </ul>
  </div>

  <!-- ── Undangan ── -->
  <div v-else-if="data.tahap_kode === 'undangan'">
    <h3 class="pd-sub">Penyedia diundang ({{ data.diundang?.length ?? 0 }})</h3>
    <p v-if="!data.diundang?.length" class="pd-empty">Belum ada penyedia yang diundang.</p>
    <table v-else class="pd-table">
      <thead><tr><th>Penyedia</th><th>Sumber</th><th>Diundang pada</th></tr></thead>
      <tbody>
        <tr v-for="u in data.diundang" :key="u.vendor_id"><td>{{ u.vendor_nama }}</td><td>{{ dash(u.sumber) }}</td><td>{{ tglJam(u.diundang_pada) }}</td></tr>
      </tbody>
    </table>
    <h3 class="pd-sub">Kandidat penyedia ({{ data.kandidat?.length ?? 0 }})</h3>
    <p v-if="!data.kandidat?.length" class="pd-empty">Belum ada kandidat penyedia pada paket ini.</p>
    <ul v-else class="pd-list"><li v-for="k in data.kandidat" :key="k.vendor_id">{{ k.vendor_nama }}</li></ul>
  </div>

  <!-- ── Aanwijzing ── -->
  <div v-else-if="data.tahap_kode === 'aanwijzing'">
    <p v-if="!data.aanwijzing" class="pd-empty">Jadwal aanwijzing belum dibuat.</p>
    <template v-else>
      <dl class="pl-d-dl">
        <dt>Jadwal</dt><dd>{{ tglJam(data.aanwijzing.jadwal) }}</dd>
        <dt>Lokasi</dt><dd>{{ dash(data.aanwijzing.lokasi) }}</dd>
        <dt>Kehadiran</dt><dd>{{ data.hadir }} dari {{ data.presensi?.length ?? 0 }} penyedia</dd>
        <dt>Notulen</dt><dd><a v-if="data.aanwijzing.notulen_url" :href="data.aanwijzing.notulen_url" target="_blank" rel="noopener">Lihat notulen</a><template v-else>Belum ada</template></dd>
      </dl>
      <h3 class="pd-sub">Tanya jawab terbaru</h3>
      <p v-if="!data.tanya_jawab?.length" class="pd-empty">Belum ada pertanyaan.</p>
      <table v-else class="pd-table">
        <thead><tr><th>Penyedia</th><th>Pertanyaan</th><th>Jawaban</th></tr></thead>
        <tbody>
          <tr v-for="(q, i) in data.tanya_jawab" :key="i"><td>{{ q.vendor_nama }}</td><td>{{ q.pertanyaan }}</td><td>{{ dash(q.jawaban) }}</td></tr>
        </tbody>
      </table>
    </template>
  </div>

  <!-- ── Penawaran harga ── -->
  <div v-else-if="data.tahap_kode === 'penawaran_harga'">
    <p v-if="!data.ronde?.length" class="pd-empty">Belum ada ronde penawaran.</p>
    <template v-for="r in data.ronde" :key="r.bidding_ronde_id">
      <h3 class="pd-sub">{{ r.label || `Ronde ${r.urutan}` }} — {{ dash(r.status) }} ({{ r.penawaran?.length ?? 0 }} penawaran)</h3>
      <table v-if="r.penawaran?.length" class="pd-table">
        <thead><tr><th>Penyedia</th><th>Harga</th><th>Dikirim</th></tr></thead>
        <tbody>
          <tr v-for="p in r.penawaran" :key="p.vendor_id">
            <td>{{ p.vendor_nama }}</td>
            <td>{{ p.harga_terlihat ? rp(p.bidding_submission_harga) : 'Tertutup (belum dibuka)' }}</td>
            <td>{{ tglJam(p.bidding_submission_dikirim_pada) }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>

  <!-- ── Evaluasi teknis ── -->
  <div v-else-if="data.tahap_kode === 'evaluasi_teknis'">
    <h3 class="pd-sub">Peringkat hasil evaluasi</h3>
    <p v-if="!data.hasil?.length" class="pd-empty">Hasil evaluasi belum dihitung.</p>
    <table v-else class="pd-table">
      <thead><tr><th>Peringkat</th><th>Penyedia</th><th>Nilai akhir</th></tr></thead>
      <tbody><tr v-for="h in data.hasil" :key="h.vendor_id"><td>{{ h.rank }}</td><td>{{ h.vendor_nama }}</td><td>{{ h.nilai }}</td></tr></tbody>
    </table>
    <h3 class="pd-sub">Skor yang sudah diinput</h3>
    <p v-if="!data.skor?.length" class="pd-empty">Belum ada skor.</p>
    <table v-else class="pd-table">
      <thead><tr><th>Penyedia</th><th>Jumlah skor</th><th>Rata-rata</th></tr></thead>
      <tbody><tr v-for="s in data.skor" :key="s.vendor_id"><td>{{ s.vendor_nama }}</td><td>{{ s.jumlah_skor }}</td><td>{{ s.rata_rata }}</td></tr></tbody>
    </table>
  </div>

  <!-- ── Klarifikasi / negosiasi ── -->
  <div v-else-if="data.tahap_kode === 'klarifikasi_negosiasi'">
    <p v-if="!data.negosiasi?.length" class="pd-empty">Belum ada negosiasi.</p>
    <table v-else class="pd-table">
      <thead><tr><th>Penyedia</th><th>Ronde</th><th>Penawaran</th><th>Harga akhir</th><th>Persetujuan</th></tr></thead>
      <tbody>
        <tr v-for="(n, i) in data.negosiasi" :key="i">
          <td>{{ n.vendor_nama }}</td><td>{{ n.ronde }}</td><td>{{ rp(n.penawaran) }}</td><td>{{ rp(n.harga_akhir) }}</td><td>{{ dash(n.status_approval) }}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <!-- ── Penetapan pemenang ── -->
  <div v-else-if="data.tahap_kode === 'penetapan_pemenang'">
    <p v-if="!data.penetapan" class="pd-empty">Pemenang belum ditetapkan.</p>
    <dl v-else class="pl-d-dl">
      <dt>Status</dt><dd>{{ dash(data.penetapan.status) }}</dd>
      <dt>Pemenang</dt><dd>{{ dash(data.penetapan.pemenang_nama) }}</dd>
      <dt>Dasar peringkat</dt><dd>{{ dash(data.penetapan.dasar_ranking) }}</dd>
      <dt>Diperbarui</dt><dd>{{ tglJam(data.penetapan.updated_at) }}</dd>
    </dl>
  </div>

  <!-- ── Masa sanggah ── -->
  <div v-else-if="data.tahap_kode === 'masa_sanggah'">
    <p v-if="!data.sanggah?.length" class="pd-empty">Belum ada sanggahan.</p>
    <table v-else class="pd-table">
      <thead><tr><th>Penyedia</th><th>Alasan</th><th>Status</th><th>Diajukan</th></tr></thead>
      <tbody>
        <tr v-for="s in data.sanggah" :key="s.sanggah_id"><td>{{ s.vendor_nama }}</td><td>{{ s.alasan }}</td><td>{{ dash(s.status) }}</td><td>{{ tgl(s.created_at) }}</td></tr>
      </tbody>
    </table>
  </div>

  <!-- ── PO/SPK ── -->
  <div v-else-if="data.tahap_kode === 'po_spk'">
    <p v-if="!data.po_spk?.length" class="pd-empty">Belum ada PO/SPK.</p>
    <table v-else class="pd-table">
      <thead><tr><th>Kontrak</th><th>Ruang lingkup</th><th>Nominal</th><th>Status</th></tr></thead>
      <tbody>
        <tr v-for="s in data.po_spk" :key="s.po_spk_id"><td>{{ dash(s.kontrak_nomor) }}</td><td>{{ dash(s.ruang_lingkup) }}</td><td>{{ rp(s.nominal) }}</td><td>{{ dash(s.status) }}</td></tr>
      </tbody>
    </table>
  </div>

  <!-- ── Kontrak ── -->
  <div v-else-if="data.tahap_kode === 'kontrak'">
    <p v-if="!data.kontrak" class="pd-empty">Kontrak belum dibuat.</p>
    <dl v-else class="pl-d-dl">
      <dt>Nomor</dt><dd>{{ dash(data.kontrak.nomor) }}</dd>
      <dt>Penyedia</dt><dd>{{ dash(data.kontrak.vendor_nama) }}</dd>
      <dt>Nilai</dt><dd>{{ rp(data.kontrak.nilai) }}</dd>
      <dt>Periode</dt><dd>{{ tgl(data.kontrak.mulai) }} – {{ tgl(data.kontrak.selesai) }}</dd>
      <dt>Status</dt><dd>{{ dash(data.kontrak.status) }}</dd>
    </dl>
  </div>

  <!-- ── Generik ── -->
  <p v-else class="pd-empty">Tahap ini tidak memiliki ringkasan data tambahan.</p>
</template>
