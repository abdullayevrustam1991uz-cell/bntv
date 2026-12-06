// .xlsx va .csv jadvallarini qatorlar ro'yxatiga (string[][]) aylantiradi. Tashqi kutubxonasiz.
import { readZipEntry } from './zip.js';

const decodeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&');

// <si> yoki <is> ichidagi barcha <t> matnlarini birlashtiradi (formatlangan qismlar ham).
const textOf = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decodeXml(m[1])).join('');

// "AB12" -> 27 (0 dan boshlanadigan ustun raqami)
function colIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function xlsxToRows(buf) {
  const wb = readZipEntry(buf, 'xl/workbook.xml');
  if (!wb) throw new Error('Excel fayli oʻqilmadi. Faylni .xlsx formatida saqlang');
  // Birinchi varaqning fayl yo'li
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const firstSheet = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb.toString('utf8'));
  const rels = readZipEntry(buf, 'xl/_rels/workbook.xml.rels');
  if (firstSheet && rels) {
    const rel = new RegExp(`<Relationship\\b[^>]*\\bId="${firstSheet[1]}"[^>]*>`).exec(rels.toString('utf8'));
    const target = rel && /Target="([^"]+)"/.exec(rel[0])?.[1];
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const sheet = readZipEntry(buf, sheetPath);
  if (!sheet) throw new Error('Excel faylida varaq topilmadi');

  const ssXml = readZipEntry(buf, 'xl/sharedStrings.xml')?.toString('utf8') ?? '';
  const shared = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));

  const rows = [];
  for (const rowM of sheet.toString('utf8').matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cellM of rowM[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellM[1];
      const inner = cellM[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const v = /<v>([^<]*)<\/v>/.exec(inner)?.[1];
      let value = '';
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = textOf(inner);
      else if (v !== undefined) value = decodeXml(v);
      const idx = ref ? colIndex(ref) : row.length;
      row[idx] = value.trim();
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}

export function csvToRows(text) {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0];
  const delim = [';', ',', '\t'].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ';');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell.trim()); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

export function fileToRows(name, buf) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.xlsx')) return xlsxToRows(buf);
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return csvToRows(buf.toString('utf8'));
  if (lower.endsWith('.xls')) throw new Error('Eski .xls format oʻqilmaydi. Excel’da «Saqlash» → «Excel kitobi (.xlsx)» qilib saqlang');
  throw new Error('Faqat .xlsx yoki .csv fayl qabul qilinadi');
}
