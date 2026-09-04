import { useModulesStore } from '@/stores/modules';
import { useSwal } from '@/composables/useSwal';
import { metaConfirmOnCloseEnabled } from '~modules/code-module/code-module-helpers.js';

/** Escape teks pengguna untuk disisipkan ke html SweetAlert2. */
function escapeHtmlForSwal(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function swalConfirmWithHtml(title, html, confirmText, cancelText) {
    const { confirm: swalConfirm, fire: swalFire } = useSwal();
    const { isConfirmed } = await swalFire({
        title,
        html,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: confirmText,
        cancelButtonText: cancelText,
    });
    return isConfirmed;
}

/** Default: minta konfirmasi kecuali meta.confirmOnClose eksplisit 0. */
function tabWantsConfirmOnClose(tab) {
    return metaConfirmOnCloseEnabled(tab?.meta);
}

/** Tutup tab modul dengan konfirmasi / guard (dipakai strip tab & menu header). */
export function useFwModuleTabActions() {
    const modulesStore = useModulesStore();
    const { confirm: swalConfirm } = useSwal();

    async function requestCloseTab(id) {
        const tab = modulesStore.tabs.find((t) => t.id === id);
        if (!tab || tab.closable === false) {
            return;
        }
        const moduleDisplayName = String(tab.label ?? tab.module_id ?? 'Modul').trim() || 'Modul';
        const safeModuleNameHtml = escapeHtmlForSwal(moduleDisplayName);
        if (modulesStore.tabPendingGlobalSearch[id]) {
            const ok = await swalConfirmWithHtml(
                'Data pencarian belum dibersihkan',
                `Kolom pencarian global pada modul <strong>" ${safeModuleNameHtml} "</strong> masih berisi teks. Lanjutkan menutup tab?`,
                'Tutup tab',
                'Batal',
            );
            if (!ok) {
                return;
            }
        }
        const guard = modulesStore.tabCloseGuards[id];
        if (guard) {
            try {
                const allow = await guard();
                if (!allow) {
                    return;
                }
            } catch {
                return;
            }
        } else if (tabWantsConfirmOnClose(tab)) {
            const ok = await swalConfirmWithHtml(
                'Tutup modul?',
                `Anda yakin akan menutup modul <strong>${safeModuleNameHtml}</strong> ini?`,
                'Tutup',
                'Batal',
            );
            if (!ok) {
                return;
            }
        }
        modulesStore.closeTab(id);
    }

    function activateTab(id) {
        modulesStore.activeTab = id;
    }

    return { requestCloseTab, activateTab };
}
