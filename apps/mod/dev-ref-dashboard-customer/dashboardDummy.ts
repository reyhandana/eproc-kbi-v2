/**
 * Dataset demo dashboard — angka kaya & menarik untuk showcase UI.
 * Shape identik dengan live (tanpa query DB).
 */

import { formatPeriodLabelId } from './helpers.js';

/** Ringkasan dashboard customer/order (shape API). */
export type DashboardSummary = {
  period: { from: string; to: string; label: string; compare_label: string };
  kpi: {
    total_customers: number;
    total_customers_caption: string;
    total_customers_change_pct: number;
    active_customers: number;
    active_customers_caption: string;
    active_customers_change_pct: number;
    total_orders: number;
    total_orders_caption: string;
    total_orders_change_pct: number;
    total_revenue: number;
    total_revenue_caption: string;
    total_revenue_change_pct: number;
    avg_order_value: number;
    avg_order_value_caption: string;
    avg_order_value_change_pct: number;
  };
  revenue_trend: { labels: string[]; values: number[] };
  order_status: { key: string; label: string; count: number; pct: number; color: string }[];
  order_status_total: number;
  top_cities: { city: string; orders: number }[];
  verified: { verified: number; unverified: number; verified_pct: number; unverified_pct: number };
  payment_methods: { key: string; label: string; pct: number; icon: string; color: string }[];
  performance: {
    month_label: string;
    revenue: number;
    revenue_change_pct: number;
    orders: number;
    orders_change_pct: number;
    new_customers: number;
    new_customers_change_pct: number;
    sparklines: { revenue: number[]; orders: number[]; new_customers: number[] };
  };
  recent_orders: {
    order_number: string;
    customer_name: string;
    order_date: string;
    total_amount: number;
    status: string;
    payment_method: string;
  }[];
  recent_orders_meta: { shown: number; total_in_period: number };
  top_customers: {
    name: string;
    company: string;
    city: string;
    total_spent: number;
    rating: number;
    avatar_url: string;
  }[];
  follow_ups: {
    title: string;
    description: string;
    due_date: string;
    due_relative: string;
    tone: string;
    icon: string;
  }[];
  /** Bar chart: volume pesanan per hari dalam minggu. */
  orders_by_weekday: { labels: string[]; values: number[] };
  /** Progress target periode vs realisasi. */
  period_goals: {
    key: string;
    label: string;
    current: number;
    target: number;
    pct: number;
    unit: 'currency' | 'number';
    color: string;
  }[];
  /** Distribusi rating pelanggan (1–5 bintang). */
  rating_distribution: { stars: number; count: number; pct: number }[];
  data_source: 'live' | 'dummy';
  is_dummy: boolean;
  _dummy_note?: string;
};

