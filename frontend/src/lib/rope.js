// A cable that hangs, swings and settles: a chain of points moved by verlet integration
// (each point remembers where it was, so it has inertia) and pulled back to its length by a
// few passes of constraints. Taken over from the patch cables of BORG XS-20 (`initPatchbay`,
// github.com/oskar-stierand/borg-xs20, same author), with its tuning: heavy rubber, one swing.
// Units are map pixels and seconds. Pure functions, tested with `npm test`.

export const N = 14; // points of a rope
const GRAVITY = 3200;
const DAMPING = 0.98;
const PASSES = 4;
/** Seconds a dropped cable falls and fades. */
export const DROP = 0.45;

/** Length of a cable between two ends: plugged in, or longer while it is being dragged. */
export const ropeLength = (a, b, held = false) => {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  return held ? d * 1.1 + 42 : d * 1.04 + 16;
};

/** A new rope from a to b. A little to the side, so one hanging straight down has a way to bend. */
export function makeRope(a, b) {
  return Array.from({ length: N }, (_, i) => {
    const t = i / (N - 1);
    const bow = Math.sin(t * Math.PI);
    const x = a.x + (b.x - a.x) * t + bow * 6;
    const y = a.y + (b.y - a.y) * t + bow * 12;
    return { x, y, px: x, py: y };
  });
}

/**
 * One step of `dt` seconds. a / b: where the ends are held, null = that end is free (the rope
 * falls). Returns the fastest movement in the step (px), to know when the rope is at rest.
 */
export function stepRope(pts, a, b, length, dt, damping = DAMPING) {
  const seg = length / (N - 1);
  for (const p of pts) {
    const vx = (p.x - p.px) * damping;
    const vy = (p.y - p.py) * damping;
    p.px = p.x;
    p.py = p.y;
    p.x += vx;
    p.y += vy + GRAVITY * dt * dt;
  }
  const pin = () => {
    if (a) { pts[0].x = a.x; pts[0].y = a.y; }
    if (b) { pts[N - 1].x = b.x; pts[N - 1].y = b.y; }
  };
  for (let pass = 0; pass < PASSES; pass++) {
    pin();
    for (let i = 0; i < N - 1; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.hypot(dx, dy) || 1e-4;
      const f = ((d - seg) / d) * 0.5;
      if (i > 0 || !a) { p.x += dx * f; p.y += dy * f; }
      if (i < N - 2 || !b) { q.x -= dx * f; q.y -= dy * f; }
    }
  }
  pin();
  return pts.reduce((m, p) => Math.max(m, Math.abs(p.x - p.px), Math.abs(p.y - p.py)), 0);
}

/** Let a rope hang still at once (no animation: reduced motion). */
export function settle(pts, a, b, length) {
  for (let i = 0; i < 160; i++) stepRope(pts, a, b, length, 1 / 120, 0.9);
  for (const p of pts) { p.px = p.x; p.py = p.y; }
}
