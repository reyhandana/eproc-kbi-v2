import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildCustomGoogleFontStack,
    buildGoogleFontsCss2Href,
    isAllowedGoogleFontsCssUrl,
    isSafeGoogleFontFamilyName,
    parseCustomGoogleFontList,
    parseGoogleFontNameFromStack,
    pushCustomGoogleFontList,
    serializeCustomGoogleFontList,
} from '../../../mod/_shared/fwGoogleFontFamily.js';

describe('fwGoogleFontFamily', () => {
    it('menerima nama Google Font yang aman', () => {
        assert.equal(isSafeGoogleFontFamilyName('Poppins'), true);
        assert.equal(isSafeGoogleFontFamilyName('Noto Sans'), true);
        assert.equal(isSafeGoogleFontFamilyName('IBM Plex Sans'), true);
    });

    it('menolak nama berbahaya atau URL', () => {
        assert.equal(isSafeGoogleFontFamilyName('https://evil.com'), false);
        assert.equal(isSafeGoogleFontFamilyName("'; } body{"), false);
        assert.equal(isSafeGoogleFontFamilyName('a/b'), false);
        assert.equal(isSafeGoogleFontFamilyName(''), false);
        assert.equal(isSafeGoogleFontFamilyName('x'), false);
    });

    it('menyusun stack & URL CSS2 yang lolos validasi', () => {
        const stack = buildCustomGoogleFontStack('Poppins');
        assert.equal(stack, "'Poppins', system-ui, sans-serif");
        assert.equal(parseGoogleFontNameFromStack(stack), 'Poppins');
        const href = buildGoogleFontsCss2Href('Poppins');
        assert.ok(href);
        assert.ok(isAllowedGoogleFontsCssUrl(href));
        assert.ok(href!.startsWith('https://fonts.googleapis.com/css2?'));
        assert.ok(href!.includes('family=Poppins:'));
        assert.ok(href!.includes('display=swap'));
    });

    it('menolak URL host asing atau tanpa axis weight', () => {
        assert.equal(
            isAllowedGoogleFontsCssUrl('https://evil.example/css2?family=Poppins&display=swap'),
            false,
        );
        assert.equal(
            isAllowedGoogleFontsCssUrl(
                'https://fonts.googleapis.com/css2?family=Poppins&display=swap',
            ),
            false,
        );
    });

    it('tidak mem-parse font sistem sebagai Google Font', () => {
        assert.equal(
            parseGoogleFontNameFromStack("system-ui, -apple-system, 'Segoe UI', sans-serif"),
            null,
        );
        assert.equal(parseGoogleFontNameFromStack("Georgia, 'Times New Roman', serif"), null);
    });

    it('menyimpan daftar font kustom sebagai JSON aman', () => {
        const list = pushCustomGoogleFontList('["Poppins"]', 'Noto Sans');
        assert.deepEqual(list, ['Noto Sans', 'Poppins']);
        assert.equal(serializeCustomGoogleFontList(list), '["Noto Sans","Poppins"]');
        assert.deepEqual(parseCustomGoogleFontList('["https://evil.com","Poppins"]'), ['Poppins']);
    });
});
