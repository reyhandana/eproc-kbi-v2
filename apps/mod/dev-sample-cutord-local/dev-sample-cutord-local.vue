<script setup>
import { FilterMatchMode } from '@primevue/core/api';
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';

const { module } = useApi();
const { can } = useRbac('dev-sample-cutord-local');
const { confirmDelete } = useSwal();
const toast = useToast();

function initFilters() {
    return {
        global: { value: null, matchMode: FilterMatchMode.CONTAINS },
        id: { value: null, matchMode: FilterMatchMode.EQUALS },
        order_number: { value: null, matchMode: FilterMatchMode.CONTAINS },
        order_date: { value: null, matchMode: FilterMatchMode.DATE_IS },
        customer_name: { value: null, matchMode: FilterMatchMode.CONTAINS },
        customer_company: { value: null, matchMode: FilterMatchMode.CONTAINS },
        total_amount: { value: null, matchMode: FilterMatchMode.EQUALS },
        order_status: { value: null, matchMode: FilterMatchMode.EQUALS },
        payment_method: { value: null, matchMode: FilterMatchMode.EQUALS },
        customer_city: { value: null, matchMode: FilterMatchMode.CONTAINS },
        customer_country: { value: null, matchMode: FilterMatchMode.CONTAINS },
        customer_status: { value: null, matchMode: FilterMatchMode.EQUALS },
    };
}

const filters = ref(initFilters());

const loading = ref(false);
const error = ref('');
const items = ref([]);
const total = ref(0);
/** MultiSelect status order toolbar — array string status */
const orderStatusFilter = ref([]);
/** Row group subheader (PrimeVue): urutkan server per nama pelanggan agar blok grup kontigu pada halaman */
const groupByCustomer = ref(true);
const showDetail = ref(false);
const selectedRow = ref(null);
/** Baris terpilih (checkbox) — mode multiple */
const selectedOrders = ref([]);
const ordersTableRef = ref(null);
const contextMenuRef = ref(null);
const contextMenuSelection = ref(null);
const columnsOverlayRef = ref(null);
const moduleRootRef = ref(null);

/** Kolom yang boleh disembunyikan (kolom beku # / ID / No. Order tetap tampil). */
const COLUMN_PANEL_DEFS = [
    { key: 'order_date', label: 'Tgl Order', icon: 'pi pi-calendar' },
    { key: 'avatar_url', label: 'Avatar', icon: 'pi pi-image' },
    { key: 'customer_name', label: 'Pelanggan', icon: 'pi pi-user' },
    { key: 'customer_company', label: 'Perusahaan', icon: 'pi pi-building' },
    { key: 'total_amount', label: 'Total', icon: 'pi pi-money-bill' },
    { key: 'order_status', label: 'Status Order', icon: 'pi pi-tag' },
    { key: 'payment_method', label: 'Bayar', icon: 'pi pi-wallet' },
    { key: 'customer_city', label: 'Kota', icon: 'pi pi-map-marker' },
    { key: 'customer_country', label: 'Negara', icon: 'pi pi-globe' },
    { key: 'customer_status', label: 'Status Cust.', icon: 'pi pi-users' },
];

const columnVisibility = reactive(
    Object.fromEntries(COLUMN_PANEL_DEFS.map((d) => [d.key, true])),
);

function toggleColumnPanel(event) {
    columnsOverlayRef.value?.toggle(event);
}

function showAllDataColumns() {
    for (const d of COLUMN_PANEL_DEFS) {
        columnVisibility[d.key] = true;
    }
}

function exportOrdersCsv(selectionOnly) {
    const dt = ordersTableRef.value;
    if (!dt) {
        toast.warning('Tabel belum siap.');
        return;
    }
    if (selectionOnly && (!selectedOrders.value || selectedOrders.value.length === 0)) {
        toast.warning('Pilih minimal satu order.');
        return;
    }
    dt.exportCSV({ selectionOnly: !!selectionOnly });
    const n = selectionOnly ? selectedOrders.value.length : items.value.length;
    toast.success(
        selectionOnly ? `CSV diunduh (${n} order terpilih).` : `CSV diunduh (${n} baris di halaman ini). Total data: ${total.value}.`,
    );
}
let theadResizeObserver = null;

const lazyParams = reactive({
    first: 0,
    rows: 20,
});

/** Sort multi-kolom (PrimeVue): { field, order } order = 1 asc, -1 desc */
const multiSortMeta = ref([
    { field: 'order_date', order: -1 },
]);

const rowsPerPageValues = [10, 20, 50, 100];
const rowsPerPageDropdownOptions = rowsPerPageValues.map((n) => ({ label: String(n), value: n }));

const showOrderDialog = ref(false);
const orderSaving = ref(false);
const isOrderEdit = ref(false);
const customerOptions = ref([]);
const customerOptionsLoading = ref(false);
let customerFilterTimer = null;

const orderForm = reactive({
    id: null,
    customer_id: null,
    order_number: '',
    order_date: null,
    total_amount: 0,
    order_status: 'PENDING',
    payment_method: 'TRANSFER',
    shipping_city: '',
    shipping_country: '',
    notes: '',
});

const showCustomerDialog = ref(false);
const customerSaving = ref(false);
const customerFormLoading = ref(false);
const isCustomerEdit = ref(false);

const customerForm = reactive({
    id: null,
    code: '',
    name: '',
    company: '',
    country: '',
    city: '',
    representative: '',
    email: '',
    phone: '',
    status: 'ACTIVE',
    verified: false,
    date_added: null,
    avatar_url: '',
    notes: '',
    rating: null,
});

function toYmd(value) {
    if (value == null || value === '') {
        return null;
    }
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) {
        return null;
    }
    return d.toISOString().slice(0, 10);
}

function resetCustomerForm() {
    customerForm.id = null;
    customerForm.code = '';
    customerForm.name = '';
    customerForm.company = '';
    customerForm.country = '';
    customerForm.city = '';
    customerForm.representative = '';
    customerForm.email = '';
    customerForm.phone = '';
    customerForm.status = 'ACTIVE';
    customerForm.verified = false;
    customerForm.date_added = new Date();
    customerForm.avatar_url = '';
    customerForm.notes = '';
    customerForm.rating = null;
}

async function loadCustomerOptions(keyword = '') {
    if (!can('customer_list')) {
        return;
    }
    customerOptionsLoading.value = true;
    try {
        const res = await module('dev-sample-cutord-local', 'customer', 'list', {
            keyword: keyword || undefined,
            limit: 120,
        });
        const data = res.result ?? {};
        customerOptions.value = Array.isArray(data.result) ? data.result : [];
    } catch {
        customerOptions.value = [];
    } finally {
        customerOptionsLoading.value = false;
    }
}

function onCustomerDropdownFilter(event) {
    const kw = event?.value != null ? String(event.value) : '';
    clearTimeout(customerFilterTimer);
    customerFilterTimer = setTimeout(() => loadCustomerOptions(kw), 280);
}

function ensureCustomerOptionFromRow(row) {
    if (!row?.customer_id) {
        return;
    }
    const exists = customerOptions.value.some((o) => o.id === row.customer_id);
    if (!exists) {
        customerOptions.value = [
            {
                id: row.customer_id,
                code: row.customer_code,
                name: row.customer_name,
                company: row.customer_company || '',
                label: row.customer_company
                    ? `${row.customer_code} — ${row.customer_name} (${row.customer_company})`
                    : `${row.customer_code} — ${row.customer_name}`,
            },
            ...customerOptions.value,
        ];
    }
}

/**
 * @param {boolean} edit
 * @param {Record<string, unknown>|null} [row] — baris order; jika edit tanpa row, dipakai seleksi checkbox (tepat satu).
 */
