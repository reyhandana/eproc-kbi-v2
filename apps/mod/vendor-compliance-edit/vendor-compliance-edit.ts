import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { resolveMasterDataInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import {
    assertSemuaWajibDisetujui,
    completeVendorComplianceStep,
    decideVendorDokumenReview,
    loadOnboardingEvaluation,
} from '../_shared/eprocVendorRequirementService.js';
import { aktivasiDitahanWajib, resolveBerlakuTipe, verifiedCompletion } from '../_shared/eprocVendorRequirementRules.js';
import { evaluateForm } from '../_shared/eprocVendorFormRules.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { WF_TABLE } from '../_shared/eprocWorkflowTypes.js';

/** Konteks dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Varian laporan keuangan: bukan baris jenis sendiri, hanya penanda pada Laporan Keuangan. */
const KEUANGAN_VARIAN = new Set(['LAP_KEUANGAN_AUDIT', 'LAP_KEUANGAN_NONAUDIT']);

/** Penanda audited atau non-audited pada berkas laporan keuangan. */
function penandaKeuangan(kode: string): string {
    if (kode === 'LAP_KEUANGAN_AUDIT') return 'Audited';
    if (kode === 'LAP_KEUANGAN_NONAUDIT') return 'Non-Audited';
    return '';
}

/** Jumlah tab periode yang ditinjau sekaligus (pajak dan keuangan). */
const PERIOD_TABS = 3;

/** Satu berkas terbaru per bulan, paling banyak tiga periode. */
function periodTabs(rows: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    const byMonth = new Map<string, Record<string, unknown>>();
    const tanpaPeriode: Array<Record<string, unknown>> = [];
    for (const row of rows) {
        const key = String(row.period_key ?? '').trim();
        if (!key) {
            tanpaPeriode.push(row);
            continue;
        }
        const prev = byMonth.get(key);
        if (!prev || Number(row.versi ?? 0) >= Number(prev.versi ?? 0)) byMonth.set(key, row);
    }
    const ordered = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, row]) => row);
    return [...ordered, ...tanpaPeriode].slice(-PERIOD_TABS);
}

/** Status daftar: disetujui hanya bila setiap periode pada tab sudah disetujui. */
function periodListStatus(rows: Array<Record<string, unknown>>): string {
    if (!rows.length) return '';
    if (rows.every((row) => String(row.review_status ?? '') === 'approved')) return 'approved';
    if (rows.some((row) => String(row.review_status ?? '') === 'pending_review')) return 'pending_review';
    if (rows.some((row) => String(row.review_status ?? '') === 'revision_required')) return 'revision_required';
    if (rows.some((row) => String(row.review_status ?? '') === 'rejected')) return 'rejected';
    return String(rows[0]?.review_status ?? '');
}

/** Instansi actor. */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    return resolveMasterDataInstansiId(knex, ctx.userId, params);
}

/** Jumlah baris anak; 0 bila tabel belum ada. */
async function countRows(knex: Knex, table: string, vendorId: string): Promise<number> {
    if (!(await knex.schema.hasTable(table))) return 0;
    const row = await knex(table).where({ vendor_id: vendorId }).count<{ n: string }[]>({ n: '*' });
    return Number(row[0]?.n ?? 0);
}

/** Baris audit pembaruan profil vendor untuk diff identitas di tinjauan. */
type VendorUpdateAuditRow = {
    audit_log_aksi: string;
    audit_log_sebelum: unknown;
    audit_log_sesudah: unknown;
};

/** Parse JSON audit bila driver mengembalikan string. */
function parseAuditJson(value: unknown): Record<string, unknown> {
    if (value === null || value === undefined) return {};
    if (typeof value === 'string') {
        try {
            return (JSON.parse(value) as Record<string, unknown>) ?? {};
        } catch {
            return {};
        }
    }
    if (typeof value === 'object') return value as Record<string, unknown>;
    return {};
}

/** Normalisasi nilai kolom vendor untuk banding diff (selaras eprocVendorHelpers). */
function normVendorField(key: string, value: unknown): string {
    if (value === null || value === undefined) return '';
    if (key === 'vendor_npwp') return String(value).replace(/\D/g, '');
    if (Array.isArray(value)) {
        return value
            .map((v) => String(v).trim())
            .filter((v) => v !== '')
            .sort()
            .join(', ');
    }
    return String(value).trim();
}

