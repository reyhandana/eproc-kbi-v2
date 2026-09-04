import axios from 'axios';

axios.defaults.headers.common['X-Requested-With'] = 'XMLHttpRequest';

/** Origin API (kosong = relatif ke halaman saat ini). Set `VITE_API_BASE_URL` jika frontend & API beda host tanpa proxy. */
const apiBase = import.meta.env.VITE_API_BASE_URL;
if (typeof apiBase === 'string' && apiBase.trim() !== '') {
    axios.defaults.baseURL = apiBase.trim().replace(/\/$/, '');
}

/** Cookie refresh token (A6/A7) — wajib untuk /api/auth/refresh. */
axios.defaults.withCredentials = true;
