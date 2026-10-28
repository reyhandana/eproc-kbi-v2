/**
 * Agregat live beranda approver pengadaan dari tabel paket dan request
 * (bukan impor handler paket / procurement-paket-view).
 */
import type { Knex } from 'knex';
import { getStrukturUserContext } from '../_shared/eprocStruktur.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import type {
    ApproverPengadaanHomeStats,
    ApproverPengadaanHomeSummary,
    HomeActivityRow,
    HomeAntrianRow,
    HomeKerjaRow,
} from './home-approver-pengadaanDummy.js';
import {
    PAKET_BERJALAN_STATUSES,
    REVIEW_PAKET_STATUSES,
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    labelPaketStatus,
    severityPaketStatus,
} from './helpers.js';

/** Nama bulan singkat untuk label aktivitas. */
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Flag tabel/kolom yang dicek sekali per muat beranda. */
type TableFlags = {
    paket: boolean;
    request: boolean;
    organisasi: boolean;
    paketKode: boolean;
    requestNomor: boolean;
    audit: boolean;
};

/** Baris paket yang dipakai daftar kerja. */
type PaketListRow = {
    paket_id?: unknown;
    paket_kode?: unknown;
    paket_judul?: unknown;
    paket_status?: unknown;
    updated_at?: unknown;
};

/** Baris request yang dipakai antrian PR masuk. */
type RequestListRow = {
    request_id?: unknown;
    request_nomor?: unknown;
    request_judul?: unknown;
    request_status?: unknown;
    created_at?: unknown;
};

/** Baris audit_log yang sudah di-join ke paket. */
type AuditJoinRow = {
    audit_log_aksi?: unknown;
    audit_log_waktu?: unknown;
    paket_kode?: unknown;
    paket_judul?: unknown;
};

/** Baca meta user dari JSON string atau object. */
function parseMeta(meta: unknown): Record<string, unknown> | null {
    if (meta == null) return null;
    if (typeof meta === 'string') {
        const trimmed = meta.trim();
        if (!trimmed) return null;
        try {
            return parseMeta(JSON.parse(trimmed) as unknown);
        } catch {
            return null;
        }
    }
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(meta)) {
        return parseMeta(meta.toString('utf8'));
    }
    if (typeof meta === 'object' && !Array.isArray(meta)) return meta as Record<string, unknown>;
    return null;
}

/** ISO timestamp atau null bila nilai tanggal tidak valid. */
function isoTimestamp(value: unknown): string | null {
    if (value == null || value === '') return null;
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Label tanggal Indonesia singkat dari nilai DB. */
function formatWaktuId(value: unknown): string {
    if (value == null || value === '') return '—';
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) return '—';
    const day = date.getUTCDate();
    const month = BULAN_ID[date.getUTCMonth()] ?? String(date.getUTCMonth() + 1);
    return `${day} ${month} ${date.getUTCFullYear()}`;
}

/** Angka aman dari count Postgres. */
function angka(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Kode tampilan paket: nomor bila ada, selain itu strip. */
function kodePaket(row: PaketListRow, hasKode: boolean): string {
    if (!hasKode) return '—';
    return String(row.paket_kode ?? '').trim() || '—';
}

/** Judul tampilan paket. */
function judulPaket(row: PaketListRow): string {
    return String(row.paket_judul ?? '').trim() || '—';
}

/** Kode tampilan PR. */
function kodeRequest(row: RequestListRow, hasNomor: boolean): string {
    if (!hasNomor) return '—';
    return String(row.request_nomor ?? '').trim() || '—';
}

/** Judul tampilan PR. */
function judulRequest(row: RequestListRow): string {
    return String(row.request_judul ?? '').trim() || '—';
}

/** Judul dan nada aktivitas dari aksi audit_log paket. */
function describeAktivitas(aksi: string): { title: string; severity: HomeActivityRow['severity'] } {
    if (aksi === 'insert') return { title: 'Paket pengadaan dibuat', severity: 'info' };
    if (aksi === 'update') return { title: 'Data paket diperbarui', severity: 'info' };
    if (aksi === 'submit') return { title: 'Paket diajukan untuk review', severity: 'warn' };
    if (aksi === 'publish') return { title: 'Paket diumumkan', severity: 'info' };
    if (aksi === 'approval_approve') return { title: 'Paket disetujui', severity: 'success' };
    if (aksi === 'approval_reject') return { title: 'Paket ditolak', severity: 'warn' };
    if (aksi === 'approval_kembali') return { title: 'Paket dikembalikan', severity: 'warn' };
    return { title: 'Aktivitas paket pengadaan', severity: 'info' };
}

/** Ringkasan kosong bila tabel domain belum siap. */
function emptyLive(profile: ApproverPengadaanHomeSummary['profile']): ApproverPengadaanHomeSummary {
    const stats: ApproverPengadaanHomeStats = {
        review_paket: 0,
        pr_masuk: 0,
        paket_berjalan: 0,
        monitoring: 0,
    };
    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats,
        beban_kerja: { percent: 0, sections: bebanKerjaSections(stats) },
        perlu_tindakan: [],
        daftar_kerja: [],
        antrian: [],
        aktivitas: [],
    };
}

