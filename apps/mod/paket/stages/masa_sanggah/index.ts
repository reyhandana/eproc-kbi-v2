import type { StageContext, StageModule } from '../types.js';
import { withOps } from '../opStage.js';
import { sanggahCatat, sanggahDetail, sanggahDokumenDelete, sanggahDokumenUpload, sanggahGet, sanggahPutuskan } from './service.js';

/**
 * StageModule masa_sanggah — soft close dengan catatan sanggah aktif.
 * Query Knex ke tabel sanggah; jangan impor evaluasi handler.
 */
function createSanggahStageBase(): StageModule {
    return {
        code: 'masa_sanggah',
        name: 'Masa Sanggah',
        category: 'approval-doc',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'developer', 'vendor'],
        producesApproval: false,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('sanggah');
            if (!has) {
                return;
            }
            /* Tabel siap; CRUD sanggah lewat modul evaluasi. */
        },

        /** Submit tahap: echo payload. */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'masa_sanggah', payload: payload ?? null };
        },

        /**
         * Soft close: izinkan tutup; beri catatan jika masih ada sanggah diajukan/diproses.
         */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const has = await ctx.knex.schema.hasTable('sanggah');
            if (!has) {
                return { ok: true, reasons };
            }

            const row = await ctx
                .knex('sanggah')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .whereIn('sanggah_status', ['diajukan', 'diproses'])
                .count('* as c')
                .first();
            const openCount = Number((row as { c?: unknown })?.c ?? 0);
            if (openCount > 0) {
                reasons.push(
                    `Masih ada ${openCount} sanggah berstatus diajukan/diproses (informasi saja — tahap tetap boleh ditutup).`,
                );
            }

            return { ok: true, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine paket. */
        },

        /** Ringkasan jumlah sanggah per status. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const has = await ctx.knex.schema.hasTable('sanggah');
            if (!has) {
                return {
                    code: 'masa_sanggah',
                    stub: false,
                    available: false,
                    counts: { total: 0, open: 0 },
                };
            }

            const totalRow = await ctx
                .knex('sanggah')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .count('* as c')
                .first();
            const openRow = await ctx
                .knex('sanggah')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .whereIn('sanggah_status', ['diajukan', 'diproses'])
                .count('* as c')
                .first();

            return {
                code: 'masa_sanggah',
                stub: false,
                available: true,
                name: 'Masa Sanggah',
                softClose: true,
                counts: {
                    total: Number((totalRow as { c?: unknown })?.c ?? 0),
                    open: Number((openRow as { c?: unknown })?.c ?? 0),
                },
            };
        },
    };
}

/** StageModule masa_sanggah dengan op tulis + view baca (stage/submit · stage/summary). */
export function createSanggahStage(): StageModule {
    return withOps(createSanggahStageBase(), {
    ops: {
        catat: { run: sanggahCatat },
        dokumen_upload: { run: sanggahDokumenUpload },
        dokumen_delete: { run: sanggahDokumenDelete },
        putuskan: { run: sanggahPutuskan },
    },
    views: {
        get: sanggahGet,
        detail: sanggahDetail,
    },
});
}
