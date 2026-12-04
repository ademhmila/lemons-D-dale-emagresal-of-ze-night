# DÉDALE DU MUSÉE 2046

A complete, playable 60 FPS top-down neon laser-maze game, rendered in 3D with
Three.js + React Three Fiber (Vite + TypeScript) on the frontend, with a tiny
Express + SQLite backend for multi-category leaderboards. The camera stays a
fixed top-down orthographic view — the whole maze is always visible, just
like the original 2D renderer it replaced — but walls, doors, bots, lasers,
particles and characters are now real lit 3D meshes with bloom
post-processing.

Reach the glowing **EXIT** before the clock runs out. Shoot orange
**destructible** walls to blast shortcuts; blue **indestructible** walls
ricochet your laser instead. Walk into a **Door** (`?` = mystery) for points
and a random effect — weapon mods, inverted controls, teleport, shield, speed
boost, radar, and more. Cross the **Cyan → Rose → Yellow** doors in order for
a combo reward (Mega Laser or 2x Score). Avoid — or shoot first — the patrol/
chase laser bots. On top of that, the maze can hide **Phase-Shift Dimensions**,
light-splitting **Prisms**, a **Time-Echo** door that clones your last few
seconds of play, and an arena-wide **beat pulse** that rewards shooting right
on the beat — see "Signature mechanics" below.

The whole run is reproducible: every arena is generated from a **Match
Seed**. Type one in on the main menu, roll a random one with 🎲, or leave it
blank for a random seed — the same seed always lays out the same maze, doors,
prisms and crystals, so you can race a friend on an identical arena or replay
your own run with "PLAY AGAIN (SAME SEED)".

## Project structure

```
lemmons/
  frontend/   Vite + TypeScript + Three.js/React Three Fiber game (95% of the app)
  backend/    Express + SQLite leaderboard API (5% of the app)
```

The simulation (`frontend/src/game/GameEngine.ts`) is fully renderer-agnostic —
it owns no DOM/Canvas/WebGL state. The 3D scene tree
(`frontend/src/scene/*.tsx`) reads it every frame via `useFrame` and never
triggers a React re-render per tick; only discrete state changes (menu ↔
match ↔ game over) cause React to re-render. The DOM menu/HUD layer
(`frontend/src/ui/Overlay.ts`) is plain imperative DOM, mounted as a sibling
of the R3F `<Canvas>`.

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

> These `npm run ...` scripts are defined in `lemmons/package.json`, so the
> terminal's working directory must be the `lemmons` folder itself (not its
> parent) — `cd` into it first if you get a "Missing script" error.

## Controls

- **Move**: `WASD` / `ZQSD` / Arrow keys (single player accepts all three)
- **Aim & shoot**: mouse — move to aim, left-click (or hold) to fire
- **Local 2-Player**: toggle it on the main menu — P1 uses `ZQSD` to move and
  the mouse to aim/shoot; P2 uses Arrow Keys to move and `Enter` to fire
  (aims in their last movement direction)
- **Mute**: speaker icon, top right, during a run (mutes SFX and the
  background music together)

All audio — SFX and a looping synthwave background track — is synthesized
live with the Web Audio API (`frontend/src/game/AudioEngine.ts`). There are
no audio asset files to download or ship.

## Game modes

- **Classic** — one 90s run to the exit, with a time-remaining bonus on clear
- **Chaos** — a random door-style effect is forced on you every ~10s
- **Survival** — no exit goal; survive 120s against waves of bots that keep
  arriving, bank as much score as you can

The main menu title screen isn't idle — it runs a lightweight **Attract
Mode** demo (its own mini maze, bots and lasers) behind the menu panel while
you decide what to play.

## Boot intro & loading bar

On a fresh load, before the main menu, an **Intro** sequence
([`frontend/src/game/Intro.ts`](frontend/src/game/Intro.ts) for timing/stage
logic, rendered as a DOM/CSS overlay by
[`frontend/src/ui/IntroOverlay.tsx`](frontend/src/ui/IntroOverlay.tsx)) runs a
neon loading bar driven by real startup work — sprite/config readiness, generating
and validating all 10 campaign levels, warming up the Web Audio synth, and
checking leaderboard-client reachability — so the percentage reflects actual
progress rather than a fake animation. A short minimum display window keeps
it from flickering by on fast loads, and a laser-spark tip with a small ship
(colored to match your saved character) rides the fill edge up to 100%, then
a brief "ENTRER DANS L'ARÈNE" hold before handing off to the main menu.

Press `Space`, `Enter`, or click at any point to skip straight to the menu.
**RÉGLAGES** (Settings) has an **Ignorer l'intro au démarrage** toggle,
persisted to `localStorage`, for players and testers who want to land on the
main menu immediately on every future load.

## Signature mechanics

- **Phase-Shift Dimensions** — some indestructible walls only exist in one
  of two phases, **Cyan** or **Magenta** (shown in the HUD phase badge).
  Walk over a glowing **Phase Crystal** to flip the arena's phase and open
  up situational shortcuts. The baseline path to the exit never depends on
  phase — crystals only ever add detours, never block the only way through.
- **Prisms, Sensors & Gates** — fire a plain (non-colored) laser into a
  **Prism** and it splits into three colored beams (cyan / magenta /
  yellow). Land a colored beam on the matching **Sensor** to light it; once
  every sensor in a gate group is lit, the **Gate** walls tied to that group
  are blown open.
  Charged Shot and Mega Laser can also trigger prisms.
