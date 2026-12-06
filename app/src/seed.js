// data/*.json dagi ma'lumotlarni bazaga yuklaydi. Buyruq: scripts/seed.js
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tx, APP_DIR } from './db.js';
import { hashPassword, generatePassword } from './auth.js';

const DATA_DIR = join(APP_DIR, '..', 'data');

const read = (name) => JSON.parse(readFileSync(join(DATA_DIR, name), 'utf8'));

const WEEKDAYS = { Dushanba: 1, Seshanba: 2, Chorshanba: 3, Payshanba: 4, Juma: 5, Shanba: 6, Yakshanba: 7 };
const semesterOf = (name) => (name.startsWith('Kuzgi') ? 'K' : 'B');
const directionCode = (direction) => (direction.startsWith('Yuris') ? 'y' : 'b');
const isoDate = ([y, m, d]) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// O'qituvchi loginini o'zgartirish (BNTV_TEACHER_LOGIN). Server ishga tushganda chaqiriladi.
// Qaytaradi: 'changed' | 'same' | 'no-teacher' | 'invalid' | 'taken'.
// Yangi rasmiy dars jadvali kelganda: data/dars_jadvali.json dagi haftalik darslar va xona bazaga yoziladi.
// Faqat JSON'dagi "manba" bazadagidan farq qilgan mashg'ulotlar yangilanadi, shuning uchun har ishga
// tushishda o'qituvchining interfeysda qilgan o'zgarishlarini bosib ketmaydi. Birinchi dars sanasi o'zgarmaydi.
export function syncSchedule(db) {
  const schedule = read('dars_jadvali.json');
  const get = db.prepare('SELECT id, source FROM schedule_slots WHERE code = ?');
  const updated = [];
  tx(db, () => {
    for (const m of schedule.mashgulotlar) {
      const slot = get.get(m.id);
      if (!slot || slot.source === m.manba) continue;
      db.prepare('UPDATE schedule_slots SET room = ?, source = ? WHERE id = ?').run(m.xona, m.manba, slot.id);
      db.prepare('DELETE FROM slot_times WHERE slot_id = ?').run(slot.id);
      for (const h of m.haftalik) {
        const wd = WEEKDAYS[h.kun];
        if (!wd) throw new Error(`Nomaʼlum kun: ${h.kun}`);
        db.prepare('INSERT INTO slot_times (slot_id, weekday, pair_num) VALUES (?, ?, ?)').run(slot.id, wd, h.juftlik);
      }
      updated.push(m.id);
    }
  });
  return updated;
}

export function setTeacherLogin(db, login) {
  const wanted = String(login || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(wanted)) return 'invalid';
  const teacher = db.prepare("SELECT id, login FROM users WHERE role = 'teacher' ORDER BY id LIMIT 1").get();
  if (!teacher) return 'no-teacher';
  if (teacher.login === wanted) return 'same';
  const other = db.prepare('SELECT id FROM users WHERE login = ? AND id <> ?').get(wanted, teacher.id);
  if (other) return 'taken';
  db.prepare('UPDATE users SET login = ? WHERE id = ?').run(wanted, teacher.id);
  return 'changed';
}

