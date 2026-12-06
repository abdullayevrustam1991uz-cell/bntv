// Test moduli: savollar banki, import, sozlamalar, urinishlar, baholash, natijalar.
// Asosiy qoida: to'g'ri javob (is_correct) talabaga faqat urinish tugagach va o'qituvchi ruxsat bergan bo'lsa yuboriladi.
import { randomInt } from 'node:crypto';
import { tx } from './db.js';
import { saveUpload, readBody, storagePath, removeFile, fileResponse, UploadError } from './files.js';
import { docxToText } from './zip.js';

const LANGS = ['uz', 'ru'];
const ANSWER_GRACE_MS = 15_000; // tarmoq kechikishi uchun
const nowIso = () => new Date().toISOString();

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ?Savol / +To'g'ri / -Noto'g'ri formatidagi matnni tahlil qiladi (HeRo bilan bir xil).
export function parseQuestions(text) {
  const out = [];
  let cur = null;
  let lineNo = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    lineNo++;
    const line = raw.trim();
    if (!line) continue;
    const head = line[0];
    const value = line.slice(1).trim();
    if (head === '?') {
      cur = { text: value, options: [], line: lineNo };
      out.push(cur);
    } else if (['+', '-', '−', '–'].includes(head)) {
      if (!cur) throw new Error(`${lineNo}-qator: javob variantidan oldin ? bilan boshlanadigan savol boʻlishi kerak`);
      cur.options.push({ text: value, correct: head === '+' });
    } else if (cur) {
      // Savol yoki variant bir necha qatorga cho'zilgan bo'lsa, oldingisiga qo'shiladi.
      if (cur.options.length) cur.options[cur.options.length - 1].text += ` ${line}`;
      else cur.text += ` ${line}`;
    } else {
      throw new Error(`${lineNo}-qator: savol ? belgisi bilan boshlanishi kerak`);
    }
  }
  if (!out.length) throw new Error('Savol topilmadi. Har savol ? belgisi bilan boshlansin');
  for (const q of out) validateQuestion(q, `${q.line}-qatordagi savol`);
  return out;
}

function validateQuestion(q, where = 'Savol') {
  const short = q.text ? `“${q.text.slice(0, 40)}”` : '';
  if (!q.text) throw new Error(`${where}: savol matni boʻsh`);
  if (q.text.length > 4000) throw new Error(`${where} ${short}: matn juda uzun`);
  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) {
    throw new Error(`${where} ${short}: 2 tadan 6 tagacha variant boʻlishi kerak`);
  }
  if (q.options.some((o) => !String(o.text || '').trim())) throw new Error(`${where} ${short}: boʻsh variant bor`);
  const correct = q.options.filter((o) => o.correct).length;
  if (correct !== 1) throw new Error(`${where} ${short}: ${correct ? 'bir nechta' : 'birorta ham'} toʻgʻri javob (+) ${correct ? 'bor' : 'yoʻq'}, faqat bitta boʻlishi kerak`);
}

