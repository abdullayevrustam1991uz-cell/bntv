import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/app.js';

let app, creds, db, storageDir;

before(() => {
  db = openDb(':memory:');
  creds = seed(db, { demo: true, teacherPassword: 'oqituvchi-parol' });
  storageDir = mkdtempSync(join(tmpdir(), 'bntv-test-'));
  app = createApp(db, { storageDir });
});

after(() => rmSync(storageDir, { recursive: true, force: true }));

async function login(login, password) {
  const res = await app.request('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  return { res, cookie };
}

const get = (path, cookie) => app.request(path, { headers: cookie ? { cookie } : {} });
const student = (group) => creds.students.find((s) => s.group === group);

test('seed: barcha maʼlumotlar yuklangan', () => {
  assert.equal(db.prepare('SELECT COUNT(*) n FROM topics').get().n, 10);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM groups').get().n, 10);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM questions').get().n, 40);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM options WHERE is_correct = 1').get().n, 40);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM group_lessons gl JOIN groups g ON g.id = gl.group_id WHERE g.name = 'BI-224'").get().n, 16);
});

test('notoʻgʻri parol rad etiladi, toʻgʻrisi kiritadi', async () => {
  assert.equal((await login('ibrohimov', 'xato')).res.status, 401);
  const { res, cookie } = await login('IBROHIMOV', 'oqituvchi-parol');
  assert.equal(res.status, 200);
  assert.match(cookie, /^bntv_sid=/);
  const me = await (await get('/api/me', cookie)).json();
  assert.equal(me.user.role, 'teacher');
});

test('5 ta xato urinishdan keyin login bloklanadi', async () => {
  const s = student('BI-424');
  for (let i = 0; i < 5; i++) await login(s.login, 'xato');
  assert.equal((await login(s.login, s.password)).res.status, 429);
});

test('kirmagan foydalanuvchi API dan maʼlumot ololmaydi', async () => {
  assert.equal((await get('/api/topics')).status, 401);
  assert.equal((await get('/api/schedule')).status, 401);
});

test('talaba faqat oʻz guruhi mavzularini koʻradi', async () => {
  const s = student('YUP-125'); // kuzgi: 1–5-mavzular
  const { cookie } = await login(s.login, s.password);
  const { topics } = await (await get('/api/topics', cookie)).json();
  assert.deepEqual(topics.map((t) => t.num), [1, 2, 3, 4, 5]);

  const topic9 = db.prepare('SELECT id FROM topics WHERE num = 9').get().id;
  assert.equal((await get(`/api/topics/${topic9}`, cookie)).status, 404);
  const topic3 = db.prepare('SELECT id FROM topics WHERE num = 3').get().id;
  assert.equal((await get(`/api/topics/${topic3}`, cookie)).status, 200);
});

test('rus guruhi mavzularni ruscha koʻradi', async () => {
  const s = student('BI-524');
  const { cookie } = await login(s.login, s.password);
  const { topics } = await (await get('/api/topics', cookie)).json();
  assert.equal(topics[0].title, 'Технические средства, применяемые в таможенных органах Республики Узбекистан, значение и назначение технических средств');
});

test('talaba oʻqituvchi API siga kira olmaydi', async () => {
  const s = student('BI-224');
  const { cookie } = await login(s.login, s.password);
  assert.equal((await get('/api/groups', cookie)).status, 403);
});

test('talaba jadvalda faqat oʻz darslarini koʻradi', async () => {
  const s = student('BI-224');
  const { cookie } = await login(s.login, s.password);
  const { slots } = await (await get('/api/schedule', cookie)).json();
  assert.deepEqual(slots.map((x) => x.code).sort(), ['k-a-224', 'k-m-bi']);
});

test('test roʻyxatida toʻgʻri javoblar yoʻq, qoralama testlar talabaga koʻrinmaydi', async () => {
  const s = student('BI-224');
  const { cookie } = await login(s.login, s.password);
  const res = await get('/api/tests', cookie);
  const text = await res.text();
  assert.doesNotMatch(text, /is_correct|togri/);
  assert.deepEqual(JSON.parse(text).tests, []);
});

