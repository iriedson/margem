const encoder = new TextEncoder();
const xml = value => String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MAX_CELL = 32767, MAX_TEXT = 80e6;

const table = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path), data = encoder.encode(text), header = new DataView(new ArrayBuffer(46));
    const common = at => { for (const [i, value] of [[0, 20], [2, 0x800], [4, 0], [6, 0], [8, 0x5a21]]) header.setUint16(at + i, value, true); for (const [i, value] of [[10, crc32(data)], [14, data.length], [18, data.length]]) header.setUint32(at + i, value, true); header.setUint16(at + 22, name.length, true); };
    header.setUint32(0, 0x04034b50, true);
    common(4);
    const local = new Uint8Array(header.buffer.slice(0, 30));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    common(6);
    header.setUint16(30, 0, true);
    header.setUint32(42, offset, true);
    central.push(new Uint8Array(header.buffer), name);
    parts.push(local, name, data);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0), end = new DataView(new ArrayBuffer(22)), count = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], result = new Uint8Array(offset + size + 22);
  let position = 0;
  for (const part of all) { result.set(part, position); position += part.length; }
  return result;
}

function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), entries = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Arquivo incompleto.');
  let at = view.getUint32(end + 16, true), total = 0;
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('Arquivo incompleto.');
    const length = view.getUint16(at + 28, true), name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length));
    entries.set(name, { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
    at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async name => {
    const entry = entries.get(name);
    if (!entry) return null;
    const start = entry.start + 30 + view.getUint16(entry.start + 26, true) + view.getUint16(entry.start + 28, true), data = bytes.subarray(start, start + entry.size);
    if (entry.method && entry.method !== 8) throw new Error('Compressão desconhecida.');
    const reader = (entry.method ? new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : new Blob([data]).stream()).getReader(), decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      if ((total += value.length) > MAX_TEXT) { reader.cancel(); throw new Error('Planilha grande demais.'); }
      text += decoder.decode(value, { stream: true });
    }
  };
}

const column = index => (index >= 26 ? column(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26);

export function writeWorkbook(sheets) {
  const files = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map(({ name }, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2E624B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  };
  sheets.forEach(({ rows, widths = [], header }, i) => {
    const columns = Math.max(1, ...rows.map(row => row.length));
    const cells = (row, y) => row.map((value, x) => value === '' || value == null ? '' : `<c r="${column(x)}${y + 1}" t="inlineStr" s="${header && !y ? 2 : 1}"><is><t xml:space="preserve">${xml(String(value).slice(0, MAX_CELL))}</t></is></c>`).join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${header ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><cols>${Array.from({ length: columns }, (_, x) => `<col min="${x + 1}" max="${x + 1}" width="${widths[x] || 24}" style="1" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((row, y) => `<row r="${y + 1}">${cells(row, y)}</row>`).join('')}</sheetData></worksheet>`;
  });
  return zip(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${text}`])));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = text => text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, raw) => raw.replace(/&/g, '&amp;')).replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, name) => {
  if (name[0] !== '#') return ENTITIES[name] ?? all;
  const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}).replace(/_x([0-9A-F]{4})_/g, (_, code) => String.fromCharCode(parseInt(code, 16))).replace(/\r\n?/g, '\n');
const texts = part => [...part.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(match => plain(match[1])).join('');
const attribute = (tag, name) => plain(tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`))?.slice(1).find(value => value !== undefined) ?? '');
const unprefixed = text => text?.replace(/<(\/?)[\w.-]+:(?=\w)/g, '<$1') ?? null;

export async function readWorkbook(bytes) {
  const file = unzip(bytes), book = unprefixed(await file('xl/workbook.xml')), links = unprefixed(await file('xl/_rels/workbook.xml.rels'));
  if (!book || !links) throw new Error('Este arquivo não é uma planilha.');
  const targets = new Map([...links.matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')]));
  const shared = [...(unprefixed(await file('xl/sharedStrings.xml')) || '').matchAll(/<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(match => texts(match[1] || ''));
  const sheets = [];
  for (const [tag] of book.matchAll(/<sheet\s[^>]*>/g)) {
    const target = targets.get(attribute(tag, 'r:id')) || '', content = unprefixed(await file(target.startsWith('/') ? target.slice(1) : `xl/${target}`));
    if (!content) continue;
    const rows = [];
    let next = 0;
    for (const [, info, body = ''] of content.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const y = (parseInt(attribute(info, 'r'), 10) || next + 1) - 1, row = [];
      next = y + 1;
      if (y > 20000) break;
      for (const [, cell, inner = ''] of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const letters = attribute(cell, 'r').match(/^[A-Z]+/)?.[0], x = letters ? [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1 : row.length;
        const type = attribute(cell, 't'), value = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] ?? '';
        if (x < 500) row[x] = type === 's' ? shared[value] ?? '' : type === 'inlineStr' ? texts(inner) : type === 'e' ? '' : plain(value);
      }
      rows[y] = Array.from(row, cell => cell ?? '');
    }
    sheets.push({ name: attribute(tag, 'name'), rows: Array.from(rows, row => row || []) });
  }
  return sheets;
}

export function readCSV(text) {
  const source = text.replace(/^\uFEFF/, ''), first = source.split('\n', 1)[0];
  const separator = [';', ',', '\t'].map(mark => [first.split(mark).length, mark]).sort((a, b) => b[0] - a[0])[0][1];
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) { if (char !== '"') cell += char; else if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else if (char === '"' && !cell) quoted = true;
    else if (char === separator || char === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; if (char === '\n') rows.push([]); } else cell += char;
  }
  rows.at(-1).push(cell.replace(/\r$/, ''));
  return rows;
}
