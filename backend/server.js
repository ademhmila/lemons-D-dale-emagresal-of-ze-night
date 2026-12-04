import express from 'express';
import cors from 'cors';
import { insertScore, getLeaderboard, getAllLeaderboards } from './db.js';

const app = express();
const PORT = process.env.PORT || 8787;

app.use(cors());
app.use(express.json());

const VALID_MODES = ['classic', 'chaos', 'survival'];
const MIN_PLAYERS = 1;
const MAX_PLAYERS = 10;

/**
 * Basic server-side sanity checks — not a full anti-cheat system, just
 * enough to reject impossible run durations or wildly implausible stats
 * before they pollute the leaderboards.
 */
function validateSanity(entry) {
  const mode = VALID_MODES.includes(entry.mode) ? entry.mode : 'classic';
  if (!Number.isInteger(entry.playerCount) || entry.playerCount < MIN_PLAYERS || entry.playerCount > MAX_PLAYERS) {
    return `playerCount must be an integer between ${MIN_PLAYERS} and ${MAX_PLAYERS}`;
  }
  const maxAllowedTimer = entry.compliant ? (mode === 'survival' ? 120 : 120) : 300;
  const maxDuration = maxAllowedTimer + 15; // small buffer for timing jitter

  if (entry.score < 0) return 'score cannot be negative';
  if (entry.doorsEntered < 0) return 'doorsEntered cannot be negative';
  if (entry.shots < 0) return 'shots cannot be negative';
  if (entry.wallsDestroyed < 0) return 'wallsDestroyed cannot be negative';
  if (entry.timeRemaining < 0 || entry.timeRemaining > maxDuration) return 'implausible timeRemaining';

  if (entry.elapsedSeconds !== null) {
    if (entry.elapsedSeconds < 0 || entry.elapsedSeconds > maxDuration) {
      return 'implausible run duration';
    }
    const seconds = Math.max(1, entry.elapsedSeconds);
    if (entry.shots > seconds * 20 * entry.playerCount) return 'implausible shot rate';
    if (entry.score > seconds * 400 * entry.playerCount + 3000) return 'implausible score for run duration';
  } else {
    if (entry.shots > 3000 * entry.playerCount) return 'implausible shot count';
    if (entry.score > 50000 * entry.playerCount) return 'implausible score';
  }

  if (entry.doorsEntered > 250 * entry.playerCount) return 'implausible door count';
  if (entry.wallsDestroyed > entry.shots * 6 + 20) return 'implausible walls-destroyed count';
  if (entry.level !== null && (entry.level < 1 || entry.level > 12)) return 'implausible level';

  return null;
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.post('/api/scores', (req, res) => {
  const { nickname, mode, score, doorsEntered, shots, timeRemaining, wallsDestroyed, seed, elapsedSeconds, level, playerCount, compliant } = req.body ?? {};

  if (typeof nickname !== 'string' || nickname.trim().length === 0) {
    return res.status(400).json({ error: 'nickname is required' });
  }

  const parsedPlayerCount = playerCount === undefined || playerCount === null ? 1 : Number(playerCount);

  const entry = {
    nickname: nickname.trim().slice(0, 20),
    mode: typeof mode === 'string' ? mode : 'classic',
    score: Number(score) || 0,
    doorsEntered: Number(doorsEntered) || 0,
    shots: Number(shots) || 0,
    timeRemaining: Number(timeRemaining) || 0,
    wallsDestroyed: Number(wallsDestroyed) || 0,
    seed: typeof seed === 'string' ? seed.slice(0, 40) : null,
    elapsedSeconds: elapsedSeconds === undefined || elapsedSeconds === null ? null : Number(elapsedSeconds),
    level: level === undefined || level === null ? null : Number(level),
    playerCount: parsedPlayerCount,
    compliant: compliant === undefined ? true : Boolean(compliant),
  };

  const rejectReason = validateSanity(entry);
  if (rejectReason) {
    return res.status(400).json({ error: `rejected: ${rejectReason}` });
  }

  try {
    const id = insertScore(entry);
    res.status(201).json({ ok: true, id });
  } catch (err) {
    console.error('Failed to insert score', err);
    res.status(500).json({ error: 'failed to save score' });
  }
});

app.get('/api/leaderboards', (req, res) => {
  const { category, mode, limit, level } = req.query;
  const levelNum = level !== undefined ? Number(level) : null;

  try {
    if (category) {
      const rows = getLeaderboard(String(category), mode ? String(mode) : null, limit, levelNum);
      return res.json({ category, rows });
    }
    const all = getAllLeaderboards(mode ? String(mode) : null, limit, levelNum);
    res.json(all);
  } catch (err) {
    console.error('Failed to read leaderboards', err);
    res.status(500).json({ error: 'failed to read leaderboards' });
  }
});

app.listen(PORT, () => {
  console.log(`Neon Laser Maze backend listening on http://localhost:${PORT}`);
});
