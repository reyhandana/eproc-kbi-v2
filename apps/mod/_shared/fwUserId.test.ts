import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    FW_USER_ID_DEFAULT_LENGTH,
    FW_USER_ID_PATTERN,
    generateUniqueFwUserId,
    randomBase62String,
} from './fwUserId.js';

describe('randomBase62String', () => {
    it('menghasilkan panjang dan charset yang diminta', () => {
        const id = randomBase62String(40);
        assert.equal(id.length, 40);
        assert.match(id, FW_USER_ID_PATTERN);
    });

    it('10k generate lokal tanpa duplikat', () => {
        const seen = new Set<string>();
        for (let i = 0; i < 10_000; i++) {
            const id = randomBase62String(FW_USER_ID_DEFAULT_LENGTH);
            assert.equal(seen.has(id), false);
            seen.add(id);
        }
    });
});

describe('generateUniqueFwUserId', () => {
    it('mengembalikan id base62 40 char bila belum ada di DB', async () => {
        const knex = ((table: string) => {
            assert.equal(table, 'fw_users');

            return {
                where() {
                    return {
                        async first() {
                            return undefined;
                        },
                    };
                },
            };
        }) as unknown as Knex;

        const id = await generateUniqueFwUserId(knex, { length: 40 });
        assert.equal(id.length, 40);
        assert.match(id, FW_USER_ID_PATTERN);
    });
});
