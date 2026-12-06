// data/*.json dagi ma'lumotlarni bazaga yuklaydi.
//   npm run seed              bo'sh bazaga yuklaydi, o'qituvchi akkauntini yaratadi
//   npm run seed -- --reset   bazani o'chirib, qaytadan yuklaydi
//   npm run seed:demo         + har guruhga bitta sinov talabasi (faqat lokal sinov uchun)
// O'qituvchi paroli BNTV_TEACHER_PASSWORD dan olinadi, bo'lmasa tasodifiy yaratiladi.
import { rmSync, existsSync } from 'node:fs';
import { openDb, dbPath as resolveDbPath } from '../src/db.js';
import { seed } from '../src/seed.js';

const args = new Set(process.argv.slice(2));
const dbPath = resolveDbPath();

if (args.has('--reset')) {
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(dbPath + suffix)) rmSync(dbPath + suffix);
  }
}

const db = openDb(dbPath);
try {
  const res = seed(db, { demo: args.has('--demo'), teacherPassword: process.env.BNTV_TEACHER_PASSWORD });
  console.log(`Baza tayyor: ${dbPath}`);
  console.log(`Oʻqituvchi: login ${res.teacher.login}, parol ${res.teacher.password}`);
  if (res.students.length) {
    console.log('Sinov talabalari (faqat lokal sinov uchun):');
    for (const s of res.students) console.log(`  ${s.group.padEnd(8)} ${s.login.padEnd(16)} ${s.password}`);
  }
  console.log('Parollarni hozir saqlab qoʻying, ular qayta koʻrsatilmaydi.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  db.close();
}