test('JSON boʻlmagan POST rad etiladi (CSRF himoyasi)', async () => {
  const res = await app.request('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'login=ibrohimov&password=x',
  });
  assert.equal(res.status, 415);
});

test('chiqishdan keyin sessiya ishlamaydi', async () => {
  const { cookie } = await login('ibrohimov', 'oqituvchi-parol');
  await app.request('/api/logout', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' });
  assert.equal((await get('/api/me', cookie)).status, 401);
});

// --- 2-bosqich: materiallar va jadval ---

const topicId = (num) => db.prepare('SELECT id FROM topics WHERE num = ?').get(num).id;
const json = (method, path, cookie, body) =>
  app.request(path, { method, headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const upload = (path, cookie, name, bytes) =>
  app.request(path, {
    method: 'POST',
    headers: { cookie, 'x-bntv-upload': '1', 'x-filename': encodeURIComponent(name), 'content-type': 'application/octet-stream' },
    body: bytes,
  });

test('maʼruza matni saqlanadi va faqat oʻsha tildagi guruhga koʻrinadi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const id = topicId(1);
  assert.equal((await json('PUT', `/api/topics/${id}/lecture`, t.cookie, { lang: 'uz', body: 'Oʻzbekcha matn' })).status, 200);
  assert.equal((await json('PUT', `/api/topics/${id}/lecture`, t.cookie, { lang: 'uz', body: 'Yangilangan matn' })).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM materials WHERE topic_id = ? AND kind = 'lecture'").get(id).n, 1);

  const uz = await login(student('BI-224').login, student('BI-224').password);
  const uzBody = await (await get(`/api/topics/${id}`, uz.cookie)).json();
  assert.equal(uzBody.materials[0].body, 'Yangilangan matn');

  const ru = await login(student('BI-524').login, student('BI-524').password);
  const ruBody = await (await get(`/api/topics/${id}`, ru.cookie)).json();
  assert.equal(ruBody.materials.length, 0);
});

test('talaba material yoza olmaydi', async () => {
  const s = await login(student('BI-324').login, student('BI-324').password);
  assert.equal((await json('PUT', `/api/topics/${topicId(1)}/lecture`, s.cookie, { lang: 'uz', body: 'x' })).status, 403);
  assert.equal((await upload(`/api/topics/${topicId(1)}/files?kind=slides&lang=uz`, s.cookie, 'a.pdf', 'x')).status, 403);
});

test('fayl yuklanadi, ruxsatli talabaga beriladi, boshqa guruhga berilmaydi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const id = topicId(3); // YUP-125 va BI guruhlarida bor
  const res = await upload(`/api/topics/${id}/files?kind=slides&lang=uz`, t.cookie, 'Qidiruv vositalari.pdf', '%PDF-1.4 sinov');
  assert.equal(res.status, 201);
  const { material } = await res.json();
  assert.equal(material.original_name, 'Qidiruv vositalari.pdf');

  const yup = await login(student('YUP-125').login, student('YUP-125').password);
  const ok = await get(`/api/materials/${material.id}/file`, yup.cookie);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'application/pdf');
  assert.equal(await ok.text(), '%PDF-1.4 sinov');

  // Bahorgi BI-223 guruhida 3-mavzu yo'q
  const other = await login(student('BI-223').login, student('BI-223').password);
  assert.equal((await get(`/api/materials/${material.id}/file`, other.cookie)).status, 404);
  assert.equal((await get(`/api/materials/${material.id}/file`)).status, 401);
});

test('notoʻgʻri formatdagi fayl rad etiladi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const res = await upload(`/api/topics/${topicId(3)}/files?kind=slides&lang=uz`, t.cookie, 'virus.exe', 'MZ');
  assert.equal(res.status, 400);
});

