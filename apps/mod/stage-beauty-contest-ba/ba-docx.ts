import { deflateRawSync } from 'node:zlib';

/** Cuplikan penilaian penyedia di berita acara. */
export type BaPenilaian = { skor: number | null; catatan: string; jadwal: string | null };

/** Isi dokumen berita acara beauty contest (satu sesi = satu penyedia). */
export type BaDokumen = {
    nomor: string;
    paketKode: string;
    paketJudul: string;
    metodeLabel: string;
    /** Tanggal terformat Indonesia, mis. "Kamis, 22 Oktober 2026". */
    tanggalLabel: string;
    tempat: string;
    penyedia: string;
    /** Label kehadiran penyedia (Hadir / Tidak hadir / ...). */
    kehadiranLabel: string;
    /** Waktu mulai–selesai aktual sesi (teks terformat; kosong bila belum). */
    waktuLabel: string;
    penilaian: BaPenilaian;
    pembahasan: string;
    kesimpulan: string;
    /** Nama anggota tim pengadaan (penandatangan). */
    panitia: string[];
};

// ── ZIP minimal (deflate) ──────────────────────────────────────────────────

/** Tabel CRC-32 (polinomial 0xEDB88320). */
const CRC_TABLE: Uint32Array = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();

/** CRC-32 sebuah buffer. */
export function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

/** Bangun arsip ZIP dari daftar berkas (nama ASCII, kompresi deflate). */
export function buildZip(files: { name: string; data: Buffer }[]): Buffer {
    const chunks: Buffer[] = [];
    const central: Buffer[] = [];
    let offset = 0;
    // Waktu DOS tetap (2026-01-01 00:00) agar keluaran deterministik.
    const dosTime = 0;
    const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
    for (const f of files) {
        const name = Buffer.from(f.name, 'ascii');
        const comp = deflateRawSync(f.data);
        const crc = crc32(f.data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0, 6);
        local.writeUInt16LE(8, 8);
        local.writeUInt16LE(dosTime, 10);
        local.writeUInt16LE(dosDate, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(comp.length, 18);
        local.writeUInt32LE(f.data.length, 22);
        local.writeUInt16LE(name.length, 26);
        local.writeUInt16LE(0, 28);
        chunks.push(local, name, comp);

        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0);
        cen.writeUInt16LE(20, 4);
        cen.writeUInt16LE(20, 6);
        cen.writeUInt16LE(0, 8);
        cen.writeUInt16LE(8, 10);
        cen.writeUInt16LE(dosTime, 12);
        cen.writeUInt16LE(dosDate, 14);
        cen.writeUInt32LE(crc, 16);
        cen.writeUInt32LE(comp.length, 20);
        cen.writeUInt32LE(f.data.length, 24);
        cen.writeUInt16LE(name.length, 28);
        cen.writeUInt32LE(offset, 42);
        central.push(cen, name);
        offset += local.length + name.length + comp.length;
    }
    const cd = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(cd.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...chunks, cd, end]);
}

// ── WordprocessingML ───────────────────────────────────────────────────────

