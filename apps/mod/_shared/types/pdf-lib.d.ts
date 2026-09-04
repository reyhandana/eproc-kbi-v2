declare module 'pdf-lib' {
  export class PDFDocument {
    static create(): Promise<PDFDocument>;
    static load(
      data: Uint8Array | ArrayBuffer,
      options?: { ignoreEncryption?: boolean },
    ): Promise<PDFDocument>;
    copyPages(src: PDFDocument, pageIndices: number[]): Promise<PDFPage[]>;
    addPage(page: PDFPage): void;
    getPageIndices(): number[];
    save(): Promise<Uint8Array>;
  }
  export type PDFPage = unknown;
}
