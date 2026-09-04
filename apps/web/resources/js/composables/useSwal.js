import Swal from 'sweetalert2';

/**
 * Composable untuk SweetAlert2 (Swal).
 * Gunakan untuk: alert, confirm, toast, prompt.
 *
 * @example
 * const { swal, confirm, toast } = useSwal();
 * await swal('Berhasil!', 'Data tersimpan.', 'success');
 * const ok = await confirm('Yakin hapus?');
 * toast('Tersimpan', 'success');
 */
export function useSwal() {
    /**
     * Swal penuh — alert/modal
     * @param {string} title
     * @param {string} [text]
     * @param {'success'|'error'|'warning'|'info'|'question'} [icon]
     */
    function swal(title, text = '', icon = 'info') {
        return Swal.fire({ title, text, icon });
    }

    /**
     * Konfirmasi (Ya/Batal)
     * @param {string} title
     * @param {string} [text]
     * @param {string} [confirmText='Ya']
     * @param {string} [cancelText='Batal']
     * @returns {Promise<boolean>} true jika dikonfirmasi
     */
    async function confirm(title, text = '', confirmText = 'Ya', cancelText = 'Batal') {
        const result = await Swal.fire({
            title,
            text,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: confirmText,
            cancelButtonText: cancelText,
        });
        return result.isConfirmed;
    }

    /**
     * Konfirmasi hapus (danger)
     */
    async function confirmDelete(title = 'Hapus data?', text = 'Data yang dihapus tidak dapat dikembalikan.') {
        const result = await Swal.fire({
            title,
            text,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Ya, Hapus',
            cancelButtonText: 'Batal',
            confirmButtonColor: '#dc3546',
        });
        return result.isConfirmed;
    }

    /**
     * Toast (notifikasi kecil)
     * @param {string} message
     * @param {'success'|'error'|'warning'|'info'} [icon='success']
     */
    function toast(message, icon = 'success') {
        return Swal.fire({
            toast: true,
            position: 'top-end',
            icon,
            title: message,
            showConfirmButton: false,
            timer: 3000,
            timerProgressBar: true,
        });
    }

    /**
     * Error alert
     */
    function error(title, text = '') {
        return Swal.fire({ title, text, icon: 'error' });
    }

    /**
     * Success alert
     */
    function success(title, text = '') {
        return Swal.fire({ title, text, icon: 'success' });
    }

    /**
     * Warning alert
     */
    function warning(title, text = '') {
        return Swal.fire({ title, text, icon: 'warning' });
    }

    /**
     * Info alert
     */
    function info(title, text = '') {
        return Swal.fire({ title, text, icon: 'info' });
    }

    /** Panggilan SweetAlert2 langsung — untuk kasus lanjutan */
    function fire(options) {
        return Swal.fire(options);
    }

    return {
        Swal,
        fire,
        swal,
        confirm,
        confirmDelete,
        toast,
        error,
        success,
        warning: (title, text = '') => Swal.fire({ title, text, icon: 'warning' }),
        info: (title, text = '') => Swal.fire({ title, text, icon: 'info' }),
    };
}
