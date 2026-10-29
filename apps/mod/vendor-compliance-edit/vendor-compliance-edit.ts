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
            't.is_critical',
            't.is_counted',
            't.default_weight',
            'g.nama as group_nama',
        );
    const jenis = catalog.map((type) => {
        const versions = dokumen.filter((d) => d.requirement_type_id === type.vendor_requirement_type_id);
        return { ...type, current: versions[0] ?? null };
    });
    const items = catalog.map((type) => {
        const hit = dokumen.find(
            (d) => d.requirement_type_id === type.vendor_requirement_type_id && d.review_status === 'approved',
        );
        return {
            kode: String(type.kode),
            weight: Number(type.default_weight ?? 1),
            counted: Boolean(type.is_counted),
            critical: Boolean(type.is_critical),
            applicable: true,
            approvedUsable: Boolean(hit),
        };
    });
    const completion = verifiedCompletion(items);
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
    const pic = (await knex.schema.hasTable('vendor_user'))
        ? await knex('vendor_user').where({ vendor_id: vendorId }).orderBy('vendor_user_utama', 'desc').first()
        : null;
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
        identity: {
            npwp: vendor.vendor_npwp ?? '',
            email: vendor.vendor_email ?? '',
            telp: vendor.vendor_telp ?? '',
            alamat: kantor?.jalan ?? vendor.vendor_alamat ?? '',
            pic: pic?.nama ?? pic?.vendor_user_nama ?? '',
        },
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
        case 'vendor_status_set': {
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
