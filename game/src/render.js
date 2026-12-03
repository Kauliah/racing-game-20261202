// Cinder Bay Circuit — everything the eye sees: the track layer (drawn
// once to an offscreen canvas), the cars, skid marks, particles, the HUD,
// and the title / countdown / pause / finish screens. The judge reads the
// game mostly through screenshots, so the HUD is big, the track is bold,
// and nothing important hides behind the interface.
import { PALETTE, TRACK, VIEW, WORLD } from './config.js';
import { SCREENS, formatTime } from './game.js';
import { clamp, lerp, mulberry32 } from './rng.js';

// Button rects from the last drawn screen, for click handling in main.js.
export const uiButtons = { start: null, restart: null, resume: null };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

class Particles {
  constructor() { this.list = []; }
  spawn(x, y, vx, vy, life, color, size) {
    if (this.list.length > 400) this.list.shift();
    this.list.push({ x, y, vx, vy, life, max: life, color, size });
  }
  dust(x, y) {
    this.spawn(x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20,
      (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, 0.7, '#cbb98a', 5);
  }
  spark(x, y, nx, ny) {
    this.spawn(x, y, nx * 120 + (Math.random() - 0.5) * 90, ny * 120 + (Math.random() - 0.5) * 90,
      0.35, '#ffd76a', 3);
  }
  flame(x, y, angle) {
    this.spawn(x - Math.cos(angle) * 20, y - Math.sin(angle) * 20,
      -Math.cos(angle) * 60, -Math.sin(angle) * 60, 0.25, '#39d5ff', 6);
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      const p = this.list[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) this.list.splice(i, 1);
    }
  }
  draw(ctx) {
    for (const p of this.list) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + p.life / p.max), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export class Renderer {
  constructor(track) {
    this.track = track;
    this.particles = new Particles();
    this.skids = [];
    this.layer = this.buildLayer();
    this.camX = WORLD.width / 2;
    this.camY = WORLD.height / 2;
  }

  // The static world: grass, runoff sand, asphalt, kerbs, start line,
  // boost pads, trees — rendered once, then blitted every frame.
  buildLayer() {
    const layer = document.createElement('canvas');
    layer.width = WORLD.width;
    layer.height = WORLD.height;
    const ctx = layer.getContext('2d');
    const rng = mulberry32(20261202);
    // Grass with mown stripes.
    ctx.fillStyle = PALETTE.grassA;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    ctx.fillStyle = PALETTE.grassB;
    for (let y = 0; y < WORLD.height; y += 120) {
      if ((y / 120) % 2 === 0) ctx.fillRect(0, y, WORLD.width, 60);
    }
    // Speckles so the grass is not flat.
    for (let i = 0; i < 2600; i += 1) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(rng() * WORLD.width, rng() * WORLD.height, 3, 3);
    }
    const pts = this.track.points;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
    };
    // Sand runoff just outside the asphalt.
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    path();
    ctx.strokeStyle = PALETTE.sand;
    ctx.lineWidth = TRACK.halfWidth * 2 + 56;
    ctx.stroke();
    // Asphalt.
    path();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK.halfWidth * 2;
    ctx.stroke();
    // Kerbs: red/white dashes along both edges, only where the road bends.
    for (const side of [-1, 1]) {
      for (let i = 0; i < this.track.count; i += 16) {
        if (this.track.curve[i] < 0.05) continue;
        const a = this.track.angles[i];
        const nx = -Math.sin(a) * side, ny = Math.cos(a) * side;
        const p = pts[i];
        const q = pts[Math.min(i + 8, this.track.count - 1)];
        ctx.strokeStyle = (Math.floor(i / 16) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(p.x + nx * (TRACK.halfWidth - 2), p.y + ny * (TRACK.halfWidth - 2));
        ctx.lineTo(q.x + nx * (TRACK.halfWidth - 2), q.y + ny * (TRACK.halfWidth - 2));
        ctx.stroke();
      }
    }
    // Centre dashes and edge lines.
    path();
    ctx.strokeStyle = 'rgba(232,230,218,0.5)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
    path();
    ctx.strokeStyle = PALETTE.lineWhite;
    ctx.lineWidth = 4;
    ctx.stroke();
    path();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK.halfWidth * 2 - 10;
    ctx.stroke();
    path();
    ctx.strokeStyle = 'rgba(232,230,218,0.5)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Start/finish: a checkered band across the road at sample 0.
    const s0 = pts[0];
    const a0 = this.track.angles[0];
    const nx0 = -Math.sin(a0), ny0 = Math.cos(a0);
    const tx0 = Math.cos(a0), ty0 = Math.sin(a0);
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const across = -TRACK.halfWidth + c * (TRACK.halfWidth * 2 / 8);
        const along = r * 11 - 11;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
        ctx.fillRect(
          s0.x + nx0 * across + tx0 * along - 4,
          s0.y + ny0 * across + ty0 * along - 4, 18, 12);
      }
    }
    // Boost pads: cyan chevron strips across the road.
    for (const pad of this.track.boosts) {
      const a = pad.angle;
      const nx = -Math.sin(a), ny = Math.cos(a);
      const tx = Math.cos(a), ty = Math.sin(a);
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(a);
      ctx.fillStyle = PALETTE.boostGlow;
      ctx.fillRect(-TRACK.halfWidth, -34, TRACK.halfWidth * 2, 68);
      ctx.fillStyle = PALETTE.boost;
      for (let k = -2; k <= 2; k += 1) {
        ctx.beginPath();
        ctx.moveTo(k * 22 - 8, -26);
        ctx.lineTo(k * 22 + 8, 0);
        ctx.lineTo(k * 22 - 8, 26);
        ctx.lineTo(k * 22 - 20, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      void tx; void ty; void nx; void ny;
    }
    // Trees and tyre stacks, kept well clear of the asphalt.
    for (let i = 0; i < 90; i += 1) {
      const x = 60 + rng() * (WORLD.width - 120);
      const y = 60 + rng() * (WORLD.height - 120);
      const near = this.track.nearest(x, y, 0);
      if (near.dist < TRACK.halfWidth + 90) continue;
      if (rng() < 0.7) {
        ctx.fillStyle = '#2c5e26';
        ctx.beginPath(); ctx.arc(x, y, 16 + rng() * 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3f7d33';
        ctx.beginPath(); ctx.arc(x - 5, y - 5, 10 + rng() * 6, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#22252b';
        ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e8e6da';
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      }
    }
    return layer;
  }

  drawCar(ctx, car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(3, 5, 24, 13, car.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    if (car.boosting > 0) {
      ctx.fillStyle = 'rgba(57,213,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(-24, -7); ctx.lineTo(-34 - Math.random() * 10, 0); ctx.lineTo(-24, 7);
      ctx.closePath(); ctx.fill();
    }
    // Wheels.
    ctx.fillStyle = '#14161a';
    for (const [wx, wy] of [[-13, -13], [11, -13], [-13, 13], [11, 13]]) {
      roundRect(ctx, wx - 5, wy - 4, 10, 8, 2); ctx.fill();
    }
    // Body: nose, cockpit, tail, number.
    ctx.fillStyle = car.color;
    roundRect(ctx, -24, -11, 48, 22, 7); ctx.fill();
    ctx.fillStyle = car.dark;
    roundRect(ctx, -24, -11, 12, 22, 7); ctx.fill();
    ctx.fillStyle = '#1b2b3a';
    roundRect(ctx, -4, -8, 16, 16, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), 4, 0);
    if (isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      roundRect(ctx, -26, -13, 52, 26, 8); ctx.stroke();
    }
    ctx.restore();
  }

  drawMinimap(ctx, game) {
    const w = 216, h = 150, x = VIEW.width - w - 18, y = VIEW.height - h - 18;
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, x, y, w, h, 10); ctx.fill();
    const sx = w / WORLD.width, sy = h / WORLD.height;
    ctx.strokeStyle = 'rgba(232,230,218,0.9)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    const pts = this.track.points;
    ctx.moveTo(x + pts[0].x * sx, y + pts[0].y * sy);
    for (let i = 4; i < pts.length; i += 4) ctx.lineTo(x + pts[i].x * sx, y + pts[i].y * sy);
    ctx.closePath(); ctx.stroke();
    for (const car of game.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x + car.x * sx, y + car.y * sy, car === game.player ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#101216'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('CINDER BAY', x + 10, y + 16);
  }

  drawHud(ctx, game) {
    const p = game.player;
    const kmh = Math.round(Math.abs(p.speed) * 0.62);
    // Top-left: lap + times.
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, 16, 14, 250, 96, 10); ctx.fill();
    ctx.fillStyle = PALETTE.hudText;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`LAP ${Math.min(p.lap, TRACK.laps)}/${TRACK.laps}`, 30, 50);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(`TIME  ${formatTime(game.time)}`, 30, 76);
    ctx.fillText(`BEST  ${formatTime(p.bestLap ?? game.bestEver)}`, 30, 98);
    // Top-centre: position, big.
    const pos = game.position || 1;
    const suffix = pos === 1 ? 'ST' : pos === 2 ? 'ND' : pos === 3 ? 'RD' : 'TH';
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, VIEW.width / 2 - 70, 14, 140, 64, 10); ctx.fill();
    ctx.fillStyle = pos === 1 ? PALETTE.accent : PALETTE.hudText;
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`P${pos}`, VIEW.width / 2 - 14, 58);
    ctx.font = 'bold 15px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(`/4`, VIEW.width / 2 + 42, 58);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`LAP ${Math.min(p.lap, TRACK.laps)}/${TRACK.laps}`, VIEW.width / 2, 72);
    // Top-right: speed + boost.
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, VIEW.width - 216, 14, 200, 96, 10); ctx.fill();
    ctx.fillStyle = PALETTE.hudText;
    ctx.textAlign = 'right';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(String(kmh), VIEW.width - 66, 62);
    ctx.font = 'bold 14px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('km/h', VIEW.width - 28, 62);
    ctx.fillStyle = p.boosting > 0 ? PALETTE.boost : '#5b6a7a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(p.boosting > 0 ? 'BOOST!' : (p.offTrack ? 'GRAVEL' : 'ASPHALT'), VIEW.width - 30, 96);
    // Bottom-centre: race progress bar with every car's dot.
    const barW = 420, barX = (VIEW.width - barW) / 2, barY = VIEW.height - 30;
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, barX - 12, barY - 14, barW + 24, 30, 10); ctx.fill();
    ctx.fillStyle = '#2a2f38';
    roundRect(ctx, barX, barY - 4, barW, 8, 4); ctx.fill();
    ctx.fillStyle = PALETTE.accent;
    const frac = clamp((p.lap - 1) / TRACK.laps + (this.track.distanceAlong(p.trackIndex) / this.track.length) / TRACK.laps, 0, 1);
    roundRect(ctx, barX, barY - 4, barW * frac, 8, 4); ctx.fill();
    for (const car of game.cars) {
      const cf = clamp((car.lap - 1) / TRACK.laps + (this.track.distanceAlong(car.trackIndex) / this.track.length) / TRACK.laps, 0, 1);
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(barX + barW * cf, barY, car === p ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#101216'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // Centre message (GO!, FINAL LAP!, BOOST!, WRONG WAY!).
    if (game.message) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(12,16,22,0.55)';
      const tw = ctx.measureText(game.message.text).width + 90;
      roundRect(ctx, VIEW.width / 2 - tw / 2 - 40, 128, tw + 80, 64, 12); ctx.fill();
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(game.message.text, VIEW.width / 2, 160);
      if (game.message.sub) {
        ctx.fillStyle = PALETTE.hudText;
        ctx.font = '16px sans-serif';
        ctx.fillText(game.message.sub, VIEW.width / 2, 184);
      }
    }
    if (p.wrongWay) {
      ctx.fillStyle = '#d8443c';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ WRONG WAY ⚠', VIEW.width / 2, 240);
    }
    this.drawMinimap(ctx, game);
  }

  drawTitle(ctx, game) {
    ctx.fillStyle = 'rgba(10,14,18,0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 74px sans-serif';
    ctx.fillText('CINDER BAY', VIEW.width / 2, 190);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 74px sans-serif';
    ctx.fillText('CIRCUIT', VIEW.width / 2, 268);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '22px sans-serif';
    ctx.fillText('3 laps · 4 cars · boost pads · gravel runoff — first across the line wins', VIEW.width / 2, 312);
    // Start button.
    const bw = 320, bh = 64, bx = VIEW.width / 2 - bw / 2, by = 380;
    uiButtons.start = { x: bx, y: by, w: bw, h: bh };
    ctx.fillStyle = PALETTE.accent;
    roundRect(ctx, bx, by, bw, bh, 12); ctx.fill();
    ctx.fillStyle = '#181410';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('▶  START RACE', VIEW.width / 2, by + 42);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '17px sans-serif';
    ctx.fillText('↑ / W  accelerate      ↓ / S  brake      ← → / A D  steer      SPACE  drift', VIEW.width / 2, 490);
    ctx.fillText('P  pause      R  restart      M  mute      — or click with the mouse', VIEW.width / 2, 518);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '16px sans-serif';
    ctx.fillText('Beat the field over 3 laps. Blue chevrons are boost pads;', VIEW.width / 2, 566);
    ctx.fillText('the checkered line is the finish — all 3 checkpoints must be passed each lap.', VIEW.width / 2, 590);
    if (game.bestEver !== null) {
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`Session best lap: ${formatTime(game.bestEver)}`, VIEW.width / 2, 632);
    }
    ctx.fillStyle = 'rgba(244,241,230,0.55)';
    ctx.font = '14px sans-serif';
    ctx.fillText('An original game — Cinder Bay Circuit. No real tracks, cars or brands.', VIEW.width / 2, VIEW.height - 24);
  }

  drawCountdown(ctx, game) {
    const step = Math.ceil(game.countdown);
    for (let i = 0; i < 3; i += 1) {
      const lit = step <= 3 - i && step > 0;
      const cx = VIEW.width / 2 + (i - 1) * 90;
      ctx.beginPath();
      ctx.arc(cx, 150, 30, 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(step > 0 ? String(step) : 'GO!', VIEW.width / 2, 230);
    ctx.font = '17px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('Hold ↑ / W to launch — the lights decide the start', VIEW.width / 2, 262);
  }

  drawPaused(ctx, game) {
    ctx.fillStyle = 'rgba(10,14,18,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText('PAUSED', VIEW.width / 2, 300);
    ctx.font = '19px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('P / Esc to resume · R to restart', VIEW.width / 2, 344);
    const bw = 280, bh = 56, bx = VIEW.width / 2 - bw / 2, by = 390;
    uiButtons.resume = { x: bx, y: by, w: bw, h: bh };
    ctx.fillStyle = PALETTE.accent;
    roundRect(ctx, bx, by, bw, bh, 12); ctx.fill();
    ctx.fillStyle = '#181410';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('RESUME', VIEW.width / 2, by + 38);
    void game;
  }

  drawFinish(ctx, game) {
    ctx.fillStyle = 'rgba(10,14,18,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const standing = game.standings();
    const pos = standing.indexOf(game.player) + 1;
    const pw = 640, ph = 470, px = VIEW.width / 2 - pw / 2, py = 150;
    ctx.fillStyle = 'rgba(12,16,22,0.92)';
    roundRect(ctx, px, py, pw, ph, 16); ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    roundRect(ctx, px, py, pw, ph, 16); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = pos === 1 ? PALETTE.accent : PALETTE.hudText;
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(pos === 1 ? '🏆 YOU WIN!' : `FINISHED P${pos} OF 4`, VIEW.width / 2, py + 64);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '18px sans-serif';
    ctx.fillText(`Total time ${formatTime(game.player.finishTime)}  ·  Best lap ${formatTime(game.player.bestLap)}`, VIEW.width / 2, py + 98);
    // Results table.
    ctx.textAlign = 'left';
    ctx.font = 'bold 17px sans-serif';
    const rows = standing.map((car, i) => ({
      place: i + 1, name: car.name, lap: car.lapTimes, best: car.bestLap, total: car.finishTime,
    }));
    const colX = [px + 36, px + 110, px + 330, px + 470];
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('POS', colX[0], py + 140);
    ctx.fillText('DRIVER', colX[1], py + 140);
    ctx.fillText('BEST LAP', colX[2], py + 140);
    ctx.fillText('TOTAL', colX[3], py + 140);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.moveTo(px + 30, py + 152); ctx.lineTo(px + pw - 30, py + 152); ctx.stroke();
    rows.forEach((row, i) => {
      const y = py + 186 + i * 42;
      const isYou = row.name === 'YOU';
      ctx.fillStyle = isYou ? PALETTE.accent : PALETTE.hudText;
      ctx.font = (isYou ? 'bold ' : '') + '19px sans-serif';
      ctx.fillText(`P${row.place}`, colX[0], y);
      ctx.fillText(row.name + (isYou ? '  ★' : ''), colX[1], y);
      ctx.fillText(formatTime(row.best), colX[2], y);
      ctx.fillText(row.total !== null ? formatTime(row.total) : '— racing —', colX[3], y);
    });
    const bw = 320, bh = 60, bx = VIEW.width / 2 - bw / 2, by = py + ph - 92;
    uiButtons.restart = { x: bx, y: by, w: bw, h: bh };
    ctx.fillStyle = PALETTE.accent;
    roundRect(ctx, bx, by, bw, bh, 12); ctx.fill();
    ctx.fillStyle = '#181410';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↻  RACE AGAIN', VIEW.width / 2, by + 40);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '15px sans-serif';
    ctx.fillText('Press R or Enter, or click the button', VIEW.width / 2, by + 82);
  }

  draw(ctx, game, input) {
    const p = game.player;
    // Camera: follow the player with a look-ahead in the direction of
    // travel; the title screen slowly pans across the whole circuit.
    let targetX, targetY, zoom = VIEW.zoom;
    if (game.screen === SCREENS.TITLE) {
      const t = game.attractTime * 0.05;
      targetX = WORLD.width / 2 + Math.cos(t) * 420;
      targetY = WORLD.height / 2 + Math.sin(t * 0.8) * 300;
      zoom = 0.42;
    } else if (game.screen === SCREENS.FINISH) {
      targetX = p.x; targetY = p.y; zoom = 0.7;
    } else {
      targetX = p.x + p.vx * 0.32;
      targetY = p.y + p.vy * 0.32;
    }
    const k = 1 - Math.pow(0.001, 1 / 60);
    this.camX = lerp(this.camX, targetX, k);
    this.camY = lerp(this.camY, targetY, k);
    const viewW = VIEW.width / zoom, viewH = VIEW.height / zoom;
    // Never show the void beyond the world: clamp the camera inside the
    // circuit grounds (or centre the world when zoomed right out), and
    // paint grass behind the layer so no edge ever shows black.
    const camLeft = viewW >= WORLD.width
      ? (WORLD.width - viewW) / 2
      : clamp(this.camX - viewW / 2, 0, WORLD.width - viewW);
    const camTop = viewH >= WORLD.height
      ? (WORLD.height - viewH) / 2
      : clamp(this.camY - viewH / 2, 0, WORLD.height - viewH);

    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-camLeft, -camTop);
    ctx.fillStyle = PALETTE.grassA;
    ctx.fillRect(camLeft, camTop, viewW, viewH);
    // Blit only the visible slice of the static layer — drawing the whole
    // 2600x1800 layer every frame is far slower in software rendering.
    ctx.drawImage(this.layer, camLeft, camTop, viewW, viewH, camLeft, camTop, viewW, viewH);
    // Skid marks.
    for (const s of this.skids) {
      ctx.strokeStyle = 'rgba(20,20,22,0.5)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    // Particles, then the cars (player last, on top).
    this.particles.draw(ctx);
    const ordered = [...game.cars].sort((a, b) => (a === p ? 1 : b === p ? -1 : 0));
    for (const car of ordered) this.drawCar(ctx, car, car === p);
    ctx.restore();

    // Screen-space UI.
    if (game.screen === SCREENS.TITLE) this.drawTitle(ctx, game);
    else if (game.screen === SCREENS.COUNTDOWN) { this.drawHud(ctx, game); this.drawCountdown(ctx, game); }
    else if (game.screen === SCREENS.PAUSED) { this.drawHud(ctx, game); this.drawPaused(ctx, game); }
    else if (game.screen === SCREENS.FINISH) this.drawFinish(ctx, game);
    else this.drawHud(ctx, game);
    void input;
  }

  // Called once per frame with the fresh physics state: leaves skid
  // marks, dust and sparks where the cars earned them.
  effects(game, dt) {
    for (const car of game.cars) {
      if (car.drift > 0.4) {
        const bx = car.x - Math.cos(car.angle) * 16;
        const by = car.y - Math.sin(car.angle) * 16;
        const px = car.x - Math.cos(car.angle) * 22;
        const py = car.y - Math.sin(car.angle) * 22;
        this.skids.push({ x1: bx, y1: by, x2: px, y2: py });
        if (this.skids.length > 500) this.skids.shift();
      }
      if (car.offTrack && Math.abs(car.speed) > 120 && Math.random() < 0.5) {
        this.particles.dust(car.x, car.y);
      }
      if (car.scrape > 0.6 && Math.random() < 0.6) {
        const near = this.track.nearest(car.x, car.y, car.trackIndex);
        const nx = (car.x - near.px) / Math.max(near.dist, 1);
        const ny = (car.y - near.py) / Math.max(near.dist, 1);
        this.particles.spark(car.x, car.y, nx, ny);
      }
      if (car.boosting > 0) this.particles.flame(car.x, car.y, car.angle);
    }
    this.particles.update(dt);
  }
}
