import { test } from 'node:test';
import assert from 'node:assert/strict';
import { N, makeRope, ropeLength, settle, stepRope } from '../src/lib/rope.js';

const A = { x: 0, y: 0 };
const B = { x: 200, y: 40 };
const lengthOf = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

test('a plugged cable hangs below the straight line, ends in place, keeps its length', () => {
  const pts = makeRope(A, B);
  assert.equal(pts.length, N);
  const len = ropeLength(A, B);
  settle(pts, A, B, len);
  assert.deepEqual([pts[0].x, pts[0].y, pts[N - 1].x, pts[N - 1].y], [0, 0, 200, 40]);
  for (const p of pts.slice(1, -1)) assert.ok(p.y > (p.x / 200) * 40, `${p.x} ${p.y}`);
  assert.ok(Math.abs(lengthOf(pts) - len) < len * 0.05, `${lengthOf(pts)} vs ${len}`);
});

test('it swings and comes to rest within a few seconds', () => {
  const pts = makeRope(A, B);
  let moved = 0;
  let steps = 0;
  do { moved = stepRope(pts, A, B, ropeLength(A, B), 1 / 120); steps++; } while (steps < 600 && moved > 0.04);
  assert.ok(steps > 5 && steps < 600, `${steps} steps`);
});

test('a free cable falls; straight down does not explode', () => {
  const pts = makeRope(A, B);
  for (let i = 0; i < 40; i++) stepRope(pts, null, null, ropeLength(A, B), 1 / 120);
  assert.ok(pts.every((p) => p.y > 60));
  const down = makeRope(A, { x: 0, y: 90 });
  settle(down, A, { x: 0, y: 90 }, ropeLength(A, { x: 0, y: 90 }));
  assert.ok(down.every((p) => Math.abs(p.x) < 60 && p.y > -30 && p.y < 150));
  const zero = makeRope(A, A);
  settle(zero, A, A, ropeLength(A, A));
  assert.ok(zero.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});
