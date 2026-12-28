import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hits, pathD, pieces, routeAround, routeLength } from '../src/lib/route.js';
import { placeOnWay } from '../src/lib/flow.js';

const card = (l, t, w = 236, h = 75) => ({ l, t, r: l + w, b: t + h });
const bounds = { l: 0, t: 0, r: 1680, b: 907 };
const clearOf = (pts, cards) => pts.every((p, i) => !i || !cards.some((c) => hits(pts[i - 1], p, c)));

test('hits: through, beside, touching', () => {
  const r = { l: 10, t: 10, r: 20, b: 20 };
  assert.ok(hits({ x: 0, y: 15 }, { x: 30, y: 15 }, r));
  assert.ok(hits({ x: 0, y: 0 }, { x: 30, y: 30 }, r));
  assert.ok(!hits({ x: 0, y: 10 }, { x: 30, y: 10 }, r));
  assert.ok(!hits({ x: 0, y: 5 }, { x: 30, y: 5 }, r));
  assert.ok(!hits({ x: 0, y: 15 }, { x: 9, y: 15 }, r));
});

// a user's map: Main Switch → Server Switch in another room, with a Pi and a NAS in between
const main = card(291, 575, 236, 130), pi = card(552, 575), core = card(1143, 240), nas = card(1404, 240), srv = card(1273, 110);
const pi1 = card(552, 789), pi3 = card(813, 720), pc = card(29, 789), tv = card(291, 807);
const cards = [main, pi, core, nas, srv, pi1, pi3, pc, tv];

test('a line between two rooms goes around the cards in its way', () => {
  const a = { x: 450, y: 705, card: main, side: 'bottom' };
  for (const b of [{ x: 1391, y: 185, card: srv }, { x: 1391, y: 185, card: srv, side: 'bottom' }]) {
    const pts = routeAround(a, b, cards, { bounds });
    assert.ok(pts.length > 2);
    assert.ok(clearOf(pts, cards), JSON.stringify(pts));
    assert.deepEqual(pts[0], { x: 450, y: 705 });
    assert.ok(pts[1].y > 705 && pts[1].x === 450, 'leaves the socket downwards');
    assert.ok(routeLength(pts) < 1.5 * Math.hypot(1391 - 450, 185 - 705));
  }
});

test('a free line stays straight; so does one with no way around', () => {
  const a = { x: 409, y: 705, card: main, side: 'bottom' };
  assert.equal(routeAround(a, { x: 409, y: 807, card: tv }, cards, { bounds }), null);
  const p = card(100, 100, 50, 50), q = card(300, 100, 50, 50), wall = card(200, -50, 50, 1100);
  assert.equal(routeAround({ x: 150, y: 125, card: p, side: 'right' }, { x: 300, y: 125, card: q, side: 'left' }, [p, q, wall], { bounds }), null);
});

test('pathD rounds the bends, a straight line stays plain', () => {
  assert.equal(pathD([{ x: 0, y: 0 }, { x: 10, y: 5 }]), 'M0 0 L10 5');
  assert.equal(pathD([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 8 }]), 'M0 0 L96 0 Q100 0 100 4 L100 8');
  assert.deepEqual(pieces([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 50 }])[0], { x1: 10, y1: 0, x2: 10, y2: 50 });
});

test('the label sits on the longest free piece', () => {
  const parts = pieces([{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 200 }]);
  const size = { w: 60, h: 16 };
  assert.deepEqual(placeOnWay(parts, size, []), { lx: 200, ly: 0 });
  assert.deepEqual(placeOnWay(parts, size, [{ l: -50, r: 390, t: -80, b: 80 }]), { lx: 400, ly: 100 });
});

test('a big map stays fast', () => {
  const many = Array.from({ length: 200 }, (_, i) => card(20 + (i % 20) * 194, 20 + Math.floor(i / 20) * 115, 176, 75));
  const t0 = performance.now();
  const pts = routeAround({ x: 108, y: 1130, card: many[180], side: 'bottom' }, { x: 3794, y: 95, card: many[19] }, many,
    { bounds: { l: 0, t: 0, r: 4000, b: 1300 } });
  assert.ok(pts && clearOf(pts, many));
  assert.ok(performance.now() - t0 < 2000); // about 0.1 s; generous for a busy CI machine
});