/** Profil sapaan: nama user dan unit dari struktur, fallback meta. */
async function loadProfile(knex: Knex, userId: string, tenantId: string): Promise<ApproverPengadaanHomeSummary['profile']> {
    /** Baris akun untuk sapaan dan fallback organisasi di meta. */
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login', 'meta').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null; meta?: unknown }
        | undefined;
    const profile: ApproverPengadaanHomeSummary['profile'] = {
        display_name: String(user?.nama ?? user?.username ?? 'Pengguna').trim() || 'Pengguna',
        unit_nama: '—',
        last_login: isoTimestamp(user?.last_login),
    };
    try {
        /** Jabatan/organisasi primer user dari user_jabatan. */
        const struktur = await getStrukturUserContext(knex, { user_id: userId });
        /** Nama unit dari struktur; kosong berarti coba fallback meta. */
        const dariStruktur = String(struktur.organisasi_nama ?? '').trim();
        if (dariStruktur) {
            profile.unit_nama = dariStruktur;
            return profile;
        }
    } catch {
        // Struktur belum siap atau query gagal — jangan gagalkan beranda.
    }
    try {
        const organisasiId = String(parseMeta(user?.meta)?.organisasi_id ?? '').trim();
        if (!organisasiId || !(await knex.schema.hasTable('organisasi'))) return profile;
        /** Nama unit dari meta.organisasi_id bila struktur kosong. */
        let orgQ = knex('organisasi').where({ organisasi_id: organisasiId });
        if (tenantId) {
            orgQ = orgQ.andWhere({ tenant_id: tenantId });
        }
        const org = (await orgQ.first('organisasi_nama')) as { organisasi_nama?: string } | undefined;
        const unitNama = String(org?.organisasi_nama ?? '').trim();
        if (unitNama) profile.unit_nama = unitNama;
    } catch {
        // Fallback meta gagal — unit tetap "—".
    }
    return profile;
}

/** Cek tabel/kolom yang dipakai query beranda. */
async function loadTableFlags(knex: Knex): Promise<TableFlags> {
    const [paket, request, organisasi, audit] = await Promise.all([
        knex.schema.hasTable('paket'),
        knex.schema.hasTable('request'),
        knex.schema.hasTable('organisasi'),
        knex.schema.hasTable('audit_log'),
    ]);
    const [paketKode, requestNomor] = await Promise.all([
        paket ? knex.schema.hasColumn('paket', 'paket_kode') : Promise.resolve(false),
        request ? knex.schema.hasColumn('request', 'request_nomor') : Promise.resolve(false),
    ]);
    return { paket, request, organisasi, paketKode, requestNomor, audit };
}

/**
 * Query paket se-tenant. Join organisasi bila tabel ada (scope instansi);
 * selain itu filter tenant_id di paket.
 */
function scopedPaket(knex: Knex, tenantId: string, flags: TableFlags): Knex.QueryBuilder {
    let query = knex('paket as p');
    if (flags.organisasi) {
        query = query.join('organisasi as o', 'o.organisasi_id', 'p.organisasi_id').where('o.tenant_id', tenantId);
    } else {
        query = query.where('p.tenant_id', tenantId);
    }
    return query;
}

