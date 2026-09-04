import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealtimeBootPayload } from './realtimeConfig.js';

test('buildRealtimeBootPayload mirrors config flags', () => {
    const payload = buildRealtimeBootPayload({
        enabled: true,
        sseEnabled: true,
        wsEnabled: false,
        heartbeatSec: 25,
        maxConnectionsPerUser: 5,
        ticketTtlSec: 60,
        pathPrefix: 'rt',
    });
    assert.deepEqual(payload, {
        enabled: true,
        sse: true,
        ws: false,
        path: 'rt',
    });
});
