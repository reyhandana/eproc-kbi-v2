import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    consumeRealtimeTicket,
    issueRealtimeTicket,
    resetRealtimeTicketsForTests,
} from './realtimeTicket.js';

test('ticket one-time use', () => {
    resetRealtimeTicketsForTests();
    const ticket = issueRealtimeTicket('u1', 'sid1', 60);
    const first = consumeRealtimeTicket(ticket);
    assert.deepEqual(first, { userId: 'u1', sessionId: 'sid1' });
    const second = consumeRealtimeTicket(ticket);
    assert.equal(second, null);
});

test('invalid ticket returns null', () => {
    resetRealtimeTicketsForTests();
    assert.equal(consumeRealtimeTicket('not-a-real-ticket'), null);
});