/**
 * Query request se-instansi lewat organisasi.tenant_id
 * (request tidak punya tenant_id).
 */
function scopedRequest(knex: Knex, tenantId: string): Knex.QueryBuilder {
    return knex('request as r')
        .join('organisasi as o', 'o.organisasi_id', 'r.organisasi_id')
        .where('o.tenant_id', tenantId);
}

/** Kartu perlu tindakan: review dulu, lalu PR masuk, lalu monitoring. */
function bangunPerluTindakan(
    reviewPaket: number,
    prMasuk: number,
    monitoring: number,
): ApproverPengadaanHomeSummary['perlu_tindakan'] {
    /** Kartu beranda; urutan review (tugas utama), lalu PR masuk, lalu monitoring. */
    const items: ApproverPengadaanHomeSummary['perlu_tindakan'] = [];
    if (reviewPaket > 0) {
        items.push({
            key: 'review_paket',
            title: 'Paket menunggu review',
            desc: 'Ada paket draf atau pending yang perlu ditinjau.',
            badge: `${reviewPaket} paket`,
            severity: 'warn',
            module_id: 'procurement-request-approval',
        });
    }
    if (prMasuk > 0) {
        items.push({
            key: 'pr_masuk',
            title: 'Purchase Request disetujui masuk',
            desc: 'Ada PR unit yang sudah disetujui dan siap dipaketkan.',
            badge: `${prMasuk} PR`,
            severity: 'info',
            module_id: 'request-inbox',
        });
    }
    if (monitoring > 0) {
        items.push({
            key: 'monitoring',
            title: 'Permintaan masih dalam proses',
            desc: 'Ada PR se-instansi yang menunggu persetujuan.',
            badge: `${monitoring} monitoring`,
            severity: 'info',
            module_id: 'request-monitoring',
        });
    }
    return items;
}

/** Map baris paket ke daftar kerja review. */
function barisKerja(row: PaketListRow, hasKode: boolean): HomeKerjaRow {
    const status = String(row.paket_status ?? '');
    return {
        paket_id: String(row.paket_id ?? ''),
        kode: kodePaket(row, hasKode),
        judul: judulPaket(row),
        status: labelPaketStatus(status),
        status_severity: severityPaketStatus(status),
    };
}

/** Map baris request disetujui ke antrian PR masuk. */
function barisAntrian(row: RequestListRow, hasNomor: boolean): HomeAntrianRow {
    return {
        request_id: String(row.request_id ?? ''),
        kode: kodeRequest(row, hasNomor),
        judul: judulRequest(row),
        created_at: isoTimestamp(row.created_at),
        deep_link: '/m/request-view',
    };
}

/** Aktivitas audit_log entitas paket se-tenant, limit 8. */
async function loadAktivitas(
    knex: Knex,
    tenantId: string,
    flags: TableFlags,
): Promise<HomeActivityRow[]> {
    if (!flags.audit || !flags.paket) return [];
    let query = knex('audit_log as a')
        .join('paket as p', 'p.paket_id', 'a.audit_log_id_entitas')
        .where('a.audit_log_tipe_entitas', 'paket');
    if (flags.organisasi) {
        query = query.join('organisasi as o', 'o.organisasi_id', 'p.organisasi_id').andWhere('o.tenant_id', tenantId);
    } else {
        query = query.andWhere('p.tenant_id', tenantId);
    }
    const cols = ['a.audit_log_aksi', 'a.audit_log_waktu', 'p.paket_judul'];
    if (flags.paketKode) cols.push('p.paket_kode');
    /** Jejak terbaru paket se-instansi, dipotong 8. */
    const rows = (await query.orderBy('a.audit_log_waktu', 'desc').limit(8).select(cols)) as AuditJoinRow[];
    return rows.map((row) => {
        const nada = describeAktivitas(String(row.audit_log_aksi ?? ''));
        const kode = flags.paketKode ? String(row.paket_kode ?? '').trim() : '';
        const judul = String(row.paket_judul ?? '').trim();
        return {
            title: nada.title,
            desc: [kode, judul].filter(Boolean).join(' — ') || 'Paket pengadaan',
            waktu: formatWaktuId(row.audit_log_waktu),
            severity: nada.severity,
        };
    });
}

