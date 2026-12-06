import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
import { openDb } from '../src/db.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/app.js';
import { parseQuestions } from '../src/tests.js';
import { docxToText } from '../src/zip.js';

let app, creds, db, storageDir, teacher;

async function login(login, password) {
  const res = await app.request('/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }),
  });
  return res.headers.get('set-cookie')?.split(';')[0];
}
const student = (group) => creds.students.find((s) => s.group === group);
const loginStudent = (group) => login(student(group).login, student(group).password);
const get = (path, cookie) => app.request(path, { headers: { cookie } });
const json = (method, path, cookie, body = {}) =>
  app.request(path, { method, headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const upload = (path, cookie, name, bytes) => app.request(path, {
  method: 'POST',
  headers: { cookie, 'x-bntv-upload': '1', 'x-filename': encodeURIComponent(name), 'content-type': 'application/octet-stream' },
  body: bytes,
});
const topicId = (num) => db.prepare('SELECT id FROM topics WHERE num = ?').get(num).id;
const testOf = (num, lang = 'uz') => db.prepare("SELECT * FROM tests WHERE kind = 'joriy' AND topic_id = ? AND lang = ?").get(topicId(num), lang);
const SETTINGS = { lang: 'uz', minutes: 60, attempts: 2, max_score: 2, question_count: 10, show_answers: false, status: 'published' };

// Sinov uchun minimal .docx (ZIP) yasash.
function makeDocx(paragraphs) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="x"><w:body>${paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`;
  const name = Buffer.from('word/document.xml');
  const raw = Buffer.from(xml);
  const data = deflateRawSync(raw);
  const crc = crc32(raw);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42);
  const cdOffset = 30 + name.length + data.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(46 + name.length, 12); eocd.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, name, data, central, name, eocd]);
}

// Urinishdagi har savolga to'g'ri javobni bazadan topib belgilaydi.
async function answerAll(cookie, attempt, { correct = true } = {}) {
  for (const q of attempt.questions) {
    const right = db.prepare('SELECT id FROM options WHERE question_id = ? AND is_correct = 1').get(q.question_id).id;
    const pick = correct ? right : q.options.find((o) => o.id !== right).id;
    const res = await json('PUT', `/api/attempts/${attempt.id}/answer`, cookie, { position: q.position, option_id: pick });
    assert.equal(res.status, 200);
  }
}

before(async () => {
  db = openDb(':memory:');
  creds = seed(db, { demo: true, teacherPassword: 'oqituvchi-parol' });
  storageDir = mkdtempSync(join(tmpdir(), 'bntv-tests-'));
  app = createApp(db, { storageDir });
  teacher = await login('ibrohimov', 'oqituvchi-parol');
});

after(() => rmSync(storageDir, { recursive: true, force: true }));

test('import formati: xatolar aniq koʻrsatiladi', () => {
  assert.throws(() => parseQuestions('?Savol\n-a\n-b'), /birorta ham toʻgʻri javob/);
  assert.throws(() => parseQuestions('?Savol\n+a\n+b'), /bir nechta/);
  assert.throws(() => parseQuestions('+a'), /savol boʻlishi kerak/);
  const qs = parseQuestions('?Radioaktivlikni kim\nkashf etgan?\n+Anri Bekkerel\n−Rentgen\n-Bor\n\n?Ikkinchi\n-x\n+y');
  assert.equal(qs.length, 2);
  assert.equal(qs[0].text, 'Radioaktivlikni kim kashf etgan?');
  assert.deepEqual(qs[1].options.map((o) => o.correct), [false, true]);
});

test('docx dan matn olinadi', () => {
  assert.equal(docxToText(makeDocx(['?Savol & belgi', '+Ha', '-Yoʻq'])), '?Savol & belgi\n+Ha\n-Yoʻq\n');
});

test('maʼruza matni Word fayldan olinadi, lekin oʻzi saqlanmaydi', async () => {
  const id = topicId(5);
  const r = await upload(`/api/topics/${id}/lecture/extract`, teacher, 'maruza.docx', makeDocx(['1. Kirish', '', '  Rentgen   apparati & skaner  ', 'Xulosa']));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).text, '1. Kirish\n\nRentgen apparati & skaner\n\nXulosa');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM materials WHERE topic_id = ? AND kind = 'lecture'").get(id).n, 0);

  const doc = await upload(`/api/topics/${id}/lecture/extract`, teacher, 'eski.doc', Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
  assert.equal(doc.status, 400);
  assert.match((await doc.json()).error, /\.docx/);
  const pdf = await upload(`/api/topics/${id}/lecture/extract`, teacher, 'a.pdf', Buffer.from('%PDF-1.4'));
  assert.match((await pdf.json()).error, /Taqdimot/);
  const broken = await upload(`/api/topics/${id}/lecture/extract`, teacher, 'buzuq.docx', Buffer.from('bu zip emas'));
  assert.equal(broken.status, 400);

  const s = await loginStudent('BI-224');
  assert.equal((await upload(`/api/topics/${id}/lecture/extract`, s, 'maruza.docx', makeDocx(['x']))).status, 403);
});

test('mavzuning barcha savollari bir tugma bilan oʻchadi, test qoralamaga qaytadi', async () => {
  const id = topicId(4);
  const lang = 'uz';
  const n = db.prepare('SELECT COUNT(*) n FROM questions WHERE topic_id = ? AND lang = ? AND archived = 0').get(id, lang).n;
  assert.ok(n > 0);
  db.prepare("UPDATE tests SET status = 'published' WHERE kind = 'joriy' AND topic_id = ? AND lang = ?").run(id, lang);
  const s = await loginStudent('BI-224');
  assert.equal((await json('DELETE', `/api/topics/${id}/questions?lang=${lang}`, s)).status, 403);
  const r = await (await json('DELETE', `/api/topics/${id}/questions?lang=${lang}`, teacher)).json();
  assert.equal(r.deleted, n);
  assert.equal(r.unpublished, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM questions WHERE topic_id = ? AND lang = ? AND archived = 0').get(id, lang).n, 0);
  // Boshqa mavzu savollariga tegilmaydi
  assert.ok(db.prepare('SELECT COUNT(*) n FROM questions WHERE topic_id = ? AND archived = 0').get(topicId(9)).n > 0);
});

test('oʻqituvchi savol qoʻshadi, matn va Word fayldan import qiladi', async () => {
  const id = topicId(6);
  const one = await json('POST', `/api/topics/${id}/questions`, teacher, {
    lang: 'uz', text: 'Radiostansiya nima?', options: [{ text: 'Aloqa vositasi', correct: true }, { text: 'Tarozi' }],
  });
  assert.equal(one.status, 201);
  const bad = await json('POST', `/api/topics/${id}/questions`, teacher, { lang: 'uz', text: 'X', options: [{ text: 'a' }, { text: 'b' }] });
  assert.equal(bad.status, 400);

  const imp = await json('POST', `/api/topics/${id}/questions/import`, teacher, { lang: 'uz', text: '?A\n+1\n-2\n?B\n-1\n+2' });
  assert.deepEqual(await imp.json(), { added: 2 });
  const broken = await json('POST', `/api/topics/${id}/questions/import`, teacher, { lang: 'uz', text: '?A\n+1\n-2\n?B\n-1\n-2' });
  assert.equal(broken.status, 400);

  const docx = await upload(`/api/topics/${id}/questions/import?lang=ru`, teacher, 'test.docx', makeDocx(['?Вопрос', '+Да', '-Нет']));
  assert.deepEqual(await docx.json(), { added: 1 });

  const bank = await (await get(`/api/topics/${id}/questions?lang=uz`, teacher)).json();
  assert.equal(bank.questions.length, 3); // xato import hech narsa qo'shmagan
});

test('bankda savol yetmasa test eʼlon qilinmaydi', async () => {
  const res = await json('PUT', `/api/topics/${topicId(6)}/test`, teacher, SETTINGS);
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /kamida 10/);
});

test('qoralama test talabaga ochilmaydi', async () => {
  const s = await loginStudent('BI-224');
  assert.equal((await json('POST', `/api/tests/${testOf(3).id}/start`, s)).status, 404);
});

test('talaba testni yechadi: toʻgʻri javoblar yuborilmaydi, server baholaydi', async () => {
  assert.equal((await json('PUT', `/api/topics/${topicId(3)}/test`, teacher, SETTINGS)).status, 200);
  const s = await loginStudent('BI-224');
  const res = await json('POST', `/api/tests/${testOf(3).id}/start`, s);
  assert.equal(res.status, 201);
  const raw = await res.text();
  assert.doesNotMatch(raw, /is_correct|"correct"/);
  const { attempt } = JSON.parse(raw);
  assert.equal(attempt.questions.length, 10);
  assert.ok(Date.parse(attempt.deadline_at) - Date.parse(attempt.started_at) === 60 * 60_000);

  // Qayta boshlash o'sha urinishni qaytaradi
  const again = await (await json('POST', `/api/tests/${testOf(3).id}/start`, s)).json();
  assert.equal(again.attempt.id, attempt.id);

  // Boshqa savolning varianti qabul qilinmaydi
  const foreign = attempt.questions[1].options[0].id;
  assert.equal((await json('PUT', `/api/attempts/${attempt.id}/answer`, s, { position: 1, option_id: foreign })).status, 400);

  await answerAll(s, attempt);
  await json('POST', `/api/attempts/${attempt.id}/blur`, s);
  const done = (await (await json('POST', `/api/attempts/${attempt.id}/submit`, s)).json()).attempt;
  assert.equal(done.score, 2);
  assert.equal(done.correct_count, 10);
  assert.equal(done.tab_switches, 1);
  assert.deepEqual(done.questions, []); // show_answers o'chiq

  // Yakunlangandan keyin javob o'zgartirilmaydi
  assert.equal((await json('PUT', `/api/attempts/${attempt.id}/answer`, s, { position: 1, option_id: null })).status, 409);
});

test('urinishlar soni cheklangan, oʻqituvchi qoʻshimcha urinish bera oladi', async () => {
  const s = await loginStudent('BI-224');
  const t = testOf(3);
  const second = (await (await json('POST', `/api/tests/${t.id}/start`, s)).json()).attempt;
  await answerAll(s, second, { correct: false });
  const r = (await (await json('POST', `/api/attempts/${second.id}/submit`, s)).json()).attempt;
  assert.equal(r.score, 0);
  assert.equal((await json('POST', `/api/tests/${t.id}/start`, s)).status, 409);

  const list = await (await get('/api/tests', s)).json();
  assert.equal(list.tests.find((x) => x.id === t.id).best_score, 2); // eng yuqori natija hisoblanadi

  assert.equal((await json('DELETE', `/api/attempts/${second.id}`, teacher)).status, 200);
  assert.equal((await json('POST', `/api/tests/${t.id}/start`, s)).status, 201);
});

test('vaqt tugagan urinish avtomatik baholanadi, kech javob qabul qilinmaydi', async () => {
  const s = await loginStudent('BI-224');
  const list = await (await get('/api/tests', s)).json();
  const attemptId = list.tests.find((x) => x.id === testOf(3).id).active_attempt;
  const a = (await (await get(`/api/attempts/${attemptId}`, s)).json()).attempt;
  await json('PUT', `/api/attempts/${a.id}/answer`, s, { position: 1, option_id: a.questions[0].options[0].id });
  db.prepare('UPDATE attempts SET deadline_at = ? WHERE id = ?').run(new Date(Date.now() - 60_000).toISOString(), a.id);
  assert.equal((await json('PUT', `/api/attempts/${a.id}/answer`, s, { position: 2, option_id: a.questions[1].options[0].id })).status, 409);
  const after = (await (await get(`/api/attempts/${a.id}`, s)).json()).attempt;
  assert.ok(after.submitted_at);
  assert.ok(after.correct_count <= 1);
});

test('talaba boshqa talabaning urinishini koʻra olmaydi', async () => {
  const other = await loginStudent('BI-324');
  const any = db.prepare('SELECT id FROM attempts LIMIT 1').get().id;
  assert.equal((await get(`/api/attempts/${any}`, other)).status, 404);
  assert.equal((await json('POST', `/api/attempts/${any}/submit`, other)).status, 404);
});

test('ruxsat berilsa natijada toʻgʻri javoblar koʻrsatiladi', async () => {
  await json('PUT', `/api/topics/${topicId(3)}/test`, teacher, { ...SETTINGS, show_answers: true, attempts: 5 });
  const s = await loginStudent('BI-424');
  const a = (await (await json('POST', `/api/tests/${testOf(3).id}/start`, s)).json()).attempt;
  await answerAll(s, a);
  const done = (await (await json('POST', `/api/attempts/${a.id}/submit`, s)).json()).attempt;
  assert.equal(done.questions.length, 10);
  assert.ok(done.questions.every((q) => q.is_right && q.options.some((o) => o.correct)));
});

test('natijalar va savollar tahlili, CSV eksport', async () => {
  const group = db.prepare("SELECT id FROM groups WHERE name = 'BI-224'").get().id;
  const t = testOf(3);
  const r = await (await get(`/api/tests/${t.id}/results?group=${group}`, teacher)).json();
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].best_score, 2);
  assert.equal(r.rows[0].percent, 100);
  assert.ok(r.analysis.length >= 10);
  assert.ok(r.analysis.every((q) => q.wrong_percent >= 0 && q.wrong_percent <= 100));

  const csv = await get(`/api/tests/${t.id}/results.csv?group=${group}`, teacher);
  const bytes = Buffer.from(await csv.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // Excel UTF-8 ni tanishi uchun BOM
  const text = bytes.toString('utf8');
  assert.match(text, /Talaba;Login;Urinishlar/);
  assert.match(text, /;2;2;100%;/);

  const s = await loginStudent('BI-224');
  assert.equal((await get(`/api/tests/${t.id}/results?group=${group}`, s)).status, 403);
});

test('ishlatilgan savol oʻchirilganda arxivlanadi, natijalar saqlanadi', async () => {
  const used = db.prepare('SELECT question_id FROM attempt_answers LIMIT 1').get().question_id;
  const res = await (await json('DELETE', `/api/questions/${used}`, teacher)).json();
  assert.equal(res.archived, true);
  const bank = await (await get(`/api/topics/${topicId(3)}/questions?lang=uz`, teacher)).json();
  assert.equal(bank.questions.length, 9);
  const group = db.prepare("SELECT id FROM groups WHERE name = 'BI-224'").get().id;
  assert.equal((await get(`/api/tests/${testOf(3).id}/results?group=${group}`, teacher)).status, 200);
});

test('savol rasmi faqat oʻqituvchiga va oʻsha savol tushgan talabaga beriladi', async () => {
  const q = db.prepare("SELECT q.id FROM questions q JOIN topics t ON t.id = q.topic_id WHERE t.num = 9 LIMIT 1").get().id;
  assert.equal((await upload(`/api/questions/${q}/image`, teacher, 'rentgen.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))).status, 200);
  assert.equal((await upload(`/api/questions/${q}/image`, teacher, 'rentgen.exe', 'x')).status, 400);
  assert.equal((await get(`/api/questions/${q}/image`, teacher)).headers.get('content-type'), 'image/png');
  const s = await loginStudent('BI-223');
  assert.equal((await get(`/api/questions/${q}/image`, s)).status, 404);
});
