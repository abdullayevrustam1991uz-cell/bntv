import { serve } from '@hono/node-server';
import { openDb, dbPath } from './db.js';
import { createApp } from './app.js';
import { seed } from './seed.js';

const port = Number(process.env.PORT) || 3000;
// Serverda reverse proxy (Caddy) orqasida HOST=127.0.0.1 qo'yiladi, tashqaridan to'g'ridan-to'g'ri kirilmaydi.
const hostname = process.env.HOST || '0.0.0.0';
const db = openDb();

// Shell'siz xostingda (Railway) birinchi ishga tushishda baza o'zi yaratiladi.
// O'qituvchi paroli faqat muhit o'zgaruvchisidan olinadi va logga yozilmaydi.
if (process.env.BNTV_AUTO_SEED === '1' && db.prepare('SELECT COUNT(*) AS n FROM topics').get().n === 0) {
  const teacherPassword = process.env.BNTV_TEACHER_PASSWORD || '';
  if (teacherPassword.length < 10) {
    console.error('BNTV_AUTO_SEED=1: BNTV_TEACHER_PASSWORD kamida 10 belgi boʻlishi kerak. Baza yaratilmadi.');
    process.exit(1);
  }
  seed(db, { teacherPassword });
  console.log('Baza birinchi marta yaratildi. Oʻqituvchi: ibrohimov (parol BNTV_TEACHER_PASSWORD dan).');
}
// Serverda HTTPS orqali ishlaganda BNTV_SECURE_COOKIES=1 qo'yiladi.
const app = createApp(db, { secureCookies: process.env.BNTV_SECURE_COOKIES === '1' });

// Muddati o'tgan sessiyalarni tozalash: ishga tushganda va har 6 soatda.
const purgeSessions = () => db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
purgeSessions();
setInterval(purgeSessions, 6 * 3600 * 1000).unref();

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`BNTV server: http://${hostname === '0.0.0.0' ? 'localhost' : hostname}:${info.port} (baza: ${dbPath()})`);
});

// systemd yoki Ctrl+C to'xtatganda: yangi so'rov qabul qilinmaydi, baza toza yopiladi.
let stopping = false;
function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: server to'xtatilmoqda`);
  const force = setTimeout(() => process.exit(0), 10_000);
  force.unref();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeIdleConnections?.();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
