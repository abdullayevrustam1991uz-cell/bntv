import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { openDb } from '../src/db.js';
import { seed, setTeacherLogin, syncSchedule } from '../src/seed.js';
import { createApp } from '../src/app.js';
import { extractStudents, baseLogin } from '../src/students.js';
import { xlsxToRows, csvToRows } from '../src/sheet.js';

let app, db, teacher, groupId;

// Bir nechta faylli ZIP (xlsx sinovi uchun).
function makeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name);
    const raw = Buffer.from(content);
    const data = deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  const n = Object.keys(files).length;
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(n, 8); eocd.writeUInt16LE(n, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

// Excel saqlaganidek: umumiy satrlar (sharedStrings) va raqamli katakchalar.
function makeXlsx(rows) {
  const strings = [];
  const sIdx = (s) => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const col = (j) => String.fromCharCode(65 + j);
  const sheetRows = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => (v === '' ? '' : typeof v === 'number'
    ? `<c r="${col(j)}${i + 1}"><v>${v}</v></c>`
    : `<c r="${col(j)}${i + 1}" t="s"><v>${sIdx(v)}</v></c>`)).join('')}</row>`).join('');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return makeZip({
    'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Varaq1" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`,
    'xl/sharedStrings.xml': `<sst>${strings.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`,
  });
}

