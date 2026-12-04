import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

export const db = new Database(path.join(dataDir, 'scores.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'classic',
    score INTEGER NOT NULL DEFAULT 0,
    doors_entered INTEGER NOT NULL DEFAULT 0,
    shots INTEGER NOT NULL DEFAULT 0,
    time_remaining REAL NOT NULL DEFAULT 0,
    walls_destroyed INTEGER NOT NULL DEFAULT 0,
    seed TEXT,
    elapsed_seconds REAL,
    level INTEGER,
    player_count INTEGER NOT NULL DEFAULT 1,
    compliant INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Migrate pre-seed databases in place so existing leaderboards keep working.
const existingCols = new Set(db.prepare('PRAGMA table_info(scores)').all().map((c) => c.name));
if (!existingCols.has('seed')) db.exec('ALTER TABLE scores ADD COLUMN seed TEXT');
if (!existingCols.has('elapsed_seconds')) db.exec('ALTER TABLE scores ADD COLUMN elapsed_seconds REAL');
if (!existingCols.has('level')) db.exec('ALTER TABLE scores ADD COLUMN level INTEGER');
if (!existingCols.has('player_count')) db.exec('ALTER TABLE scores ADD COLUMN player_count INTEGER NOT NULL DEFAULT 1');
if (!existingCols.has('compliant')) db.exec('ALTER TABLE scores ADD COLUMN compliant INTEGER NOT NULL DEFAULT 1');

const CATEGORY_COLUMNS = {
  score: 'score',
  doors: 'doors_entered',
  shots: 'shots',
  time: 'time_remaining',
  walls: 'walls_destroyed',
};

export function insertScore(entry) {
  const stmt = db.prepare(`
    INSERT INTO scores (nickname, mode, score, doors_entered, shots, time_remaining, walls_destroyed, seed, elapsed_seconds, level, player_count, compliant)
    VALUES (@nickname, @mode, @score, @doorsEntered, @shots, @timeRemaining, @wallsDestroyed, @seed, @elapsedSeconds, @level, @playerCount, @compliant)
  `);
  const info = stmt.run({
    nickname: entry.nickname,
    mode: entry.mode ?? 'classic',
    score: entry.score ?? 0,
    doorsEntered: entry.doorsEntered ?? 0,
    shots: entry.shots ?? 0,
    timeRemaining: entry.timeRemaining ?? 0,
    wallsDestroyed: entry.wallsDestroyed ?? 0,
    seed: entry.seed ?? null,
    elapsedSeconds: entry.elapsedSeconds ?? null,
    level: entry.level ?? null,
    playerCount: entry.playerCount ?? 1,
    compliant: entry.compliant === false ? 0 : 1,
  });
  return info.lastInsertRowid;
}

export function getLeaderboard(category = 'score', mode = null, limit = 10, level = null) {
  const column = CATEGORY_COLUMNS[category] ?? 'score';
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 10));
  let query = `SELECT nickname, mode, score, doors_entered AS doorsEntered, shots,
                      time_remaining AS timeRemaining, walls_destroyed AS wallsDestroyed,
                      seed, elapsed_seconds AS elapsedSeconds, level,
                      player_count AS playerCount, compliant, created_at AS createdAt
               FROM scores`;
  const conditions = [];
  const params = [];
  if (mode) {
    conditions.push('mode = ?');
    params.push(mode);
  }
  if (level !== null && level !== undefined) {
    conditions.push('level = ?');
    params.push(level);
  }
  if (conditions.length > 0) query += ` WHERE ${conditions.join(' AND ')}`;
  query += ` ORDER BY ${column} DESC LIMIT ?`;
  params.push(safeLimit);
  return db
    .prepare(query)
    .all(...params)
    .map((row) => ({ ...row, compliant: row.compliant !== 0 }));
}

export function getAllLeaderboards(mode = null, limit = 10, level = null) {
  const result = {};
  for (const category of Object.keys(CATEGORY_COLUMNS)) {
    result[category] = getLeaderboard(category, mode, limit, level);
  }
  return result;
}
