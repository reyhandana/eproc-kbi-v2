/**
 * Agregat live beranda legal dari tabel contract (bukan impor handler contract*).
 */
import type { Knex } from 'knex';
import { getStrukturUserContext } from '../_shared/eprocStruktur.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import type {
    HomeActivityRow,
    HomeAntrianRow,
    HomeKerjaRow,
    LegalHomeStats,
    LegalHomeSummary,
} from './home-legalDummy.js';
import {
    AKTIF_CONTRACT_STATUSES,
    DAFTAR_CONTRACT_STATUSES,
    SELESAI_CONTRACT_STATUSES,
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    labelContractStatus,
    severityContractStatus,
} from './helpers.js';

/** Nama bulan singkat untuk label aktivitas. */
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Flag tabel/kolom yang dicek sekali per muat beranda. */
type TableFlags = {
    contract: boolean;
    tenantCol: boolean;
    organisasi: boolean;
    ownerUnit: boolean;
    title: boolean;
    nomor: boolean;
    audit: boolean;
};

/** Baris kontrak yang dipakai daftar kerja / antrian. */
type ContractListRow = {
    contract_id?: unknown;
    contract_nomor?: unknown;
    contract_title?: unknown;
    contract_status?: unknown;
    created_at?: unknown;
    updated_at?: unknown;
};

