import type { StageContext, StageModule } from './types.js';

/** Opsi pembuatan stub StageModule MVP (isi nyata di plan 10–14). */
export type StubStageOptions = {
    /** `tahap_kode` seed. */
    code: string;
    /** Nama tampilan. */
    name: string;
    /** Kategori UI. */
    category: StageModule['category'];
    /** Grup aktor default. */
    actorGroups?: string[];
    /** Memicu approval saat close. */
    producesApproval?: boolean;
};

/**
 * Stub no-op: onOpen/onClose kosong, onSubmit echo payload,
 * validateCanClose selalu ok, getSummary menandai stub.
 */
export function createStubStage(opts: StubStageOptions): StageModule {
    const actorGroups = opts.actorGroups ?? ['tim-pengadaan', 'developer'];
    return {
        code: opts.code,
        name: opts.name,
        category: opts.category,
        inputSchema: {},
        documentRequirements: [],
        actorGroups,
        producesApproval: opts.producesApproval ?? false,
        uiComponent: 'StageStubPanel',

        async onOpen(_ctx: StageContext): Promise<void> {
            /* stub MVP — implementasi di plan tahap terkait */
        },

        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, stub: true, code: opts.code, payload: payload ?? null };
        },

        async validateCanClose(_ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            return { ok: true, reasons: [] };
        },

        async onClose(_ctx: StageContext): Promise<void> {
            /* stub MVP */
        },

        async getSummary(_ctx: StageContext): Promise<unknown> {
            return { code: opts.code, stub: true, name: opts.name };
        },
    };
}
