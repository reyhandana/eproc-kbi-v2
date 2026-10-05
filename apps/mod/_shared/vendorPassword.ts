import { randomInt } from 'node:crypto';

/** Password acak 12 karakter (crypto): minimal satu huruf besar, kecil, angka, dan simbol; tanpa karakter mirip. */
export function generateVendorPassword(length = 12): string {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnpqrstuvwxyz';
    const digit = '23456789';
    const symbol = '!@#$%&*?';
    const all = upper + lower + digit + symbol;
    const pick = (set: string): string => set[randomInt(set.length)] as string;
    const chars = [pick(upper), pick(lower), pick(digit), pick(symbol)];
    while (chars.length < length) {
        chars.push(pick(all));
    }
    // Fisher–Yates agar posisi karakter wajib tidak dapat ditebak.
    for (let i = chars.length - 1; i > 0; i -= 1) {
        const j = randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j] as string, chars[i] as string];
    }
    return chars.join('');
}
