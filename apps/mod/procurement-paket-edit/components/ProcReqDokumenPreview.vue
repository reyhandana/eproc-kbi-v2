<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed } from 'vue';
import Button from 'primevue/button';
import { dokumenAksesLabel } from './dokumenAkses.js';
import { polaLabel } from './procReqStatus.js';
import RefStatusTag from './RefStatusTag.vue';

// ============================================================
// PROPS
// ============================================================
const props = defineProps({
  /** Nomor paket (atau teks otomatis). */
  nomor: { type: String, default: '—' },
  /** Status badge. */
  status: { type: String, default: 'draft' },
  /** Tanggal dokumen. */
  tanggal: { type: [Date, String, Number], default: null },
  /** Judul paket. */
  judul: { type: String, default: '' },
  /** Deskripsi / justifikasi. */
  deskripsi: { type: String, default: '' },
  /** Label pola. */
  pola: { type: String, default: 'pr_langsung' },
  /** Kategori. */
  kategori: { type: String, default: '' },
  /** Prioritas. */
  prioritas: { type: String, default: '' },
  /** Nama metode. */
  metodeLabel: { type: String, default: '' },
  /** Jenis pengadaan. */
  jenisLabel: { type: String, default: '' },
  /** Jenis kontrak. */
  kontrakLabel: { type: String, default: '' },
  /** Sumber anggaran. */
  sumberAnggaran: { type: String, default: '' },
  /** Kode anggaran. */
  kodeAnggaran: { type: String, default: '' },
  /** Unit / organisasi. */
  unitLabel: { type: String, default: '' },
  /** Tahun anggaran. */
  tahun: { type: [String, Number], default: '' },
  /** Lokasi. */
  lokasi: { type: String, default: '' },
  /** Nama Ketua tim (prop tetap picLabel untuk kompatibilitas). */
  picLabel: { type: String, default: '—' },
  /** Total HPS. */
  totalHps: { type: Number, default: 0 },
  /** Formatter tanggal. */
  formatDate: { type: Function, required: true },
  /** Formatter rupiah. */
  formatRupiah: { type: Function, required: true },
  /** Baris item paket. */
  items: { type: Array, default: () => [] },
  /** PR sumber [{ label }]. */
  sumberPr: { type: Array, default: () => [] },
  /** Jadwal tahap. */
  tahap: { type: Array, default: () => [] },
  /** Persyaratan. */
  persyaratan: { type: Array, default: () => [] },
  /** Dokumen. */
  dokumen: { type: Array, default: () => [] },
  /** Penyedia [{ vendor_nama, … }]. */
  vendors: { type: Array, default: () => [] },
  /** Tim [{ nama, jabatan }]. */
  tim: { type: Array, default: () => [] },
});

const emit = defineEmits(['print']);

// ============================================================
// COMPUTED
// ============================================================
/** Tanggal tampilan. */
const tanggalText = computed(() =>
  props.tanggal ? props.formatDate(props.tanggal, 'DM3Y') : '—',
);

/** Subtotal satu baris item. */
function subtotal(it) {
  const qty = Number((it.sources ?? [])[0]?.qty_alokasi ?? it.qty ?? 0);
  return Math.round(qty * Number(it.harga_satuan || 0) * 100) / 100;
}

/** Qty alokasi item. */
function qtyOf(it) {
  return Number((it.sources ?? [])[0]?.qty_alokasi ?? it.qty ?? 0);
}
</script>

