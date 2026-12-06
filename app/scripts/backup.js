// Zaxira nusxa: baza (server ishlab turganda ham xavfsiz, SQLite backup API) va yuklangan fayllar.
//   npm run backup
// Muhit: BNTV_BACKUP_DIR (standart app/backups), BNTV_BACKUP_KEEP (nechta baza nusxasi saqlanadi, standart 30).
// Fayllar storage/files dan backups/files ga ko'chiriladi: faqat yangilari, o'chirilganlari zaxirada qoladi.
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, readdirSync, statSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { APP_DIR, dbPath, storageDir } from '../src/db.js';

const dest = process.env.BNTV_BACKUP_DIR || join(APP_DIR, 'backups');
const keep = Math.max(1, Number(process.env.BNTV_BACKUP_KEEP) || 30);
const pad = (n) => String(n).padStart(2, '0');

async function main() {
  const src = dbPath();
  if (!existsSync(src)) throw new Error(`Baza topilmadi: ${src}`);
  mkdirSync(dest, { recursive: true });

  const d = new Date();
  const name = `bntv-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.db`;
  const target = join(dest, name);

  const source = new DatabaseSync(src, { readOnly: true });
  try {
    await backup(source, target);
  } finally {
    source.close();
  }

  // Nusxa bitta mustaqil fayl bo'lsin (WAL o'chiriladi), keyin tekshiriladi: buzilgan zaxira yo'qdan yomon.
  const check = new DatabaseSync(target);
  check.exec('PRAGMA journal_mode = DELETE');
  const ok = check.prepare('PRAGMA integrity_check').get();
  const users = check.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  check.close();
  if (Object.values(ok)[0] !== 'ok') {
    rmSync(target, { force: true });
    throw new Error('Zaxira nusxa tekshiruvdan oʻtmadi, oʻchirildi');
  }

  // Eski nusxalarni o'chirish (nomi sana bo'yicha tartiblanadi).
  const all = readdirSync(dest).filter((f) => /^bntv-.*\.db$/.test(f)).sort();
  const removed = all.slice(0, Math.max(0, all.length - keep));
  for (const f of removed) rmSync(join(dest, f), { force: true });

  // Yuklangan fayllar: nomi uuid, o'zgarmaydi, shuning uchun faqat yo'qlari ko'chiriladi.
  const filesSrc = join(storageDir(), 'files');
  const filesDest = join(dest, 'files');
  let copied = 0;
  if (existsSync(filesSrc)) {
    mkdirSync(filesDest, { recursive: true });
    for (const f of readdirSync(filesSrc)) {
      const from = join(filesSrc, f);
      const to = join(filesDest, f);
      if (!statSync(from).isFile()) continue;
      if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
      copyFileSync(from, to);
      copied++;
    }
  }

  console.log(`Zaxira tayyor: ${target} (${users} ta foydalanuvchi)`);
  console.log(`Yangi fayllar: ${copied}, oʻchirilgan eski nusxalar: ${removed.length}`);
}

main().catch((err) => {
  console.error('Zaxira xatosi:', err.message);
  process.exitCode = 1;
});