async function openOrderDialog(edit, row = null) {
    if (!edit && !can('order_insert')) {
        return;
    }
    if (edit && !can('order_update')) {
        return;
    }

    let r = null;
    if (edit) {
        r = row && row.id != null ? row : null;
        if (!r) {
            if (selectedOrders.value.length !== 1) {
                toast.warning('Pilih tepat satu order untuk diedit.');
                return;
            }
            r = selectedOrders.value[0];
        }
    }

    if (can('customer_list')) {
        await loadCustomerOptions('');
    }

    if (edit) {
        ensureCustomerOptionFromRow(r);
        orderForm.id = r.id;
        orderForm.customer_id = r.customer_id;
        orderForm.order_number = r.order_number;
        orderForm.order_date = r.order_date ? new Date(r.order_date) : new Date();
        orderForm.total_amount = r.total_amount ?? 0;
        orderForm.order_status = r.order_status;
        orderForm.payment_method = r.payment_method;
        orderForm.shipping_city = r.shipping_city ?? '';
        orderForm.shipping_country = r.shipping_country ?? '';
        orderForm.notes = '';
        isOrderEdit.value = true;
    } else {
        orderForm.id = null;
        orderForm.customer_id = null;
        orderForm.order_number = '';
        orderForm.order_date = new Date();
        orderForm.total_amount = 0;
        orderForm.order_status = 'PENDING';
        orderForm.payment_method = 'TRANSFER';
        orderForm.shipping_city = '';
        orderForm.shipping_country = '';
        orderForm.notes = '';
        isOrderEdit.value = false;
    }
    showOrderDialog.value = true;
}

async function saveOrder() {
    if (!orderForm.customer_id && !isOrderEdit.value) {
        toast.warning('Pilih pelanggan.');
        return;
    }
    orderSaving.value = true;
    try {
        if (isOrderEdit.value) {
            await module('dev-sample-cutord-local', 'order', 'update', {
                id: orderForm.id,
                order_date: toYmd(orderForm.order_date),
                total_amount: orderForm.total_amount,
                status: orderForm.order_status,
                payment_method: orderForm.payment_method,
                shipping_city: orderForm.shipping_city,
                shipping_country: orderForm.shipping_country,
                notes: orderForm.notes,
            });
            toast.success('Order diperbarui.');
        } else {
            await module('dev-sample-cutord-local', 'order', 'insert', {
                customer_id: orderForm.customer_id,
                order_date: toYmd(orderForm.order_date),
                total_amount: orderForm.total_amount,
                status: orderForm.order_status,
                payment_method: orderForm.payment_method,
                shipping_city: orderForm.shipping_city,
                shipping_country: orderForm.shipping_country,
                notes: orderForm.notes,
            });
            toast.success('Order ditambahkan.');
        }
        showOrderDialog.value = false;
        await load();
    } catch (e) {
        toast.error(e.message ?? 'Gagal menyimpan order');
    } finally {
        orderSaving.value = false;
    }
}

/**
 * @param {boolean} edit
 * @param {Record<string, unknown>|null} [contextRow] — baris order atau objek grup (punya customer_id); tanpa ini saat edit memakai satu baris terpilih.
 */
async function openCustomerDialog(edit, contextRow = null) {
    if (!edit && !can('customer_insert')) {
        return;
    }
    if (edit && !can('customer_update')) {
        return;
    }

    if (edit) {
        let cid = contextRow?.customer_id != null ? Number(contextRow.customer_id) : 0;
        if (!cid) {
            if (selectedOrders.value.length !== 1) {
                toast.warning('Pilih satu baris order untuk mengedit pelanggan terkait.');
                return;
            }
            cid = Number(selectedOrders.value[0].customer_id);
        }
        if (!cid) {
            toast.warning('Pelanggan tidak dikenali pada baris ini.');
            return;
        }
        customerFormLoading.value = true;
        showCustomerDialog.value = true;
        isCustomerEdit.value = true;
        try {
            const res = await module('dev-sample-cutord-local', 'customer', 'get', { id: cid });
            const payload = res.result ?? {};
            const c = payload.result ?? payload;
            if (!c || c.id == null) {
                throw new Error('Data pelanggan tidak ditemukan');
            }
            customerForm.id = c.id;
            customerForm.code = c.code ?? '';
            customerForm.name = c.name ?? '';
            customerForm.company = c.company ?? '';
            customerForm.country = c.country ?? '';
            customerForm.city = c.city ?? '';
            customerForm.representative = c.representative ?? '';
            customerForm.email = c.email ?? '';
            customerForm.phone = c.phone ?? '';
            customerForm.status = c.status ?? 'ACTIVE';
            customerForm.verified = !!c.verified;
            customerForm.date_added = c.date_added ? new Date(c.date_added) : new Date();
            customerForm.avatar_url = c.avatar_url ?? '';
            customerForm.notes = c.notes ?? '';
            customerForm.rating = c.rating != null ? Number(c.rating) : null;
        } catch (e) {
            toast.error(e.message ?? 'Gagal memuat pelanggan');
            showCustomerDialog.value = false;
        } finally {
            customerFormLoading.value = false;
        }
    } else {
        resetCustomerForm();
        isCustomerEdit.value = false;
        showCustomerDialog.value = true;
    }
}

async function saveCustomer() {
    const name = (customerForm.name ?? '').trim();
    if (!name) {
        toast.warning('Nama pelanggan wajib diisi.');
        return;
    }
    customerSaving.value = true;
    try {
        const base = {
            name,
            company: customerForm.company,
            country: customerForm.country,
            city: customerForm.city,
            representative: customerForm.representative,
            email: customerForm.email,
            phone: customerForm.phone,
            status: customerForm.status,
            verified: customerForm.verified,
            date_added: toYmd(customerForm.date_added),
            avatar_url: customerForm.avatar_url,
            notes: customerForm.notes,
            rating: customerForm.rating === null || customerForm.rating === '' ? null : Number(customerForm.rating),
        };
        if (isCustomerEdit.value) {
            await module('dev-sample-cutord-local', 'customer', 'update', { id: customerForm.id, ...base });
            toast.success('Pelanggan diperbarui.');
        } else {
            await module('dev-sample-cutord-local', 'customer', 'insert', {
                code: (customerForm.code ?? '').trim(),
                ...base,
            });
            toast.success('Pelanggan ditambahkan.');
        }
        showCustomerDialog.value = false;
        await load();
    } catch (e) {
        toast.error(e.message ?? 'Gagal menyimpan pelanggan');
    } finally {
        customerSaving.value = false;
    }
}

function distinctCustomerIdsFromSelection() {
    return [...new Set(selectedOrders.value.map((r) => r.customer_id).filter((id) => id != null))];
}

/**
 * @param {number[]|null} [explicitIds] — jika null, pakai checkbox terpilih.
 */
async function confirmDeleteOrders(explicitIds = null) {
    if (!can('order_delete')) {
        return;
    }
    const ids =
        explicitIds != null
            ? [...new Set(explicitIds.map((id) => Number(id)).filter((n) => n > 0))]
            : selectedOrders.value.map((r) => r.id).filter((id) => id != null);
    if (ids.length === 0) {
        toast.warning('Pilih minimal satu order.');
        return;
    }
    const ok = await confirmDelete(
        ids.length > 1 ? `Hapus ${ids.length} order?` : 'Hapus order ini?',
        'Order yang dipilih akan dihapus permanen.',
    );
    if (!ok) {
        return;
    }
    try {
        await module('dev-sample-cutord-local', 'order', 'delete', { ids });
        toast.success(ids.length > 1 ? `${ids.length} order dihapus.` : 'Order dihapus.');
        await load();
    } catch (e) {
        toast.error(e.message ?? 'Gagal menghapus order');
    }
}

/**
 * @param {number[]|null} [explicitCustomerIds] — jika null, pakai pelanggan unik dari baris terpilih.
 */
async function confirmDeleteCustomers(explicitCustomerIds = null) {
    if (!can('customer_delete')) {
        return;
    }
    const ids =
        explicitCustomerIds != null
            ? [...new Set(explicitCustomerIds.map((id) => Number(id)).filter((n) => n > 0))]
            : distinctCustomerIdsFromSelection();
    if (ids.length === 0) {
        toast.warning('Pilih order untuk menentukan pelanggan yang dihapus.');
        return;
    }
    const ok = await confirmDelete(
        ids.length > 1 ? `Hapus ${ids.length} pelanggan?` : 'Hapus pelanggan ini?',
        'Pelanggan dan semua order terkait akan dihapus (cascade).',
    );
    if (!ok) {
        return;
    }
    try {
        await module('dev-sample-cutord-local', 'customer', 'delete', { ids });
        toast.success(ids.length > 1 ? `${ids.length} pelanggan dihapus.` : 'Pelanggan dihapus.');
        await load();
    } catch (e) {
        toast.error(e.message ?? 'Gagal menghapus pelanggan');
    }
}

