import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FastifyRequest } from 'fastify';
import { getBearerToken, getHeaderFirst, getSessionIdHeader } from './requestHeaders.js';

describe('requestHeaders', () => {
    it('getHeaderFirst: string', () => {
        const req = { headers: { 'x-custom': 'a' } } as FastifyRequest;
        assert.equal(getHeaderFirst(req, 'x-custom'), 'a');
    });

    it('getHeaderFirst: array → elemen pertama', () => {
        const req = { headers: { 'x-custom': ['b', 'c'] } } as unknown as FastifyRequest;
        assert.equal(getHeaderFirst(req, 'x-custom'), 'b');
    });

    it('getBearerToken: token Bearer (JWT atau legacy)', () => {
        const req = { headers: { authorization: 'Bearer id|secret' } } as FastifyRequest;
        assert.equal(getBearerToken(req), 'id|secret');
    });

    it('getBearerToken: tanpa Bearer → undefined', () => {
        const req = { headers: { authorization: 'Basic x' } } as FastifyRequest;
        assert.equal(getBearerToken(req), undefined);
    });

    it('getSessionIdHeader: trim', () => {
        const req = { headers: { 'x-session-id': '  abc  ' } } as FastifyRequest;
        assert.equal(getSessionIdHeader(req), 'abc');
    });
});
