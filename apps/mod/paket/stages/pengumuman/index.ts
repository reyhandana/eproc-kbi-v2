import type { StageContext, StageModule } from '../types.js';
import { withOps } from '../opStage.js';
import { PENGUMUMAN_INPUT_SCHEMA } from './schema.js';
import { lampiranDelete, lampiranUpload, pengumumanGet, pengumumanSimpan, pengumumanTarik, pengumumanTerbitkan } from './service.js';

/** Dasar StageModule pengumuman: tutup tahap keras — pengumuman harus sudah diterbitkan. */
function createPengumumanBase(): StageModule {
    return {
        code: 'pengumuman',
        name: 'Pengumuman',
        category: 'approval-doc',
        inputSchema: PENGUMUMAN_INPUT_SCHEMA,
        documentRequirements: ['dokumen_pengadaan', 'lampiran_pengumuman'],
        actorGroups: ['tim-pengadaan', 'developer'],
        producesApproval: false,
        uiComponent: 'PengumumanBody',

        /** Saat tahap dibuka — tidak ada persiapan khusus (pengumuman dibuat dari panel). */
        async onOpen(_ctx: StageContext): Promise<void> {
            /* no-op */
        },

        /** Submit tanpa `op`: echo payload. */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'pengumuman', payload: payload ?? null };
        },

        /** Hard close: pengumuman harus ada, berstatus diterbitkan, dan periode terisi. */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            if (!(await ctx.knex.schema.hasTable('paket_pengumuman'))) {
                return { ok: false, reasons: ['Data pengumuman belum tersedia. Hubungi administrator sebelum menutup tahap.'] };
            }
            const p = (await ctx.knex('paket_pengumuman').where({ paket_tahap_id: ctx.paketTahapId, tenant_id: ctx.tenantId }).first()) as Record<string, unknown> | undefined;
            if (!p) {
                reasons.push('Belum ada pengumuman. Buat dan terbitkan pengumuman terlebih dahulu.');
                return { ok: false, reasons };
            }
            if (String(p.pengumuman_status) !== 'diterbitkan') {
                reasons.push('Pengumuman belum diterbitkan. Terbitkan pengumuman sebelum menutup tahap.');
            }
            if (!p.pengumuman_mulai || !p.pengumuman_batas_akhir) {
                reasons.push('Periode pengumuman belum lengkap.');
            }
            return { ok: reasons.length === 0, reasons };
        },

        /** Setelah validasi lolos — status tahap ditutup oleh Stage Engine. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* no-op */
        },

        /** Ringkasan singkat status pengumuman. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const has = await ctx.knex.schema.hasTable('paket_pengumuman');
            const p = has
                ? ((await ctx.knex('paket_pengumuman').where({ paket_tahap_id: ctx.paketTahapId, tenant_id: ctx.tenantId }).first('pengumuman_nomor', 'pengumuman_status', 'pengumuman_revisi')) as Record<string, unknown> | undefined)
                : undefined;
            return { code: 'pengumuman', stub: false, available: has, nomor: p?.pengumuman_nomor ?? null, status: p?.pengumuman_status ?? null, revisi: p?.pengumuman_revisi ?? 0 };
        },
    };
}

/** StageModule pengumuman dengan op tulis + view baca (stage/submit · stage/summary). */
export function createPengumumanStage(): StageModule {
    return withOps(createPengumumanBase(), {
        ops: {
            simpan: { run: pengumumanSimpan },
            terbitkan: { run: pengumumanTerbitkan },
            tarik: { run: pengumumanTarik },
            lampiran_upload: { run: lampiranUpload },
            lampiran_delete: { run: lampiranDelete },
        },
        views: { get: pengumumanGet },
    });
}
