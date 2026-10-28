/**
 * Agregat live beranda approver dari tugas WME (listPendingForUser), bukan stats status PR.
 */
import type { Knex } from 'knex';
import { listPendingForUser } from '../_shared/eprocApproval.js';
import { resolveActorConfigTenantId } from '../_shared/eprocRequestWorkContext.js';
import { getStrukturUserContext } from '../_shared/eprocStruktur.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { WF_TABLE } from '../_shared/eprocWorkflowTypes.js';
import type {
    ApproverHomeStats,
    ApproverHomeSummary,
    HomeActivityRow,
    HomeAntrianRow,
    HomeKerjaRow,
} from './home-approverDummy.js';
import {
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    deepLinkForTipeDokumen,
    hariTertunda,
    isTugasTertunda,
    labelTipeDokumen,
} from './helpers.js';

/** Nama bulan singkat untuk label aktivitas. */
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Entity / workflow_key WME ke tipe dokumen deep-link. */
const TIPE_DARI_WORKFLOW: Record<string, string> = {
    purchase_request: 'request',
    plan_item: 'plan',
    procurement_request: 'procurement_request',
    vendor_onboarding: 'vendor',
    vendor: 'vendor',
    paket: 'paket',
    bast: 'bast',
    kontrak: 'kontrak',
    po_spk: 'po_spk',
    agreement: 'agreement',
    evaluasi: 'evaluasi',
    penetapan: 'penetapan',
    vendor_blacklist: 'vendor_blacklist',
    blacklist: 'blacklist',
    prinsip: 'prinsip',
    anggaran: 'anggaran',
    negosiasi_ba: 'negosiasi_ba',
};

/** Aksi audit_log yang dihitung sebagai keputusan approver. */
const AKSI_DIPUTUS = ['approval_approve', 'approval_reject', 'approval_kembali', 'approval_verify'] as const;

/** Baris join tugas WME dan instance. */
type TaskJoinRow = {
    id?: unknown;
    status?: unknown;
    created_at?: unknown;
    entity_type?: unknown;
    entity_id?: unknown;
    workflow_key?: unknown;
};

/** Aktivitas plus kunci urut sebelum dipotong 8. */
type AktivitasDraft = HomeActivityRow & { sortAt: number };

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