/** Agregat beranda approver pengadaan dari DB. */
export async function getApproverPengadaanHomeSummaryLive(
    knex: Knex,
    ctx: EprocCtx,
    _params: Record<string, unknown> = {},
): Promise<ApproverPengadaanHomeSummary> {
    const tenantId = String(ctx.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: tenant_id wajib');
    }
    const userId = ctx.userId;
    const profile = await loadProfile(knex, userId, tenantId);
    const flags = await loadTableFlags(knex);
    if (!flags.paket && !flags.request) {
        return emptyLive(profile);
    }

    let reviewPaket = 0;
    let paketBerjalan = 0;
    /** Baris review untuk daftar kerja; kosong bila tabel paket belum ada. */
    let kerjaRows: PaketListRow[] = [];

    if (flags.paket) {
        const basePaket = scopedPaket(knex, tenantId, flags);
        /** Hitungan review: draft / pending / disetujui. */
        const reviewRow = (await basePaket
            .clone()
            .whereIn('p.paket_status', [...REVIEW_PAKET_STATUSES])
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        reviewPaket = angka(reviewRow?.c);
        /** Hitungan paket berjalan: published / berjalan / evaluasi. */
        const berjalanRow = (await basePaket
            .clone()
            .whereIn('p.paket_status', [...PAKET_BERJALAN_STATUSES])
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        paketBerjalan = angka(berjalanRow?.c);

        const kerjaCols = ['p.paket_id', 'p.paket_judul', 'p.paket_status', 'p.updated_at'];
        if (flags.paketKode) kerjaCols.push('p.paket_kode');
        /** Daftar kerja: paket review, terbaru dulu, limit 8. */
        kerjaRows = (await basePaket
            .clone()
            .whereIn('p.paket_status', [...REVIEW_PAKET_STATUSES])
            .orderByRaw(
                "CASE WHEN p.paket_status = 'pending' THEN 0 WHEN p.paket_status = 'draft' THEN 1 ELSE 2 END",
            )
            .orderBy('p.updated_at', 'desc')
            .limit(8)
            .select(kerjaCols)) as PaketListRow[];
    }

    let prMasuk = 0;
    let monitoring = 0;
    /** Baris PR disetujui untuk antrian; kosong bila tabel request/organisasi belum ada. */
    let antrianRows: RequestListRow[] = [];

    if (flags.request && flags.organisasi) {
        const baseRequest = scopedRequest(knex, tenantId);
        /** PR disetujui se-instansi (siap dipaketkan). */
        const prMasukRow = (await baseRequest
            .clone()
            .where('r.request_status', 'disetujui')
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        prMasuk = angka(prMasukRow?.c);
        /** PR pending/dikirim se-instansi (monitoring). */
        const monitoringRow = (await baseRequest
            .clone()
            .whereIn('r.request_status', ['pending', 'dikirim'])
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        monitoring = angka(monitoringRow?.c);

        const antrianCols = ['r.request_id', 'r.request_judul', 'r.request_status', 'r.created_at'];
        if (flags.requestNomor) antrianCols.push('r.request_nomor');
        /** Antrian PR masuk, terbaru dulu, limit 8. */
        antrianRows = (await baseRequest
            .clone()
            .where('r.request_status', 'disetujui')
            .orderBy('r.created_at', 'desc')
            .limit(8)
            .select(antrianCols)) as RequestListRow[];
    }

    const stats: ApproverPengadaanHomeStats = {
        review_paket: reviewPaket,
        pr_masuk: prMasuk,
        paket_berjalan: paketBerjalan,
        monitoring,
    };

    const aktivitas = await loadAktivitas(knex, tenantId, flags).catch(() => [] as HomeActivityRow[]);

    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: bangunPerluTindakan(reviewPaket, prMasuk, monitoring),
        daftar_kerja: kerjaRows.map((row) => barisKerja(row, flags.paketKode)),
        antrian: antrianRows.map((row) => barisAntrian(row, flags.requestNomor)),
        aktivitas,
    };
}
