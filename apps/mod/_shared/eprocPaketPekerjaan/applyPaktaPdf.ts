import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { errValidate } from '../fwUserFacingErrors.js';
import { PAKTA_TEKS, PAKTA_VERSI, PP_MSG } from './helpers.js';

/** Data yang dicetak ke PDF pakta integritas. */
export type PaktaPdfInput = {
    vendorNama: string;
    paketKode: string;
    paketJudul: string;
    pengumumanNomor: string | null;
    versi: string;
    generatedAt: Date;
};

const MARGIN = 50;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const BODY_SIZE = 10;
const TITLE_SIZE = 14;
const SUBTITLE_SIZE = 11;
const LINE = 14;

/** Pecah teks panjang agar muat lebar halaman. */
function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
    const words = text.replace(/\s+/g, ' ').trim().split(' ');
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(next, size) <= maxWidth) {
            line = next;
        } else {
            if (line) lines.push(line);
            line = w;
        }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
}

/** Gambar beberapa baris; kembalikan posisi Y setelah baris terakhir. */
function drawLines(page: PDFPage, font: PDFFont, size: number, x: number, y: number, lines: string[], color = rgb(0.12, 0.14, 0.18)): number {
    let cy = y;
    for (const ln of lines) {
        page.drawText(ln, { x, y: cy, size, font, color });
        cy -= LINE;
    }
    return cy;
}

