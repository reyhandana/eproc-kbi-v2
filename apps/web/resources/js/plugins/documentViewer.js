/**
 * Pasang penampil berkas dari paket dual-vue-document-viewer (vendored di apps/web/vendor).
 * Skripnya IIFE browser: butuh `window.Vue.createApp` saat dimuat, lalu
 * `app.use` mendaftarkan `<document-viewer>`. Template string-nya dikompilasi
 * oleh build Vue berkompiler (alias di vite.config.js).
 */
import viewerUrl from 'dual-vue-document-viewer/dist/document-viewer.vue3.js?url';
import 'dual-vue-document-viewer/dist/document-viewer.css';

/** Suntik skrip klasik sekali. */
function loadViewerScript(src) {
    return new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.async = false;
        el.onload = () => resolve();
        el.onerror = () => reject(new Error('Gagal memuat penampil berkas'));
        document.head.appendChild(el);
    });
}

/** Daftarkan komponen penampil pada instance aplikasi. Gagal muat tidak menghentikan mount. */
export async function installDocumentViewer(app) {
    if (typeof window === 'undefined') return;
    if (!window.Vue || typeof window.Vue.createApp !== 'function') {
        window.Vue = {
            createApp() {
                return {};
            },
        };
    }
    if (!window.DocumentViewer) {
        await loadViewerScript(viewerUrl);
    }
    if (typeof window.DocumentViewer?.install === 'function') {
        window.DocumentViewer.install(app);
    }
}
