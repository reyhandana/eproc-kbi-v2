import type { Knex } from 'knex';
import { resolveMasterDataInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import {
    assertFirstActivationAllowed,
    completeVendorComplianceStep,
    decideVendorDokumenReview,
} from '../_shared/eprocVendorRequirementService.js';
import { verifiedCompletion } from '../_shared/eprocVendorRequirementRules.js';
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
    return String(value).trim();
}

/** Teks tampilan: kosong → em dash. */
function displayText(value: unknown): string {
    const t = String(value ?? '').trim();
    return t === '' ? '—' : t;
}

/** Ambil nilai lama dari audit `update` terbaru yang mengubah kolom vendor tertentu. */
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
        return displayText(before[vendorKey]) === '—' ? null : String(before[vendorKey] ?? '').trim();
    }
    return null;
}

/** Muat audit pembaruan vendor (terbaru dulu) untuk diff identitas. */
async function loadVendorUpdateAudits(knex: Knex, instansiId: string, vendorId: string): Promise<VendorUpdateAuditRow[]> {
    if (!(await knex.schema.hasTable('audit_log'))) return [];
    const rows = await knex('audit_log')
        .where({
            instansi_id: instansiId,
            audit_log_tipe_entitas: 'vendor',
            audit_log_id_entitas: vendorId,
            audit_log_aksi: 'update',
        })
        .orderBy('audit_log_waktu', 'desc')
        .limit(40)
        .select('audit_log_sebelum', 'audit_log_sesudah');
    return rows as VendorUpdateAuditRow[];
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
        { label: 'NPWP', vendorKey: 'vendor_npwp', current: vendor.vendor_npwp },
        { label: 'Email', vendorKey: 'vendor_email', current: vendor.vendor_email },
        { label: 'Telepon', vendorKey: 'vendor_telp', current: vendor.vendor_telp },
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
    const mode = await resolveComplianceReviewMode(knex, instansiId, vendorId, vendor as Record<string, unknown>);
    if (mode !== 'onboarding') {
        throw errValidate('Tandai lengkap identitas hanya untuk pendaftaran atau usulan awal.');
    }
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
    const dokumen = await knex('vendor_dokumen as d')
        .leftJoin('vendor_requirement_type as t', 't.vendor_requirement_type_id', 'd.requirement_type_id')
        .where('d.vendor_id', vendorId)
        .orderBy('t.nama')
        .orderBy('d.versi', 'desc')
        .select('d.*', 't.nama as type_nama', 't.kode as type_kode', 't.is_critical');
    const ids = dokumen.map((d) => d.vendor_dokumen_id).filter(Boolean);
    const reviews =
        ids.length > 0 && (await knex.schema.hasTable('vendor_dokumen_review'))
            ? await knex('vendor_dokumen_review').where({ instansi_id: instansiId }).whereIn('vendor_dokumen_id', ids).orderBy('decided_at', 'desc')
            : [];
    const flags = await loadFlags(knex, instansiId);
    const catalog = await knex('vendor_requirement_type as t')
        .leftJoin('vendor_requirement_group as g', 'g.vendor_requirement_group_id', 't.vendor_requirement_group_id')
        .where({ 't.instansi_id': instansiId, 't.is_active': true })
        .orderBy('g.sort_order')
        .orderBy('t.nama')
        .select(
            't.vendor_requirement_type_id',
            't.kode',
            't.nama',
            't.input_type',
            't.is_critical',
            't.is_counted',
            't.default_weight',
            'g.nama as group_nama',
        );
    const jenis = catalog
        .filter((type) => String(type.input_type ?? 'form_file') !== 'form')
        .map((type) => {
            const versions = dokumen.filter((d) => d.requirement_type_id === type.vendor_requirement_type_id);
            return { ...type, current: versions[0] ?? null };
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
    let identityPayload: { fields: ComplianceIdentityField[]; complete: boolean } | null = null;
    if (reviewMode === 'onboarding') {
        const identityAudits = await loadVendorUpdateAudits(knex, instansiId, vendorId);
        const alamatDisplay = String(kantor?.jalan ?? vendor.vendor_alamat ?? '').trim();
        const picDisplay = String(pic?.pic_nama ?? '').trim();
        const identityFields = buildComplianceIdentityFields(
            identityAudits,
            vendor as Record<string, unknown>,
            alamatDisplay,
            picDisplay,
        );
        identityPayload = {
            fields: identityFields,
            complete: await identityMarkedComplete(knex, instansiId, vendorId, identityFingerprint(identityFields)),
        };
    }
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
        percent: completion.percent,
        percent_filled: filled.percent,
        critical_missing: completion.criticalMissing,
        activation_min: flags.vendor_activation_min_percent,
        review_mode: reviewMode,
        identity: identityPayload,
        task_id: task?.task_id ?? null,
        task_owner: task?.assigned_user_id === undefined ? null : String(task.assigned_user_id),
    };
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
        case 'dokumen_decide':
            await decideVendorDokumenReview(knex, ctx as unknown as EprocCtx, {
                instansiId,
                vendorDokumenId: String(params.vendor_dokumen_id ?? ''),
                decision: String(params.decision ?? ''),
                notes: String(params.catatan ?? params.notes ?? ''),
            });
            return { result: { ok: true }, message: 'Keputusan dokumen disimpan.' };
        case 'identity_mark':
            if (!vendorId) throw errValidate('Penyedia wajib dipilih.');
            await markIdentityComplete(knex, ctx, instansiId, vendorId);
            return { result: { ok: true }, message: 'Identitas ditandai lengkap.' };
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
                    await assertFirstActivationAllowed(knex, {
                        instansiId,
                        vendorId,
                        minimum: flags.vendor_activation_min_percent,
                    });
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
        default: {
            const unknown: never = key as never;
            throw new Error(`ERR_ACTION_404: ${unknown}`);
        }
    }
}

export default { handle };
