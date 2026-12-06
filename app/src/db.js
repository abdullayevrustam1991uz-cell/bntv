import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const APP_DIR = join(here, '..');
export const DEFAULT_STORAGE = join(APP_DIR, 'storage');
export const DEFAULT_DB_PATH = join(DEFAULT_STORAGE, 'bntv.db');

// Serverda fayllar va baza bitta papkada: BNTV_STORAGE berilsa, baza ham o'sha yerda.
export const storageDir = () => process.env.BNTV_STORAGE || DEFAULT_STORAGE;
export const dbPath = () => process.env.BNTV_DB || join(storageDir(), 'bntv.db');

// Eski bazaga keyin qo'shilgan ustunlar (schema.sql da ham bor, yangi bazaga u yerdan tushadi).
const ADDED_COLUMNS = [
  ['schedule_slots', 'first_date', 'TEXT'],
  ['materials', 'original_name', 'TEXT'],
  ['materials', 'mime', 'TEXT'],
  ['materials', 'size', 'INTEGER'],
  ['questions', 'archived', 'INTEGER NOT NULL DEFAULT 0'],
];

// Baza ochiladi va sxema qo'llanadi (IF NOT EXISTS, qayta ishga tushirish xavfsiz).
export function openDb(path = dbPath()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(join(here, 'schema.sql'), 'utf8'));
  for (const [table, column, type] of ADDED_COLUMNS) {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
    if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
