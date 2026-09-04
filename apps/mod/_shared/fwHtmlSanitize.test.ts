import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeRichHtml } from './fwHtmlSanitize.js';

describe('fwHtmlSanitize', () => {
    it('menghapus script dan event handler', () => {
        const dirty = '<p>Halo</p><script>alert(1)</script><img src=x onerror=alert(1)>';
        const clean = sanitizeRichHtml(dirty);
        assert.match(clean, /Halo/);
        assert.doesNotMatch(clean, /script/i);
        assert.doesNotMatch(clean, /onerror/i);
    });

    it('mempertahankan markup aman', () => {
        const html = '<p><strong>Judul</strong></p><ul><li>A</li></ul>';
        assert.equal(sanitizeRichHtml(html), html);
    });
});