/** Payload demo sesuai mockup (Mei 2025) — untuk preview konten dashboard. */
export function getDashboardSummaryDummy(_params: Record<string, unknown> = {}): DashboardSummary {
  const from = '2025-05-01';
  const to = '2025-05-31';
  return {
    period: {
      from,
      to,
      label: formatPeriodLabelId(from, to),
      compare_label: 'vs Apr 2025',
    },
    kpi: {
      total_customers: 2458,
      total_customers_caption: 'Total terdaftar',
      total_customers_change_pct: 12.6,
      active_customers: 1872,
      active_customers_caption: 'Aktif (12 bulan terakhir)',
      active_customers_change_pct: 9.8,
      total_orders: 6842,
      total_orders_caption: 'Total pesanan',
      total_orders_change_pct: 15.4,
      total_revenue: 18_750_000_000,
      total_revenue_caption: 'Total pendapatan',
      total_revenue_change_pct: 18.7,
      avg_order_value: 2_740_000,
      avg_order_value_caption: 'Rata-rata per pesanan',
      avg_order_value_change_pct: 2.9,
    },
    revenue_trend: {
      labels: ['Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei'],
      values: [
        980_000_000, 1_120_000_000, 1_050_000_000, 1_280_000_000, 1_350_000_000, 1_480_000_000,
        1_620_000_000, 1_540_000_000, 1_710_000_000, 1_890_000_000, 2_050_000_000, 2_280_000_000,
      ],
    },
    order_status: [
      { key: 'PENDING', label: 'Pending', count: 1245, pct: 18.2, color: '#f59e0b' },
      { key: 'DELIVERED', label: 'Completed', count: 3606, pct: 52.7, color: '#22c55e' },
      { key: 'SHIPPED', label: 'Shipped', count: 1403, pct: 20.5, color: '#3b82f6' },
      { key: 'CANCELLED', label: 'Cancelled', count: 588, pct: 8.6, color: '#ef4444' },
    ],
    order_status_total: 6842,
    top_cities: [
      { city: 'Jakarta', orders: 1842 },
      { city: 'Bandung', orders: 1264 },
      { city: 'Surabaya', orders: 1098 },
      { city: 'Yogyakarta', orders: 876 },
      { city: 'Semarang', orders: 742 },
      { city: 'Makassar', orders: 620 },
      { city: 'Medan', orders: 548 },
      { city: 'Denpasar', orders: 412 },
    ],
    verified: {
      verified: 1689,
      unverified: 769,
      verified_pct: 68.7,
      unverified_pct: 31.3,
    },
    payment_methods: [
      { key: 'TRANSFER', label: 'Transfer', pct: 42.3, icon: 'pi pi-building', color: '#3b82f6' },
      { key: 'CREDIT_CARD', label: 'Credit Card', pct: 31.4, icon: 'pi pi-credit-card', color: '#8b5cf6' },
      { key: 'COD', label: 'Cash', pct: 15.7, icon: 'pi pi-wallet', color: '#22c55e' },
      { key: 'EWALLET', label: 'E-Wallet', pct: 10.6, icon: 'pi pi-mobile', color: '#f59e0b' },
    ],
    performance: {
      month_label: 'Mei 2025',
      revenue: 3_750_000_000,
      revenue_change_pct: 12.4,
      orders: 1362,
      orders_change_pct: 8.7,
      new_customers: 248,
      new_customers_change_pct: 15.2,
      sparklines: {
        revenue: [2.1, 2.4, 2.55, 2.9, 3.15, 3.45, 3.75],
        orders: [980, 1040, 1120, 1190, 1260, 1310, 1362],
        new_customers: [155, 172, 188, 205, 218, 232, 248],
      },
    },
    recent_orders: [
      {
        order_number: 'ORD-2025-005684',
        customer_name: 'Budi Santoso',
        order_date: '2025-05-28',
        total_amount: 4_850_000,
        status: 'DELIVERED',
        payment_method: 'TRANSFER',
      },
      {
        order_number: 'ORD-2025-005683',
        customer_name: 'Siti Nurhaliza',
        order_date: '2025-05-28',
        total_amount: 2_150_000,
        status: 'SHIPPED',
        payment_method: 'CREDIT_CARD',
      },
      {
        order_number: 'ORD-2025-005682',
        customer_name: 'Andi Wijaya',
        order_date: '2025-05-27',
        total_amount: 7_320_000,
        status: 'PENDING',
        payment_method: 'EWALLET',
      },
      {
        order_number: 'ORD-2025-005681',
        customer_name: 'Dewi Lestari',
        order_date: '2025-05-27',
        total_amount: 1_890_000,
        status: 'DELIVERED',
        payment_method: 'COD',
      },
      {
        order_number: 'ORD-2025-005680',
        customer_name: 'Rudi Hartono',
        order_date: '2025-05-26',
        total_amount: 5_640_000,
        status: 'SHIPPED',
        payment_method: 'TRANSFER',
      },
      {
        order_number: 'ORD-2025-005679',
        customer_name: 'Maya Putri',
        order_date: '2025-05-26',
        total_amount: 3_210_000,
        status: 'PROCESSING',
        payment_method: 'CREDIT_CARD',
      },
      {
        order_number: 'ORD-2025-005678',
        customer_name: 'Fajar Pratama',
        order_date: '2025-05-25',
        total_amount: 9_450_000,
        status: 'DELIVERED',
        payment_method: 'TRANSFER',
      },
      {
        order_number: 'ORD-2025-005677',
        customer_name: 'Lina Marlina',
        order_date: '2025-05-25',
        total_amount: 1_275_000,
        status: 'CANCELLED',
        payment_method: 'COD',
      },
    ],
    recent_orders_meta: { shown: 8, total_in_period: 1362 },
    top_customers: [
      {
        name: 'Budi Santoso',
        company: 'PT Maju Jaya',
        city: 'Jakarta',
        total_spent: 128_500_000,
        rating: 5,
        avatar_url: 'https://i.pravatar.cc/100?u=c1',
      },
      {
        name: 'Siti Nurhaliza',
        company: 'CV Berkah Abadi',
        city: 'Bandung',
        total_spent: 96_200_000,
        rating: 5,
        avatar_url: 'https://i.pravatar.cc/100?u=c2',
      },
      {
        name: 'Andi Wijaya',
        company: 'PT Nusantara Digi',
        city: 'Surabaya',
        total_spent: 87_450_000,
        rating: 4,
        avatar_url: 'https://i.pravatar.cc/100?u=c3',
      },
      {
        name: 'Dewi Lestari',
        company: 'UD Sejahtera',
        city: 'Yogyakarta',
        total_spent: 74_800_000,
        rating: 5,
        avatar_url: 'https://i.pravatar.cc/100?u=c5',
      },
      {
        name: 'Rudi Hartono',
        company: 'PT Global Indo',
        city: 'Semarang',
        total_spent: 68_300_000,
        rating: 4,
        avatar_url: 'https://i.pravatar.cc/100?u=c8',
      },
      {
        name: 'Maya Putri',
        company: 'PT Cipta Karya',
        city: 'Makassar',
        total_spent: 61_150_000,
        rating: 5,
        avatar_url: 'https://i.pravatar.cc/100?u=c9',
      },
      {
        name: 'Fajar Pratama',
        company: 'CV Mitra Usaha',
        city: 'Medan',
        total_spent: 54_900_000,
        rating: 4,
        avatar_url: 'https://i.pravatar.cc/100?u=c11',
      },
      {
        name: 'Lina Marlina',
        company: 'PT Bahagia Retail',
        city: 'Denpasar',
        total_spent: 49_750_000,
        rating: 5,
        avatar_url: 'https://i.pravatar.cc/100?u=c12',
      },
    ],
    follow_ups: [
      {
        title: 'PT Maju Jaya',
        description: 'Follow-up quote Q2 enterprise package',
        due_date: '2025-06-02',
        due_relative: 'Besok',
        tone: 'blue',
        icon: 'pi pi-building',
      },
      {
        title: 'CV Berkah Abadi',
        description: 'Konfirmasi renewal kontrak tahunan',
        due_date: '2025-06-03',
        due_relative: '2 hari',
        tone: 'green',
        icon: 'pi pi-phone',
      },
      {
        title: 'Andi Wijaya',
        description: 'Demo fitur modul inventory baru',
        due_date: '2025-06-05',
        due_relative: '4 hari',
        tone: 'purple',
        icon: 'pi pi-desktop',
      },
      {
        title: 'UD Sejahtera',
        description: 'Kirim proposal harga volume order',
        due_date: '2025-06-07',
        due_relative: '6 hari',
        tone: 'orange',
        icon: 'pi pi-envelope',
      },
      {
        title: 'PT Global Indo',
        description: 'Review status pembayaran overdue',
        due_date: '2025-06-08',
        due_relative: '7 hari',
        tone: 'blue',
        icon: 'pi pi-wallet',
      },
      {
        title: 'CV Mitra Usaha',
        description: 'Jadwalkan onboarding akun baru',
        due_date: '2025-06-10',
        due_relative: '9 hari',
        tone: 'green',
        icon: 'pi pi-user-plus',
      },
    ],
    orders_by_weekday: {
      labels: ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'],
      values: [186, 214, 198, 241, 268, 152, 103],
    },
    period_goals: [
      {
        key: 'revenue',
        label: 'Revenue',
        current: 3_750_000_000,
        target: 4_200_000_000,
        pct: 89.3,
        unit: 'currency',
        color: '#7c3aed',
      },
      {
        key: 'orders',
        label: 'Orders',
        current: 1362,
        target: 1500,
        pct: 90.8,
        unit: 'number',
        color: '#2563eb',
      },
      {
        key: 'new_customers',
        label: 'New Customers',
        current: 248,
        target: 280,
        pct: 88.6,
        unit: 'number',
        color: '#16a34a',
      },
      {
        key: 'fulfillment',
        label: 'On-time Delivery',
        current: 1184,
        target: 1300,
        pct: 91.1,
        unit: 'number',
        color: '#0d9488',
      },
    ],
    rating_distribution: [
      { stars: 5, count: 1124, pct: 45.7 },
      { stars: 4, count: 786, pct: 32.0 },
      { stars: 3, count: 342, pct: 13.9 },
      { stars: 2, count: 128, pct: 5.2 },
      { stars: 1, count: 78, pct: 3.2 },
    ],
    data_source: 'dummy',
    is_dummy: true,
    _dummy_note: 'Dataset demo untuk showcase UI dashboard customer & order.',
  };
}
