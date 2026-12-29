import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bubblePlace } from '../src/lib/help.js';

const win = { width: 400, height: 600 };
const btn = (left, top) => ({ left, top, right: left + 20, bottom: top + 20 });

test('the bubble opens under the button, left edges aligned', () => {
  assert.deepEqual(bubblePlace(btn(40, 100), { width: 300, height: 80 }, win), { left: 40, top: 126 });
});

test('near the right edge it moves left to stay in the window', () => {
  assert.deepEqual(bubblePlace(btn(360, 100), { width: 300, height: 80 }, win), { left: 92, top: 126 });
});

test('a bubble wider than the window starts at the left margin', () => {
  assert.equal(bubblePlace(btn(200, 100), { width: 500, height: 80 }, win).left, 8);
});

test('with no room below it opens above the button', () => {
  assert.deepEqual(bubblePlace(btn(40, 560), { width: 300, height: 80 }, win), { left: 40, top: 474 });
});

test('with no room above either it stays below', () => {
  assert.equal(bubblePlace(btn(40, 40), { width: 300, height: 590 }, win).top, 66);
});