/**
 * Nomor halaman 1..pageCount untuk tombol; null = ellipsis (banyak halaman).
 */
function paginatorPageButtons(page0, pageCount) {
    if (pageCount <= 0) {
        return [];
    }
    if (pageCount <= 7) {
        return Array.from({ length: pageCount }, (_, i) => i + 1);
    }
    const cur = page0 + 1;
    const set = new Set([1, pageCount]);
    for (let p = cur - 2; p <= cur + 2; p++) {
        if (p >= 1 && p <= pageCount) {
            set.add(p);
        }
    }
    const sorted = [...set].sort((a, b) => a - b);
    const out = [];
    let prev = 0;
    for (const p of sorted) {
        if (prev > 0 && p - prev > 1) {
            out.push(null);
        }
        out.push(p);
        prev = p;
    }
    return out;
}

const orderStatusOptions = [
    { label: 'Semua status order', value: null },
    { label: 'PENDING', value: 'PENDING' },
    { label: 'PROCESSING', value: 'PROCESSING' },
    { label: 'SHIPPED', value: 'SHIPPED' },
    { label: 'DELIVERED', value: 'DELIVERED' },
    { label: 'CANCELLED', value: 'CANCELLED' },
    { label: 'RETURNED', value: 'RETURNED' },
];

const columnOrderStatusOptions = orderStatusOptions.filter((o) => o.value != null);

const columnCustomerStatusOptions = [
    { label: 'ACTIVE', value: 'ACTIVE' },
    { label: 'INACTIVE', value: 'INACTIVE' },
    { label: 'PROSPECT', value: 'PROSPECT' },
    { label: 'BLOCKED', value: 'BLOCKED' },
];

const columnPaymentMethodOptions = [
    { label: 'TRANSFER', value: 'TRANSFER' },
    { label: 'COD', value: 'COD' },
    { label: 'CREDIT_CARD', value: 'CREDIT_CARD' },
    { label: 'QRIS', value: 'QRIS' },
    { label: 'EWALLET', value: 'EWALLET' },
];

const ratingSelectOptions = [
    { label: '—', value: null },
    { label: '1', value: 1 },
    { label: '2', value: 2 },
    { label: '3', value: 3 },
    { label: '4', value: 4 },
    { label: '5', value: 5 },
];

const globalFilterFields = [
    'order_number',
    'customer_name',
    'customer_company',
    'order_status',
    'payment_method',
    'customer_city',
    'customer_country',
    'customer_status',
];

let filterDebounceTimer = null;

/** Mengisi `--fw-dt-fill-height` = jarak dari atas modul ke bawah viewport (agar Card + DataTable flex tahu batas tinggi). */
let moduleFillParentObserver = null;

const MODULE_VIEWPORT_BOTTOM_GAP_PX = 60;

function updateModuleFillHeight() {
    const el = moduleRootRef.value;
    if (!el) {
        return;
    }
    const top = el.getBoundingClientRect().top;
    const h = Math.max(260, window.innerHeight - top - MODULE_VIEWPORT_BOTTOM_GAP_PX);
    el.style.setProperty('--fw-dt-fill-height', `${h}px`);
}

function bindModuleFillHeightObservers() {
    window.addEventListener('resize', updateModuleFillHeight, { passive: true });
    moduleFillParentObserver?.disconnect();
    const parent = moduleRootRef.value?.parentElement;
    if (parent) {
        moduleFillParentObserver = new ResizeObserver(() => updateModuleFillHeight());
        moduleFillParentObserver.observe(parent);
    }
    updateModuleFillHeight();
}

function unbindModuleFillHeightObservers() {
    window.removeEventListener('resize', updateModuleFillHeight);
    moduleFillParentObserver?.disconnect();
    moduleFillParentObserver = null;
}

const orderSeverityMap = {
    PENDING: 'warn',
    PROCESSING: 'info',
    SHIPPED: 'primary',
    DELIVERED: 'success',
    CANCELLED: 'danger',
    RETURNED: 'secondary',
};

const customerSeverityMap = {
    ACTIVE: 'success',
    INACTIVE: 'secondary',
    PROSPECT: 'info',
    BLOCKED: 'danger',
};

/** Kunci grup pelanggan untuk blok kontigu (sama urutan server saat row_group_by aktif) */
function customerGroupKey(row) {
    if (row == null) {
        return '';
    }
    const name = row.customer_name;
    return name == null ? '' : String(name);
}

function rowGroupTotalAmountValue(raw) {
    if (raw == null || raw === '') {
        return 0;
    }
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
}

/** Agregat per grup (baris pertama = key id): jumlah order + jumlah total_amount, hanya untuk baris kontigu di halaman ini. */
const groupAggregatesByFirstRowId = computed(() => {
    const list = items.value;
    const map = new Map();
    let i = 0;
    while (i < list.length) {
        const row = list[i];
        const gk = customerGroupKey(row);
        let count = 0;
        let totalAmount = 0;
        let j = i;
        while (j < list.length && customerGroupKey(list[j]) === gk) {
            count++;
            totalAmount += rowGroupTotalAmountValue(list[j]?.total_amount);
            j++;
        }
        if (row?.id != null) {
            map.set(row.id, { count, totalAmount });
        }
        i = j;
    }
    return map;
});

function rowGroupStatsOnPage(row) {
    if (row?.id == null) {
        return { count: 0, totalAmount: 0 };
    }
    return groupAggregatesByFirstRowId.value.get(row.id) ?? { count: 0, totalAmount: 0 };
}

/** Offset vertikal sticky untuk baris subheader grup = tinggi thead (filter menu / multi baris). */
function bindTheadStickyOffset() {
    const root = moduleRootRef.value;
    if (!root) {
        return;
    }
    const thead = root.querySelector('.p-datatable-scrollable-table .p-datatable-thead');
    if (!thead) {
        return;
    }
    const apply = () => {
        const h = Math.ceil(thead.getBoundingClientRect().height);
        root.style.setProperty('--fw-dt-thead-offset', `${h}px`);
    };
    apply();
    theadResizeObserver?.disconnect();
    theadResizeObserver = new ResizeObserver(apply);
    theadResizeObserver.observe(thead);
}

const aksiMenuItems = computed(() => [
    {
        label: 'Order Baru',
        icon: 'pi pi-fw pi-cart-plus',
        visible: can('order_insert'),
        command: () => openOrderDialog(false),
        severity: 'secondary',
        variant: 'outlined',
        size: 'small',
        pemisah: true,
    },
    {
        label: 'Edit Order',
        icon: 'pi pi-fw pi-cart-arrow-down',
        command: () => openOrderDialog(true),
        visible: can('order_update'),
        severity: 'primary',
        pemisah: true,
    }, {
        label: 'Hapus Order',
        icon: 'pi pi-fw pi-cart-minus',
        command: () => confirmDeleteOrders(),
        visible: can('order_delete'),
        severity: 'danger',
        pemisah: true,
    },
    { separator: true },
    {
        label: 'Pelanggan Baru',
        icon: 'pi pi-fw pi-user-plus',
        command: () => openCustomerDialog(false),
        visible: can('customer_insert'),
        severity: 'info',
        pemisah: true,
    },
    {
        label: 'Edit Pelanggan',
        icon: 'pi pi-fw pi-user-edit',
        command: () => openCustomerDialog(true),
        visible: can('customer_update'),
        severity: 'warn',
        pemisah: true,
    },
    {
        label: 'Hapus Pelanggan',
        icon: 'pi pi-fw pi-user-minus',
        command: () => confirmDeleteCustomers(),
        visible: can('customer_delete'),
        severity: 'danger',
        pemisah: true,
    },
    { separator: true },
    {
        label: 'CSV Halaman',
        icon: 'pi pi-fw pi-download',
        command: () => exportOrdersCsv(false),
        visible: can('order_export'),
        severity: 'help',
    },
    {
        label: 'CSV Terpilih',
        icon: 'pi pi-fw pi-list-check',
        command: () => exportOrdersCsv(true),
        visible: can('order_export'),
        severity: 'contrast',
    },
]);

