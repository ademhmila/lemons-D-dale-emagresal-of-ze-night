import express from 'express';
import cors from 'cors';
import { insertScore, getLeaderboard, getAllLeaderboards } from './db.js';

const app = express();
const PORT = process.env.PORT || 8787;

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.post('/api/scores', (req, res) => {
  const { nickname, mode, score, doorsEntered, shots, timeRemaining, wallsDestroyed } = req.body ?? {};

  if (typeof nickname !== 'string' || nickname.trim().length === 0) {
    return res.status(400).json({ error: 'nickname is required' });
  }

  const cleanNickname = nickname.trim().slice(0, 20);

  try {
    const id = insertScore({
      nickname: cleanNickname,
      mode: typeof mode === 'string' ? mode : 'classic',
      score: Number(score) || 0,
      doorsEntered: Number(doorsEntered) || 0,
      shots: Number(shots) || 0,
      timeRemaining: Number(timeRemaining) || 0,
      wallsDestroyed: Number(wallsDestroyed) || 0,
    });
    res.status(201).json({ ok: true, id });
  } catch (err) {
    console.error('Failed to insert score', err);
    res.status(500).json({ error: 'failed to save score' });
  }
});

app.get('/api/leaderboards', (req, res) => {
  const { category, mode, limit } = req.query;

  try {
    if (category) {
      const rows = getLeaderboard(String(category), mode ? String(mode) : null, limit);
      return res.json({ category, rows });
    }
    const all = getAllLeaderboards(mode ? String(mode) : null, limit);
    res.json(all);
  } catch (err) {
    console.error('Failed to read leaderboards', err);
    res.status(500).json({ error: 'failed to read leaderboards' });
  }
});

app.listen(PORT, () => {
  console.log(`Neon Laser Maze backend listening on http://localhost:${PORT}`);
});