<template>
  <div class="bp-doc-wrap">
    <div class="bp-doc-toolbar no-print">
      <div class="bp-doc-toolbar-text">
        <strong>Pratinjau dokumen paket</strong>
        <span>Model dokumen pengadaan — siap dicetak / PDF nanti.</span>
      </div>
      <Button
        label="Cetak"
        icon="pi pi-print"
        size="small"
        outlined
        aria-label="Cetak pratinjau dokumen"
        @click="emit('print')"
      />
    </div>

    <article id="bp-doc-print-root" class="bp-doc" aria-label="Dokumen paket pengadaan">
      <header class="bp-doc-head">
        <div class="bp-doc-kop">
          <p class="bp-doc-org">Dokumen Paket Pengadaan</p>
          <h1 class="bp-doc-title">{{ judul || '— tanpa judul —' }}</h1>
          <p class="bp-doc-sub">{{ deskripsi || 'Tidak ada uraian tambahan.' }}</p>
        </div>
        <div class="bp-doc-meta-side">
          <RefStatusTag :status="status" />
          <dl class="bp-doc-side-dl">
            <div>
              <dt>Nomor</dt>
              <dd>{{ nomor }}</dd>
            </div>
            <div>
              <dt>Tanggal</dt>
              <dd>{{ tanggalText }}</dd>
            </div>
            <div>
              <dt>Pola</dt>
              <dd>{{ polaLabel(pola) }}</dd>
            </div>
          </dl>
        </div>
      </header>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">1. Identitas paket</h2>
        <dl class="bp-doc-grid">
          <div><dt>Unit pengusul</dt><dd>{{ unitLabel || '—' }}</dd></div>
          <div><dt>Tahun anggaran</dt><dd>{{ tahun || '—' }}</dd></div>
          <div><dt>Kategori</dt><dd>{{ kategori || '—' }}</dd></div>
          <div><dt>Prioritas</dt><dd>{{ prioritas || '—' }}</dd></div>
          <div><dt>Metode pengadaan</dt><dd>{{ metodeLabel || '—' }}</dd></div>
          <div><dt>Jenis pengadaan</dt><dd>{{ jenisLabel || '—' }}</dd></div>
          <div><dt>Jenis kontrak</dt><dd>{{ kontrakLabel || '—' }}</dd></div>
          <div><dt>Lokasi</dt><dd>{{ lokasi || '—' }}</dd></div>
          <div><dt>Sumber anggaran</dt><dd>{{ sumberAnggaran || '—' }}</dd></div>
          <div><dt>Kode anggaran</dt><dd>{{ kodeAnggaran || '—' }}</dd></div>
          <div><dt>Ketua tim</dt><dd>{{ picLabel || '—' }}</dd></div>
          <div><dt>Total HPS</dt><dd class="bp-doc-money">{{ formatRupiah(totalHps) }}</dd></div>
        </dl>
      </section>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">2. Sumber Purchase Request</h2>
        <ul v-if="sumberPr.length" class="bp-doc-list">
          <li v-for="(p, i) in sumberPr" :key="p.request_id || i">{{ p.label || p.request_id || 'PR' }}</li>
        </ul>
        <p v-else class="bp-doc-empty">Belum ada PR sumber.</p>
      </section>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">3. Rincian item</h2>
        <div class="bp-doc-table-wrap">
          <table class="bp-doc-table">
            <thead>
              <tr>
                <th style="width: 2.5rem">No</th>
                <th>Nama &amp; spesifikasi</th>
                <th style="width: 5rem">Satuan</th>
                <th style="width: 5rem" class="num">Qty</th>
                <th style="width: 8rem" class="num">Harga</th>
                <th style="width: 8.5rem" class="num">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(it, i) in items" :key="it._key || i">
                <td>{{ i + 1 }}</td>
                <td>
                  <strong>{{ it.nama || '—' }}</strong>
                  <span v-if="it.spesifikasi" class="bp-doc-spec">{{ it.spesifikasi }}</span>
                </td>
                <td>{{ it.satuan || '—' }}</td>
                <td class="num">{{ qtyOf(it) }}</td>
                <td class="num">{{ formatRupiah(Number(it.harga_satuan || 0)) }}</td>
                <td class="num">{{ formatRupiah(subtotal(it)) }}</td>
              </tr>
              <tr v-if="!items.length">
                <td colspan="6" class="bp-doc-empty-cell">Belum ada item.</td>
              </tr>
            </tbody>
            <tfoot v-if="items.length">
              <tr>
                <td colspan="5" class="num"><strong>Total HPS</strong></td>
                <td class="num"><strong>{{ formatRupiah(totalHps) }}</strong></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">4. Jadwal tahapan</h2>
        <div v-if="tahap.length" class="bp-doc-table-wrap">
          <table class="bp-doc-table">
            <thead>
              <tr>
                <th style="width: 2.5rem">No</th>
                <th>Tahap</th>
                <th style="width: 8rem">Mulai</th>
                <th style="width: 8rem">Selesai</th>
                <th>Keterangan</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(t, i) in tahap" :key="t._key || i">
                <td>{{ i + 1 }}</td>
                <td>{{ t.nama || '—' }}</td>
                <td>{{ t.mulai ? formatDate(t.mulai, 'DM3Y') : '—' }}</td>
                <td>{{ t.selesai ? formatDate(t.selesai, 'DM3Y') : '—' }}</td>
                <td>{{ t.keterangan || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="bp-doc-empty">Belum ada jadwal tahapan.</p>
      </section>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">5. Persyaratan</h2>
        <ol v-if="persyaratan.length" class="bp-doc-ol">
          <li v-for="(s, i) in persyaratan" :key="s._key || i">
            <strong>{{ s.nama || '—' }}</strong>
            <span v-if="s.wajib" class="bp-doc-badge">Wajib</span>
            <span v-if="s.keterangan" class="bp-doc-spec">{{ s.keterangan }}</span>
          </li>
        </ol>
        <p v-else class="bp-doc-empty">Belum ada persyaratan.</p>
      </section>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">6. Dokumen pendukung</h2>
        <ul v-if="dokumen.length" class="bp-doc-list">
          <li v-for="(d, i) in dokumen" :key="d._key || i">
            <strong>{{ d.nama || d.jenis || 'Berkas' }}</strong>
            <span class="bp-doc-muted"> · {{ dokumenAksesLabel(d.akses) }}</span>
            <span v-if="d.nomor" class="bp-doc-muted"> · No. {{ d.nomor }}</span>
          </li>
        </ul>
        <p v-else class="bp-doc-empty">Belum ada dokumen.</p>
      </section>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">7. Penyedia diundang</h2>
        <ul v-if="vendors.length" class="bp-doc-list">
          <li v-for="(v, i) in vendors" :key="v.value || i">
            <strong>{{ v.vendor_nama || v.label || '—' }}</strong>
            <span v-if="v.vendor_npwp && v.vendor_npwp !== '—'" class="bp-doc-muted"> · NPWP {{ v.vendor_npwp }}</span>
          </li>
        </ul>
        <p v-else class="bp-doc-empty">Belum ada penyedia diundang.</p>
      </section>

      <section class="bp-doc-section">
        <h2 class="bp-doc-h2">8. Tim pengadaan</h2>
        <ul v-if="tim.length" class="bp-doc-list">
          <li v-for="(m, i) in tim" :key="m.user_id || i">
            <strong>{{ m.nama || m.username || m.user_id }}</strong>
            <span v-if="m.jabatan === 'ketua'" class="bp-doc-badge">Ketua</span>
            <span v-else class="bp-doc-muted"> · Anggota</span>
          </li>
        </ul>
        <p v-else class="bp-doc-empty">Belum ada anggota tim.</p>
      </section>

      <footer class="bp-doc-sign">
        <div class="bp-doc-sign-box">
          <p>Dibuat oleh</p>
          <div class="bp-doc-sign-line"></div>
          <p class="bp-doc-sign-name">{{ picLabel || '…………………' }}</p>
        </div>
        <div class="bp-doc-sign-box">
          <p>Mengetahui</p>
          <div class="bp-doc-sign-line"></div>
          <p class="bp-doc-sign-name">…………………</p>
        </div>
      </footer>
    </article>
  </div>
</template>
