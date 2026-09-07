import type { StageContext, StageModule } from '../types.js';

/**
 * StageModule bast — tutup tahap hanya bila BAST kontrak berstatus approved.
 * Query Knex; jangan impor eproc-kontrak handler.
 */
export function createBastStage(): StageModule {
    return {
        code: 'bast',
        name: 'BAST',
        category: 'closure',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'pemeriksa-bast', 'developer'],
        producesApproval: true,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('bast');
            if (!has) {
                return;
            }
            /* Tabel siap; ajukan/approve BAST lewat modul eproc-kontrak. */
        },

        /** Submit tahap: echo payload. */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'bast', payload: payload ?? null };
        },

        /**
         * Hard close: wajib BAST berstatus approved untuk kontrak paket.
         */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const hasKontrak = await ctx.knex.schema.hasTable('kontrak');
            const hasBast = await ctx.knex.schema.hasTable('bast');
            if (!hasKontrak || !hasBast) {
                reasons.push(
                    'Tabel kontrak/BAST belum tersedia. Hubungi administrator sebelum menutup tahap.',
                );
                return { ok: false, reasons };
            }

            const kontrak = await ctx
                .knex('kontrak')
                .where({ paket_id: ctx.paketId, tenant_id: ctx.tenantId })
                .first();

            if (!kontrak) {
                reasons.push('Belum ada kontrak untuk paket ini.');
                return { ok: false, reasons };
            }

            const kontrakId = String((kontrak as { kontrak_id: string }).kontrak_id);
            const bast = await ctx
                .knex('bast')
                .where({ kontrak_id: kontrakId, tenant_id: ctx.tenantId })
                .orderBy('created_at', 'desc')
                .first();

            if (!bast) {
                reasons.push('BAST belum diajukan untuk kontrak paket ini.');
                return { ok: false, reasons };
            }

            const status = String((bast as { bast_status?: string }).bast_status ?? '').trim();
            if (status !== 'approved') {
                reasons.push(
                    `BAST belum disetujui (saat ini: ${status || 'kosong'}).`,
                );
                return { ok: false, reasons };
            }

            return { ok: true, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine eproc-paket. */
        },

        /** Ringkasan status BAST terbaru. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const hasKontrak = await ctx.knex.schema.hasTable('kontrak');
            const hasBast = await ctx.knex.schema.hasTable('bast');
            if (!hasKontrak || !hasBast) {
                return {
                    code: 'bast',
                    stub: false,
                    available: false,
                    bast_status: null,
                };
            }

            const kontrak = await ctx
                .knex('kontrak')
                .where({ paket_id: ctx.paketId, tenant_id: ctx.tenantId })
                .first();

            if (!kontrak) {
                return {
                    code: 'bast',
                    stub: false,
                    available: true,
                    name: 'BAST',
                    kontrak_id: null,
                    bast_status: null,
                };
            }

            const kontrakId = String((kontrak as { kontrak_id: string }).kontrak_id);
            const bast = await ctx
                .knex('bast')
                .where({ kontrak_id: kontrakId, tenant_id: ctx.tenantId })
                .orderBy('created_at', 'desc')
                .first();

            return {
                code: 'bast',
                stub: false,
                available: true,
                name: 'BAST',
                kontrak_id: kontrakId,
                bast_id: bast ? String((bast as { bast_id: string }).bast_id) : null,
                bast_status: bast
                    ? String((bast as { bast_status?: string }).bast_status ?? '')
                    : null,
            };
        },
    };
}
