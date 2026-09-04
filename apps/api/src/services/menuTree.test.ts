import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { menuRowsToTreePayload, sortTree } from './menuTree.js';

/** Node uji dengan children wajib. */
function leaf(partial: { name: string; sort_order?: number; code?: string | null }) {
    return {
        code: partial.code ?? null,
        name: partial.name,
        sort_order: partial.sort_order,
        children: [] as never[],
    };
}

describe('sortTree leaf', () => {
    it('mengurutkan leaf menurut sort_order lalu nama, bukan nomor token path', () => {
        const nodes = [
            leaf({ name: 'Zulu', sort_order: 30, code: '010' }),
            leaf({ name: 'Alpha', sort_order: 10, code: '090' }),
            leaf({ name: 'Beta', sort_order: 20, code: '001' }),
        ];
        sortTree(nodes);
        assert.deepEqual(
            nodes.map((n) => n.name),
            ['Alpha', 'Beta', 'Zulu'],
        );
    });

    it('sort_order sama → urut nama/label', () => {
        const nodes = [
            leaf({ name: 'Charlie', sort_order: 10 }),
            leaf({ name: 'Alpha', sort_order: 10 }),
            leaf({ name: 'Bravo', sort_order: 10 }),
        ];
        sortTree(nodes);
        assert.deepEqual(
            nodes.map((n) => n.name),
            ['Alpha', 'Bravo', 'Charlie'],
        );
    });

    it('folder tetap di atas leaf; folder urut nomor path', () => {
        const nodes = [
            leaf({ name: 'Modul', sort_order: 1 }),
            { code: '020', name: 'Tools', children: [leaf({ name: 'X', sort_order: 1 })] },
            { code: '010', name: 'Dev', children: [leaf({ name: 'Y', sort_order: 1 })] },
        ];
        sortTree(nodes);
        assert.equal(nodes[0]?.name, 'Dev');
        assert.equal(nodes[1]?.name, 'Tools');
        assert.equal(nodes[2]?.name, 'Modul');
    });
});

describe('menuRowsToTreePayload leaf', () => {
    it('leaf dalam folder mengikuti sort_order, bukan angka di name', () => {
        const tree = menuRowsToTreePayload([
            {
                menu: '010;Grup/',
                name: '010;Zulu',
                module_id: 'zulu',
                module: 'Zulu',
                description: null,
                icon: null,
                active: 1,
                onmenu: 1,
                onview: 'tabpanel',
                sort_order: 30,
                meta: null,
            },
            {
                menu: '010;Grup/',
                name: '090;Alpha',
                module_id: 'alpha',
                module: 'Alpha',
                description: null,
                icon: null,
                active: 1,
                onmenu: 1,
                onview: 'tabpanel',
                sort_order: 10,
                meta: null,
            },
        ]);
        const folder = tree[0];
        assert.equal(folder?.name, 'Grup');
        assert.deepEqual(
            (folder?.children ?? []).map((n) => n.name),
            ['Alpha', 'Zulu'],
        );
    });
});