async function login(lg, pw) {
  const res = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: lg, password: pw }) });
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const json = (method, path, cookie, body = {}) =>
  app.request(path, { method, headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const upload = (path, cookie, name, bytes) => app.request(path, {
  method: 'POST',
  headers: { cookie, 'x-bntv-upload': '1', 'x-filename': encodeURIComponent(name), 'content-type': 'application/octet-stream' },
  body: bytes,
});

before(async () => {
  db = openDb(':memory:');
  seed(db, { teacherPassword: 'oqituvchi-parol' }); // sinov talabalarisiz
  app = createApp(db, { storageDir: process.cwd() });
  teacher = (await login('ibrohimov', 'oqituvchi-parol')).cookie;
  groupId = db.prepare("SELECT id FROM groups WHERE name = 'BI-224'").get().id;
});

test('login ism-familiyadan yasaladi, kirill lotinga oʻtadi', () => {
  assert.equal(baseLogin('Abdullayev Sardor Akmal oʻgʻli'), 'abdullayev.s');
  assert.equal(baseLogin('Ғофуров Шерзод'), 'gofurov.s');
  assert.equal(baseLogin('Qoʻchqorova Gʻulora'), 'qochqorova.g');
});

test('xlsx: sarlavha topiladi, tartib raqami va boʻsh qatorlar tashlanadi', () => {
  const rows = xlsxToRows(makeXlsx([
    ['BI-224 guruhi talabalari roʻyxati'],
    [],
    ['№', 'F.I.Sh.', 'Guruh'],
    [1, 'Abdullayev Sardor', 'BI-224'],
    [2, 'Karimova Dilnoza', 'BI-224'],
    ['', '', ''],
    [3, 'Toshmatov Jasur', 'BI-224'],
  ]));
  const { students } = extractStudents(rows);
  assert.deepEqual(students.map((s) => s.full_name), ['Abdullayev Sardor', 'Karimova Dilnoza', 'Toshmatov Jasur']);
  assert.equal(students[0].group, 'BI-224');
});

test('alohida Familiya / Ism / Otasining ismi ustunlari birlashtiriladi', () => {
  const { students } = extractStudents(csvToRows('﻿T/r;Familiya;Ism;Otasining ismi\n1;Yusupova;Malika;Anvar qizi\n'));
  assert.equal(students[0].full_name, 'Yusupova Malika Anvar qizi');
});

test('sarlavhasiz roʻyxat ham oʻqiladi, ogohlantirish bilan', () => {
  const { students, warnings } = extractStudents(csvToRows('1,Rahimov Bobur\n2,Ergasheva Nodira\n'));
  assert.equal(students.length, 2);
  assert.match(warnings[0], /Sarlavha topilmadi/);
});

test('import: koʻrib chiqish hech narsa saqlamaydi, tasdiqlash login va parol beradi', async () => {
  const file = makeXlsx([['F.I.Sh', 'Guruh'], ['Abdullayev Sardor', 'BI-224'], ['Abdullayev Sanjar', 'BI-224'], ['Begzod Boshqa', 'BI-324']]);
  const parsed = await (await upload(`/api/groups/${groupId}/students/parse`, teacher, 'royxat.xlsx', file)).json();
  assert.equal(parsed.students.length, 2);
  assert.match(parsed.warnings.join(' '), /BI-324/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'student'").get().n, 0);

  const res = await json('POST', `/api/groups/${groupId}/students`, teacher, { students: parsed.students });
  assert.equal(res.status, 201);
  const { created } = await res.json();
  assert.deepEqual(created.map((s) => s.login), ['abdullayev.s', 'abdullayev.s2']);
  assert.ok(created.every((s) => s.password.length >= 8));

  // Parol bazada ochiq saqlanmaydi, talaba shu parol bilan kiradi va o'z guruhini ko'radi
  const row = db.prepare('SELECT password_hash FROM users WHERE login = ?').get('abdullayev.s');
  assert.ok(!row.password_hash.includes(created[0].password));
  const s = await login('abdullayev.s', created[0].password);
  assert.equal(s.status, 200);
  const me = await (await app.request('/api/me', { headers: { cookie: s.cookie } })).json();
  assert.equal(me.user.group_name, 'BI-224');
});

test('qayta import qilinganda bor talabalar takrorlanmaydi', async () => {
  const res = await json('POST', `/api/groups/${groupId}/students`, teacher, {
    students: [{ full_name: 'Abdullayev Sardor' }, { full_name: 'Yangi Talaba' }],
  });
  const body = await res.json();
  assert.deepEqual(body.skipped, ['Abdullayev Sardor']);
  assert.equal(body.created.length, 1);
});

test('eski .xls va notoʻgʻri fayl tushunarli xato beradi', async () => {
  const xls = await upload(`/api/groups/${groupId}/students/parse`, teacher, 'eski.xls', Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
  assert.equal(xls.status, 400);
  assert.match((await xls.json()).error, /\.xlsx/);
});

test('parolni yangilash eski parol va sessiyani bekor qiladi', async () => {
  const u = db.prepare("SELECT id FROM users WHERE login = 'abdullayev.s'").get();
  const before = db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id = ?').get(u.id).n;
  assert.ok(before > 0);
  const r = await (await json('POST', `/api/users/${u.id}/reset-password`, teacher)).json();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id = ?').get(u.id).n, 0);
  assert.equal((await login('abdullayev.s', r.password)).status, 200);
});

test('faolsizlantirilgan talaba kira olmaydi, roʻyxatda qoladi', async () => {
  const u = db.prepare("SELECT id FROM users WHERE login = 'abdullayev.s2'").get();
  const pw = (await (await json('POST', `/api/users/${u.id}/reset-password`, teacher)).json()).password;
  await json('PATCH', `/api/users/${u.id}`, teacher, { active: false });
  assert.equal((await login('abdullayev.s2', pw)).status, 401);
  const list = await (await app.request(`/api/groups/${groupId}/students`, { headers: { cookie: teacher } })).json();
  assert.ok(list.students.some((s) => s.login === 'abdullayev.s2' && s.active === 0));
});

test('talaba butunlay oʻchiriladi: natijalari va progressi ham; guruh boʻyicha hammasi', async () => {
  const add = await (await json('POST', `/api/groups/${groupId}/students`, teacher, { students: [{ full_name: 'Oʻchiriladigan Bir' }, { full_name: 'Oʻchiriladigan Ikki' }] })).json();
  const [a] = add.created;
  const s = (await login(a.login, a.password)).cookie;
  const topic = db.prepare('SELECT topic_id FROM group_lessons WHERE group_id = ? LIMIT 1').get(groupId).topic_id;
  await json('POST', `/api/topics/${topic}/complete`, s);
  const uid = db.prepare('SELECT id FROM users WHERE login = ?').get(a.login).id;
  assert.equal(db.prepare('SELECT COUNT(*) n FROM progress WHERE user_id = ?').get(uid).n, 1);

  // Talaba o'zini ham, boshqani ham o'chira olmaydi
  assert.equal((await json('DELETE', `/api/users/${uid}`, s)).status, 403);
  assert.equal((await json('DELETE', `/api/groups/${groupId}/students`, s)).status, 403);
  // O'qituvchini bu yo'l bilan o'chirib bo'lmaydi
  const tid = db.prepare("SELECT id FROM users WHERE role = 'teacher'").get().id;
  assert.equal((await json('DELETE', `/api/users/${tid}`, teacher)).status, 404);

  assert.equal((await json('DELETE', `/api/users/${uid}`, teacher)).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM progress WHERE user_id = ?').get(uid).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id = ?').get(uid).n, 0);
  assert.equal((await login(a.login, a.password)).status, 401);

  // Guruh bo'yicha: faqat o'sha guruh talabalari o'chadi
  const other = db.prepare("SELECT id FROM groups WHERE name = 'BI-324'").get().id;
  await json('POST', `/api/groups/${other}/students`, teacher, { students: [{ full_name: 'Boshqa Guruh' }, { full_name: 'Yana Biri' }] });
  const keep = db.prepare("SELECT COUNT(*) n FROM users WHERE group_id = ? AND role = 'student'").get(groupId).n;
  assert.ok(keep > 0);
  const r = await (await json('DELETE', `/api/groups/${other}/students`, teacher)).json();
  assert.equal(r.deleted, 2);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE group_id = ? AND role = 'student'").get(other).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE group_id = ? AND role = 'student'").get(groupId).n, keep);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'teacher'").get().n, 1);
});

test('oʻqituvchi logini sozlamadan oʻzgaradi, parol saqlanadi, band login olinmaydi', async () => {
  const d = openDb(':memory:');
  seed(d, { teacherPassword: 'oqituvchi-parol' });
  assert.equal(setTeacherLogin(d, 'Rustam'), 'changed');
  assert.equal(setTeacherLogin(d, 'rustam'), 'same');
  assert.equal(setTeacherLogin(d, 'a b'), 'invalid');
  d.prepare("INSERT INTO users (role, login, password_hash, full_name, group_id) VALUES ('student', 'band.login', 'x', 'X', (SELECT id FROM groups LIMIT 1))").run();
  assert.equal(setTeacherLogin(d, 'band.login'), 'taken');
  const a = createApp(d, { storageDir: process.cwd() });
  const res = await a.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'rustam', password: 'oqituvchi-parol' }) });
  assert.equal(res.status, 200);
  d.close();
});

