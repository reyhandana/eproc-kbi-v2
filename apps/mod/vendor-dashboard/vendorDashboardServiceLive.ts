/**
 * Query live dashboard vendor — profil, tender/aanwijzing, dokumen, kontrak, aktivitas (own-data).
 */

import type { Knex } from 'knex';
import { PAKET_PENGADAAN_BERJALAN } from '../_shared/eprocVendorListEnrichment.js';
import { evaluateKelengkapanFromVendorBundle, vendorGet, type Ctx } from '../_shared/eprocVendorService.js';
import type { VendorFormEvaluation } from '../_shared/eprocVendorFormRules.js';
import type { VendorHomeSummary } from './vendorDashboardDummy.js';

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

/** Label & severity status vendor untuk kartu sapaan (selaras `vendor-profile`). */
function vendorStatusUi(status: string): { label: string; severity: VendorHomeSummary['vendor']['status_severity'] } {
    const map: Record<string, { label: string; severity: VendorHomeSummary['vendor']['status_severity'] }> = {
        draft: { label: 'Draft', severity: 'info' },
        pending: { label: 'Proses Verifikasi', severity: 'warn' },
        active: { label: 'Aktif', severity: 'success' },
        rejected: { label: 'Ditolak', severity: 'danger' },
        blacklisted: { label: 'Blacklist', severity: 'danger' },
        deactivated: { label: 'Nonaktif', severity: 'info' },
    };
    return map[status] ?? { label: status || '—', severity: 'info' };
}

/** Persen bagian kelengkapan untuk tile dashboard. */
function sectionPercent(section: { filled: number; total: number }): number {
    if (section.total <= 0) return 0;
    return Math.round((section.filled / section.total) * 100);
}

/** Daftar "Perlu Tindakan" dari status verifikasi + bagian kelengkapan (maks. 4). */
function buildPerluTindakan(
    evaluated: VendorFormEvaluation,
    vendorStatus: string,
    alasanKoreksi: string,
): VendorHomeSummary['perlu_tindakan'] {
    const items: VendorHomeSummary['perlu_tindakan'] = [];

    if (vendorStatus === 'rejected') {
        items.push({
            key: 'verifikasi-ditolak',
            title: 'Profil ditolak — perbaiki dan ajukan ulang',
            desc: alasanKoreksi ? `Catatan: ${alasanKoreksi}` : 'Perbaiki data sesuai catatan verifikasi lalu ajukan ulang.',
            badge: 'Ditolak',
            severity: 'danger',
        });
    } else if (vendorStatus === 'pending') {
        items.push({
            key: 'verifikasi-pending',
            title: 'Profil dalam proses verifikasi',
            desc: 'Tim pengadaan sedang meninjau data Anda. Anda masih dapat melengkapi profil bila perlu.',
            badge: 'Proses Verifikasi',
            severity: 'info',
        });
    } else if (vendorStatus === 'draft' && evaluated.canSubmit) {
        items.push({
            key: 'ajukan-verifikasi',
            title: 'Profil siap diajukan untuk verifikasi',
            desc: 'Kelengkapan data sudah memenuhi syarat onboarding. Ajukan verifikasi dari halaman profil.',
            badge: 'Siap ajukan',
            severity: 'warn',
        });
    }

    for (const s of evaluated.sections.filter((sec) => !sec.complete)) {
        if (items.length >= 4) break;
        items.push({
            key: s.key,
            title: `Lengkapi bagian ${s.title}`,
            desc: s.missing.length > 0 ? `Belum lengkap: ${s.missing.join(', ')}.` : 'Bagian ini belum lengkap.',
            badge: 'Belum lengkap',
            severity: 'warn',
        });
    }

    return items.slice(0, 4);
}

