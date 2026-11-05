declare module 'pdf-lib' {
    /** Warna RGB 0–1 yang dipakai drawText / drawLine. */
    export type RGB = { type: 'RGB'; red: number; green: number; blue: number };

    /** Font standar PDF (Helvetica, dll.). */
    export enum StandardFonts {
        Courier = 'Courier',
        CourierBold = 'Courier-Bold',
        Helvetica = 'Helvetica',
        HelveticaBold = 'Helvetica-Bold',
        TimesRoman = 'Times-Roman',
        TimesRomanBold = 'Times-Roman-Bold',
    }

    /** Font tertanam untuk mengukur dan menggambar teks. */
    export class PDFFont {
        widthOfTextAtSize(text: string, size: number): number;
    }

    /** Satu halaman PDF. */
    export class PDFPage {
        drawText(
            text: string,
            options: {
                x: number;
                y: number;
                size: number;
                font?: PDFFont;
                color?: RGB;
            },
        ): void;
        drawLine(options: {
            start: { x: number; y: number };
            end: { x: number; y: number };
            thickness?: number;
            color?: RGB;
        }): void;
    }

    /** Dokumen PDF yang dibuat atau dimuat. */
    export class PDFDocument {
        static create(): Promise<PDFDocument>;
        static load(
            data: Uint8Array | ArrayBuffer,
            options?: { ignoreEncryption?: boolean },
        ): Promise<PDFDocument>;
        copyPages(src: PDFDocument, pageIndices: number[]): Promise<PDFPage[]>;
        addPage(size?: PDFPage | [number, number]): PDFPage;
        getPageIndices(): number[];
        setTitle(title: string): void;
        setAuthor(author: string): void;
        setSubject(subject: string): void;
        setCreator(creator: string): void;
        embedFont(font: StandardFonts | string): Promise<PDFFont>;
        save(): Promise<Uint8Array>;
    }

    /** Warna RGB 0–1. */
    export function rgb(r: number, g: number, b: number): RGB;
}
