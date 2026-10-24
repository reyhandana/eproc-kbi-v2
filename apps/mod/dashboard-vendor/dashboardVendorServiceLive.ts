/**
 * Query live dashboard vendor — profil, tender/aanwijzing, dokumen, kontrak, aktivitas (own-data).
 */

import type { Knex } from 'knex';
import { evaluateForm, type VendorFormValues } from '../_shared/eprocVendorFormRules.js';
import type { VendorDashboardSummary } from './dashboardVendorDummy.js';

/** Baris numerik tunggal (count/sum) dari Knex `.first()`. */
function num(row: Record<string, unknown> | undefined, key = 'c'): number {
    const v = row?.[key];
    return v === null || v === undefined ? 0 : Number(v) || 0;
}

/** Format nominal ringkas (mis. "Rp3,45 M"). */
function formatCurrencyShort(value: number): string {
    if (!value) return 'Rp0';
    const abs = Math.abs(value);
    if (abs >= 1_000_000_000) return `Rp${(value / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} M`;
    if (abs >= 1_000_000) return `Rp${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} Jt`;
    return `Rp${Math.round(value).toLocaleString('id-ID')}`;
}

/** Format tanggal singkat Indonesia (tanpa dependency formatter web). */
function formatDateShort(value: unknown): string | null {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Ringkasan "profil belum terdaftar" — user grup vendor tanpa baris `vendor`. */
function emptyVendorSummary(): VendorDashboardSummary {
    return {
        data_source: 'live',
        is_dummy: false,
        vendor: {
            vendor_id: null,
            nama: '—',
            kode: '—',
            status_label: 'Belum Terdaftar',
            status_severity: 'info',
        },
        stats: {
            undangan_minggu_ini: 0,
            undangan_total: 0,
            tender_aktif: 0,
            tender_aktif_segera: 0,
            dokumen_kedaluwarsa: 0,
            dokumen_kedaluwarsa_hari: 30,
            kontrak_berjalan: 0,
            kontrak_nilai_label: 'Rp0',
        },
        completeness: { percent: 0, sections: [] },
        perlu_tindakan: [
            {
                key: 'registrasi',
                title: 'Lengkapi registrasi profil penyedia',
                desc: 'Profil penyedia Anda belum ditemukan. Lengkapi data perusahaan untuk mulai mengikuti tender.',
                badge: 'Wajib',
                severity: 'danger',
            },
        ],
        tender_terbaru: [],
        dokumen: [],
        aktivitas: [],
    };
}

/** Ambil ringkasan dashboard vendor (own-data) dari database. */
export async function getDashboardVendorSummaryLive(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
): Promise<VendorDashboardSummary> {
    if (!vendorId || !(await knex.schema.hasTable('vendor'))) {
        return emptyVendorSummary();
    }

    const vendorRow = (await knex('vendor')
        .where({ tenant_id: tenantId, vendor_id: vendorId })
        .first()) as
        | { vendor_nama?: string; vendor_npwp?: string; vendor_status?: string }
        | undefined;
    if (!vendorRow) {
        return emptyVendorSummary();
    }

    const detailRow = (await knex('vendor_detail').where({ vendor_id: vendorId }).first()) as
        | {
              vendor_nib?: string | null;
              vendor_akta_url?: string | null;
              vendor_pengurus?: unknown;
              vendor_rekening_bank?: string | null;
              vendor_kbli?: string[] | null;
          }
        | undefined;

    const picCountRow = (await knex('vendor_user')
        .where({ vendor_id: vendorId })
        .count('* as c')
        .first()) as Record<string, unknown> | undefined;
    const dokumenRows = (await knex('vendor_dokumen')
        .where({ vendor_id: vendorId })
        .select('vendor_dokumen_jenis', 'vendor_dokumen_berlaku_sampai')
        .orderBy('created_at', 'desc')) as {
        vendor_dokumen_jenis: string;
        vendor_dokumen_berlaku_sampai: string | null;
    }[];

    const pengurusCount = Array.isArray(detailRow?.vendor_pengurus) ? detailRow.vendor_pengurus.length : 0;

    // Kelengkapan profil — SSOT sama dengan form vendor-edit (eprocVendorFormRules).
    const formValues: VendorFormValues = {
        vendor_nama: vendorRow.vendor_nama,
        vendor_npwp: vendorRow.vendor_npwp,
        vendor_kategori: (vendorRow as Record<string, unknown>).vendor_kategori,
        vendor_email: (vendorRow as Record<string, unknown>).vendor_email,
        vendor_telp: (vendorRow as Record<string, unknown>).vendor_telp,
        vendor_bidang_usaha: (vendorRow as Record<string, unknown>).vendor_bidang_usaha,
        perorangan: (vendorRow as Record<string, unknown>).perorangan,
        alamat_kantor: (vendorRow as Record<string, unknown>).vendor_alamat,
        pic_count: num(picCountRow),
        nib_count: detailRow?.vendor_nib ? 1 : 0,
        kbli_count: Array.isArray(detailRow?.vendor_kbli) ? detailRow.vendor_kbli.length : 0,
        izin_count: dokumenRows.length,
        akta_count: detailRow?.vendor_akta_url ? 1 : 0,
        pengurus_count: pengurusCount,
        bank_count: detailRow?.vendor_rekening_bank ? 1 : 0,
    };
    const evaluated = evaluateForm(formValues);

    // Perlu tindakan — bagian belum lengkap (maks. 4 agar ringkas).
    const perluTindakan = evaluated.sections
        .filter((s) => !s.complete)
        .slice(0, 4)
        .map((s) => ({
            key: s.key,
            title: `Lengkapi bagian ${s.title}`,
            desc: s.missing.length > 0 ? `Belum lengkap: ${s.missing.join(', ')}.` : 'Bagian ini belum lengkap.',
            badge: 'Belum lengkap',
            severity: 'warn' as const,
        }));

    // Undangan tender minggu ini vs total (own-data).
    let undanganMingguIni = 0;
    let undanganTotal = 0;
    if (await knex.schema.hasTable('tender_undangan')) {
        const totalRow = (await knex('tender_undangan')
            .where({ tenant_id: tenantId, vendor_id: vendorId })
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        undanganTotal = num(totalRow);
        const weekRow = (await knex('tender_undangan')
            .where({ tenant_id: tenantId, vendor_id: vendorId })
            .where('tender_undangan_diundang_pada', '>=', knex.raw("now() - interval '7 days'"))
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        undanganMingguIni = num(weekRow);
    }

    // Tender aktif (paket berjalan) tempat vendor diundang.
    let tenderAktif = 0;
    let tenderAktifSegera = 0;
    let tenderTerbaru: VendorDashboardSummary['tender_terbaru'] = [];
    if (
        (await knex.schema.hasTable('tender_undangan')) &&
        (await knex.schema.hasTable('paket')) &&
        (await knex.schema.hasTable('paket_detail'))
    ) {
        const rows = (await knex('tender_undangan as tu')
            .join('paket as p', 'p.paket_id', 'tu.paket_id')
            .leftJoin('paket_detail as pd', 'pd.paket_id', 'p.paket_id')
            .where('tu.tenant_id', tenantId)
            .andWhere('tu.vendor_id', vendorId)
            .orderBy('tu.tender_undangan_diundang_pada', 'desc')
            .limit(5)
            .select(
                'p.paket_id',
                'p.paket_kode',
                'p.paket_judul',
                'p.paket_status',
                'pd.paket_tanggal_selesai',
            )) as {
            paket_id: string;
            paket_kode: string | null;
            paket_judul: string;
            paket_status: string;
            paket_tanggal_selesai: string | null;
        }[];

        tenderAktif = rows.filter((r) => r.paket_status === 'berjalan' || r.paket_status === 'published').length;
        const soon = Date.now() + 7 * 24 * 60 * 60 * 1000;
        tenderAktifSegera = rows.filter(
            (r) =>
                (r.paket_status === 'berjalan' || r.paket_status === 'published') &&
                r.paket_tanggal_selesai &&
                new Date(r.paket_tanggal_selesai).getTime() <= soon,
        ).length;

        const statusMap: Record<string, { label: string; severity: VendorDashboardSummary['tender_terbaru'][number]['status_severity'] }> = {
            draft: { label: 'Draf', severity: 'secondary' },
            published: { label: 'Diundang', severity: 'secondary' },
            berjalan: { label: 'Aktif', severity: 'success' },
            evaluasi: { label: 'Dalam Evaluasi', severity: 'warn' },
            selesai: { label: 'Selesai', severity: 'info' },
            dibatalkan: { label: 'Dibatalkan', severity: 'secondary' },
            tender_ulang: { label: 'Tender Ulang', severity: 'warn' },
        };
        tenderTerbaru = rows.map((r) => {
            const mapped = statusMap[r.paket_status] ?? { label: r.paket_status, severity: 'secondary' as const };
            return {
                paket_id: r.paket_id,
                kode: r.paket_kode ?? '—',
                judul: r.paket_judul,
                tahap: '—',
                batas_waktu: formatDateShort(r.paket_tanggal_selesai),
                status: mapped.label,
                status_severity: mapped.severity,
                action_label: 'Lihat',
            };
        });
    }

    // Dokumen kedaluwarsa dalam 30 hari.
    let dokumenKedaluwarsa = 0;
    const dokumenList: VendorDashboardSummary['dokumen'] = [];
    const in30Days = Date.now() + 30 * 24 * 60 * 60 * 1000;
    for (const d of dokumenRows.slice(0, 6)) {
        let status: VendorDashboardSummary['dokumen'][number]['status'] = 'Valid';
        let severity: VendorDashboardSummary['dokumen'][number]['status_severity'] = 'success';
        if (d.vendor_dokumen_berlaku_sampai) {
            const expiry = new Date(d.vendor_dokumen_berlaku_sampai).getTime();
            if (expiry < Date.now()) {
                status = 'Kedaluwarsa';
                severity = 'danger';
                dokumenKedaluwarsa += 1;
            } else if (expiry <= in30Days) {
                status = 'Segera Kedaluwarsa';
                severity = 'warn';
                dokumenKedaluwarsa += 1;
            }
        }
        dokumenList.push({
            jenis: d.vendor_dokumen_jenis,
            status,
            status_severity: severity,
            berlaku_sampai: formatDateShort(d.vendor_dokumen_berlaku_sampai),
        });
    }
    if (!vendorRow.vendor_npwp) {
        dokumenList.unshift({ jenis: 'NPWP', status: 'Belum Diunggah', status_severity: 'secondary', berlaku_sampai: null });
    }

    // Kontrak berjalan + total nilai.
    let kontrakBerjalan = 0;
    let kontrakNilai = 0;
    if (await knex.schema.hasTable('contract')) {
        const row = (await knex('contract')
            .where({ tenant_id: tenantId, vendor_id: vendorId, contract_status: 'active' })
            .count('* as c')
            .sum('contract_nilai as nilai')
            .first()) as Record<string, unknown> | undefined;
        kontrakBerjalan = num(row);
        kontrakNilai = num(row, 'nilai');
    }

    // Aktivitas terakhir (vendor_riwayat).
    let aktivitas: VendorDashboardSummary['aktivitas'] = [];
    if (await knex.schema.hasTable('vendor_riwayat')) {
        const rows = (await knex('vendor_riwayat')
            .where({ tenant_id: tenantId, vendor_id: vendorId })
            .orderBy('created_at', 'desc')
            .limit(5)
            .select('vendor_riwayat_kejadian', 'vendor_riwayat_catatan', 'created_at')) as {
            vendor_riwayat_kejadian: string;
            vendor_riwayat_catatan: string | null;
            created_at: string;
        }[];
        aktivitas = rows.map((r) => ({
            title: r.vendor_riwayat_kejadian,
            desc: r.vendor_riwayat_catatan ?? '',
            waktu: formatDateShort(r.created_at) ?? '',
            severity: 'info' as const,
        }));
    }

    return {
        data_source: 'live',
        is_dummy: false,
        vendor: {
            vendor_id: vendorId,
            nama: vendorRow.vendor_nama ?? '—',
            kode: vendorId.slice(0, 8).toUpperCase(),
            status_label: vendorRow.vendor_status === 'aktif' ? 'Aktif' : 'Perlu Dilengkapi',
            status_severity: vendorRow.vendor_status === 'aktif' ? 'success' : 'warn',
        },
        stats: {
            undangan_minggu_ini: undanganMingguIni,
            undangan_total: undanganTotal,
            tender_aktif: tenderAktif,
            tender_aktif_segera: tenderAktifSegera,
            dokumen_kedaluwarsa: dokumenKedaluwarsa,
            dokumen_kedaluwarsa_hari: 30,
            kontrak_berjalan: kontrakBerjalan,
            kontrak_nilai_label: formatCurrencyShort(kontrakNilai),
        },
        completeness: {
            percent: evaluated.percent,
            sections: evaluated.sections.map((s) => ({
                key: s.key,
                title: s.title,
                percent: s.total === 0 ? 0 : Math.round((s.filled / s.total) * 100),
                complete: s.complete,
            })),
        },
        perlu_tindakan: perluTindakan,
        tender_terbaru: tenderTerbaru,
        dokumen: dokumenList,
        aktivitas,
    };
}
