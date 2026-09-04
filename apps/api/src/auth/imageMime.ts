/**
 * Deteksi tipe gambar sederhana untuk unggah avatar (jpeg/png/gif/webp).
 */

const MAX_AVATAR_BYTES = 2048 * 1024;

export type AllowedAvatarMime = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';

export function detectImageMime(buf: Buffer): AllowedAvatarMime | null {
    if (buf.length < 12) {
        return null;
    }
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
    }
    if (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    ) {
        return 'image/png';
    }
    if (buf.slice(0, 6).toString('ascii') === 'GIF87a' || buf.slice(0, 6).toString('ascii') === 'GIF89a') {
        return 'image/gif';
    }
    if (
        buf[0] === 0x52 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x46 &&
        buf[8] === 0x57 &&
        buf[9] === 0x45 &&
        buf[10] === 0x42 &&
        buf[11] === 0x50
    ) {
        return 'image/webp';
    }

    return null;
}

export function extensionForMime(mime: AllowedAvatarMime): string {
    switch (mime) {
        case 'image/jpeg':
            return 'jpg';
        case 'image/png':
            return 'png';
        case 'image/gif':
            return 'gif';
        case 'image/webp':
            return 'webp';
        default:
            return 'bin';
    }
}

export { MAX_AVATAR_BYTES };
