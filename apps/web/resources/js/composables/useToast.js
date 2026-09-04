import { toast } from 'vue3-toastify';

/**
 * Composable untuk Toast (vue3-toastify).
 * Untuk notifikasi ringan di pojok layar.
 *
 * @example
 * const t = useToast();
 * t.success('Data tersimpan');
 * t.error('Gagal memuat');
 */
export function useToast() {
    const options = {
        autoClose: 3000,
        position: 'top-right',
    };

    return {
        /** Toast sukses */
        success: (msg) => toast.success(msg, options),
        /** Toast error */
        error: (msg) => toast.error(msg, options),
        /** Toast info */
        info: (msg) => toast.info(msg, options),
        /** Toast warning */
        warning: (msg) => toast.warning(msg, options),
        /** Toast biasa */
        default: (msg) => toast(msg, options),
        /** Tutup semua toast */
        dismiss: () => toast.dismiss(),
        /** Promise — tampilkan toast, kembalikan setelah autoClose */
        promise: (promise, msgs) => toast.promise(promise, msgs),
    };
}
