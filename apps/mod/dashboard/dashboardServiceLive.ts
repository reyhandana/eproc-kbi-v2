/**
 * Agregat live beranda PIC pengadaan. Subquery tahap disalin di file ini
 * (tidak diimpor dari dashboard-procurement).
 */
import type { Knex } from 'knex';
import { listPendingForUser } from '../_shared/eprocApproval.js';
import { getStrukturUserContext } from '../_shared/eprocStruktur.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { WF_TABLE } from '../_shared/eprocWorkflowTypes.js';
import type { HomeActivityRow, HomeApprovalRow, ProcurementHomeSummary } from './dashboardDummy.js';
import {
    STATUS_AKTIF,
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    deepLinkForTipeDokumen,
    emberStatusPaket,
    formatNilaiHpsRingkas,
    hariRelatif,
    isPerluTindakan,
    isSegera,
    labelPaketStatus,
    labelTipeDokumen,
    resolveTenggat,
    severityPaketStatus,
    toIsoDay,
} from './helpers.js';

/** Nama tahap ongoing urutan terkecil untuk alias paket `p`. */
const TAHAP_NAMA_SQL = `(SELECT mt.tahap_nama FROM paket_tahap pt JOIN md_tahap mt ON mt.tahap_id = pt.tahap_id
 WHERE pt.tenant_id = p.tenant_id AND pt.paket_id = p.paket_id AND pt.paket_tahap_status = 'ongoing'
 ORDER BY pt.paket_tahap_urutan ASC LIMIT 1)`;

/** Tanggal selesai tahap ongoing urutan terkecil untuk alias paket `p`. */
const TAHAP_SELESAI_SQL = `(SELECT pt.paket_tahap_selesai FROM paket_tahap pt
 WHERE pt.tenant_id = p.tenant_id AND pt.paket_id = p.paket_id AND pt.paket_tahap_status = 'ongoing'
 ORDER BY pt.paket_tahap_urutan ASC LIMIT 1)`;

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

/** Aktivitas plus kunci urut sebelum dipotong 8. */
type AktivitasDraft = HomeActivityRow & { sortAt: number };

/** Baris paket PIC yang sudah dinormalisasi untuk agregat. */
type PaketHitung = {
    paket_id: string;
    kode: string;
    judul: string;
    status: string;
    hps: number;
    tahap: string;
    tenggat: string | null;
    perlu: boolean;
    segera: boolean;
    lewat: boolean;
    aktif: boolean;
    selesaiTahun: boolean;
    updated_at: unknown;
};

