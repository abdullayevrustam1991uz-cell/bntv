// Foydalanuvchiga (masalan, o'qituvchiga) yangi parol berish, serverning o'zida:
//   npm run parol -- ibrohimov
// Parol BNTV_NEW_PASSWORD dan olinadi, bo'lmasa tasodifiy yaratiladi va bir marta ko'rsatiladi.
// Eski sessiyalar bekor qilinadi, blok (5 ta xato urinish) server qayta ishga tushganda yechiladi.
import { openDb } from '../src/db.js';
import { hashPassword, generatePassword } from '../src/auth.js';

const login = String(process.argv[2] || '').trim().toLowerCase();
if (!login) {
  console.error('Foydalanish: npm run parol -- <login>');
  process.exit(1);
}

const db = openDb();
try {
  const user = db.prepare('SELECT id, full_name FROM users WHERE login = ?').get(login);
  if (!user) throw new Error(`Bunday login yoʻq: ${login}`);
  const password = process.env.BNTV_NEW_PASSWORD || generatePassword(12);
  if (password.length < 8) throw new Error('Parol kamida 8 ta belgi boʻlsin');
  db.prepare('UPDATE users SET password_hash = ?, active = 1 WHERE id = ?').run(hashPassword(password), user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  console.log(`${user.full_name} (${login}): yangi parol ${process.env.BNTV_NEW_PASSWORD ? 'oʻrnatildi' : password}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  db.close();
}
