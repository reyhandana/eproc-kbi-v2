import type { StageContext, StageModule } from '../types.js';

/**
 * StageModule bast — tutup tahap hanya bila BAST kontrak berstatus approved.
 * Query Knex; jangan impor kontrak handler.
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
            /* Tabel siap; ajukan/approve BAST lewat modul kontrak. */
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
            const hasKontrak = await ctx.knex.schema.hasTable('contract');
            const hasBast = await ctx.knex.schema.hasTable('bast');
            if (!hasKontrak || !hasBast) {
                reasons.push(
                    'Tabel kontrak/BAST belum tersedia. Hubungi administrator sebelum menutup tahap.',
                );
                return { ok: false, reasons };
            }

            const kontrak = await ctx
                .knex('contract')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .first();

            if (!kontrak) {
                reasons.push('Belum ada kontrak untuk paket ini.');
                return { ok: false, reasons };
            }

            const kontrakId = String((kontrak as { contract_id: string }).contract_id);
            const bast = await ctx
                .knex('bast')
                .where({ contract_id: kontrakId, instansi_id: ctx.tenantId })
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
            /* Status tahap ditutup oleh Stage Engine paket. */
        },

        /** Ringkasan status BAST terbaru. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const hasKontrak = await ctx.knex.schema.hasTable('contract');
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
                .knex('contract')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .first();

            if (!kontrak) {
                return {
                    code: 'bast',
                    stub: false,
                    available: true,
                    name: 'BAST',
                    contract_id: null,
                    bast_status: null,
                };
            }

            const kontrakId = String((kontrak as { contract_id: string }).contract_id);
            const bast = await ctx
                .knex('bast')
                .where({ contract_id: kontrakId, instansi_id: ctx.tenantId })
                .orderBy('created_at', 'desc')
                .first();

            return {
                code: 'bast',
                stub: false,
                available: true,
                name: 'BAST',
                contract_id: kontrakId,
                bast_id: bast ? String((bast as { bast_id: string }).bast_id) : null,
                bast_status: bast
                    ? String((bast as { bast_status?: string }).bast_status ?? '')
                    : null,
            };
        },
    };
}