/** Teks tampilan: kosong → em dash. */
function displayText(value: unknown): string {
    if (Array.isArray(value)) {
        const joined = value
            .map((v) => String(v).trim())
            .filter((v) => v !== '')
            .join(', ');
        return joined === '' ? '—' : joined;
    }
    if (value === true) return 'Ya';
    if (value === false) return 'Tidak';
    const t = String(value ?? '').trim();
    return t === '' ? '—' : t;
}

/** Ambil nilai lama yang berbeda dari nilai sekarang (audit update terbaru, atau baseline persetujuan). */
function previousFromVendorAudits(
    audits: VendorUpdateAuditRow[],
    vendorKey: string,
    currentRaw: unknown,
): string | null {
    const currentNorm = normVendorField(vendorKey, currentRaw);
    for (const row of audits) {
        const before = parseAuditJson(row.audit_log_sebelum);
        const after = parseAuditJson(row.audit_log_sesudah);
        if (after[vendorKey] === undefined) continue;
        const prevNorm = normVendorField(vendorKey, before[vendorKey]);
        const nextNorm = normVendorField(vendorKey, after[vendorKey]);
        if (prevNorm === nextNorm) continue;
        if (currentNorm !== '' && currentNorm !== nextNorm) continue;
        return prevNorm === '' ? null : displayText(before[vendorKey]);
    }
    const baseline = approvalBaseline(audits);
    if (!baseline || baseline[vendorKey] === undefined) return null;
    const baseNorm = normVendorField(vendorKey, baseline[vendorKey]);
    if (baseNorm === '' || baseNorm === currentNorm) return null;
    return displayText(baseline[vendorKey]);
}

/** Muat audit vendor (terbaru dulu) untuk diff identitas: perubahan profil + jejak verifikasi. */
async function loadVendorUpdateAudits(knex: Knex, instansiId: string, vendorId: string): Promise<VendorUpdateAuditRow[]> {
    if (!(await knex.schema.hasTable('audit_log'))) return [];
    const rows = await knex('audit_log')
        .where({
            instansi_id: instansiId,
            audit_log_tipe_entitas: 'vendor',
            audit_log_id_entitas: vendorId,
        })
        .whereIn('audit_log_aksi', ['insert', 'update', 'submit', 'verify', 'reverify'])
        .orderBy('audit_log_waktu', 'desc')
        .limit(60)
        .select('audit_log_aksi', 'audit_log_sebelum', 'audit_log_sesudah');
    return rows as VendorUpdateAuditRow[];
}

/** Nilai resmi terakhir (sesudah aktivasi/verifikasi terakhir); null bila belum pernah disetujui. */
function approvalBaseline(audits: VendorUpdateAuditRow[]): Record<string, unknown> | null {
    for (const row of audits) {
        if (row.audit_log_aksi !== 'verify' && row.audit_log_aksi !== 'reverify') continue;
        const after = parseAuditJson(row.audit_log_sesudah);
        const status = String(after.status ?? after.vendor_status ?? '');
        if (status !== '' && status !== 'active') continue;
        const before = parseAuditJson(row.audit_log_sebelum);
        if (Object.keys(before).length > 0) return before;
    }
    return null;
}

/** Satu baris identitas untuk UI tinjauan (nilai saat ini + nilai sebelumnya bila berubah). */
type ComplianceIdentityField = {
    label: string;
    value: string;
    previous: string | null;
};

