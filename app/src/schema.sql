-- BNTV platformasi bazasi. Jadval va ustun nomlari inglizcha, matnlar o'zbekcha/ruscha.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS semesters (
  id          TEXT PRIMARY KEY,            -- 'K' kuzgi, 'B' bahorgi
  name        TEXT NOT NULL,
  start_date  TEXT                         -- YYYY-MM-DD, taxminiy bo'lishi mumkin
);

CREATE TABLE IF NOT EXISTS groups (
  id                 INTEGER PRIMARY KEY,
  name               TEXT NOT NULL UNIQUE, -- 'BI-224'
  direction          TEXT NOT NULL,        -- 'Bojxona ishi'
  course             INTEGER NOT NULL,
  lang               TEXT NOT NULL CHECK (lang IN ('uz','ru')),
  semester_id        TEXT NOT NULL REFERENCES semesters(id),
  hours_lecture      INTEGER NOT NULL DEFAULT 0,
  hours_practice     INTEGER NOT NULL DEFAULT 0,
  hours_independent  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY,
  role           TEXT NOT NULL CHECK (role IN ('teacher','student')),
  login          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  full_name      TEXT NOT NULL,
  group_id       INTEGER REFERENCES groups(id),
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (role = 'teacher' OR group_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,            -- tokenning o'zi emas, sha256 xeshi saqlanadi
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS topics (
  id           INTEGER PRIMARY KEY,
  num          INTEGER NOT NULL UNIQUE,    -- o'quv dasturdagi raqami
  title_uz     TEXT NOT NULL,
  title_ru     TEXT,
  summary_uz   TEXT,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published'))
);

-- Guruhning darslar ketma-ketligi: bitta mavzu bir nechta darsga cho'zilishi mumkin.
CREATE TABLE IF NOT EXISTS group_lessons (
  group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL,              -- 1, 2, 3 ...
  topic_id  INTEGER NOT NULL REFERENCES topics(id),
  PRIMARY KEY (group_id, position)
);

CREATE TABLE IF NOT EXISTS materials (
  id            INTEGER PRIMARY KEY,
  topic_id      INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  lang          TEXT NOT NULL CHECK (lang IN ('uz','ru')),
  kind          TEXT NOT NULL CHECK (kind IN ('lecture','video','slides')),
  title         TEXT,
  body          TEXT,                      -- ma'ruza matni (oddiy matn)
  url           TEXT,                      -- YouTube havolasi
  file_path     TEXT,                      -- storage/ ichidagi nisbiy yo'l
  original_name TEXT,                      -- yuklangan fayl nomi
  mime          TEXT,
  size          INTEGER,
  downloadable  INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS progress (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id      INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  opened_at     TEXT,
  completed_at  TEXT,
  PRIMARY KEY (user_id, topic_id)
);

-- Dars jadvali
CREATE TABLE IF NOT EXISTS pairs (
  num         INTEGER PRIMARY KEY,         -- juftlik raqami
  start_time  TEXT NOT NULL,
  end_time    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schedule_slots (
  id           INTEGER PRIMARY KEY,
  code         TEXT NOT NULL UNIQUE,       -- 'k-m-bi'
  kind         TEXT NOT NULL,              -- 'Maʼruza', 'Amaliy', 'Maʼruza/Seminar'
  semester_id  TEXT NOT NULL REFERENCES semesters(id),
  room         TEXT,
  source       TEXT,
  first_date   TEXT                        -- birinchi dars sanasi; bo'sh bo'lsa semestr boshi
);

CREATE TABLE IF NOT EXISTS slot_groups (
  slot_id   INTEGER NOT NULL REFERENCES schedule_slots(id) ON DELETE CASCADE,
  group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (slot_id, group_id)
);

CREATE TABLE IF NOT EXISTS slot_times (
  slot_id   INTEGER NOT NULL REFERENCES schedule_slots(id) ON DELETE CASCADE,
  weekday   INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),  -- 1 = dushanba
  pair_num  INTEGER NOT NULL REFERENCES pairs(num),
  PRIMARY KEY (slot_id, weekday, pair_num)
);

-- Kunlik o'zgarishlar: ko'chirildi, bekor qilindi, boshqa xona
CREATE TABLE IF NOT EXISTS schedule_changes (
  id         INTEGER PRIMARY KEY,
  slot_id    INTEGER NOT NULL REFERENCES schedule_slots(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,                -- asl dars sanasi
  pair_num   INTEGER NOT NULL,
  change     TEXT NOT NULL CHECK (change IN ('cancelled','moved','room')),
  new_date   TEXT,
  new_pair   INTEGER,
  new_room   TEXT,
  note       TEXT
);

-- Testlar
CREATE TABLE IF NOT EXISTS questions (
  id          INTEGER PRIMARY KEY,
  topic_id    INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  lang        TEXT NOT NULL CHECK (lang IN ('uz','ru')),
  text        TEXT NOT NULL,
  image_path  TEXT,
  archived    INTEGER NOT NULL DEFAULT 0  -- urinishlarda ishlatilgan savol o'chirilganda arxivlanadi
);

CREATE TABLE IF NOT EXISTS options (
  id           INTEGER PRIMARY KEY,
  question_id  INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  position     INTEGER NOT NULL,
  text         TEXT NOT NULL,
  is_correct   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tests (
  id              INTEGER PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('joriy','oraliq','yakuniy')),
  title           TEXT NOT NULL,
  lang            TEXT NOT NULL CHECK (lang IN ('uz','ru')),
  topic_id        INTEGER REFERENCES topics(id),   -- joriy test uchun
  question_count  INTEGER NOT NULL,
  minutes         INTEGER NOT NULL,
  attempts        INTEGER NOT NULL,
  max_score       REAL NOT NULL,
  pass_score      REAL,
  opens_at        TEXT,
  closes_at       TEXT,
  show_answers    INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published'))
);

-- Oraliq/yakuniy nazorat qaysi mavzular bazasidan olinadi
CREATE TABLE IF NOT EXISTS test_topics (
  test_id   INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  topic_id  INTEGER NOT NULL REFERENCES topics(id),
  PRIMARY KEY (test_id, topic_id)
);

CREATE TABLE IF NOT EXISTS attempts (
  id              INTEGER PRIMARY KEY,
  test_id         INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at      TEXT NOT NULL,
  deadline_at     TEXT NOT NULL,           -- server vaqti bo'yicha
  submitted_at    TEXT,
  correct_count   INTEGER,
  score           REAL,
  tab_switches    INTEGER NOT NULL DEFAULT 0
);

-- Har urinishda savollar va variantlar tartibi serverda belgilanadi
CREATE TABLE IF NOT EXISTS attempt_answers (
  attempt_id        INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  position          INTEGER NOT NULL,
  question_id       INTEGER NOT NULL REFERENCES questions(id),
  option_order      TEXT NOT NULL,         -- JSON: option id lar ro'yxati
  chosen_option_id  INTEGER REFERENCES options(id),
  PRIMARY KEY (attempt_id, position)
);

-- Mustaqil ta'lim
CREATE TABLE IF NOT EXISTS independent_tasks (
  id               INTEGER PRIMARY KEY,
  direction_code   TEXT NOT NULL,          -- 'y' yurisprudensiya, 'b' bojxona ishi
  semester_id      TEXT NOT NULL REFERENCES semesters(id),
  title            TEXT NOT NULL,
  hours            INTEGER NOT NULL,
  after_topic_id   INTEGER REFERENCES topics(id)
);

CREATE INDEX IF NOT EXISTS idx_users_group ON users(group_id);
CREATE INDEX IF NOT EXISTS idx_questions_topic ON questions(topic_id, lang);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts(user_id, test_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
