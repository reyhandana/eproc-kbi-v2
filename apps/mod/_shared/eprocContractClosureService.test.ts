import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const shared = dirname(fileURLToPath(import.meta.url));

/** Pastikan service penutupan memakai tabel `contract`, bukan `kontrak`. */
function assertUsesContractTable(source: string, file: string): void {
    assert.doesNotMatch(source, /knex\s*\(\s*['"]kontrak['"]\s*\)/, `${file} tidak boleh knex('kontrak')`);
    assert.doesNotMatch(
        source,
        /\.from\s*\(\s*['"]kontrak(?:\s+as\s+\w+)?['"]\s*\)/,
        `${file} tidak boleh .from('kontrak')`,
    );
    assert.match(source, /knex\s*\(\s*['"]contract['"]\s*\)/, `${file} wajib knex('contract')`);
    assert.match(source, /contract_id/, `${file} wajib menyebut contract_id`);
}

describe('contract-closure — query tabel contract', () => {
    for (const file of ['eprocContractClosureService.ts', 'eprocContractClosureSaya.ts'] as const) {
        it(`${file} query tabel contract`, () => {
            assertUsesContractTable(readFileSync(join(shared, file), 'utf8'), file);
        });
    }

    it('handler tidak memuat aksi BAST', () => {
        const src = readFileSync(join(shared, 'eprocContractClosureService.ts'), 'utf8');
        assert.doesNotMatch(src, /case 'bast_submit'|case 'bast_approve'|case 'bast_reject'/);
    });
});