const contextMenuItems = computed(() => [
    {
        label: 'Lihat detail',
        icon: 'pi pi-fw pi-eye',
        command: () => openDetailFromContext(),
    },
    { separator: true },
    {
        label: 'Salin no. order',
        icon: 'pi pi-fw pi-copy',
        command: () => copyField('order_number', 'Nomor order'),
    },
    {
        label: 'Salin nama pelanggan',
        icon: 'pi pi-fw pi-user',
        command: () => copyField('customer_name', 'Nama pelanggan'),
    },
]);

function openDetailFromContext() {
    const row = contextMenuSelection.value;
    if (row) {
        selectedRow.value = row;
        showDetail.value = true;
    }
}

async function copyField(field, label) {
    const row = contextMenuSelection.value;
    const text = row?.[field] != null ? String(row[field]) : '';
    if (!text) {
        toast.error(`Tidak ada ${label} untuk disalin`);
        return;
    }
    try {
        await navigator.clipboard.writeText(text);
        toast.success(`${label} disalin`);
    } catch {
        toast.warning('Clipboard tidak tersedia');
    }
}

function onRowContextMenu(event) {
    contextMenuSelection.value = event.data ?? null;
    contextMenuRef.value?.show(event.originalEvent);
}

async function load() {
    loading.value = true;
    error.value = '';

    try {
        const orderStatuses = Array.isArray(orderStatusFilter.value)
            ? [...new Set(orderStatusFilter.value.filter((s) => s != null && String(s).trim() !== ''))]
            : [];

        const res = await module('dev-sample-cutord-local', 'data', 'list', {
            first: lazyParams.first,
            rows: lazyParams.rows,
            multi_sort_meta: multiSortMeta.value.length ? multiSortMeta.value : undefined,
            filters: filters.value,
            order_statuses: orderStatuses.length ? orderStatuses : undefined,
            ...(groupByCustomer.value ? { row_group_by: 'customer_name' } : {}),
        });

        const data = res.result ?? {};
        items.value = Array.isArray(data) ? data : (data.result ?? data.data ?? []);
        total.value = res.total ?? data.total ?? items.value.length;
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat data';
    } finally {
        loading.value = false;
        selectedOrders.value = [];
    }
}

function syncMultiSortFromEvent(event) {
    if (event && Array.isArray(event.multiSortMeta)) {
        multiSortMeta.value = event.multiSortMeta.map((m) => ({
            field: m.field,
            order: m.order,
        }));
    }
}

function onLazyLoad(event) {
    if (event) {
        lazyParams.first = event.first ?? 0;
        lazyParams.rows = event.rows ?? lazyParams.rows;
        syncMultiSortFromEvent(event);
    }
    load();
}

function applyQuickSearch() {
    lazyParams.first = 0;
    load();
}

function onFilterLazyLoad(event) {
    if (filterDebounceTimer) {
        clearTimeout(filterDebounceTimer);
    }
    filterDebounceTimer = setTimeout(() => {
        if (event) {
            lazyParams.first = event.first ?? 0;
            lazyParams.rows = event.rows ?? lazyParams.rows;
            syncMultiSortFromEvent(event);
        }
        load();
    }, 280);
}

function clearFilters() {
    filters.value = initFilters();
    orderStatusFilter.value = [];
    lazyParams.first = 0;
    load();
}

function formatRupiah(value) {
    if (value == null) return '—';
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
    }).format(value);
}

function formatDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('id-ID', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    });
}

watch(
    orderStatusFilter,
    () => {
        lazyParams.first = 0;
        load();
    },
    { deep: true },
);

watch(groupByCustomer, () => {
    lazyParams.first = 0;
    load();
});

watch(loading, (busy) => {
    if (!busy) {
        nextTick(() => {
            updateModuleFillHeight();
            bindTheadStickyOffset();
        });
    }
});

watch(columnVisibility, () => nextTick(bindTheadStickyOffset), { deep: true });

onMounted(() => {
    nextTick(() => bindModuleFillHeightObservers());
    void load();
});

onUnmounted(() => {
    clearTimeout(customerFilterTimer);
    unbindModuleFillHeightObservers();
    theadResizeObserver?.disconnect();
    theadResizeObserver = null;
});
</script>

