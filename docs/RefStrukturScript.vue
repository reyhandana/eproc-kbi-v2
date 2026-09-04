<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { ref, computed, onMounted } from 'vue';
import { useToast } from '@/composables/useToast';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';

// ============================================================
// COMPOSABLES — setiap fitur berdiri sendiri (simulasi lokal;
// modul nyata: ganti dengan useApi / useRbac sesuai kebutuhan)
// ============================================================

/**
 * Simulasi sesi user — di modul FW-Integra data user biasanya dari API / auth.
 */
function useUser() {
    const user = ref(null);
    const isLoading = ref(false);
    const error = ref('');
    const isLoggedIn = computed(() => !!user.value);
    const fullName = computed(() => user.value?.name ?? '');

    async function fetchUser(id) {
        isLoading.value = true;
        error.value = '';
        try {
            await new Promise((r) => setTimeout(r, 250));
            user.value = { id, name: `User Demo #${id}` };
        } catch (e) {
            error.value = 'Gagal memuat user.';
        } finally {
            isLoading.value = false;
        }
    }

    function logout() {
        user.value = null;
    }

    return { user, isLoading, error, isLoggedIn, fullName, fetchUser, logout };
}

/**
 * Simulasi keranjang — pola state terpisah; di modul nyata sesuaikan domain.
 */
function useCart() {
    const items = ref([]);
    const discount = ref(0);

    const totalItems = computed(() => items.value.reduce((sum, i) => sum + i.qty, 0));
    const subtotal = computed(() => items.value.reduce((sum, i) => sum + i.price * i.qty, 0));
    const total = computed(() => Math.max(0, subtotal.value - discount.value));

    function addItem(product) {
        const existing = items.value.find((i) => i.id === product.id);
        if (existing) {
            existing.qty += 1;
        } else {
            items.value.push({ ...product, qty: 1 });
        }
    }

    function removeItem(id) {
        items.value = items.value.filter((i) => i.id !== id);
    }

    function applyCoupon(code) {
        const c = code.trim().toUpperCase();
        discount.value = c === 'HEMAT' ? 15000 : 0;
    }

    function clearCart() {
        items.value = [];
        discount.value = 0;
    }

    return {
        items,
        totalItems,
        subtotal,
        discount,
        total,
        addItem,
        removeItem,
        applyCoupon,
        clearCart,
    };
}

// --- Fitur: User ---
const {
    isLoading,
    error,
    isLoggedIn,
    fullName,
    fetchUser,
    logout,
} = useUser();

// --- Fitur: Cart ---
const {
    items,
    totalItems,
    subtotal,
    discount,
    total,
    addItem,
    removeItem,
    applyCoupon,
    clearCart,
} = useCart();

// --- Notifikasi: gunakan useToast (bukan window.alert) — selaras modul FW-Integra ---
const toast = useToast();

// ============================================================
// LOCAL STATE (hanya relevan di komponen ini)
// ============================================================
const couponInput = ref('');

// ============================================================
// HANDLERS — menggabungkan logika + feedback pengguna
// ============================================================

function handleLogout() {
    logout();
    toast.info('Kamu telah logout.');
}

function handleAddItem(product) {
    if (!isLoggedIn.value) {
        toast.error('Login dulu sebelum belanja.');
        return;
    }
    addItem(product);
    toast.success(`${product.name} ditambahkan ke keranjang.`);
}

function handleRemoveItem(id) {
    removeItem(id);
    toast.info('Item dihapus dari keranjang.');
}

function handleApplyCoupon() {
    const raw = couponInput.value.trim();
    applyCoupon(raw);
    if (raw.toUpperCase() === 'HEMAT') {
        toast.success('Kupon diterapkan.');
    } else if (raw) {
        toast.warning('Kode tidak dikenali (coba HEMAT).');
    } else {
        toast.info('Masukkan kode kupon.');
    }
    couponInput.value = '';
}

function handleClearCart() {
    clearCart();
    toast.info('Keranjang dikosongkan.');
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => {
    // Contoh: muat data awal — di modul nyata panggil load() / module(...)
});
</script>

