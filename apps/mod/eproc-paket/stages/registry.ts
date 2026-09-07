import type { StageModule } from './types.js';

/** Registry internal StageModule — satu Map per proses Node. */
class StageRegistry {
    /** Peta code → modul tahap. */
    private modules = new Map<string, StageModule>();

    /** Daftarkan modul; gagal bila code duplikat. */
    register(mod: StageModule): void {
        if (this.modules.has(mod.code)) {
            throw new Error(`Stage module '${mod.code}' sudah terdaftar`);
        }
        this.modules.set(mod.code, mod);
    }

    /** Ambil modul by code atau lempar. */
    get(code: string): StageModule {
        const mod = this.modules.get(code);
        if (!mod) {
            throw new Error(`Stage module '${code}' tidak ditemukan`);
        }
        return mod;
    }

    /** True bila code terdaftar. */
    has(code: string): boolean {
        return this.modules.has(code);
    }

    /** Daftar semua modul terdaftar. */
    list(): StageModule[] {
        return [...this.modules.values()];
    }
}

/** Singleton registry tahap eproc-paket. */
export const stageRegistry = new StageRegistry();