/** Format tanggal Indonesia (tanpa locale runtime). */
function formatTanggalId(d: Date): string {
    const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return `${d.getDate()} ${bulan[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Bangun PDF pakta integritas (A4) untuk dicetak, ditandatangani basah, lalu diunggah kembali.
 */
export async function buildPaktaIntegritasPdf(input: PaktaPdfInput): Promise<Buffer> {
    const doc = await PDFDocument.create();
    doc.setTitle(`Pakta Integritas — ${input.paketKode || input.paketJudul}`);
    doc.setAuthor('E-Procurement Integra');
    doc.setSubject('Pakta Integritas Penyedia');
    doc.setCreator('FW-Integra');
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([PAGE_W, PAGE_H]);
    const maxW = PAGE_W - MARGIN * 2;
    let y = PAGE_H - MARGIN;

    const title = 'PAKTA INTEGRITAS';
    const titleW = fontBold.widthOfTextAtSize(title, TITLE_SIZE);
    page.drawText(title, {
        x: (PAGE_W - titleW) / 2,
        y,
        size: TITLE_SIZE,
        font: fontBold,
        color: rgb(0.05, 0.25, 0.45),
    });
    y -= LINE * 1.6;

    const sub = 'Penyedia dalam Proses Pengadaan';
    const subW = font.widthOfTextAtSize(sub, SUBTITLE_SIZE);
    page.drawText(sub, { x: (PAGE_W - subW) / 2, y, size: SUBTITLE_SIZE, font, color: rgb(0.35, 0.38, 0.42) });
    y -= LINE * 2;

    const meta: [string, string][] = [
        ['Nomor paket', input.paketKode || '—'],
        ['Nama paket', input.paketJudul || '—'],
    ];
    if (input.pengumumanNomor) {
        meta.push(['Nomor pengumuman', input.pengumumanNomor]);
    }
    meta.push(['Nama penyedia', input.vendorNama || '—'], ['Tanggal dokumen', formatTanggalId(input.generatedAt)], ['Versi pakta', input.versi || PAKTA_VERSI]);

    for (const [label, val] of meta) {
        page.drawText(`${label}:`, { x: MARGIN, y, size: BODY_SIZE, font: fontBold, color: rgb(0.2, 0.22, 0.26) });
        const labelW = fontBold.widthOfTextAtSize(`${label}:`, BODY_SIZE);
        const valLines = wrapLines(val, font, BODY_SIZE, maxW - labelW - 8);
        y = drawLines(page, font, BODY_SIZE, MARGIN + labelW + 6, y, valLines);
        y -= 4;
    }

    y -= LINE * 0.5;
    const intro = `Yang bertanda tangan di bawah ini, atas nama ${input.vendorNama || 'penyedia'}, dalam rangka mengikuti proses pengadaan paket di atas, dengan ini menyatakan bahwa:`;
    y = drawLines(page, font, BODY_SIZE, MARGIN, y, wrapLines(intro, font, BODY_SIZE, maxW));
    y -= LINE * 0.5;

    PAKTA_TEKS.forEach((t, i) => {
        const bullet = `${i + 1}. ${t}`;
        y = drawLines(page, font, BODY_SIZE, MARGIN + 4, y, wrapLines(bullet, font, BODY_SIZE, maxW - 8));
        y -= 2;
    });

    y -= LINE;
    const closing =
        'Demikian pakta integritas ini dibuat dengan sebenar-benarnya untuk dipatuhi. Dokumen ini dicetak, ditandatangani basah, distempel perusahaan, lalu diunggah kembali ke sistem sesuai ketentuan Apply.';
    y = drawLines(page, font, BODY_SIZE, MARGIN, y, wrapLines(closing, font, BODY_SIZE, maxW));

    const signY = Math.max(MARGIN + 80, y - LINE * 3);
    page.drawLine({ start: { x: MARGIN, y: signY }, end: { x: MARGIN + 200, y: signY }, thickness: 0.5, color: rgb(0.5, 0.52, 0.55) });
    page.drawLine({ start: { x: PAGE_W - MARGIN - 200, y: signY }, end: { x: PAGE_W - MARGIN, y: signY }, thickness: 0.5, color: rgb(0.5, 0.52, 0.55) });
    page.drawText('Nama & jabatan pejabat berwenang', { x: MARGIN, y: signY - LINE, size: 9, font, color: rgb(0.4, 0.42, 0.46) });
    page.drawText('Materai & tanda tangan basah / stempel perusahaan', {
        x: PAGE_W - MARGIN - 200,
        y: signY - LINE,
        size: 9,
        font,
        color: rgb(0.4, 0.42, 0.46),
    });

    page.drawText(`Versi template ${input.versi || PAKTA_VERSI} — generate sistem ${formatTanggalId(input.generatedAt)}`, {
        x: MARGIN,
        y: MARGIN - 10,
        size: 8,
        font,
        color: rgb(0.55, 0.57, 0.6),
    });

    const bytes = await doc.save();
    return Buffer.from(bytes);
}

const PAKTA_BASAH_EXT = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp']);

/** Validasi unggahan scan pakta basah: hanya PDF atau gambar. */
export function validatePaktaBasahUpload(fileName: unknown, buffer: unknown): { ext: string; mime: string } {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw errValidate(PP_MSG.PAKTA_BASAH_KOSONG);
    }
    const ext = String(fileName ?? '')
        .trim()
        .replace(/^.*\./, '')
        .toLowerCase();
    if (!PAKTA_BASAH_EXT.has(ext)) {
        throw errValidate(PP_MSG.PAKTA_BASAH_TIPE);
    }
    if (ext === 'pdf') {
        if (buffer.length < 5 || buffer.toString('ascii', 0, 5) !== '%PDF-') {
            throw errValidate(PP_MSG.PAKTA_BASAH_TIPE);
        }
        return { ext: 'pdf', mime: 'application/pdf' };
    }
    if (ext === 'png' && buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50) {
        return { ext: 'png', mime: 'image/png' };
    }
    if ((ext === 'jpg' || ext === 'jpeg') && buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8) {
        return { ext: ext === 'jpeg' ? 'jpeg' : 'jpg', mime: 'image/jpeg' };
    }
    if (ext === 'webp' && buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF') {
        return { ext: 'webp', mime: 'image/webp' };
    }
    throw errValidate(PP_MSG.PAKTA_BASAH_TIPE);
}