<template>
  <!-- Acuan pola urutan blok + PrimeVue — .cursor/rules/fw/04-vue-standards.mdc §12 -->
  <!-- Ini bukan modul FW-Integra (tanpa useApi/RBAC); hanya contoh struktur & UI. -->
  <div class="module-ref-struktur p-3 flex flex-column gap-3" style="font-size: var(--fw-font-size-md)">

    <!-- ==============================
         USER SECTION (simulasi)
         ============================== -->
    <Card>
      <template #title>Sesi pengguna (simulasi)</template>
      <template #content>
        <div class="flex flex-column gap-2">
          <div v-if="isLoading" class="text-color-secondary">Memuat user…</div>
          <Message v-else-if="error" severity="error" :closable="false">{{ error }}</Message>
          <template v-else-if="isLoggedIn">
            <p class="m-0">Selamat datang, <strong>{{ fullName }}</strong></p>
            <Button
              label="Logout"
              icon="pi pi-sign-out"
              severity="secondary"
              size="small"
              @click="handleLogout"
            />
          </template>
          <template v-else>
            <p class="m-0 text-color-secondary">Belum login.</p>
            <Button
              label="Login sebagai User #1"
              icon="pi pi-user"
              size="small"
              @click="fetchUser(1)"
            />
          </template>
        </div>
      </template>
    </Card>

    <!-- ==============================
         CART SECTION (simulasi + DataTable)
         ============================== -->
    <Card>
      <template #title>Keranjang ({{ totalItems }} item)</template>
      <template #subtitle>Contoh <code class="text-sm">DataTable</code> — kolom pertama nomor urut (aturan UI modul).</template>
      <template #content>
        <div class="flex flex-column gap-3">
          <DataTable
            :value="items"
            data-key="id"
            striped-rows
            show-gridlines
            class="p-datatable-sm"
            scrollable
            scroll-height="240px"
          >
            <Column header="No." style="width: 4rem">
              <template #body="{ index }">
                {{ index + 1 }}
              </template>
            </Column>
            <Column field="name" header="Produk" />
            <Column field="qty" header="Qty" style="width: 5rem" />
            <Column header="Subtotal" style="width: 10rem">
              <template #body="{ data }">
                Rp {{ (data.price * data.qty).toLocaleString('id-ID') }}
              </template>
            </Column>
            <Column header="" style="width: 4rem">
              <template #body="{ data }">
                <Button
                  icon="pi pi-times"
                  severity="danger"
                  variant="text"
                  rounded
                  size="small"
                  aria-label="Hapus item"
                  @click="handleRemoveItem(data.id)"
                />
              </template>
            </Column>
          </DataTable>

          <Message v-if="!items.length" severity="secondary" :closable="false">
            Keranjang kosong — tambah contoh produk di bawah.
          </Message>

          <div v-if="items.length" class="flex flex-column gap-2">
            <div class="flex justify-content-between">
              <span>Subtotal</span>
              <span>Rp {{ subtotal.toLocaleString('id-ID') }}</span>
            </div>
            <div v-if="discount > 0" class="flex justify-content-between font-medium">
              <span>Diskon</span>
              <span>− Rp {{ discount.toLocaleString('id-ID') }}</span>
            </div>
            <div class="flex justify-content-between font-bold">
              <span>Total</span>
              <span>Rp {{ total.toLocaleString('id-ID') }}</span>
            </div>
            <div class="flex flex-wrap gap-2 align-items-end">
              <div class="flex flex-column gap-1 flex-1" style="min-width: 12rem">
                <label for="ref-coupon" class="text-sm font-medium">Kode kupon</label>
                <InputText
                  id="ref-coupon"
                  v-model="couponInput"
                  placeholder="contoh: HEMAT"
                  class="w-full"
                  size="small"
                  @keyup.enter="handleApplyCoupon"
                />
              </div>
              <Button
                label="Terapkan"
                icon="pi pi-check"
                size="small"
                @click="handleApplyCoupon"
              />
              <Button
                label="Kosongkan"
                icon="pi pi-trash"
                severity="secondary"
                size="small"
                @click="handleClearCart"
              />
            </div>
          </div>

          <div class="flex flex-wrap gap-2">
            <Button
              label="Tambah Sepatu"
              icon="pi pi-plus"
              size="small"
              @click="handleAddItem({ id: 1, name: 'Sepatu', price: 250000 })"
            />
            <Button
              label="Tambah Kaos"
              icon="pi pi-plus"
              size="small"
              severity="secondary"
              @click="handleAddItem({ id: 2, name: 'Kaos', price: 100000 })"
            />
          </div>
        </div>
      </template>
    </Card>

  </div>
</template>

<style scoped>
.module-ref-struktur {
    min-height: 0;
}
</style>
