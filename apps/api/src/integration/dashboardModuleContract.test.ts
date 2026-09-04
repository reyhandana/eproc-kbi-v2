import assert from 'node:assert/strict';
import test from 'node:test';
import { getDashboardSummaryDummy } from '../../../mod/dashboard/dashboardDummy.js';
import { normalizeHeatmapPoints } from '../../../mod/dashboard/dashboardModel.js';
import { resolveDashboardDataSource } from '../../../mod/dashboard/dashboardSource.js';

test('dashboard defaults to live data', () => {
    assert.equal(resolveDashboardDataSource({}), 'live');
});

test('dashboard dummy payload covers every homepage widget', () => {
    const summary = getDashboardSummaryDummy({
        now: '2026-08-28T06:58:00.000Z',
        user: {
            user_id: 'user-1',
            username: 'admin',
            nama: 'Administrator',
            avatar: '/storage/avatars/user-1/avatar.jpg',
            last_login: '2026-08-27T01:00:00.000Z',
        },
    });

    assert.equal(summary.profile.display_name, 'Administrator');
    assert.equal(summary.period.month, '2026-08');
    assert.equal(summary.kpi.total_customers > 0, true);
    assert.equal(summary.trend.labels.length, summary.trend.customers.length);
    assert.equal(summary.trend.labels.length, summary.trend.orders.length);
    assert.equal(summary.recent_orders.length, 5);
    assert.equal(summary.news.length, 3);
    assert.equal(String(summary.news[0].isi ?? '').includes('layanan'), true);
    assert.equal(summary.announcements.length > 0, true);
    assert.equal(summary.heatmap.points.length > 0, true);
    assert.equal(summary.data_source, 'dummy');
    assert.equal(summary.is_dummy, true);
});

test('heatmap point normalizer drops invalid or outside-Indonesia coordinates', () => {
    const points = normalizeHeatmapPoints([
        { lat: -6.2, lon: 106.8, city: 'Jakarta', customer_count: 4 },
        { lat: 'invalid', lon: 110.4, city: 'Semarang', customer_count: 2 },
        { lat: 40.7, lon: -74, city: 'New York', customer_count: 8 },
    ]);

    assert.deepEqual(points, [
        {
            lat: -6.2,
            lon: 106.8,
            city: 'Jakarta',
            customer_count: 4,
            intensity: 1,
        },
    ]);
});
