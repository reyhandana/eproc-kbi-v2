import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const modDir = dirname(fileURLToPath(import.meta.url));

/** Pastikan handler kontrak memakai tabel `contract`, bukan `kontrak`. */
function assertUsesContractTable(source: string, file: string): void {
    assert.doesNotMatch(
        source,
        /knex\s*\(\s*['"]kontrak['"]\s*\)/,
        `${file} tidak boleh knex('kontrak')`,
    );
    assert.doesNotMatch(
        source,
        /\.from\s*\(\s*['"]kontrak(?:\s+as\s+\w+)?['"]\s*\)/,
        `${file} tidak boleh .from('kontrak')`,
    );
    assert.match(source, /knex\s*\(\s*['"]contract['"]\s*\)/, `${file} wajib knex('contract')`);
    assert.match(source, /contract_id/, `${file} wajib menyebut contract_id`);
}

describe('rename contract — sumber handler kontrak', () => {
    for (const file of ['kontrak.ts', 'saya.ts'] as const) {
        it(`${file} query tabel contract`, () => {
            const src = readFileSync(join(modDir, file), 'utf8');
            assertUsesContractTable(src, file);
        });
    }
});