/** Escape teks untuk XML. */
export function xmlEscape(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Hapus karakter kontrol yang tidak sah di XML 1.0 (kecuali tab/newline). */
function cleanText(s: string): string {
    return String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

/** Opsi format satu paragraf. */
type ParaOpt = { bold?: boolean; center?: boolean; size?: number; after?: number; italic?: boolean; indent?: boolean };

/** Run teks (baris baru → <w:br/>). */
function runs(text: string, opt: ParaOpt = {}): string {
    const rpr = `<w:rPr>${opt.bold ? '<w:b/>' : ''}${opt.italic ? '<w:i/>' : ''}${opt.size ? `<w:sz w:val="${opt.size}"/>` : ''}</w:rPr>`;
    return cleanText(text)
        .split(/\r?\n/)
        .map((line, i) => `<w:r>${rpr}${i > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r>`)
        .join('');
}

/** Satu paragraf. */
function para(text: string, opt: ParaOpt = {}): string {
    const ppr = `<w:pPr><w:spacing w:after="${opt.after ?? 120}"/>${opt.center ? '<w:jc w:val="center"/>' : '<w:jc w:val="both"/>'}${opt.indent ? '<w:ind w:firstLine="567"/>' : ''}</w:pPr>`;
    return `<w:p>${ppr}${runs(text, opt)}</w:p>`;
}

/** Sel tabel berisi teks. */
function cell(text: string, width: number, opt: ParaOpt = {}): string {
    return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:after="40"/>${opt.center ? '<w:jc w:val="center"/>' : ''}</w:pPr>${runs(text, { ...opt, size: opt.size ?? 22 })}</w:p></w:tc>`;
}

/** Tabel berborder dengan baris judul. */
function table(headers: string[], rows: string[][], widths: number[], centerCols: number[] = []): string {
    const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
        .map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`)
        .join('');
    const head = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers.map((h, i) => cell(h, widths[i]!, { bold: true, center: true })).join('')}</w:tr>`;
    const body = rows
        .map((r) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => cell(c, widths[i]!, { center: centerCols.includes(i) })).join('')}</w:tr>`)
        .join('');
    const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${head}${body}</w:tbl>${para('', { after: 60 })}`;
}

/** Badan dokumen berita acara. */
function bodyXml(d: BaDokumen): string {
    const out: string[] = [];
    out.push(para('BERITA ACARA PRESENTASI (BEAUTY CONTEST)', { bold: true, center: true, size: 28, after: 60 }));
    out.push(para(`Nomor: ${d.nomor}`, { center: true, after: 240 }));
    out.push(
        para(
            `Pada hari ini, ${d.tanggalLabel}, bertempat di ${d.tempat || '-'} (${d.metodeLabel}), telah dilaksanakan presentasi beauty contest oleh ${d.penyedia || '-'} untuk paket pengadaan ${d.paketKode ? `${d.paketKode} — ` : ''}${d.paketJudul || '-'}.`,
            { indent: true, after: 200 },
        ),
    );

    out.push(para('I. Pelaksanaan', { bold: true }));
    out.push(
        table(
            ['Uraian', 'Keterangan'],
            [
                ['Penyedia', d.penyedia || '-'],
                ['Kehadiran', d.kehadiranLabel || '-'],
                ['Waktu pelaksanaan', d.waktuLabel || '-'],
            ],
            [3000, 6000],
        ),
    );

    let no = 2;
    out.push(para(`${roman(no)}. Penilaian`, { bold: true }));
    out.push(
        table(
            ['Uraian', 'Hasil'],
            [
                ['Skor', d.penilaian.skor === null ? '-' : String(d.penilaian.skor)],
                ['Jadwal presentasi', d.penilaian.jadwal || '-'],
                ['Catatan penilaian', d.penilaian.catatan || '-'],
            ],
            [3000, 6000],
        ),
    );
    no += 1;

    if (d.pembahasan.trim()) {
        out.push(para(`${roman(no)}. Pembahasan`, { bold: true }));
        out.push(para(d.pembahasan.trim()));
        no += 1;
    }

    if (d.kesimpulan.trim()) {
        out.push(para(`${roman(no)}. Kesimpulan`, { bold: true }));
        out.push(para(d.kesimpulan.trim()));
    }

    out.push(para('Demikian berita acara ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', { indent: true, after: 360 }));

    if (d.panitia.length) {
        out.push(para('Tim Pengadaan:', { bold: true }));
        out.push(
            table(
                ['No', 'Nama', 'Tanda Tangan'],
                d.panitia.map((n, i) => [String(i + 1), n, '']),
                [700, 5300, 3000],
                [0],
            ),
        );
    }
    return out.join('');
}

/** Angka romawi sederhana (1–10). */
function roman(n: number): string {
    return ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] ?? String(n);
}

/** Susun berkas .docx (Open XML) dari isi berita acara. */
export function buildBeritaAcaraDocx(d: BaDokumen): Buffer {
    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${bodyXml(d)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`;
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    return buildZip([
        { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
        { name: '_rels/.rels', data: Buffer.from(rels, 'utf8') },
        { name: 'word/document.xml', data: Buffer.from(document, 'utf8') },
        { name: 'word/styles.xml', data: Buffer.from(styles, 'utf8') },
        { name: 'word/_rels/document.xml.rels', data: Buffer.from(docRels, 'utf8') },
    ]);
}
