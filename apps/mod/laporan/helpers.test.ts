/**
 * Tes helper laporan (periode, CSV, katalog).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    csvCell,
    isReportType,
    resolvePeriod,
    rowsToCsv,
} from './helpers.js';

describe('isReportType / resolvePeriod', () => {
    it('mengenali jenis laporan', () => {
        assert.equal(isReportType('request'), true);
        assert.equal(isReportType('xyz'), false);
    });
    it('menormalkan periode terbalik', () => {
        const p = resolvePeriod({ period_from: '2026-03-10', period_to: '2026-03-01' });
        assert.equal(p.from, '2026-03-01');
        assert.equal(p.to, '2026-03-10');
    });
});

describe('rowsToCsv', () => {
    it('menghasilkan header dan escape', () => {
        const csv = rowsToCsv(['a', 'b'], [{ a: '1', b: 'x;y' }]);
        assert.ok(csv.startsWith('a;b'));
        assert.ok(csv.includes('"x;y"'));
    });
    it('csvCell mengutip newline', () => {
        assert.equal(csvCell('a\nb'), '"a\nb"');
    });
});