test('video Range soʻrovi bilan qismlab beriladi, yangi video eskisini almashtiradi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const id = topicId(4);
  const first = await (await upload(`/api/topics/${id}/files?kind=video&lang=uz`, t.cookie, 'eski.mp4', 'eski-video')).json();
  const { material } = await (await upload(`/api/topics/${id}/files?kind=video&lang=uz`, t.cookie, 'dars.mp4', '0123456789')).json();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM materials WHERE topic_id = ? AND kind = 'video'").get(id).n, 1);
  assert.ok(first.material);
  assert.equal(readdirSync(join(storageDir, 'files')).filter((f) => f.endsWith('.mp4')).length, 1);

  const res = await app.request(`/api/materials/${material.id}/file`, { headers: { cookie: t.cookie, range: 'bytes=2-5' } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await res.text(), '2345');
});

test('YouTube havolasi saqlanadi, notoʻgʻri havola rad etiladi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const id = topicId(5);
  assert.equal((await json('PUT', `/api/topics/${id}/video-url`, t.cookie, { lang: 'uz', url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await json('PUT', `/api/topics/${id}/video-url`, t.cookie, { lang: 'uz', url: 'https://youtu.be/abc' })).status, 200);
  const row = db.prepare("SELECT url FROM materials WHERE topic_id = ? AND kind = 'video'").get(id);
  assert.equal(row.url, 'https://youtu.be/abc');
});

test('material oʻchirilganda fayli ham oʻchadi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const { material } = await (await upload(`/api/topics/${topicId(2)}/files?kind=slides&lang=uz`, t.cookie, 'ochir.pdf', 'x')).json();
  const before = readdirSync(join(storageDir, 'files')).length;
  assert.equal((await json('DELETE', `/api/materials/${material.id}`, t.cookie, {})).status, 200);
  assert.equal(readdirSync(join(storageDir, 'files')).length, before - 1);
});

test('qoralama mavzu talabaga koʻrinmaydi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const id = topicId(2);
  assert.equal((await json('PATCH', `/api/topics/${id}`, t.cookie, { status: 'draft' })).status, 200);
  const s = await login(student('YUP-125').login, student('YUP-125').password);
  const { topics } = await (await get('/api/topics', s.cookie)).json();
  assert.ok(!topics.some((x) => x.id === id));
  assert.equal((await get(`/api/topics/${id}`, s.cookie)).status, 404);
  await json('PATCH', `/api/topics/${id}`, t.cookie, { status: 'published' });
});

test('oʻqituvchi jadvalni sozlaydi, notoʻgʻri qiymat rad etiladi', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const slot = db.prepare("SELECT id FROM schedule_slots WHERE code = 'k-a-224'").get().id;
  assert.equal((await json('PUT', `/api/schedule/slots/${slot}`, t.cookie, { times: [{ weekday: 9, pair: 1 }] })).status, 400);
  assert.equal((await json('PUT', `/api/schedule/slots/${slot}`, t.cookie, { first_date: '2026-13-40' })).status, 400);
  const ok = await json('PUT', `/api/schedule/slots/${slot}`, t.cookie, {
    times: [{ weekday: 4, pair: 3 }, { weekday: 6, pair: 2 }], first_date: '2026-11-05',
  });
  assert.equal(ok.status, 200);
  const { slots, groups } = await (await get('/api/schedule', t.cookie)).json();
  assert.equal(slots.find((s) => s.code === 'k-a-224').first_date, '2026-11-05');
  assert.equal(groups['BI-224'].lessons.length, 16);
});

test('savollar banki faqat oʻqituvchiga, toʻgʻri javob bilan', async () => {
  const t = await login('ibrohimov', 'oqituvchi-parol');
  const body = await (await get(`/api/topics/${topicId(3)}/questions?lang=uz`, t.cookie)).json();
  assert.equal(body.questions.length, 10);
  assert.equal(body.questions[0].options.filter((o) => o.is_correct).length, 1);
  const s = await login(student('BI-224').login, student('BI-224').password);
  assert.equal((await get(`/api/topics/${topicId(3)}/questions?lang=uz`, s.cookie)).status, 403);
});
