import { createWriteStream, createReadStream, mkdirSync, statSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { join, extname, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';

export const KINDS = {
  slides: { exts: ['.pdf', '.pptx', '.ppt'], maxBytes: 100 * 1024 * 1024 },
  video: { exts: ['.mp4', '.webm', '.mov'], maxBytes: 1024 * 1024 * 1024 },
  image: { exts: ['.png', '.jpg', '.jpeg', '.webp'], maxBytes: 5 * 1024 * 1024 },
};

// Kichik faylni (masalan .docx) xotiraga o'qiydi, chegaradan oshsa to'xtatadi.
export async function readBody(body, maxBytes) {
  if (!body) throw new UploadError('Fayl boʻsh');
  const chunks = [];
  let size = 0;
  for await (const chunk of Readable.fromWeb(body)) {
    size += chunk.length;
    if (size > maxBytes) throw new UploadError(`Fayl juda katta (chegara ${Math.round(maxBytes / 1048576)} MB)`, 413);
    chunks.push(chunk);
  }
  if (!size) throw new UploadError('Fayl boʻsh');
  return Buffer.concat(chunks);
}

const MIME = {
  '.pdf': 'application/pdf',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export const mimeOf = (name) => MIME[extname(name).toLowerCase()] || 'application/octet-stream';

export class UploadError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// So'rov tanasini diskka oqim bilan yozadi; hajm chegarasidan oshsa to'xtatadi va faylni o'chiradi.
export async function saveUpload(storageDir, kind, originalName, body) {
  const spec = KINDS[kind];
  if (!spec) throw new UploadError('Nomaʼlum fayl turi');
  const ext = extname(originalName).toLowerCase();
  if (!spec.exts.includes(ext)) throw new UploadError(`Ruxsat etilgan formatlar: ${spec.exts.join(', ')}`);
  if (!body) throw new UploadError('Fayl boʻsh');

  const dir = join(storageDir, 'files');
  mkdirSync(dir, { recursive: true });
  const rel = `files/${randomUUID()}${ext}`;
  const abs = join(storageDir, rel);
  const ws = createWriteStream(abs);
  let size = 0;
  try {
    for await (const chunk of Readable.fromWeb(body)) {
      size += chunk.length;
      if (size > spec.maxBytes) {
        throw new UploadError(`Fayl juda katta (chegara ${Math.round(spec.maxBytes / 1048576)} MB)`, 413);
      }
      if (!ws.write(chunk)) await once(ws, 'drain');
    }
    ws.end();
    await finished(ws);
  } catch (err) {
    ws.destroy();
    rmSync(abs, { force: true });
    throw err;
  }
  if (size === 0) {
    rmSync(abs, { force: true });
    throw new UploadError('Fayl boʻsh');
  }
  return { rel, size, mime: mimeOf(originalName) };
}

// storage ichidagi yo'lni xavfsiz absolyut yo'lga aylantiradi.
export function storagePath(storageDir, rel) {
  const root = resolve(storageDir);
  const abs = resolve(root, rel);
  if (!abs.startsWith(root + sep)) throw new Error('Notoʻgʻri fayl yoʻli');
  return abs;
}

export function removeFile(storageDir, rel) {
  if (rel) rmSync(storagePath(storageDir, rel), { force: true });
}

// Faylni beradi, Range so'rovini qo'llab-quvvatlaydi (iPhone'da video shusiz o'ynamaydi).
export function fileResponse(c, abs, { mime, name, download }) {
  let st;
  try {
    st = statSync(abs);
  } catch {
    return c.json({ error: 'Fayl topilmadi' }, 404);
  }
  const headers = {
    'content-type': mime,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=3600',
    'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name || 'fayl')}`,
  };
  const range = c.req.header('range');
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : st.size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : st.size - 1;
    start = Math.max(0, start);
    end = Math.min(end, st.size - 1);
    if (start > end) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${st.size}` } });
    }
    return new Response(Readable.toWeb(createReadStream(abs, { start, end })), {
      status: 206,
      headers: { ...headers, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': String(end - start + 1) },
    });
  }
  return new Response(Readable.toWeb(createReadStream(abs)), {
    status: 200,
    headers: { ...headers, 'content-length': String(st.size) },
  });
}
