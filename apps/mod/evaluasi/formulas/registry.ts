import lowestPrice from './lowestPrice.js';
import type { EvaluationFormulaModule } from './types.js';
import weightedScoring from './weightedScoring.js';

/** Registry formula evaluasi (plug-in, bukan switch per kode). */
class FormulaRegistry {
    /** Peta kode → modul formula. */
    private modules = new Map<string, EvaluationFormulaModule>();

    /** Daftarkan modul formula. */
    register(mod: EvaluationFormulaModule): void {
        this.modules.set(mod.code, mod);
    }

    /** Ambil formula by kode atau lempar. */
    get(code: string): EvaluationFormulaModule {
        const mod = this.modules.get(code);
        if (!mod) {
            throw new Error(`ERR_VALIDATE_422: Formula '${code}' tidak tersedia.`);
        }
        return mod;
    }

    /** True bila kode terdaftar. */
    has(code: string): boolean {
        return this.modules.has(code);
    }
}

/** Singleton registry formula MVP. */
export const formulaRegistry = new FormulaRegistry();

/** Flag bootstrap idempotent. */
let bootstrapped = false;

/** Daftarkan formula MVP (lowest_price + weighted_scoring). */
export function bootstrapFormulas(): void {
    if (bootstrapped) {
        return;
    }
    bootstrapped = true;
    if (!formulaRegistry.has(lowestPrice.code)) {
        formulaRegistry.register(lowestPrice);
    }
    if (!formulaRegistry.has(weightedScoring.code)) {
        formulaRegistry.register(weightedScoring);
    }
}

bootstrapFormulas();