/** Susun field identitas penyedia dengan baseline dari audit pembaruan profil. */
function buildComplianceIdentityFields(
    audits: VendorUpdateAuditRow[],
    vendor: Record<string, unknown>,
    alamatKantor: string,
    picNama: string,
): ComplianceIdentityField[] {
    const defs: { label: string; vendorKey: string | null; current: unknown }[] = [
        { label: 'Nama Penyedia', vendorKey: 'vendor_nama', current: vendor.vendor_nama },
        { label: 'Tipe', vendorKey: 'vendor_tipe', current: vendor.vendor_tipe },
        { label: 'NPWP', vendorKey: 'vendor_npwp', current: vendor.vendor_npwp },
        { label: 'Nama NPWP', vendorKey: 'vendor_npwp_nama', current: vendor.vendor_npwp_nama },
        { label: 'Email', vendorKey: 'vendor_email', current: vendor.vendor_email },
        { label: 'Telepon', vendorKey: 'vendor_telp', current: vendor.vendor_telp },
        { label: 'Klasifikasi Usaha', vendorKey: 'vendor_klasifikasi_usaha', current: vendor.vendor_klasifikasi_usaha },
        { label: 'Alamat', vendorKey: 'vendor_alamat', current: alamatKantor || vendor.vendor_alamat },
        { label: 'PIC', vendorKey: null, current: picNama },
    ];
    return defs.map(({ label, vendorKey, current }) => {
        const value = displayText(current);
        let previous: string | null = null;
        if (vendorKey) {
            const rawPrev = previousFromVendorAudits(audits, vendorKey, current);
            if (rawPrev !== null && normVendorField(vendorKey, rawPrev) !== normVendorField(vendorKey, current)) {
                previous = displayText(rawPrev) === '—' ? null : rawPrev;
            }
        }
        if (previous !== null && previous === value) previous = null;
        return { label, value: value === '—' ? '' : value, previous };
    });
}

/** Sidik nilai identitas saat ini; berubah bila profil berubah setelah ditandai. */
function identityFingerprint(fields: ComplianceIdentityField[]): string {
    return fields.map((f) => `${f.label}=${f.value}`).join('\n');
}

/** Jejak terakhir "tandai lengkap" identitas masih cocok dengan nilai saat ini. */
async function identityMarkedComplete(
    knex: Knex,
    instansiId: string,
    vendorId: string,
    fingerprint: string,
): Promise<boolean> {
    if (!(await knex.schema.hasTable('audit_log'))) return false;
    const row = await knex('audit_log')
        .where({
            instansi_id: instansiId,
            audit_log_tipe_entitas: 'vendor',
            audit_log_id_entitas: vendorId,
            audit_log_aksi: 'identity_complete',
        })
        .orderBy('audit_log_waktu', 'desc')
        .first('audit_log_sesudah');
    if (!row) return false;
    const after = parseAuditJson(row.audit_log_sesudah);
    return String(after.fingerprint ?? '') === fingerprint;
}

/** Mode tinjauan: pendaftaran/usulan awal vs perbaikan kelengkapan saja. */
type ComplianceReviewMode = 'onboarding' | 'kelengkapan';

/** Tentukan apakah layar identitas + langkah aktivasi dipakai (bukan perbaikan data). */
async function resolveComplianceReviewMode(
    knex: Knex,
    instansiId: string,
    vendorId: string,
    vendor: Record<string, unknown>,
): Promise<ComplianceReviewMode> {
    const status = String(vendor.vendor_status ?? '');
    if (status === 'active' || status === 'deactivated' || status === 'blacklisted') {
        return 'kelengkapan';
    }
    if (await knex.schema.hasTable('vendor_riwayat')) {
        const ulang = await knex('vendor_riwayat')
            .where({ vendor_id: vendorId })
            .where('vendor_riwayat_kejadian', 'verifikasi_ulang')
            .first();
        if (ulang) return 'kelengkapan';
    }
    if (await knex.schema.hasTable('audit_log')) {
        const rev = await knex('audit_log')
            .where({
                instansi_id: instansiId,
                audit_log_tipe_entitas: 'vendor',
                audit_log_id_entitas: vendorId,
                audit_log_aksi: 'reverify',
            })
            .first();
        if (rev) return 'kelengkapan';
    }
    if (await knex.schema.hasTable('vendor_verifikasi')) {
        const approved = await knex('vendor_verifikasi')
            .where({ vendor_id: vendorId, instansi_id: instansiId })
            .whereIn('vendor_verifikasi_status', ['approved', 'active'])
            .first();
        if (approved) return 'kelengkapan';
    }
    return 'onboarding';
}

/** Simpan tanda lengkap identitas untuk nilai yang sedang ditinjau. */
async function markIdentityComplete(
    knex: Knex,
    ctx: Ctx,
    instansiId: string,
    vendorId: string,
): Promise<void> {
    const vendor = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!vendor) throw errValidate('Penyedia tidak ditemukan.');
    const payload = await complianceGet(knex, instansiId, vendorId);
    const fields = payload.identity?.fields ?? [];
    const fingerprint = identityFingerprint(fields);
    if (payload.identity?.complete) return;
    if (!(await knex.schema.hasTable('audit_log'))) {
        throw errValidate('Tanda lengkap belum bisa disimpan.');
    }
    await writeAudit(knex, {
        tenantId: instansiId,
        entity: 'vendor',
        id: vendorId,
        action: 'identity_complete',
        before: null,
        after: { fingerprint, fields },
        userId: ctx.userId,
    });
}

