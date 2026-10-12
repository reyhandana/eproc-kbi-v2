import type { VendorStageModule } from './types.js';

/** Registry tahap sisi penyedia: kode tahap → modul. */
class VendorStageRegistry {
    private readonly modules = new Map<string, VendorStageModule>();

    /** Daftarkan modul tahap (kode ganda ditolak). */
    register(m: VendorStageModule): void {
        if (this.modules.has(m.code)) {
            throw new Error(`Vendor stage ${m.code} sudah terdaftar`);
        }
        this.modules.set(m.code, m);
    }

    /** Modul tahap menurut kode (undefined bila tidak ada). */
    find(code: string): VendorStageModule | undefined {
        return this.modules.get(code);
    }

    /** Semua modul terdaftar. */
    list(): VendorStageModule[] {
        return [...this.modules.values()];
    }
}

/** Singleton registry. */
export const vendorStageRegistry = new VendorStageRegistry();