/** Baris join tugas WME dan instance. */
type TaskJoinRow = {
    id: unknown;
    status: unknown;
    created_at: unknown;
    entity_type: unknown;
    entity_id: unknown;
    workflow_key: unknown;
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

/** Epoch ms untuk urutan aktivitas; 0 bila kosong atau tidak valid. */
function waktuMs(value: unknown): number {
    if (value == null || value === '') return 0;
    const date = value instanceof Date ? value : new Date(String(value));
    const ms = date.getTime();
    return Number.isNaN(ms) ? 0 : ms;
}

/** Label tanggal Indonesia singkat dari nilai DB. */
function formatWaktuId(value: unknown): string {
    const iso = toIsoDay(value);
    if (!iso) return '—';
    const [year, month, day] = iso.split('-');
    const bulan = BULAN_ID[Number(month) - 1] ?? month;
    return `${Number(day)} ${bulan} ${year}`;
}

/** Angka aman dari numeric Postgres. */
function angka(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Tahun kalender UTC dari tanggal DB. */
function tahunDari(value: unknown): number | null {
    const iso = toIsoDay(value);
    if (!iso) return null;
    return Number(iso.slice(0, 4));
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

/** Ringkasan kosong bila tabel domain belum siap. */
function emptyLive(profile: ProcurementHomeSummary['profile']): ProcurementHomeSummary {
    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats: {
            paket_pic: 0,
            paket_pic_segera: 0,
            perlu_tindakan: 0,
            pending_approval: 0,
            paket_selesai_tahun: 0,
            nilai_hps_label: 'Rp0',
        },
        beban_kerja: {
            percent: 0,
            sections: bebanKerjaSections({ draft_siap: 0, berjalan: 0, evaluasi: 0, selesai_tahun: 0 }),
        },
        perlu_tindakan: [],
        paket_prioritas: [],
        antrian_approval: [],
        aktivitas: [],
    };
}

/** Profil sapaan: nama user dan unit dari struktur, fallback meta. */
async function loadProfile(knex: Knex, userId: string, tenantId: string): Promise<ProcurementHomeSummary['profile']> {
    /** Baris akun untuk sapaan dan fallback organisasi di meta. */
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login', 'meta').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null; meta?: unknown }
        | undefined;
    const profile: ProcurementHomeSummary['profile'] = {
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

/** Paket yang PIC-nya user ini, plus tenggat tahap ongoing. */
async function loadPaketPic(
    knex: Knex,
    tenantId: string,
    userId: string,
    tables: { detail: boolean; tahap: boolean; mdTahap: boolean },
): Promise<Record<string, unknown>[]> {
    let query = knex('paket as p').where('p.tenant_id', tenantId).where('p.paket_pic_user_id', userId);
    if (tables.detail) {
        query = query.leftJoin('paket_detail as pd', function joinDetail() {
            this.on('pd.paket_id', '=', 'p.paket_id').andOn('pd.tenant_id', '=', 'p.tenant_id');
        });
    }
    /** Seluruh paket PIC; pemecahan aktif/selesai dilakukan di memori. */
    const rows = await query.select(
        'p.paket_id',
        'p.paket_kode',
        'p.paket_judul',
        'p.paket_status',
        'p.paket_hps',
        'p.paket_pic_user_id',
        'p.tenant_id',
        'p.updated_at',
        'p.created_at',
        knex.raw(tables.detail ? 'pd.paket_tanggal_selesai' : 'NULL AS paket_tanggal_selesai'),
        knex.raw(tables.tahap && tables.mdTahap ? `${TAHAP_NAMA_SQL} AS tahap_nama` : 'NULL AS tahap_nama'),
        knex.raw(tables.tahap ? `${TAHAP_SELESAI_SQL} AS paket_tahap_selesai` : 'NULL AS paket_tahap_selesai'),
    );
    return rows as Record<string, unknown>[];
}

/** Normalisasi satu baris paket ke flag tenggat dan ember. */
function hitungPaket(row: Record<string, unknown>, today: string, tahun: number): PaketHitung {
    const status = String(row.paket_status ?? '');
    const { tenggat } = resolveTenggat({
        tahapSelesai: row.paket_tahap_selesai,
        paketSelesai: row.paket_tanggal_selesai,
    });
    /** Aktif = status PIC yang belum selesai, batal, atau tender ulang. */
    const aktif = (STATUS_AKTIF as readonly string[]).includes(status);
    /** Tahun selesai: tanggal selesai paket, fallback created_at — tidak digabung OR. */
    const tahunSelesai = tahunDari(row.paket_tanggal_selesai) ?? tahunDari(row.created_at);
    const selesaiTahun = status === 'selesai' && tahunSelesai === tahun;
    return {
        paket_id: String(row.paket_id ?? ''),
        kode: String(row.paket_kode ?? '').trim(),
        judul: String(row.paket_judul ?? '').trim(),
        status,
        hps: angka(row.paket_hps),
        tahap: String(row.tahap_nama ?? '').trim(),
        tenggat,
        perlu: aktif && isPerluTindakan(tenggat, today),
        segera: aktif && isSegera(tenggat, today),
        lewat: aktif && tenggat != null && tenggat < today,
        aktif,
        selesaiTahun,
        updated_at: row.updated_at,
    };
}

/** Prioritas: perlu tindakan dulu, lalu tenggat naik, null di akhir. */
function comparePrioritas(a: PaketHitung, b: PaketHitung): number {
    if (a.perlu !== b.perlu) return a.perlu ? -1 : 1;
    if (a.tenggat === b.tenggat) return 0;
    if (a.tenggat == null) return 1;
    if (b.tenggat == null) return -1;
    return a.tenggat < b.tenggat ? -1 : 1;
}

/** Kartu perlu tindakan: lewat, antrian, dan segera. */
function bangunPerluTindakan(input: {
    lewat: PaketHitung[];
    segera: PaketHitung[];
    pending: number;
    today: string;
}): ProcurementHomeSummary['perlu_tindakan'] {
    /** Kartu beranda; urutan bahaya, peringatan, info. */
    const items: ProcurementHomeSummary['perlu_tindakan'] = [];
    const palingAwal = (rows: PaketHitung[]) =>
        [...rows].sort((a, b) => (a.tenggat ?? '').localeCompare(b.tenggat ?? ''))[0];
    if (input.lewat.length > 0) {
        const utama = palingAwal(input.lewat);
        items.push({
            key: 'tenggat-lewat',
            title: 'Tenggat paket sudah lewat',
            desc: utama ? `${utama.kode || 'Paket'} — ${hariRelatif(utama.tenggat, input.today)}.` : 'Ada paket yang melewati tanggal selesai.',
            badge: `${input.lewat.length} paket`,
            severity: 'danger',
            module_id: 'paket',
        });
    }
    if (input.pending > 0) {
        items.push({
            key: 'pending-approval',
            title: 'Dokumen menunggu keputusan Anda',
            desc: 'Ada antrian persetujuan yang belum ditindaklanjuti.',
            badge: `${input.pending} tugas`,
            severity: 'warn',
            module_id: 'inbox',
        });
    }
    if (input.segera.length > 0) {
        const utama = palingAwal(input.segera);
        items.push({
            key: 'tenggat-segera',
            title: 'Tenggat dalam tujuh hari',
            desc: utama ? `${utama.kode || 'Paket'} — ${hariRelatif(utama.tenggat, input.today)}.` : 'Ada paket yang mendekati tanggal selesai.',
            badge: `${input.segera.length} segera`,
            severity: 'info',
            module_id: 'paket',
        });
    }
    return items;
}

/** Map satu tugas WME menjadi baris antrian. */
function barisAntrian(row: TaskJoinRow): HomeApprovalRow {
    const tipe = tipeFromWorkflow(row.entity_type, row.workflow_key);
    const tipeLabel = labelTipeDokumen(tipe);
    return {
        id: String(row.id ?? ''),
        tipe_label: tipeLabel,
        judul: `${tipeLabel} · ${potongDokumenId(row.entity_id)}`,
        created_at: isoTimestamp(row.created_at),
        deep_link: deepLinkForTipeDokumen(tipe),
    };
}

/** Aktivitas dari pembaruan paket PIC. */
function aktivitasDariPaket(row: PaketHitung): AktivitasDraft | null {
    const sortAt = waktuMs(row.updated_at);
    if (!sortAt) return null;
    return {
        sortAt,
        title: row.kode ? `Paket ${row.kode} diperbarui` : 'Paket diperbarui',
        desc: `Status menjadi ${labelPaketStatus(row.status)}`,
        waktu: formatWaktuId(row.updated_at),
        severity: 'info',
    };
}

/** Aktivitas dari tugas persetujuan terbaru. */
function aktivitasDariTugas(row: TaskJoinRow): AktivitasDraft | null {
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
}

/** Gabung 8 paket terbaru dan 8 tugas terbaru, lalu potong 8. */
function gabungAktivitas(paket: AktivitasDraft[], tugas: AktivitasDraft[]): HomeActivityRow[] {
    const kandidat = [...paket, ...tugas].sort((a, b) => b.sortAt - a.sortAt).slice(0, 8);
    return kandidat.map(({ title, desc, waktu, severity }) => ({ title, desc, waktu, severity }));
}

/** Antrian 8 tugas OPEN/CLAIMED plus aktivitas tugas terbaru. */
async function loadAntrian(
    knex: Knex,
    tenantId: string,
    userId: string,
): Promise<{ antrian: HomeApprovalRow[]; aktivitas: AktivitasDraft[] }> {
    const tasks = WF_TABLE.tasks;
    const instances = WF_TABLE.instances;
    if (!(await knex.schema.hasTable(tasks)) || !(await knex.schema.hasTable(instances))) {
        return { antrian: [], aktivitas: [] };
    }
    /** Tugas terbuka milik user untuk kartu antrian. */
    const terbuka = (await knex(`${tasks} as t`)
        .join(`${instances} as i`, 'i.id', 't.instance_id')
        .where('t.tenant_id', tenantId)
        .where('i.tenant_id', tenantId)
        .where('t.assigned_user_id', userId)
        .whereIn('t.status', ['OPEN', 'CLAIMED'])
        .orderBy('t.created_at', 'desc')
        .limit(8)
        .select('t.id', 't.status', 't.created_at', 'i.entity_type', 'i.entity_id', 'i.workflow_key')) as TaskJoinRow[];
    /** Tugas terbaru apa pun statusnya untuk umpan aktivitas. */
    const terbaru = (await knex(`${tasks} as t`)
        .join(`${instances} as i`, 'i.id', 't.instance_id')
        .where('t.tenant_id', tenantId)
        .where('i.tenant_id', tenantId)
        .where('t.assigned_user_id', userId)
        .orderBy('t.created_at', 'desc')
        .limit(8)
        .select('t.id', 't.status', 't.created_at', 'i.entity_type', 'i.entity_id', 'i.workflow_key')) as TaskJoinRow[];
    return {
        antrian: terbuka.map(barisAntrian),
        aktivitas: terbaru.map(aktivitasDariTugas).filter((row): row is AktivitasDraft => row != null),
    };
}

/** Agregat beranda PIC dari DB. */
export async function getProcurementHomeSummaryLive(
    knex: Knex,
    ctx: EprocCtx,
): Promise<ProcurementHomeSummary> {
    const tenantId = String(ctx.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: tenant_id wajib');
    }
    const userId = ctx.userId;
    const profile = await loadProfile(knex, userId, tenantId);
    /** Jumlah tugas menunggu; gagal query WME tidak boleh menjatuhkan beranda. */
    const pending = await listPendingForUser(knex, ctx).catch(() => []);

    if (!(await knex.schema.hasTable('paket'))) {
        const empty = emptyLive(profile);
        empty.stats.pending_approval = pending.length;
        return empty;
    }

    const today = toIsoDay(new Date()) ?? new Date().toISOString().slice(0, 10);
    const tahun = new Date().getUTCFullYear();
    const [hasDetail, hasTahap, hasMdTahap] = await Promise.all([
        knex.schema.hasTable('paket_detail'),
        knex.schema.hasTable('paket_tahap'),
        knex.schema.hasTable('md_tahap'),
    ]);
    /** Paket PIC tenant ini, termasuk yang sudah selesai untuk ember tahun berjalan. */
    const rawRows = await loadPaketPic(knex, tenantId, userId, {
        detail: hasDetail,
        tahap: hasTahap,
        mdTahap: hasMdTahap,
    });
    /** Hitungan tenggat dan ember per baris. */
    const paket = rawRows.map((row) => hitungPaket(row, today, tahun));
    /** Hanya status aktif yang masuk KPI PIC dan prioritas. */
    const aktif = paket.filter((row) => row.aktif);
    const lewat = aktif.filter((row) => row.lewat);
    const segera = aktif.filter((row) => row.segera);
    const perlu = aktif.filter((row) => row.perlu);
    /** Empat ember beban: tiga status berjalan plus selesai tahun ini. */
    const ember = { draft_siap: 0, berjalan: 0, evaluasi: 0, selesai_tahun: 0 };
    let totalHps = 0;
    for (const row of aktif) {
        totalHps += row.hps;
        const key = emberStatusPaket(row.status);
        if (key) ember[key] += 1;
    }
    ember.selesai_tahun = paket.filter((row) => row.selesaiTahun).length;

    /** Antrian WME opsional; tabel belum ada tetap mengembalikan statistik paket. */
    const antrean = await loadAntrian(knex, tenantId, userId).catch(() => ({
        antrian: [] as HomeApprovalRow[],
        aktivitas: [] as AktivitasDraft[],
    }));
    /** Aktivitas paket dari updated_at, digabung dengan tugas terbaru. */
    const aktivitasPaket = paket
        .map(aktivitasDariPaket)
        .filter((row): row is AktivitasDraft => row != null)
        .sort((a, b) => b.sortAt - a.sortAt)
        .slice(0, 8);

    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats: {
            paket_pic: aktif.length,
            paket_pic_segera: segera.length,
            perlu_tindakan: perlu.length,
            pending_approval: pending.length,
            paket_selesai_tahun: ember.selesai_tahun,
            nilai_hps_label: formatNilaiHpsRingkas(totalHps),
        },
        beban_kerja: {
            percent: bebanKerjaAktifPercent(aktif.length, perlu.length),
            sections: bebanKerjaSections(ember),
        },
        perlu_tindakan: bangunPerluTindakan({
            lewat,
            segera,
            pending: pending.length,
            today,
        }),
        paket_prioritas: [...aktif]
            .sort(comparePrioritas)
            .slice(0, 8)
            .map((row) => ({
                paket_id: row.paket_id,
                kode: row.kode || '—',
                judul: row.judul || '—',
                tahap: row.tahap || '—',
                tenggat: row.tenggat,
                status: labelPaketStatus(row.status),
                status_severity: severityPaketStatus(row.status),
            })),
        antrian_approval: antrean.antrian,
        aktivitas: gabungAktivitas(aktivitasPaket, antrean.aktivitas),
    };
}
