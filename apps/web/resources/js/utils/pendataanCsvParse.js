/**
 * Parser CSV ringan untuk impor pendataan (delimiter , atau ;, field ber-kutip).
 * @param {string} text
 * @returns {{ delimiter: string, rows: string[][] }}
 */
export function parsePendataanCsvMatrix(text) {
    let t = text;
    if (t.charCodeAt(0) === 0xfeff) {
        t = t.slice(1);
    }
    t = t.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = splitCsvLinesRespectingQuotes(t);
    if (lines.length === 0) {
        return { delimiter: ',', rows: [] };
    }
    const delim = detectDelimiter(lines[0]);
    const rows = lines.map((line) => parseCsvLineFields(line, delim));
    return { delimiter: delim, rows };
}

/**
 * @param {string} line
 */
function detectDelimiter(line) {
    const commas = (line.match(/,/g) || []).length;
    const semis = (line.match(/;/g) || []).length;
    return semis > commas ? ';' : ',';
}

/**
 * Pisah baris fisik; newline di dalam field (dalam kutip) tidak memecah baris.
 * @param {string} text
 * @returns {string[]}
 */
function splitCsvLinesRespectingQuotes(text) {
    if (!text) {
        return [];
    }
    const out = [];
    let start = 0;
    let inQ = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '"') {
            if (inQ && text[i + 1] === '"') {
                i++;
                continue;
            }
            inQ = !inQ;
        } else if (c === '\n' && !inQ) {
            out.push(text.slice(start, i));
            start = i + 1;
        }
    }
    out.push(text.slice(start));
    return out;
}

/**
 * @param {string} line
 * @param {string} delimiter
 * @returns {string[]}
 */
function parseCsvLineFields(line, delimiter) {
    const result = [];
    let field = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inQ) {
            if (c === '"') {
                if (line[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQ = false;
                }
            } else {
                field += c;
            }
        } else if (c === '"') {
            inQ = true;
        } else if (c === delimiter) {
            result.push(field);
            field = '';
        } else {
            field += c;
        }
    }
    result.push(field);
    return result;
}
