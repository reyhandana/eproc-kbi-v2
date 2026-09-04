import sanitizeHtml from 'sanitize-html';

/** Tag HTML yang diizinkan untuk konten rich-text (berita, pesan inbox). */
const RICH_TEXT_ALLOWED_TAGS = [
    'p',
    'br',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'strike',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'a',
    'img',
    'span',
    'div',
    'sub',
    'sup',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
];

/** Opsi sanitize-html untuk konten WYSIWYG — blok script/event handler. */
const RICH_TEXT_SANITIZE_OPTIONS = {
    allowedTags: RICH_TEXT_ALLOWED_TAGS,
    allowedAttributes: {
        a: ['href', 'name', 'target', 'rel'],
        img: ['src', 'alt', 'title', 'width', 'height'],
        '*': ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: {
        img: ['http', 'https', 'data'],
    },
    transformTags: {
        a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
    },
};

/** Sanitasi HTML rich-text sebelum simpan ke DB atau saat baca (defense-in-depth). */
export function sanitizeRichHtml(input: unknown): string {
    const raw = String(input ?? '');
    if (raw === '') {
        return '';
    }

    return sanitizeHtml(raw, RICH_TEXT_SANITIZE_OPTIONS);
}