/** Muat penyedia, versi dokumen, riwayat, dan persen terverifikasi. */
async function complianceGet(knex: Knex, instansiId: string, vendorId: string) {
    const vendor = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
    if (!vendor) throw errValidate('Penyedia tidak ditemukan.');
    const vendorTipe = String(vendor.vendor_tipe ?? 'badan') === 'perorangan' ? 'perorangan' : 'badan';
    const dokumen = await knex('vendor_dokumen as d')
        .leftJoin('vendor_requirement_type as t', 't.vendor_requirement_type_id', 'd.requirement_type_id')
        .leftJoin('fw_users as uploader', 'uploader.user_id', 'd.created_by')
        .where('d.vendor_id', vendorId)
        .orderBy('t.nama')
        .orderBy('d.versi', 'desc')
        .select('d.*', 't.nama as type_nama', 't.kode as type_kode', 't.is_critical', 'uploader.nama as uploader_nama');
    const ids = dokumen.map((d) => d.vendor_dokumen_id).filter(Boolean);
    const reviews =
        ids.length > 0 && (await knex.schema.hasTable('vendor_dokumen_review'))
            ? await knex('vendor_dokumen_review').where({ instansi_id: instansiId }).whereIn('vendor_dokumen_id', ids).orderBy('decided_at', 'desc')
            : [];
    const hasBerlaku = await knex.schema.hasColumn('vendor_requirement_type', 'berlaku_tipe');
    const catalogCols = [
        't.vendor_requirement_type_id',
        't.kode',
        't.nama',
        't.input_type',
        't.validity_type',
        't.is_critical',
        't.is_counted',
        't.default_weight',
        't.is_onboarding_required',
        'g.nama as group_nama',
        'g.kode as group_kode',
    ];
    if (hasBerlaku) catalogCols.push('t.berlaku_tipe');
    const catalog = await knex('vendor_requirement_type as t')
        .leftJoin('vendor_requirement_group as g', 'g.vendor_requirement_group_id', 't.vendor_requirement_group_id')
        .where({ 't.instansi_id': instansiId, 't.is_active': true })
        .orderBy('g.sort_order')
        .orderBy('t.nama')
        .select(catalogCols);
    /** Katalog yang berlaku untuk tipe penyedia ini (PT tidak menampilkan KTP, perorangan tidak menampilkan NIB). */
    const berlakuFor = (row: Record<string, unknown>) =>
        resolveBerlakuTipe(String(row.kode ?? ''), row.berlaku_tipe) === 'semua' ||
        resolveBerlakuTipe(String(row.kode ?? ''), row.berlaku_tipe) === vendorTipe;
    const jenisSemua = catalog
        .filter((type) => String(type.input_type ?? 'form_file') !== 'form')
        .filter(berlakuFor)
        .map((type) => {
            const versions = dokumen.filter((d) => d.requirement_type_id === type.vendor_requirement_type_id);
            return { ...type, current: versions[0] ?? null };
        });
    const varianKeuanganId = new Set(
        jenisSemua
            .filter((type) => KEUANGAN_VARIAN.has(String(type.kode ?? '')))
            .map((type) => String(type.vendor_requirement_type_id ?? '')),
    );
    // Audited dan non-audited tetap satu jenis Laporan Keuangan; bedanya hanya penanda berkas.
    // Pajak dan keuangan menampilkan paling banyak tiga periode, satu keputusan untuk ketiganya.
    const jenis = jenisSemua
        .filter((type) => !KEUANGAN_VARIAN.has(String(type.kode ?? '')))
        .map((type) => {
            const kode = String(type.kode ?? '');
            const versions =
                kode === 'LAP_KEUANGAN'
                    ? dokumen.filter((d) => {
                          const id = String(d.requirement_type_id ?? '');
                          const typeKode = String(d.type_kode ?? '');
                          return (
                              id === String(type.vendor_requirement_type_id ?? '') ||
                              varianKeuanganId.has(id) ||
                              KEUANGAN_VARIAN.has(typeKode)
                          );
                      })
                    : dokumen.filter((d) => d.requirement_type_id === type.vendor_requirement_type_id);
            const isPeriod = String(type.validity_type ?? '') === 'PERIOD';
            if (!isPeriod) {
                const pending = versions.find((d) => String(d.review_status ?? '') === 'pending_review');
                const current = pending ?? versions[0] ?? null;
                const listStatus = pending
                    ? 'pending_review'
                    : versions.some((d) => String(d.review_status ?? '') === 'revision_required')
                      ? 'revision_required'
                      : String(current?.review_status ?? '');
                return { ...type, current, periode: [], list_status: listStatus, penanda: '' };
            }
            const periode = periodTabs(versions as Array<Record<string, unknown>>);
            const current = periode.find((d) => String(d.review_status ?? '') === 'pending_review') ?? periode[0] ?? null;
            return {
                ...type,
                current,
                periode,
                list_status: periodListStatus(periode),
                penanda: kode === 'LAP_KEUANGAN' ? penandaKeuangan(String(current?.type_kode ?? '')) : '',
            };
        });
    const detail = (await knex.schema.hasTable('vendor_detail'))
        ? await knex('vendor_detail').where({ vendor_id: vendorId }).first()
        : null;
    const alamatRows = (await knex.schema.hasTable('vendor_alamat'))
        ? await knex('vendor_alamat').where({ vendor_id: vendorId })
        : [];
    const kantor = alamatRows.find((a) => a.vendor_alamat_tipe === 'kantor');
    const countKat = (kat: string) => dokumen.filter((d) => String(d.vendor_dokumen_kategori ?? 'izin') === kat).length;
    const filled = evaluateForm({
        vendor_nama: vendor.vendor_nama,
        vendor_npwp: vendor.vendor_npwp,
        vendor_kategori: vendor.vendor_kategori,
        vendor_email: vendor.vendor_email,
        vendor_telp: vendor.vendor_telp,
        vendor_bidang_usaha: detail?.vendor_bidang_usaha,
        perorangan: String(vendor.vendor_tipe ?? 'badan') === 'perorangan',
        alamat_kantor: kantor?.jalan ?? vendor.vendor_alamat ?? null,
        pic_count: await countRows(knex, 'vendor_user', vendorId),
        nib_count: countKat('nib'),
        kbli_count: Array.isArray(detail?.vendor_kbli) ? detail.vendor_kbli.length : 0,
        izin_count: countKat('izin'),
        akta_count: countKat('akta'),
        pengurus_count: await countRows(knex, 'vendor_pengurus', vendorId),
        pajak_count: countKat('pajak'),
        keuangan_count: countKat('keuangan'),
        bank_count: await countRows(knex, 'vendor_bank', vendorId),
        pengalaman_count: await countRows(knex, 'vendor_pengalaman', vendorId),
    });
    const formSectionByKode: Record<string, string> = {
        IDENTITAS: 'identitas',
        PIC: 'pic',
        ALAMAT: 'alamat',
        MANAJERIAL: 'manajerial',
        PEMBAYARAN: 'pembayaran',
        PENGALAMAN: 'pengalaman',
    };
    const sectionDone = new Map(filled.sections.map((s) => [s.key, s.complete]));
    const items = catalog.map((type) => {
        const hit = dokumen.find(
            (d) => d.requirement_type_id === type.vendor_requirement_type_id && d.review_status === 'approved',
        );
        const formKey = formSectionByKode[String(type.kode ?? '')];
        const formOk = formKey ? sectionDone.get(formKey) === true : false;
        return {
            kode: String(type.kode),
            weight: Number(type.default_weight ?? 1),
            counted: Boolean(type.is_counted),
            critical: Boolean(type.is_critical),
            applicable: true,
            approvedUsable: Boolean(hit) || (String(type.input_type ?? '') === 'form' && formOk),
        };
    });
    const completion = verifiedCompletion(items);
    const pic = (await knex.schema.hasTable('vendor_user'))
        ? await knex('vendor_user as vu')
              .leftJoin('fw_users as u', 'u.user_id', 'vu.user_id')
              .where('vu.vendor_id', vendorId)
              .orderBy('vu.vendor_user_utama', 'desc')
              .first('u.nama as pic_nama')
        : null;
    const reviewMode = await resolveComplianceReviewMode(knex, instansiId, vendorId, vendor as Record<string, unknown>);
    const identityAudits = await loadVendorUpdateAudits(knex, instansiId, vendorId);
    const alamatDisplay = String(kantor?.jalan ?? vendor.vendor_alamat ?? '').trim();
    const picDisplay = String(pic?.pic_nama ?? '').trim();
    const identityFields = buildComplianceIdentityFields(
        identityAudits,
        vendor as Record<string, unknown>,
        alamatDisplay,
        picDisplay,
    );
    const identityPayload: {
        fields: ComplianceIdentityField[];
        complete: boolean;
        changed: boolean;
        justifikasi: string;
    } = {
        fields: identityFields,
        complete: await identityMarkedComplete(knex, instansiId, vendorId, identityFingerprint(identityFields)),
        changed: identityFields.some((f) => f.previous !== null),
        justifikasi: String(vendor.vendor_usulan_justifikasi ?? '').trim(),
    };
    /** Identitas masih punya tombol Setujui: perubahan belum disahkan, atau pendaftaran awal belum ditandai. */
    const identitasMenunggu = (identityPayload.changed || reviewMode === 'onboarding') && !identityPayload.complete;
    // Butir pemeriksaan per jenis kelengkapan: dipakai UI untuk progres dan checklist.
    // Jenis periodik (pajak/keuangan) dihitung satu butir per kelompok, bukan per jenis.
    const checked: {
        jenis: string;
        kode: string;
        kelompok: string;
        kritis: boolean;
        status: string;
        ada: boolean;
    }[] = [];
    const periodGroups = new Set<string>();
    for (const type of jenis) {
        const groupKode = String(type.group_kode ?? '');
        const isPeriod = String(type.validity_type ?? '') === 'PERIOD';
        if (isPeriod) {
            if (periodGroups.has(groupKode)) continue;
            periodGroups.add(groupKode);
            const codes = jenisSemua.filter((t) => String(t.group_kode ?? '') === groupKode).map((t) => String(t.kode ?? ''));
            const typeIds = new Set(
                jenisSemua
                    .filter((t) => String(t.group_kode ?? '') === groupKode)
                    .map((t) => String(t.vendor_requirement_type_id ?? '')),
            );
            const rows = dokumen.filter(
                (d) => codes.includes(String(d.type_kode ?? '')) || typeIds.has(String(d.requirement_type_id ?? '')),
            );
            const approvedMonths = new Set(
                rows
                    .filter((d) => String(d.review_status ?? '') === 'approved' && String(d.period_key ?? '') !== '')
                    .map((d) => String(d.period_key)),
            );
            const hasPending = rows.some((d) => String(d.review_status ?? '') === 'pending_review');
            checked.push({
                jenis: String(type.group_nama ?? type.nama ?? ''),
                kode: groupKode,
                kelompok: String(type.group_nama ?? ''),
                kritis: Boolean(type.is_critical),
                status: approvedMonths.size >= 3 ? 'approved' : hasPending ? 'pending_review' : rows.length ? 'draft' : '',
                ada: rows.length > 0,
            });
            continue;
        }
        const versions = dokumen.filter((d) => d.requirement_type_id === type.vendor_requirement_type_id);
        const pending = versions.find((d) => String(d.review_status ?? '') === 'pending_review');
        const current = pending ?? versions[0] ?? null;
        checked.push({
            jenis: String(type.nama ?? ''),
            kode: String(type.kode ?? ''),
            kelompok: String(type.group_nama ?? ''),
            kritis: Boolean(type.is_critical),
            status: pending ? 'pending_review' : String(current?.review_status ?? ''),
            ada: Boolean(current),
        });
    }
    const totalChecked = checked.length;
    const doneChecked = checked.filter((c) => c.status === 'approved').length;
    const progressPercent = totalChecked === 0 ? 0 : Math.round((doneChecked / totalChecked) * 100);
    const sesiBuka = (await knex.schema.hasTable('vendor_riwayat'))
        ? await knex('vendor_riwayat')
              .where({ vendor_id: vendorId })
              .whereIn('vendor_riwayat_kejadian', ['ajukan_verifikasi', 'verifikasi_ulang', 'registrasi'])
              .orderBy('created_at', 'desc')
              .first('created_at')
        : null;
    /** Sesi tinjauan saat ini: berubah bila penyedia diajukan atau mengubah data kritis lagi. */
    const aktivasiSesi = String(sesiBuka?.created_at ?? vendor.created_at ?? vendorId);
    const evaluasi = await loadOnboardingEvaluation(knex, { instansiId, vendorId });
    const belumWajib = [
        ...(identitasMenunggu ? ['Identitas penyedia'] : []),
        ...evaluasi.sections.filter((section) => !section.profileOnly && !section.verified).map((section) => section.title),
    ];
    const task = (await knex.schema.hasTable(WF_TABLE.tasks))
        ? await knex(`${WF_TABLE.tasks} as t`)
              .join(`${WF_TABLE.instances} as i`, 'i.id', 't.instance_id')
              .where({
                  'i.entity_type': 'VENDOR_COMPLIANCE',
                  'i.entity_id': vendorId,
                  'i.status': 'RUNNING',
                  't.status': 'OPEN',
              })
              .first('t.id as task_id', 't.assigned_user_id')
        : null;
    return {
        vendor,
        dokumen,
        jenis,
        reviews,
        percent: evaluasi.verifiedPercent ?? 0,
        percent_filled: evaluasi.dataPercent ?? filled.percent,
        critical_missing: completion.criticalMissing,
        verifikasi: {
            percent: evaluasi.verifiedPercent ?? 0,
            belum: belumWajib,
            boleh_aktifkan: !identitasMenunggu && aktivasiDitahanWajib(evaluasi) == null,
        },
        kelengkapan: {
            percent: evaluasi.dataPercent ?? 0,
        },
        aktivasi_sesi: aktivasiSesi,
        review_mode: reviewMode,
        identity: identityPayload,
        pemeriksaan: {
            total: totalChecked,
            selesai: doneChecked,
            percent: progressPercent,
            items: checked,
        },
        task_id: task?.task_id ?? null,
        task_owner: task?.assigned_user_id === undefined ? null : String(task.assigned_user_id),
    };
}

