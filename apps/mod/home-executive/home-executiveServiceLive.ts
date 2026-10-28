/**
 * Agregat live beranda eksekutif dari plan_item, request, paket, contract
 * (bukan impor handler dashboard-eksekutif).
 */
import type { Knex } from 'knex';
import { getStrukturUserContext } from '../_shared/eprocStruktur.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import type {
    ExecutiveHomeStats,
    ExecutiveHomeSummary,
    HomeActivityRow,
    HomeAntrianRow,
    HomeKerjaRow,
} from './home-executiveDummy.js';
import {
    KONTRAK_AKTIF_STATUS,
    PAKET_BERJALAN_STATUSES,
    RUP_DISETUJUI_STATUSES,
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    labelPaketStatus,
    severityPaketStatus,
} from './helpers.js';

/** Nama bulan singkat untuk label aktivitas. */
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Flag tabel/kolom yang dicek sekali per muat beranda. */
type TableFlags = {
    plan: boolean;
    planItem: boolean;
    request: boolean;
    paket: boolean;
    contract: boolean;
    organisasi: boolean;
    audit: boolean;
    planItemTenant: boolean;
    paketTenant: boolean;
    paketKode: boolean;
    requestNomor: boolean;
    contractTenant: boolean;
    contractTitle: boolean;
    contractNomor: boolean;
    contractOwnerUnit: boolean;
};

/** Baris paket yang dipakai daftar kerja. */
type PaketListRow = {
    paket_id?: unknown;
    paket_kode?: unknown;
    paket_judul?: unknown;
    paket_status?: unknown;
    updated_at?: unknown;
};

/** Baris kontrak yang dipakai antrian. */
type ContractListRow = {
    contract_id?: unknown;
    contract_nomor?: unknown;
    contract_title?: unknown;
    contract_status?: unknown;
    created_at?: unknown;
};

/** Baris audit_log yang sudah di-join ke paket atau kontrak. */
type AuditJoinRow = {
    audit_log_aksi?: unknown;
    audit_log_waktu?: unknown;
    kode?: unknown;
    judul?: unknown;
    sumber?: unknown;
};

/** Baris aktivitas plus kunci urut ISO (dibuang sebelum response). */
type SortedActivityRow = HomeActivityRow & { sortAt: string };

/** Map jejak audit ke baris aktivitas beranda. */
function toActivityRow(
    row: AuditJoinRow,
    sumber: string,
    includeKode: boolean,
    includeJudul: boolean,
    fallback: string,
): SortedActivityRow {
    const nada = describeAktivitas(String(row.audit_log_aksi ?? ''), sumber);
    const kode = includeKode ? String(row.kode ?? '').trim() : '';
    const judul = includeJudul ? String(row.judul ?? '').trim() : '';
    return {
        title: nada.title,
        desc: [kode, judul].filter(Boolean).join(' — ') || fallback,
        waktu: formatWaktuId(row.audit_log_waktu),
        severity: nada.severity,
        sortAt: isoTimestamp(row.audit_log_waktu) ?? '',
    };
}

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

/** Kode tampilan paket. */
function kodePaket(row: PaketListRow, hasKode: boolean): string {
    if (!hasKode) return '—';
    return String(row.paket_kode ?? '').trim() || '—';
}

/** Judul tampilan paket. */
function judulPaket(row: PaketListRow): string {
    return String(row.paket_judul ?? '').trim() || '—';
}

/** Kode tampilan kontrak. */
function kodeContract(row: ContractListRow, hasNomor: boolean): string {
    if (!hasNomor) return '—';
    return String(row.contract_nomor ?? '').trim() || '—';
}

/** Judul tampilan kontrak; fallback nomor bila judul kosong. */
function judulContract(row: ContractListRow, flags: TableFlags): string {
    if (flags.contractTitle) {
        const title = String(row.contract_title ?? '').trim();
        if (title) return title;
    }
    return kodeContract(row, flags.contractNomor);
}

