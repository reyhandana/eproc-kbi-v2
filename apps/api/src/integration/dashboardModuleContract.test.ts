import assert from 'node:assert/strict';
import test from 'node:test';
import { getProcurementHomeSummaryDummy } from '../../../mod/dashboard/dashboardDummy.js';
import { resolveDashboardDataSource } from '../../../mod/dashboard/dashboardSource.js';

test('dashboard defaults to live data', () => {
    assert.equal(resolveDashboardDataSource({}), 'live');
});

test('dashboard dummy payload covers every homepage widget', () => {
    const summary = getProcurementHomeSummaryDummy({});

    assert.equal(summary.data_source, 'dummy');
    assert.ok(summary.profile.display_name);
    assert.equal(typeof summary.stats.paket_pic, 'number');
    assert.equal(summary.beban_kerja.sections.length, 4);
});