/** Simpan justifikasi akhir + status penyedia yang dipilih reviewer. */
async function finalizeCompliance(
    knex: Knex,
    ctx: Ctx,
    instansiId: string,
    params: Record<string, unknown>,
): Promise<{ vendor_status: string }> {
    const vendorId = String(params.vendor_id ?? '').trim();
    if (!vendorId) throw errValidate('Penyedia wajib dipilih.');
    const vendor = (await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!vendor) throw errValidate('Penyedia tidak ditemukan.');
    const keterangan = String(params.catatan ?? params.keterangan ?? '').trim();
    const target = String(params.vendor_status ?? '').trim();
    if (target !== 'active') {
        throw errValidate('Penyedia hanya dapat diaktifkan dari layar ini.');
    }
    const tinjauan = await complianceGet(knex, instansiId, vendorId);
    if (tinjauan.identity?.changed && !tinjauan.identity?.complete) {
        throw errValidate('Perubahan identitas belum disetujui.');
    }
    if (tinjauan.review_mode === 'onboarding' && !tinjauan.identity?.complete) {
        throw errValidate('Identitas penyedia belum disetujui.');
    }
    const flags = await loadFlags(knex, instansiId);
    await assertSemuaWajibDisetujui(knex, { instansiId, vendorId });
    const before = String(vendor.vendor_status ?? '');
    const beforeSnapshot = { ...vendor };
    if (target !== before) {
        await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
            vendor_status: target,
            approved_by: target === 'active' ? ctx.userId : null,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    }
    // Jejak keputusan: baris verifikasi + audit supaya muncul di riwayat penyedia.
    if (target === 'active' || target === 'rejected') {
        if (await knex.schema.hasTable('vendor_verifikasi')) {
            await knex('vendor_verifikasi').insert({
                vendor_verifikasi_id: randomUUID(),
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_verifikasi_model: flags.verification_model,
                vendor_verifikasi_status: target === 'active' ? 'approved' : 'rejected',
                vendor_verifikasi_alasan: keterangan === '' ? null : keterangan,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                approved_by: target === 'active' ? ctx.userId : null,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
        }
        if (await knex.schema.hasTable('vendor_riwayat')) {
            await knex('vendor_riwayat').insert({
                vendor_riwayat_id: randomUUID(),
                instansi_id: instansiId,
                vendor_id: vendorId,
                vendor_riwayat_kejadian: target === 'active' ? 'verifikasi' : 'penolakan',
                vendor_riwayat_catatan: keterangan === '' ? null : keterangan,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: knex.fn.now(),
                updated_at: knex.fn.now(),
            });
        }
    }
    await writeAudit(knex, {
        tenantId: instansiId,
        entity: 'vendor',
        id: vendorId,
        action: 'finalize',
        before: beforeSnapshot,
        after: { vendor_status: target, keterangan },
        userId: ctx.userId,
    });
    return { vendor_status: target };
}

/** Handler tinjauan kelengkapan penyedia. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = String(params.vendor_id ?? '').trim();
    switch (key) {
        case 'data_list':
            return [];
        case 'compliance_get':
            if (!vendorId) throw errValidate('Penyedia wajib dipilih.');
            return complianceGet(knex, instansiId, vendorId);
        case 'dokumen_decide': {
            const fromList = Array.isArray(params.vendor_dokumen_ids) ? params.vendor_dokumen_ids : [];
            const ids = [...new Set(
                (fromList.length ? fromList : [params.vendor_dokumen_id])
                    .map((id) => String(id ?? '').trim())
                    .filter(Boolean),
            )];
            if (!ids.length) throw errValidate('Dokumen wajib dipilih.');
            if (!vendorId) throw errValidate('Penyedia wajib dipilih.');
            const notes = String(params.catatan ?? params.notes ?? '');
            const decision = String(params.decision ?? '');
            await knex.transaction(async (trx) => {
                for (const id of ids) {
                    const owned = await trx('vendor_dokumen')
                        .where({ vendor_dokumen_id: id, vendor_id: vendorId })
                        .first('vendor_dokumen_id');
                    if (!owned) throw errValidate('Dokumen tidak ditemukan.');
                    await decideVendorDokumenReview(trx, ctx as unknown as EprocCtx, {
                        instansiId,
                        vendorDokumenId: id,
                        decision,
                        notes,
                    });
                }
            });
            return {
                result: { ok: true, jumlah: ids.length },
                message: ids.length > 1 ? 'Keputusan untuk seluruh laporan periode disimpan.' : 'Keputusan dokumen disimpan.',
            };
        }
        case 'identity_mark':
            if (!vendorId) throw errValidate('Penyedia wajib dipilih.');
            await markIdentityComplete(knex, ctx, instansiId, vendorId);
            return { result: { ok: true }, message: 'Perubahan identitas disetujui.' };
        case 'vendor_status_set': {
            const vendorRow = await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).first();
            if (!vendorRow) throw errValidate('Penyedia tidak ditemukan.');
            const mode = await resolveComplianceReviewMode(knex, instansiId, vendorId, vendorRow as Record<string, unknown>);
            if (mode !== 'onboarding') {
                throw errValidate('Langkah status penyedia hanya untuk pendaftaran atau usulan awal. Perbaikan data cukup setujui per kelengkapan.');
            }
            const taskId = String(params.task_id ?? '').trim();
            const flags = await loadFlags(knex, instansiId);
            if (!taskId) {
                const decision = String(params.decision ?? '');
                if (decision === 'setuju') {
                    await assertSemuaWajibDisetujui(knex, { instansiId, vendorId });
                    await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
                        vendor_status: 'active',
                        approved_by: ctx.userId,
                        updated_by: ctx.userId,
                        updated_at: knex.fn.now(),
                    });
                    return { result: { ok: true, vendor_status: 'active' }, message: 'Penyedia diaktifkan.' };
                }
                throw errValidate('Tugas alur tidak ditemukan.');
            }
            const done = await completeVendorComplianceStep(knex, ctx as unknown as EprocCtx, {
                instansiId,
                vendorId,
                taskId,
                decision: String(params.decision ?? ''),
                notes: String(params.catatan ?? ''),
                minimum: flags.vendor_activation_min_percent,
                userJabatanId: params.user_jabatan_id ? String(params.user_jabatan_id) : null,
            });
            return { result: { ok: true, ...done }, message: 'Status penyedia diperbarui.' };
        }
        case 'vendor_finalize': {
            const saved = await finalizeCompliance(knex, ctx, instansiId, params);
            return { result: { ok: true, ...saved }, message: 'Penyedia diaktifkan.' };
        }
        default: {
            const unknown: never = key as never;
            throw new Error(`ERR_ACTION_404: ${unknown}`);
        }
    }
}

export default { handle };
