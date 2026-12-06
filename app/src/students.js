// Talabalar: Excel/CSV ro'yxatdan import, login yaratish, parolni yangilash, faolsizlantirish.
import { tx } from './db.js';
import { hashPassword, generatePassword } from './auth.js';
import { readBody, UploadError } from './files.js';
import { fileToRows } from './sheet.js';

const MAX_STUDENTS = 300;

// Sarlavha ustunlarini tanish (o'zbek lotin/kirill, rus).
const HEAD = {
  full: /^(f\.?\s*i\.?\s*sh\.?|f\.?\s*i\.?\s*o\.?|ф\.?\s*и\.?\s*(ш|о)\.?|талаба|talaba(ning)?\s*(f\.?i\.?sh|ism)?|full\s*name|ism[\s-]*familiya|familiya[\s,]*ism.*|фамилия[\s,]*имя.*|студент)$/i,
  last: /^(familiya(si)?|фамилия(си)?|фамилияси)$/i,
  first: /^(ism(i)?|исм(и)?|имя)$/i,
  middle: /^(otasining\s*ismi|отасининг\s*исми|отчество|sharif(i)?)$/i,
  login: /^(login|логин)$/i,
  group: /^(guruh|guruhi|гуруҳ|группа)$/i,
  skip: /^(№|n|#|t\/r|т\/р|r\/s|п\/п)$/i,
};

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Kirill -> lotin (o'zbek imlosi), keyin login uchun faqat [a-z0-9.]
const CYR = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};
export function toLatin(s) {
  return String(s).toLowerCase().split('').map((ch) => CYR[ch] ?? ch).join('')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[ʻʼ'`’‘]/g, '').replace(/[^a-z0-9]/g, '');
}

// "Abdullayev Sardor Akmal o'g'li" -> "abdullayev.s"
export function baseLogin(fullName) {
  const parts = clean(fullName).split(' ').map(toLatin).filter(Boolean);
  if (!parts.length) return 'talaba';
  return (parts.length > 1 ? `${parts[0]}.${parts[1][0]}` : parts[0]).slice(0, 30);
}

const isNumberish = (s) => /^\d+[.)]?$/.test(s);

// Jadval qatorlaridan talabalar ro'yxatini ajratadi.
export function extractStudents(rows) {
  const warnings = [];
  const nonEmpty = rows.filter((r) => r.some((c) => clean(c)));
  if (!nonEmpty.length) throw new Error('Faylda maʼlumot topilmadi');

  // Sarlavha qatorini birinchi 15 qatordan qidiramiz.
  let headerIdx = -1;
  let cols = {};
  for (let i = 0; i < Math.min(15, nonEmpty.length); i++) {
    const found = {};
    nonEmpty[i].forEach((c, j) => {
      const v = clean(c).replace(/[:.]$/, '');
      for (const key of ['full', 'last', 'first', 'middle', 'login', 'group']) {
        if (found[key] === undefined && HEAD[key].test(v)) found[key] = j;
      }
    });
    if (found.full !== undefined || found.last !== undefined) { headerIdx = i; cols = found; break; }
  }

  let dataRows;
  if (headerIdx >= 0) {
    dataRows = nonEmpty.slice(headerIdx + 1);
  } else {
    // Sarlavha yo'q: matnli eng birinchi ustun F.I.Sh deb olinadi (tartib raqami ustuni o'tkazib yuboriladi).
    const sample = nonEmpty.slice(0, 10);
    const width = Math.max(...sample.map((r) => r.length));
    let best = -1;
    for (let j = 0; j < width; j++) {
      const texty = sample.filter((r) => /\p{L}{2,}/u.test(clean(r[j])) && !isNumberish(clean(r[j]))).length;
      if (texty >= Math.ceil(sample.length / 2)) { best = j; break; }
    }
    if (best < 0) throw new Error('F.I.Sh ustuni topilmadi. Birinchi qatorga «F.I.Sh» sarlavhasini yozing');
    cols = { full: best };
    dataRows = nonEmpty;
    warnings.push('Sarlavha topilmadi: F.I.Sh sifatida birinchi matnli ustun olindi. Roʻyxatni tekshiring');
  }

  const students = [];
  for (const r of dataRows) {
    let name;
    if (cols.full !== undefined) name = clean(r[cols.full]);
    else name = [r[cols.last], r[cols.first], r[cols.middle]].map(clean).filter(Boolean).join(' ');
    if (!name || isNumberish(name) || !/\p{L}{2,}/u.test(name)) continue;
    if (name.length > 120) { warnings.push(`Juda uzun ism oʻtkazib yuborildi: ${name.slice(0, 40)}…`); continue; }
    const s = { full_name: name };
    if (cols.login !== undefined && clean(r[cols.login])) s.login = clean(r[cols.login]).toLowerCase();
    if (cols.group !== undefined && clean(r[cols.group])) s.group = clean(r[cols.group]).toUpperCase().replace(/\s+/g, '');
    students.push(s);
  }
  if (!students.length) throw new Error('Roʻyxatda talaba topilmadi');
  if (students.length > MAX_STUDENTS) throw new Error(`Bir martada ${MAX_STUDENTS} tadan koʻp talaba import qilinmaydi`);
  return { students, warnings };
}

export function registerStudentRoutes(app, db, { teacher }) {
  const groupOf = (id) => db.prepare('SELECT id, name FROM groups WHERE id = ?').get(id);
  const loginTaken = (login) => !!db.prepare('SELECT 1 FROM users WHERE login = ?').get(login);
  const uniqueLogin = (base, reserved) => {
    let login = base;
    for (let n = 2; loginTaken(login) || reserved.has(login); n++) login = `${base}${n}`;
    reserved.add(login);
    return login;
  };

  app.get('/api/groups/:id/students', teacher, (c) => {
    const g = groupOf(Number(c.req.param('id')));
    if (!g) return c.json({ error: 'Topilmadi' }, 404);
    const students = db.prepare(`
      SELECT u.id, u.login, u.full_name, u.active, u.created_at,
             (SELECT COUNT(*) FROM progress p WHERE p.user_id = u.id AND p.completed_at IS NOT NULL) AS completed,
             (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id AND a.submitted_at IS NOT NULL) AS attempts,
             (SELECT MAX(s.expires_at) FROM sessions s WHERE s.user_id = u.id) AS last_session
      FROM users u WHERE u.role = 'student' AND u.group_id = ? ORDER BY u.active DESC, u.full_name
    `).all(g.id);
    return c.json({ group: g, students });
  });

  // 1-qadam: faylni o'qib, ko'rib chiqish uchun ro'yxatni qaytaradi (hech narsa saqlanmaydi).
  app.post('/api/groups/:id/students/parse', teacher, async (c) => {
    const g = groupOf(Number(c.req.param('id')));
    if (!g) return c.json({ error: 'Topilmadi' }, 404);
    let name;
    try { name = decodeURIComponent(c.req.header('x-filename') || ''); } catch { name = ''; }
    try {
      const buf = await readBody(c.req.raw.body, 5 * 1024 * 1024);
      const { students, warnings } = extractStudents(fileToRows(name, buf));
      const existing = new Set(db.prepare("SELECT full_name FROM users WHERE role = 'student' AND group_id = ?").all(g.id)
        .map((r) => r.full_name.toLowerCase()));
      const otherGroups = new Set(students.filter((s) => s.group && s.group !== g.name.toUpperCase()).map((s) => s.group));
      if (otherGroups.size) {
        warnings.push(`Faylda boshqa guruhlar ham bor (${[...otherGroups].join(', ')}). Faqat ${g.name} talabalari olindi`);
      }
      const list = students
        .filter((s) => !s.group || s.group === g.name.toUpperCase())
        .map((s) => ({ full_name: s.full_name, login: s.login ?? null, exists: existing.has(s.full_name.toLowerCase()) }));
      return c.json({ group: g, students: list, warnings });
    } catch (err) {
      if (err instanceof UploadError) return c.json({ error: err.message }, err.status);
      return c.json({ error: err.message }, 400);
    }
  });

  // 2-qadam: tasdiqlangan ro'yxatni saqlaydi. Parollar faqat shu javobda bir marta qaytadi.
  app.post('/api/groups/:id/students', teacher, async (c) => {
    const g = groupOf(Number(c.req.param('id')));
    if (!g) return c.json({ error: 'Topilmadi' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const list = Array.isArray(body.students) ? body.students : [];
    if (!list.length) return c.json({ error: 'Roʻyxat boʻsh' }, 400);
    if (list.length > MAX_STUDENTS) return c.json({ error: `Bir martada ${MAX_STUDENTS} tadan koʻp emas` }, 400);
    const existing = new Set(db.prepare("SELECT full_name FROM users WHERE role = 'student' AND group_id = ?").all(g.id)
      .map((r) => r.full_name.toLowerCase()));
    const reserved = new Set();
    const created = [];
    const skipped = [];
    const prepared = [];
    for (const s of list) {
      const full = clean(s?.full_name);
      if (!full || full.length > 120 || !/\p{L}{2,}/u.test(full)) return c.json({ error: `Notoʻgʻri ism: «${String(s?.full_name ?? '').slice(0, 40)}»` }, 400);
      if (existing.has(full.toLowerCase())) { skipped.push(full); continue; }
      existing.add(full.toLowerCase());
      let login;
      if (s.login) {
        login = String(s.login).toLowerCase().trim();
        if (!/^[a-z0-9._-]{3,40}$/.test(login)) return c.json({ error: `Login notoʻgʻri: «${login}». Faqat lotin harflari, raqam, nuqta` }, 400);
        if (loginTaken(login) || reserved.has(login)) return c.json({ error: `«${login}» logini band` }, 409);
        reserved.add(login);
      } else {
        login = uniqueLogin(baseLogin(full), reserved);
      }
      prepared.push({ full, login, password: generatePassword() });
    }
    const ins = db.prepare("INSERT INTO users (role, login, password_hash, full_name, group_id) VALUES ('student', ?, ?, ?, ?)");
    tx(db, () => {
      for (const p of prepared) {
        const id = Number(ins.run(p.login, hashPassword(p.password), p.full, g.id).lastInsertRowid);
        created.push({ id, full_name: p.full, login: p.login, password: p.password });
      }
    });
    return c.json({ group: g, created, skipped }, 201);
  });

  app.post('/api/users/:id/reset-password', teacher, (c) => {
    const u = db.prepare("SELECT id, login, full_name FROM users WHERE id = ? AND role = 'student'").get(Number(c.req.param('id')));
    if (!u) return c.json({ error: 'Topilmadi' }, 404);
    const password = generatePassword();
    tx(db, () => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); // eski kirishlar bekor
    });
    return c.json({ ...u, password });
  });

  // Butunlay o'chirish: talaba bilan birga uning test natijalari, progressi va sessiyalari ham o'chadi
  // (bazada ON DELETE CASCADE). Natijalarni saqlab qolish kerak bo'lsa, faolsizlantirish ishlatiladi.
  app.delete('/api/users/:id', teacher, (c) => {
    const r = db.prepare("DELETE FROM users WHERE id = ? AND role = 'student'").run(Number(c.req.param('id')));
    if (!r.changes) return c.json({ error: 'Topilmadi' }, 404);
    return c.json({ ok: true });
  });

  app.delete('/api/groups/:id/students', teacher, (c) => {
    const gid = Number(c.req.param('id'));
    if (!db.prepare('SELECT 1 FROM groups WHERE id = ?').get(gid)) return c.json({ error: 'Topilmadi' }, 404);
    const r = db.prepare("DELETE FROM users WHERE group_id = ? AND role = 'student'").run(gid);
    return c.json({ deleted: r.changes });
  });

  // Faolsizlantirish: talaba kira olmaydi, natijalari qoladi.
  app.patch('/api/users/:id', teacher, async (c) => {
    const u = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'student'").get(Number(c.req.param('id')));
    if (!u) return c.json({ error: 'Topilmadi' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const sets = [];
    const vals = [];
    if ('active' in body) { sets.push('active = ?'); vals.push(body.active ? 1 : 0); }
    if ('full_name' in body) {
      const full = clean(body.full_name);
      if (!full || full.length > 120) return c.json({ error: 'Ism notoʻgʻri' }, 400);
      sets.push('full_name = ?'); vals.push(full);
    }
    if (!sets.length) return c.json({ error: 'Oʻzgarish yoʻq' }, 400);
    tx(db, () => {
      db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, u.id);
      if (body.active === false) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    });
    return c.json({ ok: true });
  });
}
