import { inflateRawSync, crc32 } from 'node:zlib';
import type { PdfLayout, PdfRow } from './pdfLayout';
import { ServiceError } from '../../core/errors';

// Read only the main WordprocessingML part. No archive paths are written,
// external links followed, or embedded objects, macros or custom entities run.
function documentPart(data: Buffer) {
  const e = data.lastIndexOf(Buffer.from([80, 75, 5, 6]));
  if (e < 0 || e + 22 > data.length || e + 22 + data.readUInt16LE(e + 20) !== data.length) throw Error();
  let at = data.readUInt32LE(e + 16);
  const count = data.readUInt16LE(e + 10);
  if (count > 4096) throw Error();
  for (let i = 0; i < count; i++) {
    if (data.readUInt32LE(at) !== 0x02014b50) throw Error();
    const n = data.readUInt16LE(at + 28);
    if (data.toString('utf8', at + 46, at + 46 + n) === 'word/document.xml') {
      const offset = data.readUInt32LE(at + 42),
        size = data.readUInt32LE(at + 20),
        method = data.readUInt16LE(at + 10);
      if (
        data.readUInt32LE(offset) !== 0x04034b50 ||
        data.readUInt16LE(at + 8) & 1 ||
        ![0, 8].includes(method)
      )
        throw Error();
      const start = offset + 30 + data.readUInt16LE(offset + 26) + data.readUInt16LE(offset + 28);
      const maxOutputLength = 5 * 1024 * 1024;
      if (start + size > at || data.readUInt32LE(at + 24) > maxOutputLength) throw Error();
      const part = data.subarray(start, start + size);
      const xml = method === 8 ? inflateRawSync(part, { maxOutputLength }) : part;
      if (xml.length !== data.readUInt32LE(at + 24) || crc32(xml) !== data.readUInt32LE(at + 16))
        throw Error();
      return xml.toString('utf8');
    }
    at += 46 + n + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  throw Error();
}
export function wordLayout(data: Buffer): PdfLayout {
  const started = performance.now();
  try {
    const xml = documentPart(data);
    if (!xml.includes('<w:body') || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error();
    const rows: PdfRow[] = [];
    let line = '',
      inRow = false,
      text = false,
      tables = 0,
      length = 0;
    const flush = () => {
      const value = line.trim();
      line = '';
      if (!value) return;
      if ((length += value.length) > 120000 || rows.length >= 6000) throw Error();
      const box = { x: 0, y: rows.length, width: 1, height: 1 };
      rows.push({
        text: value,
        page: 1,
        locator: 'Word · row ' + (rows.length + 1),
        method: inRow ? 'table' : 'paragraph',
        box,
        cells: value.split('\t').map((s, x) => ({ ...box, text: s.trim(), x: x * 150 })),
      });
    };
    for (const [token] of xml.matchAll(/<[^>]*>|[^<]+/g)) {
      if (token.startsWith('<')) {
        text = /^<w:t(?:\s|>)/.test(token);
        if (/^<w:tr(?:\s|>)/.test(token)) {
          flush();
          inRow = true;
        }
        if (token === '</w:tr>') {
          flush();
          inRow = false;
        }
        if (token === '</w:tbl>') tables++;
        if (token === '</w:p>') {
          if (inRow) line += ' ';
          else flush();
        }
        if (token === '</w:tc>' || token === '<w:tab/>') line += '\t';
      } else if (text)
        line += token
          .replaceAll('&lt;', '<')
          .replaceAll('&gt;', '>')
          .replaceAll('&quot;', '"')
          .replaceAll('&apos;', "'")
          .replaceAll('&amp;', '&');
    }
    flush();
    if (!rows.length) throw Error();
    return {
      rows,
      pages: 1,
      text: rows.map((r) => r.text).join('\n'),
      tables,
      milliseconds: performance.now() - started,
    };
  } catch {
    throw new ServiceError(
      'INVALID_INPUT',
      'Could not read this Word file. Save an unlocked .docx or export a searchable PDF.',
    );
  }
}
