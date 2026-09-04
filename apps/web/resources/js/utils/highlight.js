/**
 * Highlight kata kunci pencarian di teks tabel (case-insensitive, aman dari regex injection).
 */

/** Escape karakter khusus untuk RegExp. */
function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Escape HTML entity agar aman saat render string. */
export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * Pecah teks menjadi segmen { text, match } untuk render highlight.
 * @param {unknown} text
 * @param {string} keyword
 * @returns {{ text: string, match: boolean }[]}
 */
export function highlightKeywordParts(text, keyword) {
    const raw = text == null ? '' : String(text);
    const needle = String(keyword ?? '').trim();
    if (needle === '' || raw === '') {
        return [{ text: raw, match: false }];
    }

    const re = new RegExp(escapeRegExp(needle), 'gi');
    const parts = [];
    let lastIndex = 0;
    let match = re.exec(raw);

    while (match !== null) {
        if (match.index > lastIndex) {
            parts.push({ text: raw.slice(lastIndex, match.index), match: false });
        }
        parts.push({ text: match[0], match: true });
        lastIndex = match.index + match[0].length;
        if (match[0].length === 0) {
            re.lastIndex += 1;
        }
        match = re.exec(raw);
    }

    if (lastIndex < raw.length) {
        parts.push({ text: raw.slice(lastIndex), match: false });
    }

    return parts.length > 0 ? parts : [{ text: raw, match: false }];
}

/**
 * HTML dengan <mark class="fw-search-highlight"> — prefer komponen AppHighlightText di template.
 * @param {unknown} text
 * @param {string} keyword
 * @returns {string}
 */
export function highlightKeywordHtml(text, keyword) {
    return highlightKeywordParts(text, keyword)
        .map((part) =>
            part.match
                ? `<mark class="fw-search-highlight">${escapeHtml(part.text)}</mark>`
                : escapeHtml(part.text),
        )
        .join('');
}

/** Apakah keyword aktif (non-kosong setelah trim). */
export function hasHighlightKeyword(keyword) {
    return String(keyword ?? '').trim() !== '';
}
