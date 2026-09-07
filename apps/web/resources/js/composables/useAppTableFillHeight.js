import { nextTick, onBeforeUnmount, onMounted, ref, unref, watch } from 'vue';

/**
 * Cari viewport scroll terlihat — utamakan `.fw-content` (tinggi tetap di grid shell),
 * bukan `.fw-content-module` yang memanjang mengikuti konten.
 * @param {HTMLElement | null | undefined} el
 * @returns {HTMLElement | null}
 */
function findScrollViewport(el) {
    return (
        el.closest('.fw-content')
        || el.closest('.fw-content-module')
        || findBoundedParent(el)
    );
}

/**
 * Cari ancestor pertama yang membatasi tinggi (overflow auto/scroll/hidden).
 * @param {HTMLElement | null | undefined} el
 * @returns {HTMLElement | null}
 */
function findBoundedParent(el) {
    let node = el?.parentElement;
    while (node && node !== document.body) {
        const style = getComputedStyle(node);
        const overflowY = style.overflowY;
        if (
            (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'hidden')
            && node.clientHeight > 0
        ) {
            return node;
        }
        node = node.parentElement;
    }
    return null;
}

/**
 * Root layout untuk MutationObserver (konten Card / parent langsung).
 * @param {HTMLElement} el
 */
function findLayoutRoot(el) {
    return (
        el.closest('.p-card-content')
        || el.closest('.p-card-body')
        || el.parentElement
    );
}

/**
 * Padding/margin bawah dari parent tabel hingga viewport (Tabs, Card content, dll.).
 * @param {HTMLElement} el
 * @param {HTMLElement} viewport
 */
function measureBelowReserve(el, viewport) {
    let reserve = 0;
    let node = el.parentElement;
    while (node && node !== viewport) {
        const style = getComputedStyle(node);
        reserve += parseFloat(style.paddingBottom) || 0;
        reserve += parseFloat(style.marginBottom) || 0;
        node = node.parentElement;
    }
    return reserve;
}

/**
 * Ruang untuk sibling di bawah wrapper (alert, tombol, dll.).
 * @param {HTMLElement} el
 */
function measureSiblingsBelow(el) {
    let reserve = 0;
    let sibling = el.nextElementSibling;
    while (sibling) {
        reserve += sibling.getBoundingClientRect().height;
        const sibStyle = getComputedStyle(sibling);
        reserve += parseFloat(sibStyle.marginTop) || 0;
        reserve += parseFloat(sibStyle.marginBottom) || 0;
        sibling = sibling.nextElementSibling;
    }

    const parent = el.parentElement;
    if (parent && el.nextElementSibling) {
        const parentStyle = getComputedStyle(parent);
        if (parentStyle.display.includes('flex') && parentStyle.flexDirection.includes('column')) {
            reserve += parseFloat(parentStyle.rowGap) || parseFloat(parentStyle.gap) || 0;
        }
    }

    return reserve;
}

/**
 * Modul beranda / dashboard — semua AppTable di dalamnya adalah widget, bukan halaman list.
 * @param {HTMLElement | null | undefined} el
 */
function isHomeOrDashboardModule(el) {
    let node = el;
    while (node && node !== document.body) {
        if (node.classList?.length) {
            for (const cls of node.classList) {
                if (cls.startsWith('module-home-') || cls.startsWith('module-dashboard-')) {
                    return true;
                }
            }
        }
        node = node.parentElement;
    }
    return false;
}

/**
 * Tabel widget/embedded (dashboard, dialog, kartu kecil) — jangan isi tinggi viewport.
 * @param {HTMLElement | null | undefined} el — root `.app-table-wrapper`
 */
export function isEmbeddedTableContext(el) {
    if (!el?.isConnected) {
        return false;
    }
    if (isHomeOrDashboardModule(el)) {
        return true;
    }
    /** Caption / total / tombol di bawah tabel dalam parent yang sama. */
    if (el.nextElementSibling) {
        return true;
    }
    /** Grid multi-kolom dashboard / split panel. */
    if (el.closest('.at-card-grid, [class*="col-span"]')) {
        return true;
    }
    return false;
}

/**
 * Hitung tinggi isi tabel agar scroll vertikal/horizontal terjadi di tbody PrimeVue,
 * bukan di container modul (scrollbar horizontal tetap terlihat di bawah viewport tabel).
 *
 * @param {import('vue').Ref<HTMLElement | null>} rootRef
 * @param {import('vue').MaybeRefOrGetter<{
 *   enabled?: boolean,
 *   minHeight?: number,
 *   bottomGap?: number,
 * }>} options
 */