test('yangi rasmiy jadval bazaga faqat manba oʻzgarganda yoziladi', () => {
  const d = openDb(':memory:');
  seed(d, { teacherPassword: 'oqituvchi-parol' });
  assert.deepEqual(syncSchedule(d), []); // seed JSON bilan bir xil
  const slot = d.prepare("SELECT id FROM schedule_slots WHERE code = 'k-a-424'").get().id;
  const times = () => d.prepare('SELECT weekday, pair_num FROM slot_times WHERE slot_id = ? ORDER BY weekday').all(slot).map((t) => `${t.weekday}-${t.pair_num}`);
  const json = times();
  // Eski jadval (boshqa manba) va o'qituvchi qo'lda o'zgartirgan vaqt
  d.prepare("UPDATE schedule_slots SET source = 'eski', first_date = '2026-11-02' WHERE id = ?").run(slot);
  d.prepare('DELETE FROM slot_times WHERE slot_id = ?').run(slot);
  d.prepare('INSERT INTO slot_times (slot_id, weekday, pair_num) VALUES (?, 2, 4), (?, 6, 3)').run(slot, slot);
  assert.deepEqual(syncSchedule(d), ['k-a-424']);
  assert.deepEqual(times(), json);
  assert.equal(d.prepare('SELECT first_date FROM schedule_slots WHERE id = ?').get(slot).first_date, '2026-11-02');
  // Ikkinchi marta: hech narsa o'zgarmaydi, qo'lda qilingan o'zgarish saqlanadi
  d.prepare('UPDATE slot_times SET pair_num = 1 WHERE slot_id = ?').run(slot);
  assert.deepEqual(syncSchedule(d), []);
  assert.notDeepEqual(times(), json);
  d.close();
});

test('talaba boshqa talabalarni koʻra olmaydi va qoʻsha olmaydi', async () => {
  const u = db.prepare("SELECT id FROM users WHERE login = 'abdullayev.s'").get();
  const pw = (await (await json('POST', `/api/users/${u.id}/reset-password`, teacher)).json()).password;
  const s = (await login('abdullayev.s', pw)).cookie;
  assert.equal((await app.request(`/api/groups/${groupId}/students`, { headers: { cookie: s } })).status, 403);
  assert.equal((await json('POST', `/api/groups/${groupId}/students`, s, { students: [{ full_name: 'X Y' }] })).status, 403);
});
