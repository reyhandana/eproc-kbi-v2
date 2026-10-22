import { createPaketScopedModule } from '../_shared/eprocPaketScopedModule.js';
import { PAKET_METODE_KODE } from '../_shared/eprocPaketScope.js';

/** Modul daftar paket — filter metode Penunjukan Langsung. */
const mod = createPaketScopedModule({ metodeKode: PAKET_METODE_KODE.penunjukan });

export default mod;
export const handle = mod.handle;
