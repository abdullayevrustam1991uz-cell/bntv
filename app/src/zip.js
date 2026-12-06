// .docx (keyinchalik .xlsx) fayllarini o'qish uchun kichik ZIP o'quvchi. Tashqi kutubxonasiz.
import { inflateRawSync } from 'node:zlib';

const MAX_ENTRY = 50 * 1024 * 1024;

export function readZipEntry(buf, name) {
  // End of central directory yozuvi faylning oxirida (izoh bilan 64 KB gacha).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Fayl ZIP (docx) formatida emas');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP fayl buzilgan');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const entryName = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (entryName === name) {
      if (size > MAX_ENTRY) throw new Error('Fayl ichidagi maʼlumot juda katta');
      const lNameLen = buf.readUInt16LE(localOffset + 26);
      const lExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
      throw new Error('ZIP siqish usuli qoʻllab-quvvatlanmaydi');
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const decodeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&');

// Ma'ruza uchun: paragraflar orasida bo'sh qator, ortiqcha bo'shliqlarsiz.
export function docxToLecture(buf) {
  return docxToText(buf)
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

// Word hujjatidan oddiy matn: har bir paragraf alohida qatorda.
export function docxToText(buf) {
  const xml = readZipEntry(buf, 'word/document.xml');
  if (!xml) throw new Error('Word hujjati topilmadi (.docx fayl kerak)');
  const body = xml.toString('utf8');
  return body.split(/<\/w:p>/).map((para) => {
    let out = '';
    const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let m;
    while ((m = re.exec(para))) {
      if (m[1] !== undefined) out += decodeXml(m[1]);
      else if (m[0] === '<w:tab/>') out += ' ';
      else out += '\n';
    }
    return out;
  }).join('\n');
}