/** Epoch ms untuk urutan aktivitas; 0 bila kosong atau tidak valid. */
function waktuMs(value: unknown): number {
    if (value == null || value === '') return 0;
    const date = value instanceof Date ? value : new Date(String(value));
    const ms = date.getTime();
    return Number.isNaN(ms) ? 0 : ms;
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

/** Tipe dokumen: entity_type dulu, lalu workflow_key. */
function tipeFromWorkflow(entityType: unknown, workflowKey: unknown): string {
    const raw = String(entityType ?? '').trim() || String(workflowKey ?? '').trim();
    const key = raw.toLowerCase().replace(/_approval$/, '').replace(/_verification$/, '');
    if (!key) return 'dokumen';
    return TIPE_DARI_WORKFLOW[key] ?? key;
}

/** Potongan dokumen_id untuk judul antrian (maks. 8 karakter). */
function potongDokumenId(entityId: unknown): string {
    const id = String(entityId ?? '').trim();
    if (!id) return '—';
    return id.length > 8 ? id.slice(0, 8) : id;
}

/** Judul dan nada aktivitas dari status tugas WME. */
function nadaAktivitasTugas(status: string): { title: string; severity: HomeActivityRow['severity'] } {
    if (status === 'COMPLETED') return { title: 'Tugas persetujuan selesai', severity: 'success' };
    if (status === 'OPEN' || status === 'CLAIMED' || status === 'PENDING') {
        return { title: 'Tugas persetujuan baru', severity: 'warn' };
    }
    return { title: 'Tugas persetujuan diperbarui', severity: 'info' };
}

/** Profil sapaan: nama user dan unit dari struktur, fallback meta. */
async function loadProfile(knex: Knex, userId: string, tenantId: string): Promise<ApproverHomeSummary['profile']> {
    /** Baris akun untuk sapaan dan fallback organisasi di meta. */
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login', 'meta').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null; meta?: unknown }
        | undefined;
    const profile: ApproverHomeSummary['profile'] = {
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

/** Kartu perlu tindakan: tertunda dulu, lalu antrian menunggu. */
function bangunPerluTindakan(tertunda: number, menunggu: number): ApproverHomeSummary['perlu_tindakan'] {
    /** Kartu beranda; urutan bahaya dulu, lalu peringatan. */
    const items: ApproverHomeSummary['perlu_tindakan'] = [];
    if (tertunda > 0) {
        items.push({
            key: 'tertunda',
            title: 'Tugas tertunda lebih dari tiga hari',
            desc: 'Ada dokumen yang masih menunggu keputusan Anda.',
            badge: `${tertunda} tertunda`,
            severity: 'danger',
            module_id: 'request-approval',
        });
    }
    if (menunggu > 0) {
        items.push({
            key: 'antrian',
            title: 'Dokumen menunggu keputusan Anda',
            desc: 'Ada antrian persetujuan yang belum ditindaklanjuti.',
            badge: `${menunggu} tugas`,
            severity: 'warn',
            module_id: 'inbox',
        });
    }
    return items;
}

/** Map tugas + join WME ke baris antrian dengan deep-link. */
function barisAntrian(id: string, row: TaskJoinRow | undefined): HomeAntrianRow {
    const tipe = row ? tipeFromWorkflow(row.entity_type, row.workflow_key) : 'dokumen';
    const tipeLabel = labelTipeDokumen(tipe);
    return {
        id,
        tipe_label: tipeLabel,
        judul: row ? `${tipeLabel} · ${potongDokumenId(row.entity_id)}` : tipeLabel,
        created_at: row ? isoTimestamp(row.created_at) : null,
        deep_link: deepLinkForTipeDokumen(tipe),
    };
}

/** Map tugas ke daftar kerja (umur hari dari created_at). */
function barisKerja(id: string, row: TaskJoinRow | undefined, today: string): HomeKerjaRow {
    const tipe = row ? tipeFromWorkflow(row.entity_type, row.workflow_key) : 'dokumen';
    const tipeLabel = labelTipeDokumen(tipe);
    const createdAt = row ? isoTimestamp(row.created_at) : null;
    return {
        id,
        tipe_label: tipeLabel,
        judul: row ? `${tipeLabel} · ${potongDokumenId(row.entity_id)}` : tipeLabel,
        umur_hari: hariTertunda(createdAt, today),
        deep_link: deepLinkForTipeDokumen(tipe),
    };
}

/** Enrich tugas pending dengan created_at dan tipe dokumen dari WME. */
async function loadTaskJoins(knex: Knex, ids: string[]): Promise<Map<string, TaskJoinRow>> {
    const map = new Map<string, TaskJoinRow>();
    if (!ids.length) return map;
    const tasks = WF_TABLE.tasks;
    const instances = WF_TABLE.instances;
    if (!(await knex.schema.hasTable(tasks)) || !(await knex.schema.hasTable(instances))) return map;
    /** Join tugas terbuka ke instance agar ada entity_type / created_at. */
    const rows = (await knex(`${tasks} as t`)
        .join(`${instances} as i`, 'i.id', 't.instance_id')
        .whereIn('t.id', ids)
        .select('t.id', 't.status', 't.created_at', 'i.entity_type', 'i.entity_id', 'i.workflow_key')) as TaskJoinRow[];
    for (const row of rows) {
        map.set(String(row.id ?? ''), row);
    }
    return map;
}

/** Aktivitas tugas terbaru milik user (semua status), limit 8. */
async function loadAktivitas(knex: Knex, tenantId: string, userId: string): Promise<HomeActivityRow[]> {
    const tasks = WF_TABLE.tasks;
    const instances = WF_TABLE.instances;
    if (!(await knex.schema.hasTable(tasks)) || !(await knex.schema.hasTable(instances))) return [];
    /** Tugas terbaru apa pun statusnya untuk umpan aktivitas. */
    const terbaru = (await knex(`${tasks} as t`)
        .join(`${instances} as i`, 'i.id', 't.instance_id')
        .where('t.instansi_id', tenantId)
        .where('i.instansi_id', tenantId)
        .where('t.assigned_user_id', userId)
        .orderBy('t.created_at', 'desc')
        .limit(8)
        .select('t.id', 't.status', 't.created_at', 'i.entity_type', 'i.entity_id', 'i.workflow_key')) as TaskJoinRow[];
    return terbaru
        .map((row): AktivitasDraft | null => {
            const sortAt = waktuMs(row.created_at);
            if (!sortAt) return null;
            const tipe = tipeFromWorkflow(row.entity_type, row.workflow_key);
            const nada = nadaAktivitasTugas(String(row.status ?? '').toUpperCase());
            return {
                sortAt,
                title: nada.title,
                desc: `${labelTipeDokumen(tipe)} · ${potongDokumenId(row.entity_id)}`,
                waktu: formatWaktuId(row.created_at),
                severity: nada.severity,
            };
        })
        .filter((row): row is AktivitasDraft => row != null)
        .map(({ title, desc, waktu, severity }) => ({ title, desc, waktu, severity }));
}

/** Jumlah keputusan user 7 hari terakhir dari audit_log, fallback tabel approval. */
async function countDiputusMinggu(knex: Knex, userId: string): Promise<number> {
    if (await knex.schema.hasTable('audit_log')) {
        try {
            /** Jejak keputusan approval milik aktor login dalam 7 hari. */
            const row = (await knex('audit_log')
                .where('audit_log_aktor_user_id', userId)
                .whereIn('audit_log_aksi', [...AKSI_DIPUTUS])
                .andWhere('audit_log_waktu', '>=', knex.raw("NOW() - INTERVAL '7 days'"))
                .count({ c: '*' })
                .first()) as { c?: unknown } | undefined;
            return angka(row?.c);
        } catch {
            return 0;
        }
    }
    if (await knex.schema.hasTable('approval')) {
        try {
            /** Tabel approval lama: hitung baris aktor 7 hari bila kolom ada. */
            const row = (await knex('approval')
                .where((builder) => {
                    builder.where('updated_by', userId).orWhere('approved_by', userId);
                })
                .andWhere('updated_at', '>=', knex.raw("NOW() - INTERVAL '7 days'"))
                .count({ c: '*' })
                .first()) as { c?: unknown } | undefined;
            return angka(row?.c);
        } catch {
            return 0;
        }
    }
    return 0;
}

/** Agregat beranda approver dari tugas WME menunggu user. */
export async function getApproverHomeSummaryLive(
    knex: Knex,
    ctx: EprocCtx,
    _params: Record<string, unknown> = {},
): Promise<ApproverHomeSummary> {
    const tenantId = String(ctx.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: instansi_id wajib');
    }
    const userId = ctx.userId;
    const profile = await loadProfile(knex, userId, tenantId);
    /** Tenant WME dari jabatan actor — sama dengan listPendingForUser / listTasksForUser. */
    const wfTenantId = await resolveActorConfigTenantId(knex, ctx.userId, ctx.userJabatanId);
    /** Tugas OPEN/CLAIMED milik user; galat WME dibiarkan naik ke pageError. */
    const pending = await listPendingForUser(knex, ctx);
    const today = new Date().toISOString().slice(0, 10);
    const ids = pending.map((row) => row.approval_tugas_id);
    const joins = await loadTaskJoins(knex, ids);

    const menunggu = pending.length;
    let tertunda = 0;
    for (const row of pending) {
        const createdAt = isoTimestamp(joins.get(row.approval_tugas_id)?.created_at);
        if (isTugasTertunda(createdAt, today)) tertunda += 1;
    }

    const diputusMinggu = await countDiputusMinggu(knex, userId).catch(() => 0);
    const stats: ApproverHomeStats = {
        menunggu,
        tertunda,
        diputus_minggu: diputusMinggu,
        antrian: menunggu,
    };

    const sliced = pending.slice(0, 8);
    const daftarKerja = sliced.map((row) => barisKerja(row.approval_tugas_id, joins.get(row.approval_tugas_id), today));
    const antrian = sliced.map((row) => barisAntrian(row.approval_tugas_id, joins.get(row.approval_tugas_id)));
    /** Galat query aktivitas WME naik ke pageError, sama seperti pending/join. */
    const aktivitas = await loadAktivitas(knex, wfTenantId, userId);

    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: bangunPerluTindakan(tertunda, menunggu),
        daftar_kerja: daftarKerja,
        antrian,
        aktivitas,
    };
}