export function seed(db, { demo = false, teacherPassword } = {}) {
  if (db.prepare('SELECT COUNT(*) AS n FROM topics').get().n > 0) {
    throw new Error('Baza boʻsh emas. Qaytadan yuklash uchun: npm run seed -- --reset');
  }

  const topics = read('mavzular.json');
  const groups = read('guruhlar.json');
  const schedule = read('dars_jadvali.json');
  const independent = read('mustaqil_talim.json');
  const tests = read('testlar_uz.json');

  const out = { teacher: null, students: [] };

  tx(db, () => {
    for (const [id, s] of Object.entries(schedule.semestrlar)) {
      db.prepare('INSERT INTO semesters (id, name, start_date) VALUES (?, ?, ?)').run(id, s.name, isoDate(s.start));
    }

    const topicId = new Map();
    const insTopic = db.prepare(
      "INSERT INTO topics (num, title_uz, title_ru, summary_uz, status) VALUES (?, ?, ?, ?, 'published')",
    );
    for (const t of topics) {
      topicId.set(t.id, Number(insTopic.run(t.id, t.nomi_uz, t.nomi_ru, t.dastur_mazmuni).lastInsertRowid));
    }

    const groupId = new Map();
    const insGroup = db.prepare(`INSERT INTO groups
      (name, direction, course, lang, semester_id, hours_lecture, hours_practice, hours_independent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    const insLesson = db.prepare('INSERT INTO group_lessons (group_id, position, topic_id) VALUES (?, ?, ?)');
    for (const g of groups) {
      const id = Number(insGroup.run(
        g.guruh, g.yonalish, g.kurs, g.til, semesterOf(g.semestr), g.soat.maruza, g.soat.amaliy, g.soat.mustaqil,
      ).lastInsertRowid);
      groupId.set(g.guruh, id);
      g.mavzular_ketma_ketligi.forEach((num, i) => insLesson.run(id, i + 1, topicId.get(num)));
    }

    schedule.juftliklar.forEach(([start, end], i) => {
      db.prepare('INSERT INTO pairs (num, start_time, end_time) VALUES (?, ?, ?)').run(i + 1, start, end);
    });

    const insSlot = db.prepare(
      'INSERT INTO schedule_slots (code, kind, semester_id, room, source, first_date) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const m of schedule.mashgulotlar) {
      const slotId = Number(insSlot.run(m.id, m.turi, m.semestr, m.xona, m.manba, m.birinchi_dars ?? null).lastInsertRowid);
      for (const name of m.guruhlar) {
        const gid = groupId.get(name);
        if (!gid) throw new Error(`Jadvalda nomaʼlum guruh: ${name}`);
        db.prepare('INSERT INTO slot_groups (slot_id, group_id) VALUES (?, ?)').run(slotId, gid);
      }
      for (const h of m.haftalik) {
        const wd = WEEKDAYS[h.kun];
        if (!wd) throw new Error(`Nomaʼlum kun: ${h.kun}`);
        db.prepare('INSERT INTO slot_times (slot_id, weekday, pair_num) VALUES (?, ?, ?)').run(slotId, wd, h.juftlik);
      }
    }

    const insTask = db.prepare(
      'INSERT INTO independent_tasks (direction_code, semester_id, title, hours, after_topic_id) VALUES (?, ?, ?, ?, ?)',
    );
    for (const [key, list] of Object.entries(independent)) {
      const [dir, sem] = key; // 'yK' -> 'y', 'K'
      for (const t of list) insTask.run(dir, sem, t.topshiriq, t.soat, topicId.get(t.mavzudan_keyin));
    }

    const insQ = db.prepare("INSERT INTO questions (topic_id, lang, text) VALUES (?, 'uz', ?)");
    const insO = db.prepare('INSERT INTO options (question_id, position, text, is_correct) VALUES (?, ?, ?, ?)');
    const insTest = db.prepare(`INSERT INTO tests
      (kind, title, lang, topic_id, question_count, minutes, attempts, max_score, status)
      VALUES ('joriy', ?, 'uz', ?, 10, 60, 2, 2, 'draft')`);
    for (const [key, list] of Object.entries(tests)) {
      const num = parseInt(key, 10);
      const tid = topicId.get(num);
      if (!tid) throw new Error(`Testlarda nomaʼlum mavzu: ${key}`);
      for (const q of list) {
        const qid = Number(insQ.run(tid, q.savol).lastInsertRowid);
        q.variantlar.forEach((text, i) => insO.run(qid, i + 1, text, i === q.togri ? 1 : 0));
      }
      // Namuna savollar hali tekshirilmagan, shuning uchun test qoralama holatida.
      insTest.run(`${num}-mavzu boʻyicha joriy test`, tid);
    }

    const password = teacherPassword || generatePassword(12);
    db.prepare("INSERT INTO users (role, login, password_hash, full_name) VALUES ('teacher', 'ibrohimov', ?, 'U. Ibrohimov')")
      .run(hashPassword(password));
    out.teacher = { login: 'ibrohimov', password };

    if (demo) {
      const insStudent = db.prepare(
        "INSERT INTO users (role, login, password_hash, full_name, group_id) VALUES ('student', ?, ?, ?, ?)",
      );
      for (const [name, gid] of groupId) {
        const login = `talaba.${name.toLowerCase().replace('-', '')}`;
        const pw = generatePassword();
        insStudent.run(login, hashPassword(pw), `Sinov talaba (${name})`, gid);
        out.students.push({ group: name, login, password: pw });
      }
    }
  });

  return out;
}

