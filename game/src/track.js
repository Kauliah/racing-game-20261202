// Cinder Bay Circuit — the track itself: a closed Catmull-Rom spline
// through the control points, sampled densely so the game can ask "where
// on the track is this car?" cheaply and exactly.
import { CONTROL_POINTS, TRACK } from './config.js';
import { clamp, dist2 } from './rng.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (
    (2 * p1)
    + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

export class Track {
  constructor() {
    const pts = CONTROL_POINTS;
    const n = pts.length;
    const per = Math.floor(TRACK.samples / n);
    this.points = [];
    for (let i = 0; i < n; i += 1) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i];
      const p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (let j = 0; j < per; j += 1) {
        const t = j / per;
        this.points.push({
          x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
          y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
        });
      }
    }
    this.count = this.points.length;
    // Tangent angle at every sample, and the lap length in px.
    this.angles = new Float64Array(this.count);
    this.length = 0;
    for (let i = 0; i < this.count; i += 1) {
      const a = this.points[i];
      const b = this.points[(i + 1) % this.count];
      this.angles[i] = Math.atan2(b.y - a.y, b.x - a.x);
      this.length += Math.hypot(b.x - a.x, b.y - a.y);
    }
    // Cumulative distance along the loop, for lap progress and timing.
    this.cum = new Float64Array(this.count + 1);
    for (let i = 0; i < this.count; i += 1) {
      const a = this.points[i];
      const b = this.points[(i + 1) % this.count];
      this.cum[i + 1] = this.cum[i] + Math.hypot(b.x - a.x, b.y - a.y);
    }
    // Curvature ahead: how sharply the road bends, sampled for AI braking.
    this.curve = new Float64Array(this.count);
    for (let i = 0; i < this.count; i += 1) {
      const ahead = this.angles[(i + 24) % this.count];
      const now = this.angles[i];
      let d = ahead - now;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.curve[i] = Math.abs(d);
    }
    // Boost pads: sample index + world position + direction.
    this.boosts = TRACK.boostAt.map((frac) => {
      const idx = Math.floor(frac * this.count) % this.count;
      return { index: idx, x: this.points[idx].x, y: this.points[idx].y, angle: this.angles[idx] };
    });
    this.checkpoints = [0.25, 0.5, 0.75].map((f) => Math.floor(f * this.count));
  }

  pointAt(index) {
    return this.points[((index % this.count) + this.count) % this.count];
  }

  angleAt(index) {
    return this.angles[((index % this.count) + this.count) % this.count];
  }

  // Nearest sample to (x, y), searching a window around a previous guess
  // so the lookup stays continuous as a car moves (and cheap: O(window)).
  nearest(x, y, guess) {
    const span = 48;
    let best = guess, bestD = Infinity;
    for (let k = -span; k <= span; k += 1) {
      const i = ((guess + k) % this.count + this.count) % this.count;
      const p = this.points[i];
      const d = dist2(x, y, p.x, p.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    // If the guess was stale (teleport / reset), fall back to a full scan.
    if (bestD > TRACK.halfWidth * TRACK.halfWidth * 9) {
      for (let i = 0; i < this.count; i += 1) {
        const p = this.points[i];
        const d = dist2(x, y, p.x, p.y);
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    const p = this.points[best];
    return { index: best, dist: Math.sqrt(bestD), px: p.x, py: p.y };
  }

  // Signed lateral offset from the centreline at sample `index`.
  lateral(x, y, index) {
    const p = this.points[index];
    const a = this.angles[index];
    const nx = -Math.sin(a), ny = Math.cos(a);
    return (x - p.x) * nx + (y - p.y) * ny;
  }

  distanceAlong(index) {
    return this.cum[((index % this.count) + this.count) % this.count];
  }
}
