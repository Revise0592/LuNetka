import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bulkSet, nextSort, rangeBetween, sortRows, sortValue } from '../src/lib/discover.js';

const nodes = [{ id: 'sw', name: 'Switch', type: 'switch' }, { id: 'r', name: 'Router', type: 'router' }];
const rows = () => [
  { ip: '192.168.1.20', name: 'printer', type: 'printer', mac: 'aa:00', manufacturer: 'HP', parentKey: 'node:sw',
    suggestion: { parent: { node: 'sw' }, confidence: 'strong', reason: 'switch_port' } },
  { ip: '192.168.1.3', name: 'Phone', type: 'phone', mac: '', manufacturer: '', parentKey: 'node:r',
    suggestion: { parent: { node: 'r' }, confidence: 'guess', reason: 'gateway' } },
  { ip: '192.168.1.100', name: 'nas', type: 'nas', mac: 'bb:00', manufacturer: 'Synology', model: 'DS920', parentKey: 'node:r' },
  { ip: '192.168.1.7', name: '', type: 'other', mac: 'cc:00', manufacturer: 'Apple', parentKey: '' },
];
const ips = (list) => list.map((r) => r.ip.split('.')[3]);

test('addresses sort as numbers, not as text', () => {
  assert.deepEqual(ips(sortRows(rows(), 'ip', 1)), ['3', '7', '20', '100']);
  assert.deepEqual(ips(sortRows(rows(), 'ip', -1)), ['100', '20', '7', '3']);
});

test('text columns ignore case, and rows with nothing in the column stay last both ways', () => {
  assert.deepEqual(ips(sortRows(rows(), 'name', 1)), ['100', '3', '20', '7']);
  assert.deepEqual(ips(sortRows(rows(), 'name', -1)), ['20', '3', '100', '7']);
  assert.deepEqual(ips(sortRows(rows(), 'mac', 1)), ['20', '100', '7', '3']);
  assert.deepEqual(ips(sortRows(rows(), 'maker', 1)), ['7', '20', '100', '3']);
});

test('the parent column sorts by the parent name; no parent last', () => {
  assert.deepEqual(ips(sortRows(rows(), 'parent', 1, { nodes })), ['3', '100', '20', '7']);
});

test('confidence: certain first, a parent picked by hand after the guesses, no parent last', () => {
  assert.deepEqual(ips(sortRows(rows(), 'confidence', 1)), ['20', '3', '100', '7']);
  assert.equal(sortValue(rows()[0], 'confidence'), 0);
});

test('the type column sorts by the translated label', () => {
  const typeLabel = (x) => ({ printer: 'Tiskárna', phone: 'Telefon', nas: 'NAS', other: 'Jiné' })[x];
  assert.deepEqual(ips(sortRows(rows(), 'type', 1, { typeLabel })), ['7', '100', '3', '20']);
});

test('sorting returns a copy', () => {
  const list = rows();
  sortRows(list, 'ip', 1);
  assert.equal(list[0].ip, '192.168.1.20');
});

test('a click on the same header turns the order around, another column starts ascending', () => {
  assert.deepEqual(nextSort({ column: 'ip', dir: 1 }, 'ip'), { column: 'ip', dir: -1 });
  assert.deepEqual(nextSort({ column: 'ip', dir: -1 }, 'name'), { column: 'name', dir: 1 });
});

test('shift + click takes the rows between the two, whichever was first', () => {
  const order = ['a', 'b', 'c', 'd'];
  assert.deepEqual(rangeBetween(order, 'b', 'd'), ['b', 'c', 'd']);
  assert.deepEqual(rangeBetween(order, 'd', 'b'), ['b', 'c', 'd']);
  assert.deepEqual(rangeBetween(order, 'x', 'b'), []);
});

test('bulk set: type and parent of the ticked rows; never a device under itself', () => {
  const list = rows().map((r) => ({ ...r, fallbackParent: true }));
  assert.equal(bulkSet(list, { type: 'phone' }), 3);
  assert.ok(list.every((r) => r.type === 'phone'));
  assert.equal(bulkSet(list, { parentKey: 'ip:192.168.1.100' }), 3);
  assert.equal(list[2].parentKey, 'node:r'); // the NAS itself keeps its parent
  assert.equal(list[0].parentKey, 'ip:192.168.1.100');
  assert.equal(list[0].fallbackParent, false);
  assert.equal(list[2].fallbackParent, true);
  assert.equal(bulkSet(list, {}), 0);
});
