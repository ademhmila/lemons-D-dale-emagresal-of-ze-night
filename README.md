# NEON LASER MAZE

A complete, playable 60 FPS top-down neon laser-maze game. Vite + HTML5 Canvas
(TypeScript) on the frontend, a tiny Express + SQLite backend for multi-category
leaderboards.

Reach the glowing **EXIT** before the clock runs out. Shoot orange
**destructible** walls to blast shortcuts; blue **indestructible** walls
ricochet your laser instead. Walk into a **Door** (`?` = mystery) for points
and a random effect — weapon mods, inverted controls, teleport, shield, speed
boost, radar, and more. Cross the **Cyan → Rose → Yellow** doors in order for
a combo reward (Mega Laser or 2x Score). Avoid — or shoot first — the patrol/
chase laser bots.

## Project structure

```
lemmons/
  frontend/   Vite + TypeScript + Canvas game (95% of the app)
  backend/    Express + SQLite leaderboard API (5% of the app)
```

## Run it

Requires Node.js 18+.

```powershell
npm run install:all
```

```powershell
npm run dev
```

This starts the backend on `http://localhost:8787` and the frontend on
`http://localhost:5173` together. Open the frontend URL in your browser.

The frontend works fine even if the backend isn't running — scores fall back
to `localStorage` and the leaderboard screen says "Server offline" — but
start both to get the shared, persistent leaderboards.

To run them separately instead:

```powershell
npm run dev:backend
```

```powershell
npm run dev:frontend
```

## Controls

- **Move**: `WASD` / `ZQSD` / Arrow keys (single player accepts all three)
- **Aim & shoot**: mouse — move to aim, left-click (or hold) to fire
- **Local 2-Player**: toggle it on the main menu — P1 uses `ZQSD` to move and
  the mouse to aim/shoot; P2 uses Arrow Keys to move and `Enter` to fire
  (aims in their last movement direction)
- **Mute**: speaker icon, top right, during a run

## Game modes

- **Classic** — one 90s run to the exit, with a time-remaining bonus on clear
- **Chaos** — a random door-style effect is forced on you every ~10s
- **Survival** — no exit goal; survive 120s against waves of bots that keep
  arriving, bank as much score as you can

## Leaderboard categories

Best Score, Doors Entered, Shots Fired, Best Time Left, Walls Destroyed —
all served from `GET /api/leaderboards` and written via `POST /api/scores`.

## Retheming

All colors, the title and the subtitle live in one place:
[`frontend/src/config.ts`](frontend/src/config.ts) (`THEME`). Gameplay
constants (timer length, speeds, bot count, etc.) live right next to it in
the same file (`GAME`).
