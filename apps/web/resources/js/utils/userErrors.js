/**
 * Normalisasi pesan error API menjadi teks ramah pengguna (tanpa kode ERR_* / istilah teknis).
 */

/** Pemetaan pesan lama (developer) → redaksi pengguna — isi saat ada migrasi teks. */
const LEGACY_MAP = {};

/** Hilangkan prefix kode error FW dari string pesan. */
function stripErrPrefix(message) {
  return String(message ?? '')
    .replace(/^ERR_[A-Z0-9_]+:\s*/i, '')
    .trim();
}

/** Hilangkan petunjuk teknis setelah em dash (nama tabel, fungsi, dll.). */
function stripTechnicalTail(message) {
  const idx = message.indexOf(' — ');
  if (idx === -1) return message;
  const tail = message.slice(idx + 3);
  if (/^[a-z_]+\.|^\w+\(\)|cek tabel|assign /i.test(tail)) {
    return message.slice(0, idx).trim();
  }
  return message;
}

/**
 * Ubah Error / string respons API menjadi pesan untuk ditampilkan ke pengguna.
 * @param {unknown} err
 * @returns {string}
 */
export function formatUserFacingError(err) {
  const raw =
    typeof err === 'string'
      ? err
      : err?.message ?? err?.detail ?? err?.response?.message ?? String(err ?? '');
  let msg = stripErrPrefix(raw);
  if (!msg) return 'Terjadi kesalahan. Silakan coba lagi atau hubungi administrator.';

  if (LEGACY_MAP[msg]) return LEGACY_MAP[msg];

  msg = stripTechnicalTail(msg);

  if (LEGACY_MAP[msg]) return LEGACY_MAP[msg];

  // Pesan teknis mentah (nama tabel/fungsi) — jangan tampilkan ke pengguna.
  if (/\b[a-z]+_[a-z_]+\.\w+\b|\bget[A-Z]\w+\(|\bload[A-Z]\w+\(/i.test(msg)) {
    return 'Terjadi kesalahan. Silakan coba lagi atau hubungi administrator.';
  }

  return msg;
}
