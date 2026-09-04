import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRealtimeHub } from './realtimeHub.js';

test('publish delivers to user channel subscriber', () => {
    const hub = createRealtimeHub();
    const received: unknown[] = [];
    hub.subscribe('c1', {
        userId: 'u1',
        sessionId: 's1',
        channels: ['inbox'],
        send: (payload) => {
            received.push(payload);
        },
        close: () => {},
    });
    hub.publish({ userId: 'u1', channel: 'inbox' }, 'message.new', { id: 1 });
    assert.equal(received.length, 1);
});

test('publish skips other users', () => {
    const hub = createRealtimeHub();
    const received: unknown[] = [];
    hub.subscribe('c1', {
        userId: 'u1',
        sessionId: 's1',
        channels: ['inbox'],
        send: (payload) => {
            received.push(payload);
        },
        close: () => {},
    });
    hub.publish({ userId: 'u2', channel: 'inbox' }, 'message.new', { id: 1 });
    assert.equal(received.length, 0);
});

test('connectionCount tracks active subscriptions', () => {
    const hub = createRealtimeHub();
    assert.equal(hub.connectionCount('u1'), 0);
    const unsub = hub.subscribe('c1', {
        userId: 'u1',
        sessionId: 's1',
        channels: ['*'],
        send: () => {},
        close: () => {},
    });
    assert.equal(hub.connectionCount('u1'), 1);
    unsub();
    assert.equal(hub.connectionCount('u1'), 0);
});

test('disconnect by sessionId menutup hanya koneksi sesi tsb, sesi lain user sama tetap hidup', () => {
    const hub = createRealtimeHub();
    let closedA = false;
    let closedB = false;
    hub.subscribe('c1', {
        userId: 'u1',
        sessionId: 'sess-a',
        channels: ['*'],
        send: () => {},
        close: () => {
            closedA = true;
        },
    });
    hub.subscribe('c2', {
        userId: 'u1',
        sessionId: 'sess-b',
        channels: ['*'],
        send: () => {},
        close: () => {
            closedB = true;
        },
    });

    const closedCount = hub.disconnect({ sessionId: 'sess-a' });

    assert.equal(closedCount, 1);
    assert.equal(closedA, true);
    assert.equal(closedB, false);
    assert.equal(hub.connectionCount('u1'), 1);
});

test('disconnect by userId menutup semua koneksi user tsb', () => {
    const hub = createRealtimeHub();
    hub.subscribe('c1', {
        userId: 'u1',
        sessionId: 'sess-a',
        channels: ['*'],
        send: () => {},
        close: () => {},
    });
    hub.subscribe('c2', {
        userId: 'u1',
        sessionId: 'sess-b',
        channels: ['*'],
        send: () => {},
        close: () => {},
    });
    hub.subscribe('c3', {
        userId: 'u2',
        sessionId: 'sess-c',
        channels: ['*'],
        send: () => {},
        close: () => {},
    });

    const closedCount = hub.disconnect({ userId: 'u1' });

    assert.equal(closedCount, 2);
    assert.equal(hub.connectionCount('u1'), 0);
    assert.equal(hub.connectionCount('u2'), 1);
    assert.equal(hub.totalConnections(), 1);
});

test('totalConnections menghitung seluruh koneksi aktif', () => {
    const hub = createRealtimeHub();
    assert.equal(hub.totalConnections(), 0);

    const unsub1 = hub.subscribe('c1', {
        userId: 'u1',
        sessionId: 's1',
        channels: ['*'],
        send: () => {},
        close: () => {},
    });
    const unsub2 = hub.subscribe('c2', {
        userId: 'u2',
        sessionId: 's2',
        channels: ['*'],
        send: () => {},
        close: () => {},
    });

    assert.equal(hub.totalConnections(), 2);
    unsub1();
    assert.equal(hub.totalConnections(), 1);
    unsub2();
    assert.equal(hub.totalConnections(), 0);
});

test('publish terarah userId tidak mengirim ke subscriber user lain meski banyak koneksi', () => {
    const hub = createRealtimeHub();
    const receivedU1: unknown[] = [];
    const receivedU2: unknown[] = [];

    for (let i = 0; i < 50; i += 1) {
        hub.subscribe(`noise-${i}`, {
            userId: `noise-${i}`,
            sessionId: `s-${i}`,
            channels: ['chat'],
            send: () => {},
            close: () => {},
        });
    }
    hub.subscribe('target-u1', {
        userId: 'u1',
        sessionId: 's1',
        channels: ['chat'],
        send: (payload) => {
            receivedU1.push(payload);
        },
        close: () => {},
    });
    hub.subscribe('target-u2', {
        userId: 'u2',
        sessionId: 's2',
        channels: ['chat'],
        send: (payload) => {
            receivedU2.push(payload);
        },
        close: () => {},
    });

    hub.publish({ userId: 'u1', channel: 'chat' }, 'chat.message.new', { id: 99 });

    assert.equal(receivedU1.length, 1);
    assert.equal(receivedU2.length, 0);
    assert.equal(hub.totalConnections(), 52);
});