/** Baris audit_log yang sudah di-join ke kontrak. */
type AuditJoinRow = {
    audit_log_aksi?: unknown;
    audit_log_waktu?: unknown;
    contract_nomor?: unknown;
    contract_title?: unknown;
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

/** Kode tampilan: nomor kontrak bila ada, selain itu strip. */
function kodeContract(row: ContractListRow, hasNomor: boolean): string {
    if (!hasNomor) return '—';
    return String(row.contract_nomor ?? '').trim() || '—';
}

/** Judul tampilan kontrak; fallback nomor bila judul kosong. */
function judulContract(row: ContractListRow, flags: TableFlags): string {
    if (flags.title) {
        const title = String(row.contract_title ?? '').trim();
        if (title) return title;
    }
    return kodeContract(row, flags.nomor);
}

/** Judul dan nada aktivitas dari aksi audit_log kontrak. */
function describeAktivitas(aksi: string): { title: string; severity: HomeActivityRow['severity'] } {
    if (aksi === 'insert') return { title: 'Draf kontrak dibuat', severity: 'info' };
    if (aksi === 'update') return { title: 'Data kontrak diperbarui', severity: 'info' };
    if (aksi === 'submit') return { title: 'Kontrak diajukan untuk persetujuan', severity: 'warn' };
    if (aksi === 'approval_approve') return { title: 'Kontrak disetujui', severity: 'success' };
    if (aksi === 'approval_reject') return { title: 'Kontrak ditolak', severity: 'warn' };
    if (aksi === 'activate') return { title: 'Kontrak diaktifkan', severity: 'success' };
    if (aksi === 'complete') return { title: 'Kontrak selesai', severity: 'success' };
    return { title: 'Aktivitas kontrak', severity: 'info' };
}

/** Ringkasan kosong bila tabel domain belum siap. */
function emptyLive(profile: LegalHomeSummary['profile']): LegalHomeSummary {
    const stats: LegalHomeStats = { draf: 0, menunggu: 0, aktif: 0, selesai_tahun: 0 };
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
async function loadProfile(knex: Knex, userId: string, tenantId: string): Promise<LegalHomeSummary['profile']> {
    /** Baris akun untuk sapaan dan fallback organisasi di meta. */
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login', 'meta').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null; meta?: unknown }
        | undefined;
    const profile: LegalHomeSummary['profile'] = {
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

/** Cek tabel/kolom yang dipakai query beranda. */
async function loadTableFlags(knex: Knex): Promise<TableFlags> {
    const [contract, organisasi, audit] = await Promise.all([
        knex.schema.hasTable('contract'),
        knex.schema.hasTable('organisasi'),
        knex.schema.hasTable('audit_log'),
    ]);
    const [tenantCol, ownerUnit, title, nomor] = contract
        ? await Promise.all([
              knex.schema.hasColumn('contract', 'instansi_id'),
              knex.schema.hasColumn('contract', 'owner_unit_id'),
              knex.schema.hasColumn('contract', 'contract_title'),
              knex.schema.hasColumn('contract', 'contract_nomor'),
          ])
        : [false, false, false, false];
    return { contract, tenantCol, organisasi, ownerUnit, title, nomor, audit };
}

/**
 * Query kontrak se-tenant. Prefer `contract.instansi_id`;
 * fallback join organisasi lewat owner_unit_id.
 */
function scopedContract(knex: Knex, tenantId: string, flags: TableFlags): Knex.QueryBuilder {
    let query = knex('contract as c');
    if (flags.tenantCol) {
        return query.where('c.instansi_id', tenantId);
    }
    if (flags.organisasi && flags.ownerUnit) {
        return query.join('organisasi as o', 'o.organisasi_id', 'c.owner_unit_id').where('o.instansi_id', tenantId);
    }
    return query.whereRaw('1 = 0');
}

/** Kolom daftar yang selalu ada plus judul/nomor opsional. */
function selectListCols(query: Knex.QueryBuilder, flags: TableFlags): Knex.QueryBuilder {
    const cols = ['c.contract_id', 'c.contract_status', 'c.created_at', 'c.updated_at'];
    if (flags.title) cols.push('c.contract_title');
    if (flags.nomor) cols.push('c.contract_nomor');
    return query.select(cols);
}

/** Kartu perlu tindakan: draf dulu, lalu menunggu persetujuan. */
function bangunPerluTindakan(draf: number, menunggu: number): LegalHomeSummary['perlu_tindakan'] {
    /** Kartu beranda; urutan draf (pekerjaan legal), lalu antrian persetujuan. */
    const items: LegalHomeSummary['perlu_tindakan'] = [];
    if (draf > 0) {
        items.push({
            key: 'draf',
            title: 'Draf kontrak perlu dilengkapi',
            desc: 'Ada kontrak draf yang belum diajukan ke persetujuan.',
            badge: `${draf} draf`,
            severity: 'warn',
            module_id: 'contract-closure',
        });
    }
    if (menunggu > 0) {
        items.push({
            key: 'menunggu',
            title: 'Kontrak menunggu persetujuan',
            desc: 'Ada handoff kontrak yang masih menunggu keputusan.',
            badge: `${menunggu} menunggu`,
            severity: 'info',
            module_id: 'contract',
        });
    }
    return items;
}

/** Map baris kontrak ke daftar kerja. */
function barisKerja(row: ContractListRow, flags: TableFlags): HomeKerjaRow {
    const status = String(row.contract_status ?? '');
    return {
        contract_id: String(row.contract_id ?? ''),
        kode: kodeContract(row, flags.nomor),
        judul: judulContract(row, flags),
        status: labelContractStatus(status),
        status_severity: severityContractStatus(status),
    };
}

/** Map baris kontrak menunggu ke antrian dengan deep-link contract-view. */
function barisAntrian(row: ContractListRow, flags: TableFlags): HomeAntrianRow {
    return {
        contract_id: String(row.contract_id ?? ''),
        kode: kodeContract(row, flags.nomor),
        judul: judulContract(row, flags),
        created_at: isoTimestamp(row.created_at),
        deep_link: '/m/contract-view',
    };
}

/** Aktivitas audit_log entitas contract se-tenant, limit 8. */
async function loadAktivitas(
    knex: Knex,
    tenantId: string,
    flags: TableFlags,
): Promise<HomeActivityRow[]> {
    if (!flags.audit || !flags.contract) return [];
    let query = knex('audit_log as a')
        .join('contract as c', 'c.contract_id', 'a.audit_log_id_entitas')
        .where('a.audit_log_tipe_entitas', 'contract');
    if (flags.tenantCol) {
        query = query.andWhere('c.instansi_id', tenantId);
    } else if (flags.organisasi && flags.ownerUnit) {
        query = query.join('organisasi as o', 'o.organisasi_id', 'c.owner_unit_id').andWhere('o.instansi_id', tenantId);
    }
    const cols = ['a.audit_log_aksi', 'a.audit_log_waktu'];
    if (flags.title) cols.push('c.contract_title');
    if (flags.nomor) cols.push('c.contract_nomor');
    /** Jejak terbaru kontrak se-tenant, dipotong 8. */
    const rows = (await query.orderBy('a.audit_log_waktu', 'desc').limit(8).select(cols)) as AuditJoinRow[];
    return rows.map((row) => {
        const nada = describeAktivitas(String(row.audit_log_aksi ?? ''));
        const kode = flags.nomor ? String(row.contract_nomor ?? '').trim() : '';
        const judul = flags.title ? String(row.contract_title ?? '').trim() : '';
        return {
            title: nada.title,
            desc: [kode, judul].filter(Boolean).join(' — ') || 'Kontrak',
            waktu: formatWaktuId(row.audit_log_waktu),
            severity: nada.severity,
        };
    });
}

/** Agregat beranda legal dari DB. */
export async function getLegalHomeSummaryLive(
    knex: Knex,
    ctx: EprocCtx,
    _params: Record<string, unknown> = {},
): Promise<LegalHomeSummary> {
    const tenantId = String(ctx.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: instansi_id wajib');
    }
    const userId = ctx.userId;
    const profile = await loadProfile(knex, userId, tenantId);
    const flags = await loadTableFlags(knex);
    if (!flags.contract) {
        return emptyLive(profile);
    }

    const tahun = new Date().getUTCFullYear();
    const base = scopedContract(knex, tenantId, flags);

    /** Hitungan per status dalam scope tenant. Galat query utama tidak ditelan. */
    const statusRows = (await base.clone().select('c.contract_status').count({ c: '*' }).groupBy('c.contract_status')) as {
        contract_status?: unknown;
        c?: unknown;
    }[];
    let draf = 0;
    let menunggu = 0;
    let aktif = 0;
    for (const row of statusRows) {
        const status = String(row.contract_status ?? '');
        const n = angka(row.c);
        if (status === 'draft') draf = n;
        else if (status === 'pending_approval') menunggu = n;
        else if ((AKTIF_CONTRACT_STATUSES as readonly string[]).includes(status)) aktif += n;
    }
    /** Selesai/ditutup hanya tahun kalender berjalan dari updated_at/created_at. */
    const selesaiRow = (await base
        .clone()
        .whereIn('c.contract_status', [...SELESAI_CONTRACT_STATUSES])
        .whereRaw('EXTRACT(YEAR FROM COALESCE(c.updated_at, c.created_at)) = ?', [tahun])
        .count({ c: '*' })
        .first()) as { c?: unknown } | undefined;
    const stats: LegalHomeStats = {
        draf,
        menunggu,
        aktif,
        selesai_tahun: angka(selesaiRow?.c),
    };

    /** Prioritas: menunggu persetujuan dulu, lalu draf. */
    const kerjaRows = (await selectListCols(
        base
            .clone()
            .whereIn('c.contract_status', [...DAFTAR_CONTRACT_STATUSES])
            .orderByRaw("CASE WHEN c.contract_status = 'pending_approval' THEN 0 ELSE 1 END")
            .orderBy('c.updated_at', 'desc')
            .limit(8),
        flags,
    )) as ContractListRow[];

    /** Kontrak yang masih menunggu persetujuan. */
    const antrianRows = (await selectListCols(
        base.clone().where('c.contract_status', 'pending_approval').orderBy('c.created_at', 'desc').limit(8),
        flags,
    )) as ContractListRow[];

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
        perlu_tindakan: bangunPerluTindakan(draf, menunggu),
        daftar_kerja: kerjaRows.map((row) => barisKerja(row, flags)),
        antrian: antrianRows.map((row) => barisAntrian(row, flags)),
        aktivitas,
    };
}