export function useAppTableFillHeight(rootRef, options = {}) {
    /** Tinggi piksel wrapper tabel (null = tidak diisi otomatis). */
    const fillHeightPx = ref(null);

    let resizeObserver = null;
    let layoutMutationObserver = null;
    /** @type {HTMLElement | null} */
    let scrollViewport = null;
    /** @type {number | null} */
    let rafId = null;

    /** Baca opsi terbaru (boleh reaktif). */
    function readOptions() {
        const raw = typeof options === 'function' ? options() : unref(options);
        return {
            enabled: raw?.enabled !== false,
            minHeight: raw?.minHeight ?? 200,
            bottomGap: raw?.bottomGap ?? 0,
        };
    }

    /** Lewati elemen tersembunyi (tab tidak aktif) agar ukuran tidak salah. */
    function isVisibleInLayout(el) {
        if (!el || !el.isConnected) {
            return false;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
            return false;
        }
        return getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
    }

    /** Ukur ruang vertikal dalam viewport scroll modul — selaras padding kiri/kanan/atas Card. */
    function update() {
        const el = rootRef.value;
        const { enabled, minHeight, bottomGap } = readOptions();
        if (!el || !enabled || !isVisibleInLayout(el)) {
            if (!enabled) {
                fillHeightPx.value = null;
            }
            return;
        }

        const viewport = findScrollViewport(el);
        if (!viewport) {
            fillHeightPx.value = null;
            return;
        }

        const vpRect = viewport.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const vpPaddingBottom = parseFloat(getComputedStyle(viewport).paddingBottom) || 0;
        /** Batas bawah area konten viewport (sama seperti padding samping). */
        const contentBottom = vpRect.bottom - vpPaddingBottom;
        const belowReserve = measureBelowReserve(el, viewport) + measureSiblingsBelow(el);
        const available = contentBottom - elRect.top - belowReserve - bottomGap;

        fillHeightPx.value = Math.max(minHeight, Math.floor(available));
    }

    /** Debounce ukur ulang ke frame berikutnya (hindari loop ResizeObserver). */
    function scheduleUpdate() {
        if (rafId != null) {
            return;
        }
        rafId = requestAnimationFrame(() => {
            rafId = null;
            update();
        });
    }

    /** Lepas listener/observer. */
    function unbind() {
        window.removeEventListener('resize', scheduleUpdate);
        scrollViewport?.removeEventListener('scroll', scheduleUpdate);
        scrollViewport = null;
        resizeObserver?.disconnect();
        resizeObserver = null;
        layoutMutationObserver?.disconnect();
        layoutMutationObserver = null;
        if (rafId != null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    /** Pasang observer + listener ukur ulang. */
    function bind() {
        unbind();
        const el = rootRef.value;
        if (!el || !readOptions().enabled) {
            fillHeightPx.value = null;
            return;
        }

        window.addEventListener('resize', scheduleUpdate, { passive: true });

        scrollViewport = findScrollViewport(el);
        scrollViewport?.addEventListener('scroll', scheduleUpdate, { passive: true });

        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => scheduleUpdate());
            resizeObserver.observe(el);

            /** Ancestor (Card, Tabs, modul) — bereaksi saat sibling atas/bawah show/hide. */
            let node = el.parentElement;
            while (node) {
                resizeObserver.observe(node);
                if (node === scrollViewport) {
                    break;
                }
                node = node.parentElement;
            }
        }

        if (typeof MutationObserver !== 'undefined') {
            const layoutRoot = findLayoutRoot(el);
            if (layoutRoot) {
                layoutMutationObserver = new MutationObserver(() => scheduleUpdate());
                layoutMutationObserver.observe(layoutRoot, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    attributeFilter: ['class', 'style', 'hidden', 'data-p-active', 'data-pc-section'],
                });
            }
        }

        void nextTick(() => {
            requestAnimationFrame(() => update());
        });
    }

    onMounted(() => {
        bind();
    });

    onBeforeUnmount(() => {
        unbind();
    });

    watch(
        () => readOptions().enabled,
        (enabled) => {
            if (enabled) {
                bind();
            } else {
                unbind();
                fillHeightPx.value = null;
            }
        },
    );

    watch(
        () => [readOptions().minHeight, readOptions().bottomGap],
        () => scheduleUpdate(),
    );

    return { fillHeightPx, update, bind, unbind };
}