- **Time-Echo Clone Door** — walking into one records 4 seconds of your own
  movement, aim and fire inputs, then spawns a **Ghost** that replays them
  from the door for the next 4 seconds, firing lasers that score exactly
  like your own shots.
- **Beat-Synced Arena Pulse** — the whole arena glows in time with a
  128 BPM pulse. Fire right on the beat (the HUD flashes at the "Perfect"
  window) for an instant-break shot, bonus score and a distinct sting.
- **Charge Shot** — hold the fire button to charge up (visible as a
  charging ring around your ship); release for a piercing shot that can
  punch through multiple destructible walls in a line instead of stopping
  at the first one.
- **Pact Doors** (`$`) — a 50/50 gamble that trades score for time left, or
  time left for score.
- **Mimic Doors** (`!`) — a 50/50 trick: either a decoy bot spawns nearby,
  or the real exit silently relocates and an arrow indicator points you to
  its new position.

## Defeat sequence

Losing — the clock runs out on Classic/Chaos, or a Survival run ends without
clearing it — plays its own distinct sequence rather than reusing the
victory screen with different text: a descending sawtooth SFX
(`AudioEngine.defeat()`), a camera shake, a red shockwave/particle burst, and
a brief screen-glitch pulse (`frontend/src/scene/DefeatGlitch.tsx`) timed to
a new `'losing'` engine state that mirrors the existing win-state machine.
The game-over and level-result cards get a flickering red entrance animation
in this case instead of the normal gold "VICTOIRE" styling.

## Powers & Upgrades

Clearing certain campaign levels permanently unlocks new player-triggered
abilities and strengthens your character, persisted to `localStorage`
alongside campaign progress
([`frontend/src/game/powers.ts`](frontend/src/game/powers.ts),
[`frontend/src/game/progress.ts`](frontend/src/game/progress.ts)):

- **Dash** (unlocked clearing level 3) — press `Shift` to instantly propel
  in your current movement direction, on a short cooldown. Independent of
  the door-granted temporary effects system.
- **Upgrade tiers** — clearing one of the 3 sector-milestone levels (4, 7,
  10) raises your selected character's upgrade tier (0→3). Each tier adds a
  brighter, larger glowing aura ring around your character model in the 3D
  scene.

Either kind of unlock shows an **ÉVOLUTION !** reward screen right after a
level win, before the usual level-result screen.

## Match Seed & replay

Every arena, door layout, prism/sensor/gate chain and phase-crystal
placement is derived from a single string seed (`generateMaze(seed, ...)`
in [`frontend/src/game/Maze.ts`](frontend/src/game/Maze.ts)). Live-match
randomness — bot wander decisions, which random effect a mystery door
rolls, chaos-mode ticks — is **not** seeded, so two runs on the same seed
have an identical arena but can still play out differently.

After a run, the game-over screen shows the seed and a **COPY SUMMARY**
button that copies a shareable plain-text recap (score, doors, shots,
walls, time left, seed) to the clipboard.

## Level Map & progression

Beyond the freeform Quick Play menu, **CARTE DES NIVEAUX** on the main menu
opens a single unified, pannable/zoomable 10-level campaign map
([`frontend/src/game/levelMapLayout.ts`](frontend/src/game/levelMapLayout.ts)
for node positions, built from [`frontend/src/game/levels.ts`](frontend/src/game/levels.ts)),
grouped into 3 sectors with sector tabs that dim non-matching nodes rather
than switching screens. Drag to pan, scroll/pinch or the `+`/`−` buttons to
zoom:

- **Secteur 01 · Core & Ricochet** (levels 1–4) — entry & shortcuts, mirror
  ricochets, color sequences, inverted states
- **Secteur 02 · Dimensions & Echoes** (levels 5–7) — Phase-Shift, Prisms &
  Sensors, the Time-Echo clone door
- **Secteur 03 · Bots, Beat & Final Core** (levels 8–10) — bot swarms,
  beat-synced pulse, and a high-stakes chaos-mode final level

Each level has its own fixed layout size, destructible-wall ratio,
mystery/pact/mimic door mix, timer, bot count/speed, and beat tempo, tuned to
spotlight one mechanic at a time — early levels keep Phase-Shift and Prisms
switched off entirely so newer mechanics are introduced gradually. The last
level of each sector is a **milestone** node, shown with a distinct
double-ring border on the map.

Clearing a level unlocks the next one and awards 1–3 stars based on score
thresholds (`starThresholds` per level). Progress — unlocked levels, stars,
best score/time per level — is saved to `localStorage`
([`frontend/src/game/progress.ts`](frontend/src/game/progress.ts)).
**RÉGLAGES** (Settings) on the main menu has an **Unlock All Levels** toggle
for free exploration without replaying the campaign in order.

The Leaderboards screen can filter any category down to a single level (or
"Tous les niveaux / Libre" for freeform-mode runs), and score submissions
carry the level id end-to-end into the backend (`level` column in
[`backend/db.js`](backend/db.js)) so level-specific leaderboards work the
same locally and on the server.

## Leaderboard categories

Best Score, Doors Entered, Shots Fired, Best Time Left, Walls Destroyed —
all served from `GET /api/leaderboards` and written via `POST /api/scores`.
Submissions include the match seed and elapsed run time, and the backend
runs basic sanity checks (`validateSanity` in
[`backend/server.js`](backend/server.js)) that reject scores with an
impossible run duration or wildly implausible stats before they're saved.

## Retheming

All colors, the title and the subtitle live in one place:
[`frontend/src/config.ts`](frontend/src/config.ts) (`THEME`). Gameplay
constants (timer length, speeds, bot count, etc.) live right next to it in
the same file (`GAME`).
