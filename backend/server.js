import express from 'express';
import cors from 'cors';
import http from 'http';
import { WebSocketServer } from 'ws';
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
  if (entry.level !== null && (!Number.isInteger(entry.level) || entry.level < 1 || entry.level > 9999)) return 'implausible level';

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

const server = http.createServer(app);

/**
 * Live Spectator relay — rooms keyed by a short code. A "host" (the active
 * player) sends maze metadata once and a throttled stream of mutable-state
 * snapshots; "spectators" are read-only and may only send a cheer emoji,
 * which is relayed back out, never affecting score/timer/physics. This is
 * a pure fan-out relay: the server holds no game logic.
 */
const wss = new WebSocketServer({ server, path: '/ws' });
const ALLOWED_CHEERS = ['🔥', '⚡', '👏'];
/** @type {Map<string, { hostWs: import('ws').WebSocket, spectators: Set<import('ws').WebSocket>, meta: any, lastSnapshot: any }>} */
const rooms = new Map();

function makeRoomCode() {
  let code;
  do {
    code = Math.random().toString(36).slice(2, 7).toUpperCase();
  } while (rooms.has(code));
  return code;
}

function send(ws, msg) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

wss.on('connection', (ws) => {
  let role = null; // 'host' | 'spectator'
  let roomCode = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'join-host' && !roomCode) {
      roomCode = makeRoomCode();
      role = 'host';
      rooms.set(roomCode, { hostWs: ws, spectators: new Set(), meta: null, lastSnapshot: null });
      send(ws, { type: 'host-joined', code: roomCode });
      return;
    }

    if (msg.type === 'join-watch' && !roomCode) {
      const code = String(msg.code || '').toUpperCase().slice(0, 8);
      const room = rooms.get(code);
      if (!room) {
        send(ws, { type: 'watch-error', reason: 'not-found' });
        return;
      }
      role = 'spectator';
      roomCode = code;
      room.spectators.add(ws);
      send(ws, { type: 'watch-joined', spectatorCount: room.spectators.size });
      if (room.meta) send(ws, { type: 'meta', meta: room.meta });
      if (room.lastSnapshot) send(ws, { type: 'snapshot', snapshot: room.lastSnapshot });
      send(room.hostWs, { type: 'spectator-count', count: room.spectators.size });
      return;
    }

    const room = roomCode ? rooms.get(roomCode) : null;
    if (!room) return;

    if (role === 'host' && ws === room.hostWs) {
      if (msg.type === 'meta') {
        room.meta = msg.meta;
        for (const spec of room.spectators) send(spec, { type: 'meta', meta: msg.meta });
      } else if (msg.type === 'snapshot') {
        room.lastSnapshot = msg.snapshot;
        for (const spec of room.spectators) send(spec, { type: 'snapshot', snapshot: msg.snapshot });
      }
      return;
    }

    if (role === 'spectator' && msg.type === 'cheer' && ALLOWED_CHEERS.includes(msg.emoji)) {
      const payload = { type: 'cheer', emoji: msg.emoji };
      send(room.hostWs, payload);
      for (const spec of room.spectators) {
        if (spec !== ws) send(spec, payload);
      }
    }
  });

  ws.on('close', () => {
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;
    if (role === 'host') {
      for (const spec of room.spectators) send(spec, { type: 'host-left' });
      rooms.delete(roomCode);
    } else if (role === 'spectator') {
      room.spectators.delete(ws);
      send(room.hostWs, { type: 'spectator-count', count: room.spectators.size });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Neon Laser Maze backend listening on http://localhost:${PORT}`);
});
