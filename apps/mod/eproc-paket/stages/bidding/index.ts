import type { StageContext, StageModule } from '../types.js';

/**
 * StageModule e_bidding — query Knex ke bidding_ronde.
 * Jangan impor apps/mod/eproc-bidding/* (isolasi Stage di folder paket).
 */
export function createBiddingStage(): StageModule {
    return {
        code: 'e_bidding',
        name: 'E-Bidding',
        category: 'submission',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'developer', 'vendor'],
        producesApproval: false,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('bidding_ronde');
            if (!has) {
                return;
            }
            /* Tabel siap; konfigurasi ronde lewat modul eproc-bidding. */
        },

        /** Submit tahap: echo payload (ronde dikelola di eproc-bidding). */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'e_bidding', payload: payload ?? null };
        },

        /**
         * Tutup tahap hanya jika semua ronde closed.
         * Gagal bila tidak ada ronde atau masih ada draft/ongoing.
         */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const has = await ctx.knex.schema.hasTable('bidding_ronde');
            if (!has) {
                reasons.push('Tabel ronde bidding belum tersedia. Hubungi administrator.');
                return { ok: false, reasons };
            }

            const rows = await ctx.knex('bidding_ronde')
                .where({
                    paket_tahap_id: ctx.paketTahapId,
                    tenant_id: ctx.tenantId,
                })
                .select('bidding_ronde_id', 'bidding_ronde_label', 'bidding_ronde_status', 'bidding_ronde_urutan')
                .orderBy('bidding_ronde_urutan', 'asc');

            if (!rows.length) {
                reasons.push('Belum ada ronde bidding. Konfigurasi minimal satu ronde sebelum menutup tahap.');
                return { ok: false, reasons };
            }

            for (const row of rows as {
                bidding_ronde_label?: string;
                bidding_ronde_status?: string;
                bidding_ronde_urutan?: number;
            }[]) {
                const status = String(row.bidding_ronde_status ?? '');
                if (status !== 'closed') {
                    const label = String(row.bidding_ronde_label ?? `Urutan ${row.bidding_ronde_urutan ?? '?'}`);
                    reasons.push(`Ronde "${label}" masih berstatus ${status || 'tidak diketahui'} (harus ditutup).`);
                }
            }

            return { ok: reasons.length === 0, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine eproc-paket. */
        },

        /** Ringkasan jumlah ronde per status. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const has = await ctx.knex.schema.hasTable('bidding_ronde');
            if (!has) {
                return {
                    code: 'e_bidding',
                    stub: false,
                    available: false,
                    counts: { draft: 0, ongoing: 0, closed: 0, total: 0 },
                };
            }

            const rows = await ctx.knex('bidding_ronde')
                .where({
                    paket_tahap_id: ctx.paketTahapId,
                    tenant_id: ctx.tenantId,
                })
                .select('bidding_ronde_status')
                .count('* as c')
                .groupBy('bidding_ronde_status');

            const counts = { draft: 0, ongoing: 0, closed: 0, total: 0 };
            for (const r of rows as { bidding_ronde_status?: string; c?: unknown }[]) {
                const st = String(r.bidding_ronde_status ?? '');
                const n = Number(r.c ?? 0);
                if (st === 'draft' || st === 'ongoing' || st === 'closed') {
                    counts[st] = n;
                }
                counts.total += n;
            }

            return {
                code: 'e_bidding',
                stub: false,
                available: true,
                name: 'E-Bidding',
                counts,
            };
        },
    };
}
