/** CRC32 (PHP-compatible) — untuk hash permission `sprintf('%u', crc32(...))`. */

const CRC32_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        t[i] = c;
    }

    return t;
})();

/** Sama dengan `sprintf('%u', crc32($str))` di PHP. */
export function crc32UnsignedDecimalString(str: string): string {
    let crc = 0xffffffff;
    for (let i = 0; i < str.length; i++) {
        crc = CRC32_TABLE[(crc ^ str.charCodeAt(i)) & 0xff] ^ (crc >>> 8);
    }

    return ((crc ^ 0xffffffff) >>> 0).toString();
}
