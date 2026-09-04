import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpaIndexHtml, collectEntryStylesheets, SPA_MANIFEST_ENTRY, type ManifestJson } from './spaIndexHtml.js';

test('buildSpaIndexHtml memuat entry JS + CSS dari manifest (Vite index.html)', () => {
    const manifest: ManifestJson = {
        [SPA_MANIFEST_ENTRY]: {
            file: 'assets/index-Op4OnQoT.js',
            name: 'index',
            src: 'index.html',
            isEntry: true,
            css: ['assets/index-Bia7xTb1.css', 'assets/vendor-prime-extras-Bia7xTb1.css'],
        },
    };

    const html = buildSpaIndexHtml(manifest, 'FW-Integra');

    assert.ok(html.includes('href="/assets/index-Bia7xTb1.css"'));
    assert.ok(html.includes('href="/assets/vendor-prime-extras-Bia7xTb1.css"'));
    assert.ok(html.includes('src="/assets/index-Op4OnQoT.js"'));
    assert.ok(html.includes('<title>FW-Integra</title>'));
});

test('buildSpaIndexHtml subdirectory — path aset mengikuti spaBase', () => {
    const manifest: ManifestJson = {
        [SPA_MANIFEST_ENTRY]: {
            file: 'assets/index-Op4OnQoT.js',
            isEntry: true,
            css: ['assets/index-Bia7xTb1.css'],
        },
    };

    const html = buildSpaIndexHtml(manifest, 'FW-Integra', '/itgfw-nodejs');

    assert.ok(html.includes('href="/itgfw-nodejs/assets/index-Bia7xTb1.css"'));
    assert.ok(html.includes('src="/itgfw-nodejs/assets/index-Op4OnQoT.js"'));
});

test('buildSpaIndexHtml melempar jika entry index.html hilang', () => {
    assert.throws(() => buildSpaIndexHtml({}, 'X'), /index\.html/);
});

test('collectEntryStylesheets mengikuti rantai imports (vendor-vue CSS)', () => {
    const manifest: ManifestJson = {
        [SPA_MANIFEST_ENTRY]: {
            file: 'assets/index-Op4OnQoT.js',
            isEntry: true,
            css: ['assets/index-Bia7xTb1.css'],
            imports: ['_vendor-vue-BvCC4kKN.js'],
        },
        '_vendor-vue-BvCC4kKN.js': {
            file: 'assets/vendor-vue-BALxS9Ku.css',
            css: ['assets/vendor-vue-BALxS9Ku.css'],
        },
    };

    const sheets = collectEntryStylesheets(manifest);

    assert.deepEqual(sheets, ['assets/index-Bia7xTb1.css', 'assets/vendor-vue-BALxS9Ku.css']);

    const html = buildSpaIndexHtml(manifest, 'FW-Integra');
    assert.ok(html.includes('href="/assets/vendor-vue-BALxS9Ku.css"'));
});
