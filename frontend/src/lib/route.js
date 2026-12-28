// The way of a map line around the cards. Lines between two locations are long and used to run
// straight, behind every card in between, so they seemed to end at a device they only pass.
// Such a line now bends around them. Pure geometry, tested with `npm test`.
//
// A shortest path over the corners of the cards in the way (a visibility graph, A*).
// It starts with the cards the straight line hits and adds the ones a found way hits, so
// a big map costs no more than the few cards around the line.

const OUT = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
const BEND = 24; // px a bend costs: a slightly longer way with fewer bends wins
const EPS = 0.01;

const grow = (r, m) => ({ l: r.l - m, t: r.t - m, r: r.r + m, b: r.b + m });

/** Does the segment p → q run through the inside of a rectangle (touching its edge is fine)? */
export function hits(p, q, r) {
  if ((p.x <= r.l && q.x <= r.l) || (p.x >= r.r && q.x >= r.r) || (p.y <= r.t && q.y <= r.t) || (p.y >= r.b && q.y >= r.b)) return false;
  let t0 = 0, t1 = 1;
  for (const [a, d, lo, hi] of [[p.x, q.x - p.x, r.l, r.r], [p.y, q.y - p.y, r.t, r.b]]) {
    if (Math.abs(d) < 1e-9) {
      if (a <= lo + EPS || a >= hi - EPS) return false;
      continue;
    }
    const u = (lo + EPS - a) / d;
    const v = (hi - EPS - a) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}

const dist = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
export const routeLength = (pts) => pts.slice(1).reduce((s, p, i) => s + dist(pts[i], p), 0);

// A shortest way bends only where it is pulled tight around a corner: a piece that comes to the corner
// from straight in front of it (s = which diagonal that is) is never part of one. Saves most checks.
const loose = (p, q) => {
  const d = (q.x - p.x) * (q.y - p.y);
  return d * (p.s || 0) > EPS || d * (q.s || 0) > EPS;
};

function shortest(from, to, blocks, clear, bounds, limit) {
  const inside = (p) => p.x >= bounds.l && p.x <= bounds.r && p.y >= bounds.t && p.y <= bounds.b;
  const walls = blocks.map((b) => grow(b, clear - 1));
  const pts = [from, to];
  for (const b of blocks) {
    const g = grow(b, clear);
    for (const p of [{ x: g.l, y: g.t, s: 1 }, { x: g.r, y: g.t, s: -1 }, { x: g.l, y: g.b, s: -1 }, { x: g.r, y: g.b, s: 1 }]) {
      if (inside(p) && !walls.some((w) => hits(p, { x: p.x + EPS, y: p.y + EPS }, w))) pts.push(p);
    }
  }
  const cost = pts.map(() => Infinity);
  const prev = pts.map(() => -1);
  const done = pts.map(() => false);
  const left = pts.map((p) => dist(p, to));
  cost[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < pts.length; k++) if (!done[k] && cost[k] < Infinity && (i < 0 || cost[k] + left[k] < cost[i] + left[i])) i = k;
    if (i < 0 || cost[i] + left[i] >= limit) return null;
    if (i === 1) break;
    done[i] = true;
    for (let k = 1; k < pts.length; k++) {
      if (done[k]) continue;
      if (loose(pts[i], pts[k])) continue;
      const c = cost[i] + dist(pts[i], pts[k]) + BEND;
      if (c < cost[k] && !walls.some((w) => hits(pts[i], pts[k], w))) { cost[k] = c; prev[k] = i; }
    }
  }
  const out = [];
  for (let i = 1; i >= 0; i = prev[i]) out.unshift({ x: pts[i].x, y: pts[i].y });
  return out;
}

// near: the cards known to be in the way, kept for the next pair of ends; limit: give up when longer
function around(from, to, cards, clear, bounds, near, limit) {
  for (const c of cards) if (hits(from, to, grow(c, clear - 1))) near.add(c);
  for (let k = 0; k < 40; k++) {
    const way = shortest(from, to, [...near], clear, bounds, limit);
    if (!way) return null;
    const more = cards.filter((c) => !near.has(c) && way.some((p, i) => i && hits(way[i - 1], p, grow(c, clear - 1))));
    if (!more.length) return way;
    more.forEach((c) => near.add(c));
  }
  return null;
}

/**
 * Points of a line that does not run behind a card, or null: the straight line is free, or there
 * is no way around (then it stays straight).
 * a, b:   the ends: {x, y, card, side?}; `card` is the rectangle {l, t, r, b} the end is on
 *         (an element of `cards`). With `side` (a socket) the end is fixed and the line leaves the
 *         card there; without it the line may start in the middle of any side.
 * cards:  every rectangle to avoid, the two cards included
 * clear:  distance kept from them; bounds {l, t, r, b}: the drawing area
 */
export function routeAround(a, b, cards, { clear = 8, bounds }) {
  const outward = (e, o) => !e.side || (o.x - e.x) * OUT[e.side][0] + (o.y - e.y) * OUT[e.side][1] >= 0;
  const others = cards.filter((c) => c !== a.card && c !== b.card);
  if (outward(a, b) && outward(b, a) && !others.some((c) => hits(a, b, c))) return null;

  const starts = (e) => (e.side ? [e.side] : Object.keys(OUT)).map((side) => {
    const [dx, dy] = OUT[side];
    const c = e.card;
    const at = e.side ? { x: e.x, y: e.y }
      : { x: dx < 0 ? c.l : dx > 0 ? c.r : (c.l + c.r) / 2, y: dy < 0 ? c.t : dy > 0 ? c.b : (c.t + c.b) / 2 };
    // just outside the card, straight out of the end
    return { at, exit: { x: dx ? (dx < 0 ? c.l : c.r) + dx * clear : at.x, y: dy ? (dy < 0 ? c.t : c.b) + dy * clear : at.y } };
  });
  let best = null;
  const near = new Set();
  for (const s of starts(a)) {
    for (const e of starts(b)) {
      const mid = around(s.exit, e.exit, cards, clear, bounds, near, best ? best.cost : Infinity);
      if (!mid) continue;
      const pts = [s.at, ...mid, e.at];
      const cost = routeLength(pts) + BEND * pts.length;
      if (!best || cost < best.cost) best = { cost, pts };
    }
  }
  return best && best.pts.filter((p, i, all) => !i || dist(all[i - 1], p) > 0.5);
}

/** SVG path through the points, with rounded bends. */
export function pathD(pts, radius = 10) {
  const f = (v) => Math.round(v * 100) / 100;
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1], pts[i], pts[i + 1]];
    const la = dist(p, c), lb = dist(c, n);
    const r = Math.min(radius, la / 2, lb / 2);
    const on = (o, l) => `${f(c.x + ((o.x - c.x) * r) / l)} ${f(c.y + ((o.y - c.y) * r) / l)}`;
    d += ` L${on(p, la)} Q${f(c.x)} ${f(c.y)} ${on(n, lb)}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${f(z.x)} ${f(z.y)}`;
}

/** The straight pieces of a way, longest first, as {x1, y1, x2, y2}: where its label can go. */
export const pieces = (pts) => pts.slice(1)
  .map((p, i) => ({ x1: pts[i].x, y1: pts[i].y, x2: p.x, y2: p.y }))
  .sort((p, q) => Math.hypot(q.x2 - q.x1, q.y2 - q.y1) - Math.hypot(p.x2 - p.x1, p.y2 - p.y1));
