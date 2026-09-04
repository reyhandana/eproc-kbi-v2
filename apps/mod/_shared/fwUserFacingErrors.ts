/**
 * Pesan error untuk pengguna akhir — redaksi non-teknis (tanpa nama tabel/fungsi internal).
 * Lempar lewat `errValidate` / `errRbac` agar prefix kode error FW tetap konsisten.
 */

/** Teks pesan umum lintas modul (tambah konstanta saat ada pesan bersama). */
export const FW_MSG = {} as const;

/** Error validasi (HTTP 422). */
export function errValidate(message: string): Error {
  return new Error(`ERR_VALIDATE_422: ${message}`);
}

/** Error akses / otorisasi bisnis (HTTP 403). */
export function errRbac(message: string): Error {
  return new Error(`ERR_RBAC_403: ${message}`);
}
