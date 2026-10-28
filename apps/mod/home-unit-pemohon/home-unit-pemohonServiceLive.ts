/**
 * Agregat live beranda unit pemohon dari tabel request (bukan impor handler request).
 */
import type { Knex } from 'knex';
import { getActorJabatanContext, getStrukturUserContext } from '../_shared/eprocStruktur.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import type {
    HomeActivityRow,
    HomeAntrianRow,
    HomeKerjaRow,
    UnitPemohonHomeStats,
    UnitPemohonHomeSummary,
} from './home-unit-pemohonDummy.js';
import {
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    labelRequestStatus,
    severityRequestStatus,
} from './helpers.js';

/** Nama bulan singkat untuk label aktivitas. */
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Flag tabel/kolom yang dicek sekali per muat beranda. */
type TableFlags = {
    request: boolean;
    organisasi: boolean;
    pengusul: boolean;
    nomor: boolean;
    audit: boolean;
};

/** Baris request yang dipakai daftar kerja / antrian. */
type RequestListRow = {
    request_id?: unknown;
    request_nomor?: unknown;
    request_judul?: unknown;
    request_status?: unknown;
    created_at?: unknown;
    updated_at?: unknown;
};

/** Baris audit_log yang sudah di-join ke request milik user. */
type AuditJoinRow = {
    audit_log_aksi?: unknown;
    audit_log_waktu?: unknown;
    request_nomor?: unknown;
    request_judul?: unknown;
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

/** Kode tampilan: nomor PR bila ada, selain itu strip. */
function kodeRequest(row: RequestListRow, hasNomor: boolean): string {
    if (!hasNomor) return '—';
    return String(row.request_nomor ?? '').trim() || '—';
}

/** Judul tampilan PR. */
function judulRequest(row: RequestListRow): string {
    return String(row.request_judul ?? '').trim() || '—';
}

/** Judul dan nada aktivitas dari aksi audit_log. */
function describeAktivitas(aksi: string): { title: string; severity: HomeActivityRow['severity'] } {
    if (aksi === 'insert') return { title: 'Purchase Request dibuat', severity: 'info' };
    if (aksi === 'update') return { title: 'Data Purchase Request diperbarui', severity: 'info' };
    if (aksi === 'submit') return { title: 'Diajukan untuk persetujuan', severity: 'warn' };
    if (aksi === 'approval_approve') return { title: 'Permintaan disetujui', severity: 'success' };
    if (aksi === 'approval_reject') return { title: 'Permintaan ditolak', severity: 'warn' };
    if (aksi === 'approval_kembali') return { title: 'Permintaan dikembalikan', severity: 'warn' };
    return { title: 'Aktivitas Purchase Request', severity: 'info' };
}

/** Ringkasan kosong bila tabel domain belum siap. */
function emptyLive(profile: UnitPemohonHomeSummary['profile']): UnitPemohonHomeSummary {
    const stats: UnitPemohonHomeStats = { draft: 0, menunggu: 0, dikembalikan: 0, disetujui_tahun: 0 };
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
async function loadProfile(knex: Knex, userId: string, tenantId: string): Promise<UnitPemohonHomeSummary['profile']> {
    /** Baris akun untuk sapaan dan fallback organisasi di meta. */
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login', 'meta').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null; meta?: unknown }
        | undefined;
    const profile: UnitPemohonHomeSummary['profile'] = {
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
            orgQ = orgQ.andWhere({ instansi_id: tenantId });
        }
        const org = (await orgQ.first('organisasi_nama')) as { organisasi_nama?: string } | undefined;
        const unitNama = String(org?.organisasi_nama ?? '').trim();
        if (unitNama) profile.unit_nama = unitNama;
    } catch {
        // Fallback meta gagal — unit tetap "—".
    }
    return profile;
}

/** Organisasi jabatan aktif; kosong bila penempatan belum ada. */
async function loadActorOrgId(knex: Knex, userId: string, params: Record<string, unknown>): Promise<string> {
    try {
        const jabatan = await getActorJabatanContext(knex, userId, {
            user_jabatan_id: String(params.user_jabatan_id ?? '').trim() || null,
        });
        return String(jabatan.organisasi_id ?? '').trim();
    } catch {
        return '';
    }
}

/** Cek tabel/kolom yang dipakai query beranda. */
async function loadTableFlags(knex: Knex): Promise<TableFlags> {
    const [request, organisasi, audit] = await Promise.all([
        knex.schema.hasTable('request'),
        knex.schema.hasTable('organisasi'),
        knex.schema.hasTable('audit_log'),
    ]);
    const [pengusul, nomor] = request
        ? await Promise.all([
              knex.schema.hasColumn('request', 'pengusul_organisasi_id'),
              knex.schema.hasColumn('request', 'request_nomor'),
          ])
        : [false, false];
    return { request, organisasi, pengusul, nomor, audit };
}

/**
 * Query dasar PR: tenant lewat join organisasi (request tidak punya instansi_id),
 * scope milik user atau unit jabatan aktif.
 */
function scopedRequest(
    knex: Knex,
    tenantId: string,
    userId: string,
    orgId: string,
    flags: TableFlags,
): Knex.QueryBuilder {
    let query = knex('request as r');
    if (flags.organisasi) {
        query = query.join('organisasi as o', 'o.organisasi_id', 'r.organisasi_id').where('o.instansi_id', tenantId);
    }
    return query.andWhere(function scopePemohon() {
        this.where('r.user_id', userId);
        if (orgId) {
            this.orWhere('r.organisasi_id', orgId);
            if (flags.pengusul) this.orWhere('r.pengusul_organisasi_id', orgId);
        }
    });
}

/** Kolom daftar yang selalu ada plus nomor opsional. */
function selectListCols(query: Knex.QueryBuilder, hasNomor: boolean): Knex.QueryBuilder {
    const cols = ['r.request_id', 'r.request_judul', 'r.request_status', 'r.created_at', 'r.updated_at'];
    if (hasNomor) cols.push('r.request_nomor');
    return query.select(cols);
}

/** Kartu perlu tindakan: dikembalikan + draf lebih dari tujuh hari. */
function bangunPerluTindakan(dikembalikan: number, draftLama: number): UnitPemohonHomeSummary['perlu_tindakan'] {
    /** Kartu beranda; urutan bahaya dulu, lalu peringatan. */
    const items: UnitPemohonHomeSummary['perlu_tindakan'] = [];
    if (dikembalikan > 0) {
        items.push({
            key: 'dikembalikan',
            title: 'Permintaan dikembalikan untuk revisi',
            desc: 'Ada Purchase Request yang perlu dilengkapi lalu diajukan ulang.',
            badge: `${dikembalikan} revisi`,
            severity: 'danger',
            module_id: 'request',
        });
    }
    if (draftLama > 0) {
        items.push({
            key: 'draft-lama',
            title: 'Draf lebih dari tujuh hari',
            desc: 'Ada draf yang belum diajukan. Lengkapi dan kirim agar diproses.',
            badge: `${draftLama} draf lama`,
            severity: 'warn',
            module_id: 'request',
        });
    }
    return items;
}

/** Map baris request ke daftar kerja. */
function barisKerja(row: RequestListRow, hasNomor: boolean): HomeKerjaRow {
    const status = String(row.request_status ?? '');
    return {
        request_id: String(row.request_id ?? ''),
        kode: kodeRequest(row, hasNomor),
        judul: judulRequest(row),
        status: labelRequestStatus(status),
        status_severity: severityRequestStatus(status),
    };
}

/** Map baris request menunggu ke antrian dengan deep-link request-view. */
function barisAntrian(row: RequestListRow, hasNomor: boolean): HomeAntrianRow {
    return {
        request_id: String(row.request_id ?? ''),
        kode: kodeRequest(row, hasNomor),
        judul: judulRequest(row),
        created_at: isoTimestamp(row.created_at),
        deep_link: '/m/request-view',
    };
}

/** Aktivitas audit_log entitas request milik user, limit 8. */
async function loadAktivitas(
    knex: Knex,
    tenantId: string,
    userId: string,
    flags: TableFlags,
): Promise<HomeActivityRow[]> {
    if (!flags.audit || !flags.request) return [];
    let query = knex('audit_log as a')
        .join('request as r', 'r.request_id', 'a.audit_log_id_entitas')
        .where('a.audit_log_tipe_entitas', 'request')
        .andWhere('r.user_id', userId);
    if (flags.organisasi) {
        query = query.join('organisasi as o', 'o.organisasi_id', 'r.organisasi_id').andWhere('o.instansi_id', tenantId);
    }
    const cols = ['a.audit_log_aksi', 'a.audit_log_waktu', 'r.request_judul'];
    if (flags.nomor) cols.push('r.request_nomor');
    /** Jejak terbaru milik pembuat PR, dipotong 8. */
    const rows = (await query.orderBy('a.audit_log_waktu', 'desc').limit(8).select(cols)) as AuditJoinRow[];
    return rows.map((row) => {
        const nada = describeAktivitas(String(row.audit_log_aksi ?? ''));
        const kode = flags.nomor ? String(row.request_nomor ?? '').trim() : '';
        const judul = String(row.request_judul ?? '').trim();
        return {
            title: nada.title,
            desc: [kode, judul].filter(Boolean).join(' — ') || 'Purchase Request',
            waktu: formatWaktuId(row.audit_log_waktu),
            severity: nada.severity,
        };
    });
}

/** Agregat beranda pemohon dari DB. */
export async function getUnitPemohonHomeSummaryLive(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown> = {},
): Promise<UnitPemohonHomeSummary> {
    const tenantId = String(ctx.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: instansi_id wajib');
    }
    const userId = ctx.userId;
    const profile = await loadProfile(knex, userId, tenantId);
    const flags = await loadTableFlags(knex);
    if (!flags.request) {
        return emptyLive(profile);
    }

    const orgId = await loadActorOrgId(knex, userId, params);
    const tahun = new Date().getUTCFullYear();
    const base = scopedRequest(knex, tenantId, userId, orgId, flags);

    /** Hitungan per status dalam scope user/unit. */
    const statusRows = (await base.clone().select('r.request_status').count({ c: '*' }).groupBy('r.request_status')) as {
        request_status?: unknown;
        c?: unknown;
    }[];
    let draft = 0;
    let menunggu = 0;
    let dikembalikan = 0;
    for (const row of statusRows) {
        const status = String(row.request_status ?? '');
        const n = angka(row.c);
        if (status === 'draft') draft = n;
        else if (status === 'dikirim' || status === 'pending') menunggu += n;
        else if (status === 'dikembalikan') dikembalikan = n;
    }
    /** Disetujui hanya tahun kalender berjalan dari created_at. */
    const disetujuiRow = (await base
        .clone()
        .where('r.request_status', 'disetujui')
        .whereRaw('EXTRACT(YEAR FROM r.created_at) = ?', [tahun])
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    const stats: UnitPemohonHomeStats = {
        draft,
        menunggu,
        dikembalikan,
        disetujui_tahun: angka(disetujuiRow?.c),
    };

    /** Draf yang idle lebih dari tujuh hari. */
    const draftLamaRow = (await base
        .clone()
        .where('r.request_status', 'draft')
        .where('r.created_at', '<', knex.raw("NOW() - INTERVAL '7 days'"))
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    const draftLama = angka(draftLamaRow?.c);

    /** Prioritas: dikembalikan dulu, lalu draf. */
    const kerjaRows = (await selectListCols(
        base
            .clone()
            .whereIn('r.request_status', ['dikembalikan', 'draft'])
            .orderByRaw("CASE WHEN r.request_status = 'dikembalikan' THEN 0 ELSE 1 END")
            .orderBy('r.updated_at', 'desc')
            .limit(8),
        flags.nomor,
    )) as RequestListRow[];

    /** PR yang masih menunggu persetujuan. */
    const antrianRows = (await selectListCols(
        base.clone().whereIn('r.request_status', ['dikirim', 'pending']).orderBy('r.created_at', 'desc').limit(8),
        flags.nomor,
    )) as RequestListRow[];

    const aktivitas = await loadAktivitas(knex, tenantId, userId, flags).catch(() => [] as HomeActivityRow[]);

    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: bangunPerluTindakan(dikembalikan, draftLama),
        daftar_kerja: kerjaRows.map((row) => barisKerja(row, flags.nomor)),
        antrian: antrianRows.map((row) => barisAntrian(row, flags.nomor)),
        aktivitas,
    };
}
