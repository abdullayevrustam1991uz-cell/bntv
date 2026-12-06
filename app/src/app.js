import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { secureHeaders } from 'hono/secure-headers';
import { serveStatic } from '@hono/node-server/serve-static';
import { join, relative, extname } from 'node:path';
import {
  COOKIE, verifyPassword, createSession, destroySession, userFromToken,
  setSessionCookie, clearSessionCookie, requireUser,
} from './auth.js';
import { APP_DIR, DEFAULT_STORAGE, tx } from './db.js';
import { saveUpload, readBody, storagePath, removeFile, fileResponse, UploadError } from './files.js';
import { docxToLecture } from './zip.js';
import { registerTestRoutes } from './tests.js';
import { registerStudentRoutes } from './students.js';

const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;
const LANGS = ['uz', 'ru'];
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function createApp(db, { secureCookies = false, storageDir = process.env.BNTV_STORAGE || DEFAULT_STORAGE } = {}) {
  const app = new Hono();
  const fails = new Map(); // login -> { count, until }

  app.use('*', secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https://i.ytimg.com'],
      mediaSrc: ["'self'"],
      frameSrc: ["'self'", 'https://www.youtube-nocookie.com'],
      frameAncestors: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
    },
  }));

  // CSRF himoyasi: o'zgartiruvchi so'rovlar JSON bilan yoki X-BNTV-Upload sarlavhasi bilan keladi.
  // Boshqa saytdagi sahifa bularni brauzer ruxsatisiz (CORS) yubora olmaydi.
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const type = c.req.header('content-type') || '';
      if (!type.startsWith('application/json') && c.req.header('x-bntv-upload') !== '1') {
        return c.json({ error: 'JSON kutilmoqda' }, 415);
      }
    }
    await next();
  });

  // --- Kirish ---
  app.post('/api/login', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const login = String(body.login || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!login || !password) return c.json({ error: 'Login va parolni kiriting' }, 400);

    const f = fails.get(login);
    if (f && f.until > Date.now()) {
      return c.json({ error: 'Koʻp notoʻgʻri urinish. 5 daqiqadan keyin qayta urinib koʻring' }, 429);
    }

    const row = db.prepare('SELECT id, password_hash FROM users WHERE login = ? AND active = 1').get(login);
    if (!row || !verifyPassword(password, row.password_hash)) {
      const lockExpired = f && f.until && f.until <= Date.now();
      const count = (lockExpired ? 0 : f?.count || 0) + 1;
      fails.set(login, { count, until: count >= MAX_FAILS ? Date.now() + LOCK_MS : 0 });
      return c.json({ error: 'Login yoki parol notoʻgʻri' }, 401);
    }
    fails.delete(login);
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
    const { token, expires } = createSession(db, row.id);
    setSessionCookie(c, token, expires, secureCookies);
    return c.json({ user: userFromToken(db, token) });
  });

  app.post('/api/logout', (c) => {
    destroySession(db, getCookie(c, COOKIE));
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

  const auth = requireUser(db);
  const teacher = requireUser(db, 'teacher');

  app.get('/api/me', auth, (c) => c.json({ user: c.get('user') }));

  // --- Yordamchilar ---
  // Talaba faqat o'z guruhi ketma-ketligidagi, e'lon qilingan mavzularni ko'radi.
  function studentTopicIds(user) {
    return db.prepare(`
      SELECT DISTINCT gl.topic_id AS id FROM group_lessons gl
      JOIN topics t ON t.id = gl.topic_id
      WHERE gl.group_id = ? AND t.status = 'published'
    `).all(user.group_id).map((r) => r.id);
  }

  const canSeeTopic = (user, topicId) => user.role === 'teacher' || studentTopicIds(user).includes(topicId);

  // Har mavzu va til bo'yicha materiallar va savollar soni: { [topicId]: { uz: {...}, ru: {...} } }
  function contentSummary() {
    const out = {};
    const slot = (tid, lang) => {
      out[tid] ??= {};
      return (out[tid][lang] ??= { lecture: 0, video: 0, slides: 0, questions: 0 });
    };
    for (const r of db.prepare('SELECT topic_id, lang, kind, COUNT(*) n FROM materials GROUP BY topic_id, lang, kind').all()) {
      slot(r.topic_id, r.lang)[r.kind] = r.n;
    }
    for (const r of db.prepare('SELECT topic_id, lang, COUNT(*) n FROM questions GROUP BY topic_id, lang').all()) {
      slot(r.topic_id, r.lang).questions = r.n;
    }
    return out;
  }

  const MATERIAL_COLS = `id, lang, kind, title, body, url, downloadable, original_name, mime, size,
                         (file_path IS NOT NULL) AS has_file`;

  // --- Mavzular ---
  app.get('/api/topics', auth, (c) => {
    const user = c.get('user');
    const summary = contentSummary();
    if (user.role === 'teacher') {
      const topics = db.prepare('SELECT id, num, title_uz, title_ru, summary_uz, status FROM topics ORDER BY num').all()
        .map((t) => ({ ...t, content: summary[t.id] ?? {} }));
      return c.json({ topics });
    }
    const titleCol = user.group_lang === 'ru' ? 'COALESCE(t.title_ru, t.title_uz)' : 't.title_uz';
    const topics = db.prepare(`
      SELECT t.id, t.num, ${titleCol} AS title, MIN(gl.position) AS first_lesson, COUNT(*) AS lessons,
             p.opened_at, p.completed_at
      FROM group_lessons gl
      JOIN topics t ON t.id = gl.topic_id
      LEFT JOIN progress p ON p.topic_id = t.id AND p.user_id = ?
      WHERE gl.group_id = ? AND t.status = 'published'
      GROUP BY t.id ORDER BY first_lesson
    `).all(user.id, user.group_id).map((t) => {
      const s = summary[t.id]?.[user.group_lang] ?? {};
      return { ...t, content: { lecture: s.lecture || 0, video: s.video || 0, slides: s.slides || 0 } };
    });
    return c.json({ topics });
  });

  app.get('/api/topics/:id', auth, (c) => {
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    // Ruxsat bo'lmasa 404: boshqa guruh mavzusi borligini ham bildirmaymiz.
    if (!canSeeTopic(user, id)) return c.json({ error: 'Topilmadi' }, 404);
    const topic = db.prepare('SELECT id, num, title_uz, title_ru, summary_uz, status FROM topics WHERE id = ?').get(id);
    if (!topic) return c.json({ error: 'Topilmadi' }, 404);
    const materials = user.role === 'teacher'
      ? db.prepare(`SELECT ${MATERIAL_COLS} FROM materials WHERE topic_id = ? ORDER BY kind, id`).all(id)
      : db.prepare(`SELECT ${MATERIAL_COLS} FROM materials WHERE topic_id = ? AND lang = ? ORDER BY kind, id`).all(id, user.group_lang);
    if (user.role === 'student') {
      db.prepare(`INSERT INTO progress (user_id, topic_id, opened_at) VALUES (?, ?, datetime('now'))
                  ON CONFLICT (user_id, topic_id) DO NOTHING`).run(user.id, id);
    }
    return c.json({ topic, materials });
  });

  app.post('/api/topics/:id/complete', auth, (c) => {
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (user.role !== 'student' || !studentTopicIds(user).includes(id)) return c.json({ error: 'Topilmadi' }, 404);
    db.prepare(`INSERT INTO progress (user_id, topic_id, opened_at, completed_at) VALUES (?, ?, datetime('now'), datetime('now'))
                ON CONFLICT (user_id, topic_id) DO UPDATE SET completed_at = COALESCE(completed_at, datetime('now'))`)
      .run(user.id, id);
    return c.json({ ok: true });
  });

  // O'qituvchi: mavzu nomi, mazmuni, holati
  app.patch('/api/topics/:id', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!db.prepare('SELECT 1 FROM topics WHERE id = ?').get(id)) return c.json({ error: 'Topilmadi' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const sets = [];
    const vals = [];
    for (const key of ['title_uz', 'title_ru', 'summary_uz']) {
      if (key in body) {
        const v = String(body[key] ?? '').trim();
        if (key === 'title_uz' && !v) return c.json({ error: 'Mavzu nomi boʻsh boʻlmasin' }, 400);
        sets.push(`${key} = ?`);
        vals.push(v || null);
      }
    }
    if ('status' in body) {
      if (!['draft', 'published'].includes(body.status)) return c.json({ error: 'Notoʻgʻri holat' }, 400);
      sets.push('status = ?');
      vals.push(body.status);
    }
    if (!sets.length) return c.json({ error: 'Oʻzgarish yoʻq' }, 400);
    db.prepare(`UPDATE topics SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    return c.json({ topic: db.prepare('SELECT id, num, title_uz, title_ru, summary_uz, status FROM topics WHERE id = ?').get(id) });
  });

  // --- Materiallar (o'qituvchi) ---
  const topicExists = (id) => !!db.prepare('SELECT 1 FROM topics WHERE id = ?').get(id);

  function deleteMaterials(where, ...params) {
    const rows = db.prepare(`SELECT id, file_path FROM materials WHERE ${where}`).all(...params);
    for (const r of rows) {
      db.prepare('DELETE FROM materials WHERE id = ?').run(r.id);
      removeFile(storageDir, r.file_path);
    }
  }

  // Word (.docx) fayldan ma'ruza matnini olish. Hech narsa saqlanmaydi: matn o'qituvchiga qaytadi,
  // u ko'rib chiqib "Saqlash" ni bosadi.
  app.post('/api/topics/:id/lecture/extract', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!topicExists(id)) return c.json({ error: 'Topilmadi' }, 404);
    if (c.req.header('x-bntv-upload') !== '1') return c.json({ error: 'Fayl kutilmoqda' }, 415);
    let name;
    try { name = decodeURIComponent(c.req.header('x-filename') || ''); } catch { name = ''; }
    const ext = extname(name).toLowerCase();
    if (ext === '.doc') return c.json({ error: 'Eski .doc formati. Faylni Wordʼda ochib, "Saqlash kabi" → .docx qilib saqlang' }, 400);
    if (ext === '.pdf') return c.json({ error: 'PDFʼdan matn olinmaydi. PDF faylni "Taqdimot" tabiga yuklang yoki matnni nusxalab qoʻying' }, 400);
    if (ext !== '.docx') return c.json({ error: 'Word (.docx) fayl kerak' }, 400);
    try {
      const text = docxToLecture(await readBody(c.req.raw.body, 20 * 1024 * 1024));
      if (!text) return c.json({ error: 'Faylda matn topilmadi' }, 400);
      return c.json({ text });
    } catch (err) {
      if (err instanceof UploadError) return c.json({ error: err.message }, err.status);
      return c.json({ error: 'Faylni oʻqib boʻlmadi. U haqiqiy .docx ekanini tekshiring' }, 400);
    }
  });

  app.put('/api/topics/:id/lecture', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!topicExists(id)) return c.json({ error: 'Topilmadi' }, 404);
    const body = await c.req.json().catch(() => ({}));
    if (!LANGS.includes(body.lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
    const text = String(body.body ?? '');
    if (text.length > 2_000_000) return c.json({ error: 'Matn juda uzun' }, 413);
    const existing = db.prepare("SELECT id FROM materials WHERE topic_id = ? AND lang = ? AND kind = 'lecture'").get(id, body.lang);
    if (!text.trim()) {
      if (existing) db.prepare('DELETE FROM materials WHERE id = ?').run(existing.id);
    } else if (existing) {
      db.prepare('UPDATE materials SET body = ? WHERE id = ?').run(text, existing.id);
    } else {
      db.prepare("INSERT INTO materials (topic_id, lang, kind, body) VALUES (?, ?, 'lecture', ?)").run(id, body.lang, text);
    }
    return c.json({ ok: true });
  });

  app.put('/api/topics/:id/video-url', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!topicExists(id)) return c.json({ error: 'Topilmadi' }, 404);
    const body = await c.req.json().catch(() => ({}));
    if (!LANGS.includes(body.lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
    const url = String(body.url ?? '').trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) return c.json({ error: 'Havola http:// yoki https:// bilan boshlanishi kerak' }, 400);
    tx(db, () => {
      deleteMaterials("topic_id = ? AND lang = ? AND kind = 'video'", id, body.lang);
      if (url) db.prepare("INSERT INTO materials (topic_id, lang, kind, url) VALUES (?, ?, 'video', ?)").run(id, body.lang, url);
    });
    return c.json({ ok: true });
  });

  // Fayl yuklash: tana xom baytlar, nomi X-Filename sarlavhasida (encodeURIComponent).
  app.post('/api/topics/:id/files', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!topicExists(id)) return c.json({ error: 'Topilmadi' }, 404);
    const kind = c.req.query('kind');
    const lang = c.req.query('lang');
    if (!LANGS.includes(lang)) return c.json({ error: 'Tilni koʻrsating' }, 400);
    let name;
    try {
      name = decodeURIComponent(c.req.header('x-filename') || '').replace(/[\\/]/g, '_').slice(0, 200);
    } catch {
      return c.json({ error: 'Fayl nomi notoʻgʻri' }, 400);
    }
    if (!name) return c.json({ error: 'Fayl nomi yoʻq' }, 400);
    try {
      const saved = await saveUpload(storageDir, kind, name, c.req.raw.body);
      const materialId = tx(db, () => {
        if (kind === 'video') deleteMaterials("topic_id = ? AND lang = ? AND kind = 'video'", id, lang);
        return Number(db.prepare(`INSERT INTO materials (topic_id, lang, kind, title, file_path, original_name, mime, size)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(id, lang, kind, name, saved.rel, name, saved.mime, saved.size).lastInsertRowid);
      });
      return c.json({ material: db.prepare(`SELECT ${MATERIAL_COLS} FROM materials WHERE id = ?`).get(materialId) }, 201);
    } catch (err) {
      if (err instanceof UploadError) return c.json({ error: err.message }, err.status);
      throw err;
    }
  });

  app.patch('/api/materials/:id', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    const body = await c.req.json().catch(() => ({}));
    if (!('downloadable' in body)) return c.json({ error: 'Oʻzgarish yoʻq' }, 400);
    const r = db.prepare('UPDATE materials SET downloadable = ? WHERE id = ?').run(body.downloadable ? 1 : 0, id);
    if (!r.changes) return c.json({ error: 'Topilmadi' }, 404);
    return c.json({ ok: true });
  });

  app.delete('/api/materials/:id', teacher, (c) => {
    const id = Number(c.req.param('id'));
    if (!db.prepare('SELECT 1 FROM materials WHERE id = ?').get(id)) return c.json({ error: 'Topilmadi' }, 404);
    deleteMaterials('id = ?', id);
    return c.json({ ok: true });
  });

  // Faylni berish: talaba faqat o'z guruhi mavzusidagi, o'z tilidagi faylni oladi.
  app.get('/api/materials/:id/file', auth, (c) => {
    const user = c.get('user');
    const m = db.prepare('SELECT * FROM materials WHERE id = ? AND file_path IS NOT NULL').get(Number(c.req.param('id')));
    if (!m || !canSeeTopic(user, m.topic_id) || (user.role === 'student' && m.lang !== user.group_lang)) {
      return c.json({ error: 'Topilmadi' }, 404);
    }
    const download = c.req.query('download') === '1' && (user.role === 'teacher' || m.downloadable === 1);
    return fileResponse(c, storagePath(storageDir, m.file_path), { mime: m.mime, name: m.original_name, download });
  });

  // --- Test moduli (src/tests.js) ---
  registerTestRoutes(app, db, { auth, teacher, storageDir, studentTopicIds });
  // --- Talabalar (src/students.js) ---
  registerStudentRoutes(app, db, { teacher });

  // --- Guruhlar (o'qituvchi) ---
  app.get('/api/groups', teacher, (c) => {
    const tasks = db.prepare(`
      SELECT it.title, it.hours, t.num AS after_topic FROM independent_tasks it
      LEFT JOIN topics t ON t.id = it.after_topic_id
      WHERE it.direction_code = ? AND it.semester_id = ? ORDER BY it.id
    `);
    const groups = db.prepare(`
      SELECT g.*, s.name AS semester_name,
             (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'student' AND u.active = 1) AS students
      FROM groups g JOIN semesters s ON s.id = g.semester_id
      ORDER BY g.semester_id DESC, g.id
    `).all().map((g) => ({
      ...g,
      tasks: tasks.all(g.direction.startsWith('Yuris') ? 'y' : 'b', g.semester_id),
    }));
    return c.json({ groups });
  });

  app.get('/api/groups/:id/lessons', teacher, (c) => {
    const lessons = db.prepare(`
      SELECT gl.position, t.id AS topic_id, t.num, t.title_uz
      FROM group_lessons gl JOIN topics t ON t.id = gl.topic_id
      WHERE gl.group_id = ? ORDER BY gl.position
    `).all(Number(c.req.param('id')));
    return c.json({ lessons });
  });

  // --- Dars jadvali ---
  app.get('/api/schedule', auth, (c) => {
    const user = c.get('user');
    const isStudent = user.role === 'student';
    const filter = isStudent ? 'WHERE s.id IN (SELECT slot_id FROM slot_groups WHERE group_id = ?)' : '';
    const slots = db.prepare(`
      SELECT s.id, s.code, s.kind, s.semester_id, s.room, s.source, s.first_date,
             (SELECT json_group_array(g.name) FROM slot_groups sg JOIN groups g ON g.id = sg.group_id WHERE sg.slot_id = s.id) AS groups,
             (SELECT json_group_array(json_object('weekday', st.weekday, 'pair', st.pair_num)) FROM slot_times st WHERE st.slot_id = s.id) AS times
      FROM schedule_slots s ${filter} ORDER BY s.semester_id DESC, s.id
    `).all(...(isStudent ? [user.group_id] : [])).map((s) => ({ ...s, groups: JSON.parse(s.groups), times: JSON.parse(s.times) }));

    // Har guruhning darslar ketma-ketligi (mavzu id lari). Talabaga faqat o'z guruhi.
    const groupRows = isStudent
      ? db.prepare('SELECT id, name, lang, course FROM groups WHERE id = ?').all(user.group_id)
      : db.prepare('SELECT id, name, lang, course FROM groups').all();
    const seq = db.prepare('SELECT topic_id FROM group_lessons WHERE group_id = ? ORDER BY position');
    const groups = Object.fromEntries(groupRows.map((g) => [g.name, { lang: g.lang, course: g.course, lessons: seq.all(g.id).map((r) => r.topic_id) }]));

    const allowed = isStudent ? new Set(studentTopicIds(user)) : null;
    const topics = db.prepare('SELECT id, num, title_uz, title_ru FROM topics ORDER BY num').all()
      .filter((t) => !allowed || allowed.has(t.id));

    const pairs = db.prepare('SELECT num, start_time, end_time FROM pairs ORDER BY num').all();
    const semesters = db.prepare('SELECT * FROM semesters').all();
    return c.json({ semesters, pairs, slots, groups, topics });
  });

  app.put('/api/schedule/slots/:id', teacher, async (c) => {
    const id = Number(c.req.param('id'));
    if (!db.prepare('SELECT 1 FROM schedule_slots WHERE id = ?').get(id)) return c.json({ error: 'Topilmadi' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const pairNums = new Set(db.prepare('SELECT num FROM pairs').all().map((p) => p.num));
    if ('times' in body) {
      const times = body.times;
      if (!Array.isArray(times) || !times.length || times.length > 12) return c.json({ error: 'Haftalik darslar notoʻgʻri' }, 400);
      for (const t of times) {
        if (!Number.isInteger(t?.weekday) || t.weekday < 1 || t.weekday > 7 || !pairNums.has(t.pair)) {
          return c.json({ error: 'Kun yoki juftlik notoʻgʻri' }, 400);
        }
      }
      const uniq = new Set(times.map((t) => `${t.weekday}-${t.pair}`));
      if (uniq.size !== times.length) return c.json({ error: 'Bir xil kun va juftlik ikki marta tanlangan' }, 400);
    }
    if ('first_date' in body && body.first_date !== null && !isDate(body.first_date)) {
      return c.json({ error: 'Sana notoʻgʻri' }, 400);
    }
    tx(db, () => {
      if ('times' in body) {
        db.prepare('DELETE FROM slot_times WHERE slot_id = ?').run(id);
        const ins = db.prepare('INSERT INTO slot_times (slot_id, weekday, pair_num) VALUES (?, ?, ?)');
        for (const t of body.times) ins.run(id, t.weekday, t.pair);
      }
      if ('first_date' in body) db.prepare('UPDATE schedule_slots SET first_date = ? WHERE id = ?').run(body.first_date, id);
    });
    return c.json({ ok: true });
  });

  // Monitoring uchun: server va baza javob beryaptimi.
  app.get('/api/health', (c) => {
    db.prepare('SELECT 1').get();
    return c.json({ ok: true });
  });

  app.all('/api/*', (c) => c.json({ error: 'Topilmadi' }, 404));

  // --- Interfeys (public/) ---
  // Brauzer har safar yangi versiyani tekshiradi (o'zgarmagan bo'lsa 304), yangilanishdan keyin eski app.js qolmaydi.
  app.use('/*', async (c, next) => {
    await next();
    if (c.res.status === 200 || c.res.status === 304) c.header('Cache-Control', 'no-cache');
  });
  app.use('/*', serveStatic({ root: relative(process.cwd(), join(APP_DIR, 'public')) || '.' }));

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: 'Server xatosi' }, 500);
  });

  return app;
}
