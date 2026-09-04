import test from 'node:test';
import assert from 'node:assert/strict';
import { isSpaBlockedPublicPath } from './spa.js';

test('isSpaBlockedPublicPath — root .vite dan manifest legacy', () => {
    assert.equal(isSpaBlockedPublicPath('/.vite/manifest.json', ''), true);
    assert.equal(isSpaBlockedPublicPath('/.vite', ''), true);
    assert.equal(isSpaBlockedPublicPath('/manifest.json', ''), true);
    assert.equal(isSpaBlockedPublicPath('/assets/abc123.js', ''), false);
    assert.equal(isSpaBlockedPublicPath('/assets/abc123.js.map', ''), true);
    assert.equal(isSpaBlockedPublicPath('/mod/dev-db-explorer/dev-db-explorer.vue', ''), true);
    assert.equal(isSpaBlockedPublicPath('/login', ''), false);
});

test('isSpaBlockedPublicPath — subdirectory spaBase', () => {
    assert.equal(isSpaBlockedPublicPath('/itgfw-nodejs/.vite/manifest.json', '/itgfw-nodejs'), true);
    assert.equal(isSpaBlockedPublicPath('/itgfw-nodejs/manifest.json', '/itgfw-nodejs'), true);
    assert.equal(isSpaBlockedPublicPath('/itgfw-nodejs/assets/abc.js', '/itgfw-nodejs'), false);
    assert.equal(
        isSpaBlockedPublicPath('/itgfw-nodejs/mod/dashboard/dashboard.vue', '/itgfw-nodejs'),
        true,
    );
});
