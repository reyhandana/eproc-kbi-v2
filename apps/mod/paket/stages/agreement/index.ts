import type { StageContext, StageModule } from '../types.js';

/**
 * StageModule agreement — tutup tahap hanya bila baris agreement ada untuk kontrak paket.
 * Query Knex; jangan impor kontrak handler.
 */
export function createAgreementStage(): StageModule {
    return {
        code: 'agreement',
        name: 'Agreement',
        category: 'closure',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'developer'],
        producesApproval: false,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('agreement');
            if (!has) {
                return;
            }
            /* Tabel siap; isi Agreement lewat modul kontrak. */
        },

        /** Submit tahap: echo payload. */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'agreement', payload: payload ?? null };
        },

        /**
         * Hard close: wajib ada kontrak paket + baris agreement.
         */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const hasKontrak = await ctx.knex.schema.hasTable('contract');
            const hasAg = await ctx.knex.schema.hasTable('agreement');
            if (!hasKontrak || !hasAg) {
                reasons.push(
                    'Tabel kontrak/Agreement belum tersedia. Hubungi administrator sebelum menutup tahap.',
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
            const ag = await ctx
                .knex('agreement')
                .where({ contract_id: kontrakId, instansi_id: ctx.tenantId })
                .first();

            if (!ag) {
                reasons.push('Agreement belum dilampirkan untuk kontrak paket ini.');
                return { ok: false, reasons };
            }

            return { ok: true, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine paket. */
        },

        /** Ringkasan Agreement. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const hasKontrak = await ctx.knex.schema.hasTable('contract');
            const hasAg = await ctx.knex.schema.hasTable('agreement');
            if (!hasKontrak || !hasAg) {
                return {
                    code: 'agreement',
                    stub: false,
                    available: false,
                    agreement_id: null,
                };
            }

            const kontrak = await ctx
                .knex('contract')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .first();

            if (!kontrak) {
                return {
                    code: 'agreement',
                    stub: false,
                    available: true,
                    name: 'Agreement',
                    contract_id: null,
                    agreement_id: null,
                };
            }

            const kontrakId = String((kontrak as { contract_id: string }).contract_id);
            const ag = await ctx
                .knex('agreement')
                .where({ contract_id: kontrakId, instansi_id: ctx.tenantId })
                .first();

            return {
                code: 'agreement',
                stub: false,
                available: true,
                name: 'Agreement',
                contract_id: kontrakId,
                agreement_id: ag
                    ? String((ag as { agreement_id: string }).agreement_id)
                    : null,
                agreement_url: ag
                    ? String((ag as { agreement_url?: string }).agreement_url ?? '')
                    : null,
            };
        },
    };
}