<template>
    <div ref="moduleRootRef" class="module-dev-sample-cutord-local">
        <Card class="fw-sample-orders-card w-full h-full">
            <template #header>
                <Message v-if="error" severity="error" :closable="false" class="mb-3">
                    {{ error }}
                </Message>
                <Panel header="Data Sample — Order + Customer (join DB)" toggleable class="fw-sample-orders-panel">
                    <div class="flex align-items-center justify-content-between gap-2 flex-wrap ">
                        <div class="flex flex-wrap align-items-center gap-2 flex-1">
                            <IconField class="fw-dt-global-search" size="small">
                                <InputIcon v-if="!filters.global.value">
                                    <i class="pi pi-search" />
                                </InputIcon>
                                <InputText v-model="filters.global.value" placeholder="Filter global (Enter = terapkan)"
                                    size="small" class="w-full" @keyup.enter="applyQuickSearch" />
                                <InputIcon v-if="filters.global.value" @click="filters.global.value = null"
                                    class="cursor-pointer">
                                    <i class="pi pi-times" />
                                </InputIcon>
                            </IconField>
                            <MultiSelect v-model="orderStatusFilter" :options="columnOrderStatusOptions"
                                option-label="label" option-value="value" placeholder="Status order (multi)"
                                class="fw-order-status-multiselect" size="small" display="chip" filter
                                :max-selected-labels="3" selected-items-label="{0} status dipilih"
                                :show-toggle-all="false" show-clear />
                        </div>
                        <div class="flex align-items-center gap-2 flex-shrink-0">
                            <label for="dev-sample-cutord-local-rowgroup"
                                class="text-sm text-color-secondary white-space-nowrap cursor-pointer">Subheader
                                grup</label>
                            <InputSwitch id="dev-sample-cutord-local-rowgroup" input-id="dev-sample-cutord-local-rowgroup"
                                v-model="groupByCustomer" aria-label="Aktifkan subheader grup per status order" />
                        </div>
                        <Button icon="pi pi-sliders-h" severity="secondary" variant="outlined" size="small" rounded
                            aria-label="Tampilkan atau sembunyikan kolom tabel" @click="toggleColumnPanel" />
                        <Popover ref="columnsOverlayRef" class="fw-column-toggle-panel" :dismissable="true">
                            <div class="flex flex-column gap-3" style="min-width: 15rem">
                                <div class="flex align-items-center justify-content-between gap-2">
                                    <span class="text-sm font-semibold text-color">Kolom tabel</span>
                                    <Button label="Semua" icon="pi pi-eye" size="small" severity="secondary"
                                        variant="text" class="text-xs p-1" @click="showAllDataColumns" />
                                </div>
                                <div class="flex flex-column gap-1 fw-col-toggle-scroll">
                                    <div v-for="col in COLUMN_PANEL_DEFS" :key="col.key"
                                        class="flex align-items-center justify-content-between gap-2 py-1 fw-col-toggle-row">
                                        <div class="flex align-items-center gap-2 min-w-0 flex-1">
                                            <i :class="[col.icon, 'text-color-secondary flex-shrink-0']"
                                                aria-hidden="true" />
                                            <span class="text-sm text-color truncate">{{ col.label }}</span>
                                        </div>
                                        <Button :icon="columnVisibility[col.key] ? 'pi pi-eye' : 'pi pi-eye-slash'"
                                            :severity="columnVisibility[col.key] ? 'secondary' : 'danger'"
                                            variant="text" rounded size="small"
                                            :aria-label="(columnVisibility[col.key] ? 'Sembunyikan kolom ' : 'Tampilkan kolom ') + col.label"
                                            @click="columnVisibility[col.key] = !columnVisibility[col.key]" />
                                    </div>
                                </div>
                                <p class="text-xs text-color-secondary m-0 line-height-3">
                                    Kolom pilih, <strong>#</strong>, <strong>ID</strong>, <strong>No. Order</strong>
                                    tetap tampil.
                                </p>
                            </div>
                        </Popover>
                        <SplitButton label="Pilih Aksi" icon="pi pi-cog" :model="aksiMenuItems" severity="primary"
                            size="small" outlined aria-label="Pilih aksi">
                            <template #item="{ item, props }">
                                <Button v-if="item.visible" :label="item.label" :icon="item.icon"
                                    :severity="item.severity" :variant="item.variant" size="small"
                                    class="w-full px-3 py-2 border-none" @click="item.command">
                                    <div class="flex justify-content-start align-items-center h-1rem w-full">
                                        <div class="flex align-items-center">
                                            <i :class="item.icon" class="mr-2"></i>
                                            <Divider v-if="item.pemisah" layout="vertical" class="ml-0"></Divider>
                                            <span class="font-medium">{{ item.label }}</span>
                                        </div>
                                        <i v-if="0" class="pi pi-chevron-right text-xs opacity-50"></i>
                                    </div>
                                </Button>
                            </template>
                        </SplitButton>
                        <template v-if="0">
                            <Button v-if="can('order_insert')" label="Order baru" icon="pi pi-plus" size="small"
                                aria-label="Tambah order" @click="openOrderDialog(false)" />
                            <Button v-if="can('order_update')" label="Edit order" icon="pi pi-pencil"
                                severity="secondary" variant="outlined" size="small"
                                :disabled="selectedOrders.length !== 1 || loading" aria-label="Edit order terpilih"
                                @click="openOrderDialog(true)" />
                            <Button v-if="can('order_delete')" label="Hapus order" icon="pi pi-trash" severity="danger"
                                variant="outlined" size="small" :disabled="!selectedOrders.length || loading"
                                aria-label="Hapus order terpilih" @click="confirmDeleteOrders" />
                            <Button v-if="can('customer_insert')" label="Pelanggan baru" icon="pi pi-user-plus"
                                severity="secondary" variant="outlined" size="small" aria-label="Tambah pelanggan"
                                @click="openCustomerDialog(false)" />
                            <Button v-if="can('customer_update')" label="Edit pelanggan" icon="pi pi-user-edit"
                                severity="secondary" variant="outlined" size="small"
                                :disabled="selectedOrders.length !== 1 || loading"
                                aria-label="Edit pelanggan dari baris terpilih" @click="openCustomerDialog(true)" />
                            <Button v-if="can('customer_delete')" label="Hapus pelanggan" icon="pi pi-user-minus"
                                severity="danger" variant="outlined" size="small"
                                :disabled="!selectedOrders.length || loading"
                                aria-label="Hapus pelanggan dari baris terpilih" @click="confirmDeleteCustomers" />
                            <Button label="CSV halaman" icon="pi pi-download" severity="secondary" variant="outlined"
                                size="small" :disabled="!items.length || loading"
                                aria-label="Ekspor CSV baris di halaman ini" @click="exportOrdersCsv(false)" />
                            <Button label="CSV terpilih" icon="pi pi-list-check" severity="secondary" variant="outlined"
                                size="small" :disabled="!selectedOrders.length || loading"
                                aria-label="Ekspor CSV hanya order terpilih" @click="exportOrdersCsv(true)" />
                        </template>

                        <Button label="Refresh" icon="pi pi-refresh" severity="secondary" variant="outlined"
                            size="small" @click="load" />
                    </div>
                </Panel>
                <Divider class="my-2" type="dashed" />
            </template>
            <template #content>
                <div class="fw-dt-page-content flex flex-column flex-1 min-h-0 w-full">
                    <ContextMenu ref="contextMenuRef" :model="contextMenuItems" @hide="contextMenuSelection = null" />
                     <AppTable
                     :items="items" data-key="id" lazy :paginator="false"
                        :rows="lazyParams.rows" :rows-per-page-options="rowsPerPageValues" :first="lazyParams.first"
                        :total-records="total" :loading="loading" sort-mode="multiple"
                        v-model:multi-sort-meta="multiSortMeta" removable-sort scrollable scroll-height="flex"
                        resizable-columns column-resize-mode="expand"
                        :row-group-mode="groupByCustomer ? 'subheader' : null"
                        :group-rows-by="groupByCustomer ? 'customer_name' : null"
                        class="fw-datatable-advanced p-datatable-sm flex-1 min-h-0 min-w-0" striped-rows
                        :gridlines="false" @sort="onLazyLoad" @filter="onFilterLazyLoad"
                        @row-contextmenu="onRowContextMenu">
                        <template #empty>
                            <div class="p-4 text-center text-color-secondary">Tidak ada data.</div>
                        </template>
                        <template #loading>
                            <div class="flex align-items-center gap-2 p-3">
                                <ProgressSpinner style="width: 2rem; height: 2rem" stroke-width="4" />
                                <span>Memuat data…</span>
                            </div>
                        </template>
                        <template #header>
                            <div class="flex flex-wrap align-items-center gap-2 w-full text-sm text-color-secondary">
                                <span><i class="pi pi-th-large mr-2" aria-hidden="true" /><strong>Sort ganda</strong>:
                                    klik header, lalu <strong>Ctrl / Cmd + klik</strong> kolom lain (badge urutan).
                                    <strong>Pilih banyak</strong> kolom
                                    checkbox. <strong>Aksi</strong>: ikon per baris order; subheader grup punya
                                    edit/hapus pelanggan. <strong>CSV halaman</strong> / <strong>CSV terpilih</strong>.
                                    Kolom <strong>#</strong>, <strong>ID</strong>,
                                    <strong>No. Order</strong> dibekukan. <strong>Resize</strong> (expand) header
                                    non-beku. <strong>Subheader grup</strong> per <strong>pelanggan</strong>.
                                    <strong>Detail</strong>:
                                    <strong>klik kanan</strong>.</span>
                            </div>
                        </template>
                        <template #groupheader="{ data }">
                            <div
                                class="fw-rowgroup-bar flex align-items-center gap-2 flex-wrap w-full min-w-0 justify-content-between">
                                <div class="flex align-items-center gap-2 flex-wrap min-w-0 flex-1">
                                    <div class="fw-rowgroup-sticky-cluster flex align-items-center gap-2 flex-shrink-0">
                                        <i class="pi pi-user text-color-secondary" aria-hidden="true" />
                                        <span
                                            class="text-sm font-semibold text-color white-space-nowrap">Pelanggan</span>
                                        <span class="text-sm white-space-nowrap">{{ data.customer_name || '—' }}</span>
                                    </div>
                                    <div v-if="groupByCustomer"
                                        class="flex align-items-center gap-2 flex-wrap flex-shrink-0">
                                        <Tag severity="secondary" :value="`${rowGroupStatsOnPage(data).count} order`"
                                            :title="'Jumlah order pelanggan ini pada halaman saat ini (grup bisa terbagi antar halaman)'"
                                            :style="{ fontSize: 'var(--fw-font-size-sm)' }" />
                                        <Tag severity="info"
                                            :value="formatRupiah(rowGroupStatsOnPage(data).totalAmount)"
                                            :title="'Jumlah nominal order (total_amount) pada halaman saat ini untuk pelanggan ini'"
                                            :style="{ fontSize: 'var(--fw-font-size-sm)' }" />
                                    </div>
                                </div>
                                <div v-if="groupByCustomer && data.customer_id != null"
                                    class="fw-rowgroup-crud flex align-items-center gap-0 flex-shrink-0" @click.stop>
                                    <Button v-if="can('customer_update')" icon="pi pi-user-edit" severity="secondary"
                                        variant="text" rounded size="small"
                                        :title="'Edit pelanggan ' + (data.customer_name || '')"
                                        :aria-label="'Edit pelanggan ' + (data.customer_name || data.customer_id)"
                                        @click="openCustomerDialog(true, data)" />
                                    <Button v-if="can('customer_delete')" icon="pi pi-user-minus" severity="danger"
                                        variant="text" rounded size="small"
                                        :title="'Hapus pelanggan ' + (data.customer_name || '')"
                                        :aria-label="'Hapus pelanggan ' + (data.customer_name || data.customer_id)"
                                        @click="confirmDeleteCustomers([data.customer_id])" />
                                </div>
                            </div>
                        </template>
                        <Column selection-mode="multiple" frozen align-frozen="left" :show-filter-menu="false"
                            header-style="width: 2.75rem" style="width: 2.75rem; text-align: center" />
                        <Column header="#" :show-filter-menu="false" frozen align-frozen="left"
                            style="width: 3.5rem; text-align: center">
                            <template #body="{ index }">
                                {{ lazyParams.first + index + 1 }}
                            </template>
                        </Column>
                        <Column field="id" header="ID Order" sortable :show-filter-menu="true" frozen
                            align-frozen="left" style="width: 5rem">
                            <template #filter="{ filterModel }">
                                <InputText v-model="filterModel.value" type="text" inputmode="numeric" placeholder="ID"
                                    class="w-full" size="small" />
                            </template>
                        </Column>
                        <Column field="order_number" header="No. Order" sortable :show-filter-menu="true" frozen
                            align-frozen="left" style="min-width: 9rem" />
                        <Column field="order_date" header="Tgl Order" sortable :show-filter-menu="true" data-type="date"
                            :hidden="!columnVisibility.order_date" style="min-width: 7rem">
                            <template #body="{ data }">
                                {{ formatDate(data.order_date) }}
                            </template>
                            <template #filter="{ filterModel }">
                                <DatePicker v-model="filterModel.value" dateFormat="mm/dd/yy"
                                    placeholder="mm/dd/yyyy" />
                            </template>
                        </Column>
                        <Column field="avatar_url" header="" :sortable="false" :show-filter-menu="false"
                            :hidden="!columnVisibility.avatar_url" style="width: 3rem">
                            <template #body="{ data }">
                                <Avatar :image="data.avatar_url || undefined" shape="circle" size="small" />
                            </template>
                        </Column>
                        <Column field="customer_name" header="Pelanggan" sortable :show-filter-menu="true"
                            :hidden="!columnVisibility.customer_name" style="min-width: 10rem" />
                        <Column field="customer_company" header="Perusahaan" sortable :show-filter-menu="true"
                            :hidden="!columnVisibility.customer_company" style="min-width: 9rem">
                            <template #body="{ data }">
                                <span class="text-overflow-ellipsis inline-block overflow-hidden white-space-nowrap"
                                    style="max-width: 12rem">{{ data.customer_company || '—' }}</span>
                            </template>
                        </Column>
                        <Column field="total_amount" header="Total" sortable :show-filter-menu="true"
                            style="width: 8rem">
                            <template #body="{ data }">
                                {{ formatRupiah(data.total_amount) }}
                            </template>
                            <template #filter="{ filterModel }">
                                <InputNumber v-model="filterModel.value" input-id="filter-total-amount"
                                    :min-fraction-digits="0" :max-fraction-digits="2" placeholder="Nominal"
                                    class="w-full" input-class="w-full" />
                            </template>
                        </Column>
                        <Column field="order_status" header="Status Order" sortable :show-filter-menu="true"
                            :hidden="!columnVisibility.order_status" style="width: 8rem">
                            <template #body="{ data }">
                                <Tag :value="data.order_status"
                                    :severity="orderSeverityMap[data.order_status] || 'secondary'"
                                    :style="{ fontSize: 'var(--fw-font-size-sm)' }" />
                            </template>
                            <template #filter="{ filterModel }">
                                <Dropdown v-model="filterModel.value" :options="columnOrderStatusOptions"
                                    option-label="label" option-value="value" placeholder="Status" class="w-full"
                                    size="small" show-clear />
                            </template>
                        </Column>
                        <Column field="payment_method" header="Bayar" sortable :show-filter-menu="true"
                            style="width: 6rem">
                            <template #filter="{ filterModel }">
                                <Dropdown v-model="filterModel.value" :options="columnPaymentMethodOptions"
                                    option-label="label" option-value="value" placeholder="Metode" class="w-full"
                                    size="small" show-clear />
                            </template>
                        </Column>
                        <Column field="customer_city" header="Kota" sortable :show-filter-menu="true"
                            :hidden="!columnVisibility.customer_city" style="min-width: 7rem" />
                        <Column field="customer_country" header="Negara" sortable :show-filter-menu="true"
                            :hidden="!columnVisibility.customer_country" style="width: 6rem" />
                        <Column field="customer_status" header="Status Cust." sortable :show-filter-menu="true"
                            :hidden="!columnVisibility.customer_status" style="width: 8rem">
                            <template #body="{ data }">
                                <Tag :value="data.customer_status"
                                    :severity="customerSeverityMap[data.customer_status] || 'secondary'"
                                    :style="{ fontSize: 'var(--fw-font-size-sm)' }" />
                            </template>
                            <template #filter="{ filterModel }">
                                <Dropdown v-model="filterModel.value" :options="columnCustomerStatusOptions"
                                    option-label="label" option-value="value" placeholder="Status" class="w-full"
                                    size="small" show-clear />
                            </template>
                        </Column>
                        <Column header="Aksi" :sortable="false" :show-filter-menu="false" header-style="width: 5.75rem"
                            style="width: 5.75rem; text-align: center">
                            <template #body="{ data }">
                                <div class="flex align-items-center justify-content-center gap-0" @click.stop>
                                    <Button v-if="can('order_update')" icon="pi pi-pencil" severity="secondary"
                                        variant="text" rounded size="small" title="Edit order"
                                        :aria-label="'Edit order ' + (data.order_number || data.id)"
                                        @click="openOrderDialog(true, data)" />
                                    <Button v-if="can('order_delete')" icon="pi pi-trash" severity="danger"
                                        variant="text" rounded size="small" title="Hapus order"
                                        :aria-label="'Hapus order ' + (data.order_number || data.id)"
                                        @click="confirmDeleteOrders([data.id])" />
                                </div>
                            </template>
                        </Column>
                    </AppTable>
                </div>
            </template>
            <template #footer>
                <Paginator :rows="lazyParams.rows" :rows-per-page-options="rowsPerPageValues" :total-records="total"
                    :first="lazyParams.first" class="fw-paginator-bar" @page="onLazyLoad">
                    <template #container="{
                        first,
                        last,
                        page,
                        pageCount,
                        rows,
                        totalRecords,
                        prevPageCallback,
                        nextPageCallback,
                        firstPageCallback,
                        lastPageCallback,
                        rowChangeCallback,
                        changePageCallback,
                    }">
                        <div
                            class="flex flex-column sm:flex-row flex-wrap align-items-stretch sm:align-items-center justify-content-between gap-3 py-1 px-1 w-full">
                            <div class="flex flex-column gap-2 min-w-0">
                                <div class="flex flex-wrap align-items-center gap-2">
                                    <label class="text-sm text-color-secondary white-space-nowrap"
                                        for="dev-sample-cutord-local-rows">
                                        Baris per halaman
                                    </label>
                                    <Dropdown input-id="dev-sample-cutord-local-rows" :model-value="rows"
                                        :options="rowsPerPageDropdownOptions" option-label="label" option-value="value"
                                        size="small" class="fw-paginator-rows-dropdown"
                                        :pt="{ root: { class: 'text-sm' } }" @update:model-value="rowChangeCallback" />
                                    <span class="text-sm text-color-secondary">
                                        <template v-if="totalRecords === 0">Tidak ada data untuk ditampilkan.</template>
                                        <template v-else>
                                            Menampilkan
                                            <strong class="text-color">{{ first }}</strong>
                                            –
                                            <strong class="text-color">{{ last }}</strong>
                                            dari
                                            <strong class="text-color">{{ totalRecords.toLocaleString('id-ID')
                                                }}</strong>
                                            order
                                        </template>
                                    </span>
                                </div>
                            </div>
                            <div class="flex flex-wrap align-items-center justify-content-end gap-1" role="navigation"
                                aria-label="Navigasi halaman">
                                <Button icon="pi pi-angle-double-left" text rounded size="small"
                                    :disabled="page <= 0 || pageCount <= 1" aria-label="Halaman pertama"
                                    @click="firstPageCallback()" />
                                <Button icon="pi pi-angle-left" text rounded size="small"
                                    :disabled="page <= 0 || pageCount <= 1" aria-label="Halaman sebelumnya"
                                    @click="prevPageCallback()" />
                                <template v-for="(pItem, idx) in paginatorPageButtons(page, pageCount)"
                                    :key="'p-' + idx + '-' + (pItem ?? 'e')">
                                    <span v-if="pItem === null" class="px-1 text-sm text-color-secondary select-none"
                                        aria-hidden="true">…</span>
                                    <Button v-else :label="String(pItem)"
                                        :severity="page === pItem - 1 ? 'primary' : 'secondary'"
                                        :variant="page === pItem - 1 ? 'flat' : 'outlined'" size="small"
                                        class="fw-paginator-page-btn text-xs" :aria-label="'Halaman ' + pItem"
                                        :aria-current="page === pItem - 1 ? 'page' : undefined"
                                        @click="changePageCallback(pItem - 1)" />
                                </template>
                                <Button icon="pi pi-angle-right" text rounded size="small"
                                    :disabled="page >= pageCount - 1 || pageCount <= 1" aria-label="Halaman berikutnya"
                                    @click="nextPageCallback()" />
                                <Button icon="pi pi-angle-double-right" text rounded size="small"
                                    :disabled="page >= pageCount - 1 || pageCount <= 1" aria-label="Halaman terakhir"
                                    @click="lastPageCallback()" />
                            </div>
                        </div>
                    </template>
                </Paginator>
            </template>
        </Card>

        <Dialog v-model:visible="showDetail" header="Detail order & pelanggan" modal
            :style="{ width: 'min(520px, 95vw)' }" :dismissable-mask="true" @hide="selectedRow = null">
            <div v-if="selectedRow" class="flex flex-column gap-3">
                <div class="flex justify-content-center mb-2">
                    <Avatar :image="selectedRow.avatar_url || undefined" shape="circle" size="xlarge" />
                </div>
                <div class="font-semibold mb-2">Order</div>
                <div class="grid">
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">ID Order</label>
                        <div>{{ selectedRow.id }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">No. Order</label>
                        <div>{{ selectedRow.order_number }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Tanggal</label>
                        <div>{{ formatDate(selectedRow.order_date) }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Total</label>
                        <div>{{ formatRupiah(selectedRow.total_amount) }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Status order</label>
                        <div>
                            <Tag :value="selectedRow.order_status"
                                :severity="orderSeverityMap[selectedRow.order_status] || 'secondary'" />
                        </div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Pembayaran</label>
                        <div>{{ selectedRow.payment_method }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Kirim — kota</label>
                        <div>{{ selectedRow.shipping_city || '—' }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Kirim — negara</label>
                        <div>{{ selectedRow.shipping_country || '—' }}</div>
                    </div>
                </div>
                <Divider />
                <div class="font-semibold mb-2">Pelanggan</div>
                <div class="grid">
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Kode</label>
                        <div>{{ selectedRow.customer_code }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Nama</label>
                        <div>{{ selectedRow.customer_name }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Email</label>
                        <div>{{ selectedRow.customer_email || '—' }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Perusahaan</label>
                        <div>{{ selectedRow.customer_company || '—' }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Kota / Negara</label>
                        <div>{{ selectedRow.customer_city || '—' }} / {{ selectedRow.customer_country || '—' }}</div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Status</label>
                        <div>
                            <Tag :value="selectedRow.customer_status"
                                :severity="customerSeverityMap[selectedRow.customer_status] || 'secondary'" />
                        </div>
                    </div>
                    <div class="col-12 md:col-6">
                        <label class="block mb-1 font-medium text-color-secondary">Terverifikasi</label>
                        <div>
                            <Tag :severity="selectedRow.customer_verified ? 'success' : 'secondary'"
                                :value="selectedRow.customer_verified ? 'Ya' : 'Tidak'" />
                        </div>
                    </div>
                </div>
            </div>
            <template #footer>
                <Button label="Tutup" severity="secondary" @click="showDetail = false" />
            </template>
        </Dialog>

        <Dialog v-model:visible="showOrderDialog" :header="isOrderEdit ? 'Edit order' : 'Order baru'" modal
            :style="{ width: 'min(520px, 94vw)' }" :dismissable-mask="true">
            <div class="flex flex-column gap-3">
                <template v-if="isOrderEdit">
                    <div class="flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-order-no">No. order</label>
                        <InputText id="fw-order-no" v-model="orderForm.order_number" disabled class="w-full"
                            size="small" />
                    </div>
                </template>
                <div v-if="!isOrderEdit" class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-order-cust">Pelanggan</label>
                    <Dropdown id="fw-order-cust" v-model="orderForm.customer_id" :options="customerOptions"
                        option-label="label" option-value="id" placeholder="Pilih pelanggan" class="w-full" size="small"
                        filter :loading="customerOptionsLoading" :virtual-scroller-options="{ itemSize: 32 }" show-clear
                        @filter="onCustomerDropdownFilter" />
                </div>
                <div class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-order-date">Tanggal order</label>
                    <DatePicker id="fw-order-date" v-model="orderForm.order_date" date-format="dd/mm/yy" class="w-full"
                        size="small" />
                </div>
                <div class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-order-amt">Total</label>
                    <InputNumber id="fw-order-amt" v-model="orderForm.total_amount" input-id="fw-order-amt-in"
                        class="w-full" :min="0" :max-fraction-digits="2" locale="id-ID" />
                </div>
                <div class="grid">
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-order-st">Status</label>
                        <Dropdown id="fw-order-st" v-model="orderForm.order_status" :options="columnOrderStatusOptions"
                            option-label="label" option-value="value" class="w-full" size="small" />
                    </div>
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-order-pay">Bayar</label>
                        <Dropdown id="fw-order-pay" v-model="orderForm.payment_method"
                            :options="columnPaymentMethodOptions" option-label="label" option-value="value"
                            class="w-full" size="small" />
                    </div>
                </div>
                <div class="grid">
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-order-city">Kota kirim</label>
                        <InputText id="fw-order-city" v-model="orderForm.shipping_city" class="w-full" size="small" />
                    </div>
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-order-ctry">Negara kirim</label>
                        <InputText id="fw-order-ctry" v-model="orderForm.shipping_country" class="w-full"
                            size="small" />
                    </div>
                </div>
                <div class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-order-notes">Catatan</label>
                    <Textarea id="fw-order-notes" v-model="orderForm.notes" rows="2" class="w-full" auto-resize />
                </div>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" variant="outlined" size="small"
                    @click="showOrderDialog = false" />
                <Button :label="isOrderEdit ? 'Simpan' : 'Tambah'" icon="pi pi-check" size="small"
                    :loading="orderSaving" :disabled="(!isOrderEdit && !orderForm.customer_id) || orderSaving"
                    @click="saveOrder" />
            </template>
        </Dialog>

        <Dialog v-model:visible="showCustomerDialog" :header="isCustomerEdit ? 'Edit pelanggan' : 'Pelanggan baru'"
            modal :style="{ width: 'min(560px, 94vw)' }" :dismissable-mask="true">
            <div v-if="customerFormLoading" class="flex justify-content-center p-4">
                <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
            </div>
            <div v-else class="flex flex-column gap-3">
                <div v-if="!isCustomerEdit" class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-cust-code">Kode (opsional)</label>
                    <InputText id="fw-cust-code" v-model="customerForm.code" class="w-full" size="small"
                        placeholder="Kosongkan untuk otomatis" />
                </div>
                <div v-else class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-cust-code-ro">Kode</label>
                    <InputText id="fw-cust-code-ro" v-model="customerForm.code" disabled class="w-full" size="small" />
                </div>
                <div class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-cust-name">Nama</label>
                    <InputText id="fw-cust-name" v-model="customerForm.name" class="w-full" size="small" />
                </div>
                <div class="grid">
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-co">Perusahaan</label>
                        <InputText id="fw-cust-co" v-model="customerForm.company" class="w-full" size="small" />
                    </div>
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-email">Email</label>
                        <InputText id="fw-cust-email" v-model="customerForm.email" class="w-full" size="small" />
                    </div>
                </div>
                <div class="grid">
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-city">Kota</label>
                        <InputText id="fw-cust-city" v-model="customerForm.city" class="w-full" size="small" />
                    </div>
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-country">Negara</label>
                        <InputText id="fw-cust-country" v-model="customerForm.country" class="w-full" size="small" />
                    </div>
                </div>
                <div class="grid">
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-phone">Telepon</label>
                        <InputText id="fw-cust-phone" v-model="customerForm.phone" class="w-full" size="small" />
                    </div>
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-rep">Representatif</label>
                        <InputText id="fw-cust-rep" v-model="customerForm.representative" class="w-full" size="small" />
                    </div>
                </div>
                <div class="grid">
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-st">Status</label>
                        <Dropdown id="fw-cust-st" v-model="customerForm.status" :options="columnCustomerStatusOptions"
                            option-label="label" option-value="value" class="w-full" size="small" />
                    </div>
                    <div class="col-12 md:col-6 flex flex-column gap-1">
                        <label class="text-sm font-medium text-color-secondary" for="fw-cust-rating">Rating</label>
                        <Dropdown id="fw-cust-rating" v-model="customerForm.rating" :options="ratingSelectOptions"
                            option-label="label" option-value="value" placeholder="Opsional" class="w-full" size="small"
                            show-clear />
                    </div>
                </div>
                <div class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-cust-added">Tanggal daftar</label>
                    <DatePicker id="fw-cust-added" v-model="customerForm.date_added" date-format="dd/mm/yy"
                        class="w-full" size="small" />
                </div>
                <div class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-cust-avatar">URL avatar</label>
                    <InputText id="fw-cust-avatar" v-model="customerForm.avatar_url" class="w-full" size="small" />
                </div>
                <div class="flex flex-column gap-1">
                    <label class="text-sm font-medium text-color-secondary" for="fw-cust-notes">Catatan</label>
                    <Textarea id="fw-cust-notes" v-model="customerForm.notes" rows="2" class="w-full" auto-resize />
                </div>
                <div class="flex align-items-center gap-2">
                    <Checkbox v-model="customerForm.verified" input-id="fw-cust-verified" binary />
                    <label for="fw-cust-verified" class="text-sm cursor-pointer">Terverifikasi</label>
                </div>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" variant="outlined" size="small"
                    @click="showCustomerDialog = false" />
                <Button :label="isCustomerEdit ? 'Simpan' : 'Tambah'" icon="pi pi-check" size="small"
                    :loading="customerSaving" :disabled="customerFormLoading || customerSaving" @click="saveCustomer" />
            </template>
        </Dialog>
    </div>
</template>

<style scoped>
.module-dev-sample-cutord-local {
    padding: 0;
    font-size: var(--fw-font-size-md);
    /* Fallback sebelum JS; diperbarui oleh updateModuleFillHeight() */
    --fw-dt-fill-height: min(70dvh, 640px);
    height: var(--fw-dt-fill-height);
    min-height: 260px;
    /* fallback sampai thead diukur; cluster kiri ≈ # + ID + No.Order (boleh sesuaikan jika lebar kolom diubah) */
    --fw-dt-thead-offset: 3rem;
    /* checkbox + # + ID + No.Order (kira-kira) */
    --fw-dt-rowgroup-sticky-min: 21.5rem;
}

.module-dev-sample-cutord-local :deep(.fw-sample-orders-card.p-card) {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
}

.module-dev-sample-cutord-local :deep(.fw-sample-orders-card .p-card-header) {
    flex-shrink: 0;
    border-top-left-radius: var(--fw-radius);
    border-top-right-radius: var(--fw-radius);
}

.module-dev-sample-cutord-local :deep(.fw-sample-orders-card .p-card-body) {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 0;
}

.module-dev-sample-cutord-local :deep(.fw-sample-orders-card .p-card-content) {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 0;
}

.module-dev-sample-cutord-local :deep(.fw-sample-orders-card .p-card-footer) {
    flex-shrink: 0;
}

.module-dev-sample-cutord-local :deep(.fw-dt-page-content) {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
}

/* 
.table-container {
    height: calc(100vh - 420px);
    overflow: auto;
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-border-radius);
} */

.search-field {
    min-width: 220px;
    flex: 1 1 200px;
}

.fw-status-filter {
    min-width: 11rem;
}

.fw-dt-global-search {
    min-width: 12rem;
    flex: 1 1 200px;
    max-width: 22rem;
}

.fw-order-status-multiselect {
    min-width: 14rem;
    max-width: 28rem;
}

.fw-col-toggle-scroll {
    max-height: 18rem;
    overflow-y: auto;
}

:deep(.fw-column-toggle-panel .fw-col-toggle-row:not(:last-child)) {
    border-bottom: 1px solid var(--fw-border);
}

/* Frozen + scroll horizontal: latar sel beku harus opak + di atas lapisan scroll agar teks tidak menumpuk */
/* thead harus di atas frozen tbody (tbody beku z-index 2), jika tidak header tertutup saat scroll vertikal */
:deep(.fw-datatable-advanced.p-datatable-scrollable .p-datatable-scrollable-table > .p-datatable-thead) {
    z-index: 4;
}

:deep(.fw-datatable-advanced.p-datatable-scrollable .p-datatable-scrollable-table > .p-datatable-frozen-tbody) {
    z-index: 2;
}

/*
 * Sel header beku punya position:sticky + hanya inset horizontal dari Prime → top:auto mematikan sticky vertikal.
 * inset-block-start:0 menempel ke atas kontainer scroll saat scroll vertikal (sama seperti sel header non-beku lewat thead).
 */
:deep(.fw-datatable-advanced.p-datatable-scrollable th.p-datatable-frozen-column) {
    z-index: 5;
    inset-block-start: 0;
}

:deep(.fw-datatable-advanced.p-datatable-scrollable td.p-datatable-frozen-column) {
    z-index: 2;
    isolation: isolate;
}

/* Ganti background: inherit Prime (sering transparan pada striping/hover) dengan warna solid tema */
:deep(.fw-datatable-advanced.p-datatable-striped.p-datatable-scrollable .p-datatable-frozen-tbody > tr.p-row-even > td.p-datatable-frozen-column) {
    background-color: var(--fw-bg) !important;
}

:deep(.fw-datatable-advanced.p-datatable-striped.p-datatable-scrollable .p-datatable-frozen-tbody > tr.p-row-odd > td.p-datatable-frozen-column) {
    background-color: var(--fw-bg2) !important;
}

/* Hover baris beku: color-mix ke latar baris agar tidak tembus seperti rgba accent */
:deep(.fw-datatable-advanced.p-datatable-hoverable.p-datatable-striped.p-datatable-scrollable .p-datatable-frozen-tbody > tr.p-row-even:not(.p-datatable-row-selected):hover > td.p-datatable-frozen-column) {
    background-color: color-mix(in srgb, var(--fw-accent) 14%, var(--fw-bg)) !important;
}

:deep(.fw-datatable-advanced.p-datatable-hoverable.p-datatable-striped.p-datatable-scrollable .p-datatable-frozen-tbody > tr.p-row-odd:not(.p-datatable-row-selected):hover > td.p-datatable-frozen-column) {
    background-color: color-mix(in srgb, var(--fw-accent) 14%, var(--fw-bg2)) !important;
}

/* Subheader grup: tempel di bawah thead saat scroll vertikal (offset diukur dari tinggi thead) */
:deep(.fw-datatable-advanced.p-datatable-scrollable .p-datatable-scrollable-table > .p-datatable-tbody > tr.p-datatable-row-group-header) {
    position: sticky;
    inset-block-start: var(--fw-dt-thead-offset, 3rem);
    z-index: 3;
}

:deep(.fw-datatable-advanced .p-datatable-row-group-header > td) {
    background: var(--fw-bg2);
    border-block-end: 1px solid var(--fw-border);
    vertical-align: middle;
}

/*
 * Bagian kiri subheader (ikon + pelanggan) menempel di tepi kiri area scroll seperti cluster kolom beku,
 * supaya saat scroll horizontal tag agregat geser tetapi label grup tetap terbaca.
 */
:deep(.fw-datatable-advanced .fw-rowgroup-sticky-cluster) {
    position: sticky;
    left: 0;
    z-index: 2;
    min-width: min(100%, var(--fw-dt-rowgroup-sticky-min, 18.5rem));
    padding: 0.125rem 0.5rem 0.125rem 0;
    margin: -0.125rem 0;
    background: var(--fw-bg2);
    box-shadow: 4px 0 10px -6px color-mix(in srgb, var(--fw-text) 18%, transparent);
}

.fw-paginator-bar {
    border-top: 1px solid var(--fw-border);
}

.fw-paginator-rows-dropdown {
    min-width: 5.5rem;
}

.fw-paginator-page-btn {
    min-width: 1.5rem;
    padding: 0.2rem;
}

/** Classname untuk modul DataTable: tabel + paginator + context menu */
:deep(.fw-paginator-bar .p-paginator) {
    border-bottom-left-radius: 1rem;
    border-bottom-right-radius: 1rem;
}

.fw-sample-orders-panel {
    border-top-left-radius: inherit;
    border-top-right-radius: inherit;
}

/* :deep(.fw-sample-orders-panel .p-panel-header) {
    border-top-left-radius: inherit;
    border-top-right-radius: inherit;
} */
</style>