/** Judul dan nada aktivitas dari aksi audit_log. */
function describeAktivitas(aksi: string, sumber: string): { title: string; severity: HomeActivityRow['severity'] } {
    if (sumber === 'contract') {
        if (aksi === 'activate') return { title: 'Kontrak diaktifkan', severity: 'success' };
        if (aksi === 'insert') return { title: 'Draf kontrak dibuat', severity: 'info' };
        if (aksi === 'complete') return { title: 'Kontrak selesai', severity: 'success' };
        return { title: 'Aktivitas kontrak', severity: 'info' };
    }
    if (aksi === 'publish') return { title: 'Paket diumumkan', severity: 'info' };
    if (aksi === 'approval_approve') return { title: 'Dokumen disetujui', severity: 'success' };
    if (aksi === 'insert') return { title: 'Paket pengadaan dibuat', severity: 'info' };
    if (aksi === 'update') return { title: 'Data paket diperbarui', severity: 'info' };
    return { title: 'Aktivitas pengadaan', severity: 'info' };
}

/** Ringkasan kosong bila tabel domain belum siap. */
function emptyLive(profile: ExecutiveHomeSummary['profile']): ExecutiveHomeSummary {
    const stats: ExecutiveHomeStats = { rup_disetujui: 0, pr_disetujui: 0, paket_berjalan: 0, kontrak_aktif: 0 };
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
async function loadProfile(knex: Knex, userId: string, tenantId: string): Promise<ExecutiveHomeSummary['profile']> {
    /** Baris akun untuk sapaan dan fallback organisasi di meta. */
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login', 'meta').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null; meta?: unknown }
        | undefined;
    const profile: ExecutiveHomeSummary['profile'] = {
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
    const [plan, planItem, request, paket, contract, organisasi, audit] = await Promise.all([
        knex.schema.hasTable('plan'),
        knex.schema.hasTable('plan_item'),
        knex.schema.hasTable('request'),
        knex.schema.hasTable('paket'),
        knex.schema.hasTable('contract'),
        knex.schema.hasTable('organisasi'),
        knex.schema.hasTable('audit_log'),
    ]);
    const [planItemTenant, paketTenant, paketKode, requestNomor, contractTenant, contractTitle, contractNomor, contractOwnerUnit] =
        await Promise.all([
            planItem ? knex.schema.hasColumn('plan_item', 'tenant_id') : Promise.resolve(false),
            paket ? knex.schema.hasColumn('paket', 'tenant_id') : Promise.resolve(false),
            paket ? knex.schema.hasColumn('paket', 'paket_kode') : Promise.resolve(false),
            request ? knex.schema.hasColumn('request', 'request_nomor') : Promise.resolve(false),
            contract ? knex.schema.hasColumn('contract', 'tenant_id') : Promise.resolve(false),
            contract ? knex.schema.hasColumn('contract', 'contract_title') : Promise.resolve(false),
            contract ? knex.schema.hasColumn('contract', 'contract_nomor') : Promise.resolve(false),
            contract ? knex.schema.hasColumn('contract', 'owner_unit_id') : Promise.resolve(false),
        ]);
    return {
        plan,
        planItem,
        request,
        paket,
        contract,
        organisasi,
        audit,
        planItemTenant,
        paketTenant,
        paketKode,
        requestNomor,
        contractTenant,
        contractTitle,
        contractNomor,
        contractOwnerUnit,
    };
}

/**
 * Query RUP tahun berjalan se-tenant.
 * Kondisi status disalin dari dashboard-eksekutif live (disetujui/final).
 */
function scopedPlanItem(knex: Knex, tenantId: string, tahun: number, flags: TableFlags): Knex.QueryBuilder {
    let query = knex('plan_item as pi').join('plan as pl', function joinPlan() {
        this.on('pl.plan_id', '=', 'pi.plan_id');
        if (flags.planItemTenant) {
            this.andOn('pl.tenant_id', '=', 'pi.tenant_id');
        }
    });
    if (flags.planItemTenant) {
        query = query.where('pi.tenant_id', tenantId);
    } else {
        query = query.where('pl.tenant_id', tenantId);
    }
    return query.andWhere('pl.plan_tahun', tahun);
}

/**
 * Query request se-tenant lewat organisasi.tenant_id
 * (request tidak punya tenant_id).
 */
function scopedRequest(knex: Knex, tenantId: string): Knex.QueryBuilder {
    return knex('request as r')
        .join('organisasi as o', 'o.organisasi_id', 'r.organisasi_id')
        .where('o.tenant_id', tenantId);
}

/**
 * Query paket se-tenant. Prefer `paket.tenant_id` (paket.organisasi_id nullable);
 * join organisasi hanya bila kolom tenant_id tidak ada.
 */
function scopedPaket(knex: Knex, tenantId: string, flags: TableFlags): Knex.QueryBuilder {
    const query = knex('paket as p');
    if (flags.paketTenant) {
        return query.where('p.tenant_id', tenantId);
    }
    if (flags.organisasi) {
        return query.join('organisasi as o', 'o.organisasi_id', 'p.organisasi_id').where('o.tenant_id', tenantId);
    }
    return query.whereRaw('1 = 0');
}

/**
 * Query kontrak se-tenant. Prefer `contract.tenant_id`;
 * fallback join organisasi lewat owner_unit_id.
 */
function scopedContract(knex: Knex, tenantId: string, flags: TableFlags): Knex.QueryBuilder {
    let query = knex('contract as c');
    if (flags.contractTenant) {
        return query.where('c.tenant_id', tenantId);
    }
    if (flags.organisasi && flags.contractOwnerUnit) {
        return query.join('organisasi as o', 'o.organisasi_id', 'c.owner_unit_id').where('o.tenant_id', tenantId);
    }
    return query.whereRaw('1 = 0');
}

/** Kartu perlu tindakan: paket berjalan dulu, lalu kontrak aktif. */
function bangunPerluTindakan(paketBerjalan: number, kontrakAktif: number): ExecutiveHomeSummary['perlu_tindakan'] {
    /** Kartu peluncur analitik; bukan antrian kerja PIC. */
    const items: ExecutiveHomeSummary['perlu_tindakan'] = [];
    if (paketBerjalan > 0) {
        items.push({
            key: 'paket_berjalan',
            title: 'Paket pengadaan sedang berjalan',
            desc: 'Ada paket yang diumumkan, berjalan, atau evaluasi di seluruh instansi.',
            badge: `${paketBerjalan} paket`,
            severity: 'info',
            module_id: 'dashboard-procurement',
        });
    }
    if (kontrakAktif > 0) {
        items.push({
            key: 'kontrak_aktif',
            title: 'Kontrak aktif di portofolio',
            desc: 'Ada kontrak yang masih aktif dan perlu dipantau dari dashboard pimpinan.',
            badge: `${kontrakAktif} kontrak`,
            severity: 'info',
            module_id: 'dashboard-eksekutif',
        });
    }
    return items;
}

/** Map baris paket ke daftar kerja. */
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

/** Map baris kontrak aktif ke antrian dengan deep-link contract-view. */
function barisAntrian(row: ContractListRow, flags: TableFlags): HomeAntrianRow {
    return {
        contract_id: String(row.contract_id ?? ''),
        kode: kodeContract(row, flags.contractNomor),
        judul: judulContract(row, flags),
        created_at: isoTimestamp(row.created_at),
        deep_link: '/m/contract-view',
    };
}

/** Aktivitas audit_log paket se-tenant, limit 8. */
async function loadAktivitasPaket(knex: Knex, tenantId: string, flags: TableFlags): Promise<SortedActivityRow[]> {
    if (!flags.audit || !flags.paket) return [];
    let query = knex('audit_log as a')
        .join('paket as p', 'p.paket_id', 'a.audit_log_id_entitas')
        .where('a.audit_log_tipe_entitas', 'paket');
    if (flags.organisasi) {
        query = query.join('organisasi as o', 'o.organisasi_id', 'p.organisasi_id').andWhere('o.tenant_id', tenantId);
    } else {
        query = query.andWhere('p.tenant_id', tenantId);
    }
    const cols = ['a.audit_log_aksi', 'a.audit_log_waktu', knex.raw("'paket' AS sumber"), 'p.paket_judul AS judul'];
    if (flags.paketKode) cols.push('p.paket_kode AS kode');
    /** Jejak terbaru paket se-tenant, dipotong 8. */
    const rows = (await query.orderBy('a.audit_log_waktu', 'desc').limit(8).select(cols)) as AuditJoinRow[];
    return rows.map((row) => toActivityRow(row, 'paket', flags.paketKode, true, 'Paket pengadaan'));
}

/** Aktivitas audit_log kontrak se-tenant, limit 8. */
async function loadAktivitasKontrak(knex: Knex, tenantId: string, flags: TableFlags): Promise<SortedActivityRow[]> {
    if (!flags.audit || !flags.contract) return [];
    let query = knex('audit_log as a')
        .join('contract as c', 'c.contract_id', 'a.audit_log_id_entitas')
        .where('a.audit_log_tipe_entitas', 'contract');
    if (flags.contractTenant) {
        query = query.andWhere('c.tenant_id', tenantId);
    } else if (flags.organisasi && flags.contractOwnerUnit) {
        query = query.join('organisasi as o', 'o.organisasi_id', 'c.owner_unit_id').andWhere('o.tenant_id', tenantId);
    }
    const cols = ['a.audit_log_aksi', 'a.audit_log_waktu', knex.raw("'contract' AS sumber")];
    if (flags.contractTitle) cols.push('c.contract_title AS judul');
    if (flags.contractNomor) cols.push('c.contract_nomor AS kode');
    /** Jejak terbaru kontrak se-tenant, dipotong 8. */
    const rows = (await query.orderBy('a.audit_log_waktu', 'desc').limit(8).select(cols)) as AuditJoinRow[];
    return rows.map((row) => toActivityRow(row, 'contract', flags.contractNomor, flags.contractTitle, 'Kontrak'));
}

/** Gabung jejak paket+kontrak, urut waktu, limit 8. */
async function loadAktivitas(knex: Knex, tenantId: string, flags: TableFlags): Promise<HomeActivityRow[]> {
    const [paketAct, contractAct] = await Promise.all([
        loadAktivitasPaket(knex, tenantId, flags).catch(() => [] as SortedActivityRow[]),
        loadAktivitasKontrak(knex, tenantId, flags).catch(() => [] as SortedActivityRow[]),
    ]);
    /** Jejak gabungan; dipotong 8 setelah diurut dari yang terbaru. */
    const merged = [...paketAct, ...contractAct];
    merged.sort((a, b) => b.sortAt.localeCompare(a.sortAt));
    return merged.slice(0, 8).map((row) => ({
        title: row.title,
        desc: row.desc,
        waktu: row.waktu,
        severity: row.severity,
    }));
}

/** Agregat beranda eksekutif dari DB se-tenant. */
export async function getExecutiveHomeSummaryLive(
    knex: Knex,
    ctx: EprocCtx,
    _params: Record<string, unknown> = {},
): Promise<ExecutiveHomeSummary> {
    const tenantId = String(ctx.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: tenant_id wajib');
    }
    const userId = ctx.userId;
    const profile = await loadProfile(knex, userId, tenantId);
    const flags = await loadTableFlags(knex);
    if (!flags.planItem && !flags.request && !flags.paket && !flags.contract) {
        return emptyLive(profile);
    }

    /** Tahun kalender UTC untuk filter RUP (plan_tahun) dan PR (created_at). */
    const tahun = new Date().getUTCFullYear();

    let rupDisetujui = 0;
    if (flags.planItem && flags.plan) {
        /** Hitungan RUP disetujui/final tahun rencana berjalan. Galat query utama tidak ditelan. */
        const rupRow = (await scopedPlanItem(knex, tenantId, tahun, flags)
            .whereIn('pi.plan_item_status', [...RUP_DISETUJUI_STATUSES])
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        rupDisetujui = angka(rupRow?.c);
    }

    let prDisetujui = 0;
    if (flags.request && flags.organisasi) {
        /** Hitungan PR disetujui tahun kalender berjalan. Galat query utama tidak ditelan. */
        const prRow = (await scopedRequest(knex, tenantId)
            .where('r.request_status', 'disetujui')
            .whereRaw('EXTRACT(YEAR FROM r.created_at) = ?', [tahun])
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        prDisetujui = angka(prRow?.c);
    }

    let paketBerjalan = 0;
    /** Baris paket berjalan untuk daftar kerja. */
    let kerjaRows: PaketListRow[] = [];
    if (flags.paket) {
        const basePaket = scopedPaket(knex, tenantId, flags);
        /** Hitungan paket published / berjalan / evaluasi. Galat query utama tidak ditelan. */
        const berjalanRow = (await basePaket
            .clone()
            .whereIn('p.paket_status', [...PAKET_BERJALAN_STATUSES])
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        paketBerjalan = angka(berjalanRow?.c);

        const kerjaCols = ['p.paket_id', 'p.paket_judul', 'p.paket_status', 'p.updated_at'];
        if (flags.paketKode) kerjaCols.push('p.paket_kode');
        kerjaRows = (await basePaket
            .clone()
            .whereIn('p.paket_status', [...PAKET_BERJALAN_STATUSES])
            .orderByRaw(
                "CASE WHEN p.paket_status = 'berjalan' THEN 0 WHEN p.paket_status = 'evaluasi' THEN 1 ELSE 2 END",
            )
            .orderBy('p.updated_at', 'desc')
            .limit(8)
            .select(kerjaCols)) as PaketListRow[];
    }

    let kontrakAktif = 0;
    /** Baris kontrak aktif untuk antrian. */
    let antrianRows: ContractListRow[] = [];
    if (flags.contract) {
        const baseContract = scopedContract(knex, tenantId, flags);
        /** Hitungan kontrak status active. Galat query utama tidak ditelan. */
        const aktifRow = (await baseContract
            .clone()
            .where('c.contract_status', KONTRAK_AKTIF_STATUS)
            .count({ c: '*' })
            .first()) as { c?: unknown } | undefined;
        kontrakAktif = angka(aktifRow?.c);

        const antrianCols = ['c.contract_id', 'c.contract_status', 'c.created_at'];
        if (flags.contractTitle) antrianCols.push('c.contract_title');
        if (flags.contractNomor) antrianCols.push('c.contract_nomor');
        antrianRows = (await baseContract
            .clone()
            .where('c.contract_status', KONTRAK_AKTIF_STATUS)
            .orderBy('c.created_at', 'desc')
            .limit(8)
            .select(antrianCols)) as ContractListRow[];
    }

    const stats: ExecutiveHomeStats = {
        rup_disetujui: rupDisetujui,
        pr_disetujui: prDisetujui,
        paket_berjalan: paketBerjalan,
        kontrak_aktif: kontrakAktif,
    };

    const aktivitas = await loadAktivitas(knex, tenantId, flags);

    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: bangunPerluTindakan(paketBerjalan, kontrakAktif),
        daftar_kerja: kerjaRows.map((row) => barisKerja(row, flags.paketKode)),
        antrian: antrianRows.map((row) => barisAntrian(row, flags)),
        aktivitas,
    };
}