export function registerTestRoutes(app, db, { auth, teacher, storageDir, studentTopicIds }) {
  // ---------- Yordamchilar ----------
  const topicExists = (id) => !!db.prepare('SELECT 1 FROM topics WHERE id = ?').get(id);
  const bankSize = (topicId, lang) => db.prepare('SELECT COUNT(*) n FROM questions WHERE topic_id = ? AND lang = ? AND archived = 0').get(topicId, lang).n;

  function insertQuestions(topicId, lang, list) {
    const insQ = db.prepare('INSERT INTO questions (topic_id, lang, text) VALUES (?, ?, ?)');
    const insO = db.prepare('INSERT INTO options (question_id, position, text, is_correct) VALUES (?, ?, ?, ?)');
    return tx(db, () => list.map((q) => {
      const qid = Number(insQ.run(topicId, lang, q.text.trim()).lastInsertRowid);
      q.options.forEach((o, i) => insO.run(qid, i + 1, String(o.text).trim(), o.correct ? 1 : 0));
      return qid;
    }));
  }

  function questionsWithOptions(where, ...params) {
    const qs = db.prepare(`SELECT id, text, (image_path IS NOT NULL) AS has_image FROM questions WHERE ${where} ORDER BY id`).all(...params);
    const opts = db.prepare('SELECT id, text, is_correct FROM options WHERE question_id = ? ORDER BY position');
    return qs.map((q) => ({ ...q, options: opts.all(q.id) }));
  }

  // Muddati o'tgan, topshirilmagan urinishlarni baholab yopadi.
  function grade(attemptId, submittedAt) {
    const a = db.prepare('SELECT a.*, t.max_score FROM attempts a JOIN tests t ON t.id = a.test_id WHERE a.id = ?').get(attemptId);
    if (!a || a.submitted_at) return;
    const rows = db.prepare(`SELECT o.is_correct FROM attempt_answers aa LEFT JOIN options o ON o.id = aa.chosen_option_id
                             WHERE aa.attempt_id = ?`).all(attemptId);
    const correct = rows.filter((r) => r.is_correct === 1).length;
    const score = rows.length ? Math.round((correct / rows.length) * a.max_score * 100) / 100 : 0;
    const at = submittedAt < a.deadline_at ? submittedAt : a.deadline_at;
    db.prepare('UPDATE attempts SET submitted_at = ?, correct_count = ?, score = ? WHERE id = ? AND submitted_at IS NULL')
      .run(at, correct, score, attemptId);
  }

  function closeExpired() {
    const cutoff = new Date(Date.now() - ANSWER_GRACE_MS).toISOString();
    for (const r of db.prepare('SELECT id, deadline_at FROM attempts WHERE submitted_at IS NULL AND deadline_at < ?').all(cutoff)) {
      grade(r.id, r.deadline_at);
    }
  }

  // Talaba ko'radigan urinish: savollar va variantlar urinishdagi tartibda, to'g'ri javobsiz.
  function attemptView(attemptId) {
    const a = db.prepare(`SELECT a.*, t.title, t.minutes, t.max_score, t.show_answers, t.topic_id
                          FROM attempts a JOIN tests t ON t.id = a.test_id WHERE a.id = ?`).get(attemptId);
    const answers = db.prepare(`SELECT aa.position, aa.question_id, aa.option_order, aa.chosen_option_id, q.text,
                                       (q.image_path IS NOT NULL) AS has_image
                                FROM attempt_answers aa JOIN questions q ON q.id = aa.question_id
                                WHERE aa.attempt_id = ? ORDER BY aa.position`).all(attemptId);
    const opt = db.prepare('SELECT id, text, is_correct FROM options WHERE id = ?');
    const done = !!a.submitted_at;
    const reveal = done && a.show_answers === 1;
    const questions = answers.map((r) => {
      const options = JSON.parse(r.option_order).map((id) => {
        const o = opt.get(id);
        return reveal ? { id: o.id, text: o.text, correct: o.is_correct === 1 } : { id: o.id, text: o.text };
      });
      const q = { position: r.position, question_id: r.question_id, text: r.text, has_image: r.has_image, options, chosen: r.chosen_option_id };
      if (done) q.is_right = r.chosen_option_id ? opt.get(r.chosen_option_id)?.is_correct === 1 : false;
      return q;
    });
    return {
      id: a.id, test_id: a.test_id, topic_id: a.topic_id, title: a.title, minutes: a.minutes, max_score: a.max_score,
      started_at: a.started_at, deadline_at: a.deadline_at, submitted_at: a.submitted_at, server_now: nowIso(),
      score: a.score, correct_count: a.correct_count, total: questions.length, tab_switches: a.tab_switches,
      // Ruxsat bo'lmasa savollar umuman qaytarilmaydi: qaysi javob xato ekanini bilish ham keyingi urinishda yordam beradi.
      show_answers: reveal, questions: done && !reveal ? [] : questions,
    };
  }

  // Talabaning o'z urinishi; boshqa birovniki bo'lsa null.
  function ownAttempt(c) {
    const user = c.get('user');
    const a = db.prepare('SELECT * FROM attempts WHERE id = ?').get(Number(c.req.param('id')));
    if (!a || (user.role === 'student' && a.user_id !== user.id)) return null;
    return a;
  }

  // ---------- Savollar banki (o'qituvchi) ----------
  app.get('/api/topics/:id/questions', teacher, (c) => {
    const id = Number(c.req.param('id'));
    const lang = c.req.query('lang');
    if (!LANGS.includes(lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
    const test = db.prepare("SELECT * FROM tests WHERE kind = 'joriy' AND topic_id = ? AND lang = ?").get(id, lang) ?? null;
    return c.json({ test, questions: questionsWithOptions('topic_id = ? AND lang = ? AND archived = 0', id, lang) });
  });

  app.post('/api/topics/:id/questions', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!topicExists(id)) return c.json({ error: 'Topilmadi' }, 404);
    const body = await c.req.json().catch(() => ({}));
    if (!LANGS.includes(body.lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
    const q = { text: String(body.text ?? '').trim(), options: (body.options ?? []).map((o) => ({ text: String(o?.text ?? '').trim(), correct: !!o?.correct })) };
    try {
      validateQuestion(q);
    } catch (err) {
      return c.json({ error: err.message }, 400);
    }
    const [qid] = insertQuestions(id, body.lang, [q]);
    return c.json({ id: qid }, 201);
  });

  app.post('/api/topics/:id/questions/import', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!topicExists(id)) return c.json({ error: 'Topilmadi' }, 404);
    let lang;
    let text;
    try {
      if (c.req.header('x-bntv-upload') === '1') {
        lang = c.req.query('lang');
        text = docxToText(await readBody(c.req.raw.body, 10 * 1024 * 1024));
      } else {
        const body = await c.req.json().catch(() => ({}));
        lang = body.lang;
        text = String(body.text ?? '');
      }
      if (!LANGS.includes(lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
      const list = parseQuestions(text);
      if (list.length > 500) return c.json({ error: 'Bir martada 500 tadan koʻp savol import qilinmaydi' }, 400);
      insertQuestions(id, lang, list);
      return c.json({ added: list.length });
    } catch (err) {
      if (err instanceof UploadError) return c.json({ error: err.message }, err.status);
      return c.json({ error: err.message }, 400);
    }
  });

  // Urinishlarda ishlatilgan savol o'chirilmaydi, arxivlanadi: natijalar buzilmasin.
  // Talabalar yechgan savol arxivlanadi (natijalar saqlanadi), qolgani butunlay o'chadi.
  function dropQuestion(q) {
    const used = db.prepare('SELECT 1 FROM attempt_answers WHERE question_id = ? LIMIT 1').get(q.id);
    if (used) {
      db.prepare('UPDATE questions SET archived = 1 WHERE id = ?').run(q.id);
    } else {
      db.prepare('DELETE FROM questions WHERE id = ?').run(q.id);
      removeFile(storageDir, q.image_path);
    }
    return !!used;
  }

  app.delete('/api/questions/:id', teacher, (c) => {
    const id = Number(c.req.param('id'));
    const q = db.prepare('SELECT * FROM questions WHERE id = ? AND archived = 0').get(id);
    if (!q) return c.json({ error: 'Topilmadi' }, 404);
    return c.json({ ok: true, archived: dropQuestion(q) });
  });

  // Mavzuning bir tildagi barcha savollari. Savol yetmay qolsa, e'lon qilingan test qoralamaga qaytadi.
  app.delete('/api/topics/:id/questions', teacher, (c) => {
    const id = Number(c.req.param('id'));
    const lang = c.req.query('lang');
    if (!topicExists(id)) return c.json({ error: 'Topilmadi' }, 404);
    if (!LANGS.includes(lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
    const list = db.prepare('SELECT * FROM questions WHERE topic_id = ? AND lang = ? AND archived = 0').all(id, lang);
    let archived = 0;
    for (const q of list) if (dropQuestion(q)) archived++;
    const r = db.prepare("UPDATE tests SET status = 'draft' WHERE kind = 'joriy' AND topic_id = ? AND lang = ? AND status = 'published'").run(id, lang);
    return c.json({ deleted: list.length, archived, unpublished: r.changes > 0 });
  });

  app.post('/api/questions/:id/image', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    const q = db.prepare('SELECT * FROM questions WHERE id = ? AND archived = 0').get(id);
    if (!q) return c.json({ error: 'Topilmadi' }, 404);
    let name;
    try { name = decodeURIComponent(c.req.header('x-filename') || 'rasm.png'); } catch { name = 'rasm.png'; }
    try {
      const saved = await saveUpload(storageDir, 'image', name, c.req.raw.body);
      db.prepare('UPDATE questions SET image_path = ? WHERE id = ?').run(saved.rel, id);
      removeFile(storageDir, q.image_path);
      return c.json({ ok: true });
    } catch (err) {
      if (err instanceof UploadError) return c.json({ error: err.message }, err.status);
      throw err;
    }
  });

  app.delete('/api/questions/:id/image', teacher, (c) => {
    const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(c.req.param('id')));
    if (!q) return c.json({ error: 'Topilmadi' }, 404);
    db.prepare('UPDATE questions SET image_path = NULL WHERE id = ?').run(q.id);
    if (!db.prepare('SELECT 1 FROM attempt_answers WHERE question_id = ? LIMIT 1').get(q.id)) removeFile(storageDir, q.image_path);
    return c.json({ ok: true });
  });

  // Rasm: o'qituvchiga yoki shu savol tushgan urinishi bor talabaga.
  app.get('/api/questions/:id/image', auth, (c) => {
    const user = c.get('user');
    const q = db.prepare('SELECT * FROM questions WHERE id = ? AND image_path IS NOT NULL').get(Number(c.req.param('id')));
    const allowed = q && (user.role === 'teacher' || db.prepare(`SELECT 1 FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id
                                                                 WHERE aa.question_id = ? AND a.user_id = ?`).get(q.id, user.id));
    if (!allowed) return c.json({ error: 'Topilmadi' }, 404);
    const ext = q.image_path.slice(q.image_path.lastIndexOf('.'));
    const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[ext] || 'application/octet-stream';
    return fileResponse(c, storagePath(storageDir, q.image_path), { mime, name: `savol-${q.id}${ext}` });
  });

  // ---------- Test sozlamalari (o'qituvchi) ----------
  app.put('/api/topics/:id/test', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    const topic = db.prepare('SELECT * FROM topics WHERE id = ?').get(id);
    if (!topic) return c.json({ error: 'Topilmadi' }, 404);
    const b = await c.req.json().catch(() => ({}));
    if (!LANGS.includes(b.lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
    const num = (v, min, max, name) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} ${min}–${max} oraligʻida boʻlsin`);
      return n;
    };
    const dt = (v, name) => {
      if (v === null || v === '' || v === undefined) return null;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) throw new Error(`${name} notoʻgʻri`);
      return d.toISOString();
    };
    let s;
    try {
      s = {
        minutes: Math.round(num(b.minutes, 1, 300, 'Vaqt')),
        attempts: Math.round(num(b.attempts, 1, 10, 'Urinishlar soni')),
        max_score: Math.round(num(b.max_score, 0.5, 100, 'Maksimal ball') * 100) / 100,
        question_count: Math.round(num(b.question_count, 1, 200, 'Savollar soni')),
        opens_at: dt(b.opens_at, 'Ochilish vaqti'),
        closes_at: dt(b.closes_at, 'Yopilish vaqti'),
        show_answers: b.show_answers ? 1 : 0,
        status: b.status === 'published' ? 'published' : 'draft',
      };
    } catch (err) {
      return c.json({ error: err.message }, 400);
    }
    if (s.opens_at && s.closes_at && s.opens_at >= s.closes_at) return c.json({ error: 'Yopilish vaqti ochilishdan keyin boʻlsin' }, 400);
    if (s.status === 'published' && bankSize(id, b.lang) < s.question_count) {
      return c.json({ error: `Eʼlon qilish uchun bankda kamida ${s.question_count} ta savol boʻlishi kerak (hozir ${bankSize(id, b.lang)} ta)` }, 400);
    }
    const existing = db.prepare("SELECT id FROM tests WHERE kind = 'joriy' AND topic_id = ? AND lang = ?").get(id, b.lang);
    if (existing) {
      db.prepare(`UPDATE tests SET minutes = ?, attempts = ?, max_score = ?, question_count = ?, opens_at = ?, closes_at = ?,
                  show_answers = ?, status = ? WHERE id = ?`)
        .run(s.minutes, s.attempts, s.max_score, s.question_count, s.opens_at, s.closes_at, s.show_answers, s.status, existing.id);
    } else {
      const title = b.lang === 'ru' ? `Текущий тест по теме ${topic.num}` : `${topic.num}-mavzu boʻyicha joriy test`;
      db.prepare(`INSERT INTO tests (kind, title, lang, topic_id, question_count, minutes, attempts, max_score, opens_at, closes_at, show_answers, status)
                  VALUES ('joriy', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(title, b.lang, id, s.question_count, s.minutes, s.attempts, s.max_score, s.opens_at, s.closes_at, s.show_answers, s.status);
    }
    return c.json({ test: db.prepare("SELECT * FROM tests WHERE kind = 'joriy' AND topic_id = ? AND lang = ?").get(id, b.lang) });
  });

  // ---------- Testlar ro'yxati ----------
  app.get('/api/tests', auth, (c) => {
    const user = c.get('user');
    closeExpired();
    if (user.role === 'teacher') {
      const tests = db.prepare(`
        SELECT t.*, (SELECT COUNT(*) FROM questions q WHERE q.topic_id = t.topic_id AND q.lang = t.lang AND q.archived = 0) AS bank_size
        FROM tests t ORDER BY t.kind, t.topic_id
      `).all();
      return c.json({ tests });
    }
    const ids = studentTopicIds(user);
    if (!ids.length) return c.json({ tests: [] });
    const tests = db.prepare(`
      SELECT t.id, t.kind, t.title, t.topic_id, t.question_count, t.minutes, t.attempts, t.max_score, t.opens_at, t.closes_at,
             (SELECT COUNT(*) FROM attempts a WHERE a.test_id = t.id AND a.user_id = ?) AS used_attempts,
             (SELECT MAX(a.score) FROM attempts a WHERE a.test_id = t.id AND a.user_id = ? AND a.submitted_at IS NOT NULL) AS best_score,
             (SELECT a.id FROM attempts a WHERE a.test_id = t.id AND a.user_id = ? AND a.submitted_at IS NULL) AS active_attempt,
             (SELECT a.id FROM attempts a WHERE a.test_id = t.id AND a.user_id = ? AND a.submitted_at IS NOT NULL
               ORDER BY a.submitted_at DESC LIMIT 1) AS last_attempt
      FROM tests t
      WHERE t.status = 'published' AND t.lang = ? AND t.kind = 'joriy'
        AND t.topic_id IN (${ids.map(() => '?').join(',')})
      ORDER BY t.topic_id
    `).all(user.id, user.id, user.id, user.id, user.group_lang, ...ids);
    return c.json({ tests, server_now: nowIso() });
  });

  // ---------- Urinish (talaba) ----------
  app.post('/api/tests/:id/start', auth, (c) => {
    const user = c.get('user');
    if (user.role !== 'student') return c.json({ error: 'Testni faqat talaba topshiradi' }, 403);
    const t = db.prepare("SELECT * FROM tests WHERE id = ? AND status = 'published' AND kind = 'joriy'").get(Number(c.req.param('id')));
    if (!t || t.lang !== user.group_lang || !studentTopicIds(user).includes(t.topic_id)) return c.json({ error: 'Topilmadi' }, 404);
    closeExpired();
    const now = nowIso();
    const active = db.prepare('SELECT id FROM attempts WHERE test_id = ? AND user_id = ? AND submitted_at IS NULL').get(t.id, user.id);
    if (active) return c.json({ attempt: attemptView(active.id) });
    if (t.opens_at && now < t.opens_at) return c.json({ error: 'Test hali ochilmagan' }, 409);
    if (t.closes_at && now > t.closes_at) return c.json({ error: 'Test yopilgan' }, 409);
    const used = db.prepare('SELECT COUNT(*) n FROM attempts WHERE test_id = ? AND user_id = ?').get(t.id, user.id).n;
    if (used >= t.attempts) return c.json({ error: 'Urinishlar tugagan' }, 409);

    const bank = db.prepare('SELECT id FROM questions WHERE topic_id = ? AND lang = ? AND archived = 0').all(t.topic_id, t.lang).map((r) => r.id);
    if (!bank.length) return c.json({ error: 'Testda savol yoʻq' }, 409);
    const picked = shuffle(bank).slice(0, t.question_count);
    // Muddat test yopilish vaqtidan oshmaydi.
    let deadline = new Date(Date.now() + t.minutes * 60_000).toISOString();
    if (t.closes_at && t.closes_at < deadline) deadline = t.closes_at;
    const optIds = db.prepare('SELECT id FROM options WHERE question_id = ?');
    const attemptId = tx(db, () => {
      const id = Number(db.prepare('INSERT INTO attempts (test_id, user_id, started_at, deadline_at) VALUES (?, ?, ?, ?)')
        .run(t.id, user.id, now, deadline).lastInsertRowid);
      const ins = db.prepare('INSERT INTO attempt_answers (attempt_id, position, question_id, option_order) VALUES (?, ?, ?, ?)');
      picked.forEach((qid, i) => ins.run(id, i + 1, qid, JSON.stringify(shuffle(optIds.all(qid).map((o) => o.id)))));
      return id;
    });
    return c.json({ attempt: attemptView(attemptId) }, 201);
  });

  app.get('/api/attempts/:id', auth, (c) => {
    closeExpired();
    const a = ownAttempt(c);
    if (!a) return c.json({ error: 'Topilmadi' }, 404);
    return c.json({ attempt: attemptView(a.id) });
  });

  app.put('/api/attempts/:id/answer', auth, async (c) => {
    const a = ownAttempt(c);
    if (!a || c.get('user').role !== 'student') return c.json({ error: 'Topilmadi' }, 404);
    if (a.submitted_at) return c.json({ error: 'Test yakunlangan' }, 409);
    if (Date.now() > Date.parse(a.deadline_at) + ANSWER_GRACE_MS) {
      grade(a.id, a.deadline_at);
      return c.json({ error: 'Vaqt tugadi' }, 409);
    }
    const body = await c.req.json().catch(() => ({}));
    const row = db.prepare('SELECT option_order FROM attempt_answers WHERE attempt_id = ? AND position = ?').get(a.id, Number(body.position));
    if (!row) return c.json({ error: 'Savol topilmadi' }, 400);
    const choice = body.option_id === null ? null : Number(body.option_id);
    if (choice !== null && !JSON.parse(row.option_order).includes(choice)) return c.json({ error: 'Notoʻgʻri variant' }, 400);
    db.prepare('UPDATE attempt_answers SET chosen_option_id = ? WHERE attempt_id = ? AND position = ?').run(choice, a.id, Number(body.position));
    return c.json({ ok: true });
  });

  app.post('/api/attempts/:id/blur', auth, (c) => {
    const a = ownAttempt(c);
    if (!a || a.submitted_at || c.get('user').role !== 'student') return c.json({ ok: false });
    db.prepare('UPDATE attempts SET tab_switches = tab_switches + 1 WHERE id = ?').run(a.id);
    return c.json({ ok: true });
  });

  app.post('/api/attempts/:id/submit', auth, (c) => {
    const a = ownAttempt(c);
    if (!a || c.get('user').role !== 'student') return c.json({ error: 'Topilmadi' }, 404);
    grade(a.id, nowIso());
    return c.json({ attempt: attemptView(a.id) });
  });

  // O'qituvchi urinishni o'chirib, talabaga qo'shimcha imkon beradi (masalan, texnik nosozlikda).
  app.delete('/api/attempts/:id', teacher, (c) => {
    const r = db.prepare('DELETE FROM attempts WHERE id = ?').run(Number(c.req.param('id')));
    if (!r.changes) return c.json({ error: 'Topilmadi' }, 404);
    return c.json({ ok: true });
  });

  // ---------- Natijalar (o'qituvchi) ----------
  function results(testId, groupId) {
    closeExpired();
    const test = db.prepare('SELECT * FROM tests WHERE id = ?').get(testId);
    if (!test) return null;
    const group = db.prepare('SELECT id, name FROM groups WHERE id = ?').get(groupId);
    if (!group) return null;
    const students = db.prepare(`SELECT id, full_name, login FROM users WHERE role = 'student' AND group_id = ? AND active = 1 ORDER BY full_name`).all(groupId);
    const atts = db.prepare(`SELECT id, started_at, submitted_at, score, correct_count, tab_switches FROM attempts
                             WHERE test_id = ? AND user_id = ? ORDER BY started_at`);
    const rows = students.map((s) => {
      const list = atts.all(testId, s.id);
      const done = list.filter((a) => a.submitted_at);
      const best = done.length ? done.reduce((m, a) => (a.score > m.score ? a : m)) : null;
      return {
        user_id: s.id, full_name: s.full_name, login: s.login,
        attempts: list.map((a) => ({
          ...a,
          minutes: a.submitted_at ? Math.max(1, Math.round((Date.parse(a.submitted_at) - Date.parse(a.started_at)) / 60000)) : null,
        })),
        used: list.length, in_progress: list.length - done.length,
        best_score: best?.score ?? null,
        percent: best ? Math.round((best.score / test.max_score) * 100) : null,
        tab_switches: list.reduce((m, a) => Math.max(m, a.tab_switches), 0),
      };
    });
    // Savollar tahlili: shu guruh talabalarining yakunlangan urinishlari bo'yicha.
    const analysis = db.prepare(`
      SELECT q.id, q.text, q.archived, COUNT(*) AS shown,
             SUM(CASE WHEN o.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
             SUM(CASE WHEN aa.chosen_option_id IS NULL THEN 1 ELSE 0 END) AS skipped
      FROM attempt_answers aa
      JOIN attempts a ON a.id = aa.attempt_id
      JOIN users u ON u.id = a.user_id
      JOIN questions q ON q.id = aa.question_id
      LEFT JOIN options o ON o.id = aa.chosen_option_id
      WHERE a.test_id = ? AND u.group_id = ? AND a.submitted_at IS NOT NULL
      GROUP BY q.id ORDER BY (COUNT(*) - SUM(CASE WHEN o.is_correct = 1 THEN 1 ELSE 0 END)) * 1.0 / COUNT(*) DESC, q.id
    `).all(testId, groupId).map((r) => ({ ...r, wrong_percent: Math.round(((r.shown - r.correct) / r.shown) * 100) }));
    return { test, group, rows, analysis };
  }

  app.get('/api/tests/:id/results', teacher, (c) => {
    const r = results(Number(c.req.param('id')), Number(c.req.query('group')));
    if (!r) return c.json({ error: 'Topilmadi' }, 404);
    return c.json(r);
  });

  // Excel ochadigan CSV: UTF-8 BOM va ";" ajratgich (o'zbek/rus Windows sozlamalarida shunday).
  app.get('/api/tests/:id/results.csv', teacher, (c) => {
    const r = results(Number(c.req.param('id')), Number(c.req.query('group')));
    if (!r) return c.json({ error: 'Topilmadi' }, 404);
    const cell = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[";\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
    };
    const num = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
    const lines = [
      ['Talaba', 'Login', 'Urinishlar', 'Eng yuqori ball', `Maksimal ball`, 'Foiz', 'Boshqa oynaga oʻtishlar'].map(cell).join(';'),
      ...r.rows.map((x) => [cell(x.full_name), cell(x.login), `${x.used}/${r.test.attempts}`, num(x.best_score), num(r.test.max_score),
        x.percent === null ? '' : `${x.percent}%`, x.tab_switches].join(';')),
    ];
    const name = `${r.group.name}_${r.test.title}.csv`.replace(/[\\/:*?"<>|]/g, '_');
    return new Response(`﻿${lines.join('\r\n')}\r\n`, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      },
    });
  });
}