/** Ringkasan "profil belum terdaftar" — user grup vendor tanpa baris `vendor`. */
function emptyVendorSummary(): VendorHomeSummary {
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
export async function getVendorHomeSummaryLive(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
    ctx: Pick<Ctx, 'userId' | 'moduleId'>,
): Promise<VendorHomeSummary> {
    if (!vendorId || !(await knex.schema.hasTable('vendor'))) {
        return emptyVendorSummary();
    }

    let bundle: Record<string, unknown>;
    try {
        bundle = (await vendorGet(knex, ctx as Ctx, { vendor_id: vendorId, instansi_id: tenantId })) as Record<
            string,
            unknown
        >;
    } catch {
        return emptyVendorSummary();
    }

    const vendorRow = (bundle.vendor ?? {}) as Record<string, unknown>;
    const vendorStatus = String(vendorRow.vendor_status ?? '');
    const statusUi = vendorStatusUi(vendorStatus);
    const evaluated = evaluateKelengkapanFromVendorBundle(bundle);

    const verifikasi = (bundle.verifikasi ?? []) as Record<string, unknown>[];
    const terakhir = verifikasi[0] ?? null;
    const alasanKoreksi =
        terakhir &&
        ((vendorStatus === 'rejected' && terakhir.vendor_verifikasi_status === 'rejected') ||
            (vendorStatus === 'draft' && terakhir.vendor_verifikasi_status === 'correction'))
            ? String(terakhir.vendor_verifikasi_alasan ?? '')
            : '';

    const perluTindakan = buildPerluTindakan(evaluated, vendorStatus, alasanKoreksi);

    const dokumenRows = (bundle.dokumen ?? []) as {
        vendor_dokumen_jenis?: string;
        vendor_dokumen_berlaku_sampai?: string | null;
    }[];

    let undanganMingguIni = 0;
    let undanganTotal = 0;
    if (await knex.schema.hasTable('tender_undangan')) {
        const totalRow = (await knex('tender_undangan')
            .where({ instansi_id: tenantId, vendor_id: vendorId })
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        undanganTotal = num(totalRow);
        const weekRow = (await knex('tender_undangan')
            .where({ instansi_id: tenantId, vendor_id: vendorId })
            .where('tender_undangan_diundang_pada', '>=', knex.raw("now() - interval '7 days'"))
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        undanganMingguIni = num(weekRow);
    }

    const berjalanSet = new Set<string>(PAKET_PENGADAAN_BERJALAN as readonly string[]);
    let tenderAktif = 0;
    let tenderAktifSegera = 0;
    let tenderTerbaru: VendorHomeSummary['tender_terbaru'] = [];
    if (
        (await knex.schema.hasTable('tender_undangan')) &&
        (await knex.schema.hasTable('paket')) &&
        (await knex.schema.hasTable('paket_detail'))
    ) {
        const rows = (await knex('tender_undangan as tu')
            .join('paket as p', 'p.paket_id', 'tu.paket_id')
            .leftJoin('paket_detail as pd', 'pd.paket_id', 'p.paket_id')
            .where('tu.instansi_id', tenantId)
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

        tenderAktif = rows.filter((r) => berjalanSet.has(String(r.paket_status ?? '').trim())).length;
        const soon = Date.now() + 7 * 24 * 60 * 60 * 1000;
        tenderAktifSegera = rows.filter(
            (r) =>
                berjalanSet.has(String(r.paket_status ?? '').trim()) &&
                r.paket_tanggal_selesai &&
                new Date(r.paket_tanggal_selesai).getTime() <= soon,
        ).length;

        const statusMap: Record<
            string,
            { label: string; severity: VendorHomeSummary['tender_terbaru'][number]['status_severity'] }
        > = {
            draft: { label: 'Draf', severity: 'secondary' },
            published: { label: 'Diundang', severity: 'secondary' },
            disetujui: { label: 'Disetujui', severity: 'info' },
            berjalan: { label: 'Aktif', severity: 'success' },
            evaluasi: { label: 'Dalam Evaluasi', severity: 'warn' },
            selesai: { label: 'Selesai', severity: 'info' },
            dibatalkan: { label: 'Dibatalkan', severity: 'secondary' },
            tender_ulang: { label: 'Tender Ulang', severity: 'warn' },
        };
        tenderTerbaru = rows.map((r) => {
            const st = String(r.paket_status ?? '');
            const mapped = statusMap[st] ?? { label: st || '—', severity: 'secondary' as const };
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

    let dokumenKedaluwarsa = 0;
    const dokumenList: VendorHomeSummary['dokumen'] = [];
    const in30Days = Date.now() + 30 * 24 * 60 * 60 * 1000;
    for (const d of dokumenRows.slice(0, 6)) {
        let status: VendorHomeSummary['dokumen'][number]['status'] = 'Valid';
        let severity: VendorHomeSummary['dokumen'][number]['status_severity'] = 'success';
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
            jenis: String(d.vendor_dokumen_jenis ?? 'Dokumen'),
            status,
            status_severity: severity,
            berlaku_sampai: formatDateShort(d.vendor_dokumen_berlaku_sampai),
        });
    }
    if (!String(vendorRow.vendor_npwp ?? '').trim()) {
        dokumenList.unshift({ jenis: 'NPWP', status: 'Belum Diunggah', status_severity: 'secondary', berlaku_sampai: null });
    }

    let kontrakBerjalan = 0;
    let kontrakNilai = 0;
    if (await knex.schema.hasTable('contract')) {
        const row = (await knex('contract')
            .where({ instansi_id: tenantId, vendor_id: vendorId, contract_status: 'active' })
            .count('* as c')
            .sum('contract_nilai as nilai')
            .first()) as Record<string, unknown> | undefined;
        kontrakBerjalan = num(row);
        kontrakNilai = num(row, 'nilai');
    }

    let aktivitas: VendorHomeSummary['aktivitas'] = [];
    const riwayat = (bundle.riwayat ?? []) as {
        vendor_riwayat_kejadian?: string;
        vendor_riwayat_catatan?: string | null;
        created_at?: string;
    }[];
    if (riwayat.length > 0) {
        aktivitas = riwayat.slice(0, 5).map((r) => ({
            title: String(r.vendor_riwayat_kejadian ?? 'Aktivitas'),
            desc: String(r.vendor_riwayat_catatan ?? ''),
            waktu: formatDateShort(r.created_at) ?? '',
            severity: 'info' as const,
        }));
    } else if (await knex.schema.hasTable('vendor_riwayat')) {
        const rows = (await knex('vendor_riwayat')
            .where({ instansi_id: tenantId, vendor_id: vendorId })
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

    const kode =
        String(vendorRow.vendor_kode ?? '').trim() ||
        (vendorId.length >= 8 ? vendorId.slice(0, 8).toUpperCase() : vendorId);

    return {
        data_source: 'live',
        is_dummy: false,
        vendor: {
            vendor_id: vendorId,
            nama: String(vendorRow.vendor_nama ?? '—'),
            kode,
            status_label: statusUi.label,
            status_severity: statusUi.severity,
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
            percent: evaluated.percent ?? 0,
            sections: evaluated.sections.map((s) => ({
                key: s.key,
                title: s.title,
                percent: sectionPercent(s),
                complete: s.complete,
            })),
        },
        perlu_tindakan: perluTindakan,
        tender_terbaru: tenderTerbaru,
        dokumen: dokumenList,
        aktivitas,
    };
}
