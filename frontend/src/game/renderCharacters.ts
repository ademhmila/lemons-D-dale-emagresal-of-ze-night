import { THEME } from '../config';
import type { Bot } from './Bot';
import type { Player } from './Player';

/** Draw a top-down hexagonal path centered at (0, 0). */
function traceHex(ctx: CanvasRenderingContext2D, radius: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Renders one of the four Musée 2046 playable characters with distinct top-down
 * silhouettes, rotating visors/weapons, and active status indicators.
 */
export function renderPlayerCharacter(ctx: CanvasRenderingContext2D, player: Player, nowSec: number) {
  const r = player.radius;
  const bodyColor = player.hitFlashTime > 0 ? '#ffffff' : player.color;

  ctx.save();
  ctx.translate(player.pos.x, player.pos.y);

  // Active status auras (non-rotated).
  if (player.effects.shield > 0) {
    ctx.save();
    ctx.rotate(nowSec * 1.4);
    traceHex(ctx, r + 9);
    ctx.strokeStyle = THEME.colors.accentPrimary;
    ctx.lineWidth = 2;
    ctx.shadowColor = THEME.colors.accentPrimary;
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.restore();
  }

  if (player.effects.speedBoost > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 5 + Math.sin(nowSec * 14) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = THEME.colors.success;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  if (player.chargeLevel > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 6 + player.chargeLevel * 10, 0, Math.PI * 2 * player.chargeLevel);
    ctx.strokeStyle = THEME.colors.accentTertiary;
    ctx.lineWidth = 3;
    ctx.shadowColor = THEME.colors.accentTertiary;
    ctx.shadowBlur = 16;
    ctx.stroke();
  }

  // Oriented character body & weapon.
  ctx.save();
  ctx.rotate(player.aimAngle);
  ctx.shadowColor = bodyColor;
  ctx.shadowBlur = 14;

  switch (player.character) {
    case 'surfeur': {
      // Hover-surfboard base + twin plasma fins + sleek emitter.
      ctx.fillStyle = 'rgba(255, 43, 214, 0.25)';
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-2, 0, r + 6, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Thruster wake at back.
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.arc(-r - 4, -4, 2.6, 0, Math.PI * 2);
      ctx.arc(-r - 4, 4, 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Rider core + visor.
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(1, 0, r * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, -5, 4, 10);
      break;
    }

    case 'dev404': {
      // Nocturnal hoodie silhouette + Matrix visor + glitch blaster.
      ctx.fillStyle = '#091a12';
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(-1, 0, r, 0.35, Math.PI * 2 - 0.35);
      ctx.lineTo(r + 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pixel visor bars (">_" feel).
      ctx.fillStyle = bodyColor;
      ctx.fillRect(3, -6, 6, 3);
      ctx.fillRect(3, 3, 6, 3);

      // Compact cyber blaster.
      ctx.fillStyle = '#eafcff';
      ctx.fillRect(r - 2, -2, 11, 4);
      break;
    }

    case 'conservateur': {
      // Heavy hexagonal museum-gold mech armor + twin barrels.
      ctx.fillStyle = '#1f1808';
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 2.6;
      traceHex(ctx, r + 1);
      ctx.fill();
      ctx.stroke();

      // Twin cannons.
      ctx.fillStyle = bodyColor;
      ctx.fillRect(r - 3, -7, 13, 4);
      ctx.fillRect(r - 3, 3, 13, 4);

      // Inner gold core.
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'explorateur':
    default: {
      // Swept laser-tag shoulder fins + holographic visor + precision emitter.
      ctx.fillStyle = '#081b26';
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(r + 2, 0);
      ctx.lineTo(-r * 0.45, -r * 0.95);
      ctx.lineTo(-r * 0.85, -r * 0.45);
      ctx.lineTo(-r * 0.85, r * 0.45);
      ctx.lineTo(-r * 0.45, r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Holographic visor arc.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(2, 0, r * 0.55, -0.75, 0.75);
      ctx.stroke();

      // Laser barrel.
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(r * 0.4, 0);
      ctx.lineTo(r + 12, 0);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();

  // Status indicators above character head.
  if (player.effects.invertedControls > 0) {
    ctx.save();
    ctx.translate(0, -r - 14);
    ctx.rotate(Math.sin(nowSec * 8) * 0.25);
    ctx.fillStyle = THEME.colors.mimic;
    ctx.font = 'bold 13px Consolas';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.character === 'dev404' ? '404⇄' : '⇄', 0, 0);
    ctx.restore();
  }
  if (player.effects.invertedPoints > 0) {
    ctx.fillStyle = THEME.colors.danger;
    ctx.font = 'bold 10px Consolas';
    ctx.textAlign = 'center';
    ctx.fillText('-PTS', 0, r + 14);
  }

  ctx.restore();
}

/**
 * Renders a Museum Guardian Drone bot with a rotating outer ring and
 * directional cyclops laser eye.
 */
export function renderGuardianBot(ctx: CanvasRenderingContext2D, bot: Bot, nowSec: number) {
  const color = bot.hitFlashTime > 0 ? '#ffffff' : bot.color;
  const r = bot.radius;
  const eyeAngle = Math.atan2(bot.target.y - bot.pos.y, bot.target.x - bot.pos.x);

  ctx.save();
  ctx.translate(bot.pos.x, bot.pos.y);

  // Rotating sensor ring.
  ctx.save();
  ctx.rotate(nowSec * 2.2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Diamond drone chassis.
  ctx.rotate(eyeAngle);
  ctx.fillStyle = '#1d070e';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(r + 2, 0);
  ctx.lineTo(0, -r * 0.85);
  ctx.lineTo(-r * 0.9, 0);
  ctx.lineTo(0, r * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cyclops eye.
  ctx.fillStyle = bot.state === 'chase' ? '#ffe600' : color;
  ctx.beginPath();
  ctx.arc(r * 0.35, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
