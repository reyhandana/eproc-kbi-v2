import type { StageContext, StageModule } from '../types.js';
import { withOps } from '../opStage.js';
import { penilaianBuka, penilaianFinal, penilaianGet, penilaianSimpan } from './service.js';

/**
 * StageModule evaluasi_teknis — soft close (tidak blokir keras tanpa hasil).
 * Query Knex ke evaluasi_hasil / evaluasi_skor; jangan impor evaluasi handler.
 */
function createEvaluasiStageBase(): StageModule {
    return {
        code: 'evaluasi_teknis',
        name: 'Evaluasi Teknis',
        category: 'scoring',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'developer'],
        producesApproval: false,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('evaluasi_hasil');
            if (!has) {
                return;
            }
            /* Tabel siap; skor/hitung lewat modul evaluasi. */
        },

        /** Submit tahap: echo payload. */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'evaluasi_teknis', payload: payload ?? null };
        },

        /**
         * Soft close: selalu izinkan tutup.
         * Catatan: hasil/skor ideal ada, tetapi tidak memblokir keras (SPEC Task 2).
         */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const hasHasil = await ctx.knex.schema.hasTable('evaluasi_hasil');
            if (!hasHasil) {
                return { ok: true, reasons };
            }

            const hasilRow = await ctx.knex('evaluasi_hasil')
                .where({ paket_id: ctx.paketId, tenant_id: ctx.tenantId })
                .count('* as c')
                .first();
            const hasilCount = Number((hasilRow as { c?: unknown })?.c ?? 0);

            if (hasilCount === 0) {
                let skorCount = 0;
                if (await ctx.knex.schema.hasTable('evaluasi_skor')) {
                    const skorRow = await ctx.knex('evaluasi_skor')
                        .where({ paket_id: ctx.paketId, tenant_id: ctx.tenantId })
                        .count('* as c')
                        .first();
                    skorCount = Number((skorRow as { c?: unknown })?.c ?? 0);
                }
                if (skorCount === 0) {
                    reasons.push(
                        'Belum ada skor/hasil evaluasi (informasi saja — tahap tetap boleh ditutup).',
                    );
                } else {
                    reasons.push(
                        'Ada skor tetapi hasil belum dihitung (informasi saja — tahap tetap boleh ditutup).',
                    );
                }
            }

            return { ok: true, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine paket. */
        },

        /** Ringkasan jumlah skor + hasil. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const hasHasil = await ctx.knex.schema.hasTable('evaluasi_hasil');
            const hasSkor = await ctx.knex.schema.hasTable('evaluasi_skor');
            if (!hasHasil && !hasSkor) {
                return {
                    code: 'evaluasi_teknis',
                    stub: false,
                    available: false,
                    counts: { skor: 0, hasil: 0 },
                };
            }

            let skor = 0;
            let hasil = 0;
            if (hasSkor) {
                const row = await ctx.knex('evaluasi_skor')
                    .where({ paket_id: ctx.paketId, tenant_id: ctx.tenantId })
                    .count('* as c')
                    .first();
                skor = Number((row as { c?: unknown })?.c ?? 0);
            }
            if (hasHasil) {
                const row = await ctx.knex('evaluasi_hasil')
                    .where({ paket_id: ctx.paketId, tenant_id: ctx.tenantId })
                    .count('* as c')
                    .first();
                hasil = Number((row as { c?: unknown })?.c ?? 0);
            }

            return {
                code: 'evaluasi_teknis',
                stub: false,
                available: true,
                name: 'Evaluasi Teknis',
                softClose: true,
                counts: { skor, hasil },
            };
        },
    };
}

/** StageModule evaluasi_teknis dengan op tulis + view baca (stage/submit · stage/summary). */
export function createEvaluasiStage(): StageModule {
    return withOps(createEvaluasiStageBase(), {
    ops: {
        simpan: { run: penilaianSimpan },
        final: { run: penilaianFinal },
        buka: { run: penilaianBuka },
    },
    views: {
        get: penilaianGet,
    },
});
}
