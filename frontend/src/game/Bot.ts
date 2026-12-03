import { GAME, THEME } from '../config';
import type { Vec2 } from '../types';
import { choice, dist, nextId, normalize } from './utils';
import type { MazeResult } from './Maze';

export type BotState = 'patrol' | 'chase';

export class Bot {
  id: string;
  pos: Vec2;
  radius = 15;
  color = THEME.colors.bot;
  state: BotState = 'patrol';
  target: Vec2;
  fireCooldownLeft = GAME.botFireCooldown * Math.random();
  alive = true;
  hitFlashTime = 0;

  constructor(pos: Vec2, private speedMult = 1) {
    this.id = nextId('bot');
    this.pos = { ...pos };
    this.target = { ...pos };
  }

  private pickPatrolTarget(maze: MazeResult) {
    const col = Math.max(0, Math.min(maze.cols - 1, Math.floor(this.pos.x / maze.cellSize)));
    const row = Math.max(0, Math.min(maze.rows - 1, Math.floor(this.pos.y / maze.cellSize)));
    const options = maze.neighbors[row]?.[col];
    if (options && options.length > 0) {
      this.target = choice(options);
    }
  }

  update(dt: number, maze: MazeResult, playerPositions: Vec2[]): { shouldFire: Vec2 | null } {
    let nearestPlayer: Vec2 | null = null;
    let nearestDist = Infinity;
    for (const p of playerPositions) {
      const d = dist(this.pos, p);
      if (d < nearestDist) {
        nearestDist = d;
        nearestPlayer = p;
      }
    }

    this.state = nearestPlayer && nearestDist < GAME.botDetectRadius ? 'chase' : 'patrol';

    if (this.state === 'chase' && nearestPlayer) {
      this.target = nearestPlayer;
    } else if (dist(this.pos, this.target) < 6) {
      this.pickPatrolTarget(maze);
    }

    const dir = normalize({ x: this.target.x - this.pos.x, y: this.target.y - this.pos.y });
    const speed = (this.state === 'chase' ? GAME.botSpeed * 1.15 : GAME.botSpeed) * this.speedMult;
    this.pos.x += dir.x * speed * dt;
    this.pos.y += dir.y * speed * dt;

    if (this.hitFlashTime > 0) this.hitFlashTime = Math.max(0, this.hitFlashTime - dt);

    this.fireCooldownLeft -= dt;
    if (this.state === 'chase' && nearestPlayer && this.fireCooldownLeft <= 0 && nearestDist < GAME.botDetectRadius) {
      this.fireCooldownLeft = GAME.botFireCooldown;
      return { shouldFire: nearestPlayer };
    }
    return { shouldFire: null };
  }
}
