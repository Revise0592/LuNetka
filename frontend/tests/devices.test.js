import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batcher, deviceGroups, linkedNode, nodeLink, readRange, writeRange, RANGE_KEY } from '../src/lib/devices.js';

const nodes = [
  { id: 'inet', type: 'internet', name: 'Internet', site: 'home' },
  { id: 'router', type: 'router', name: 'Router', parent: 'inet', monitor: { type: 'ping' }, address: '192.168.1.1' },
  { id: 'sw', type: 'switch', name: 'Switch', parent: 'router' },
  { id: 'nas', type: 'nas', name: 'NAS', parent: 'sw', monitor: { type: 'truenas' } },
  { id: 'cab-r', type: 'router', name: 'Cabin router', site: 'cabin', monitor: { type: 'ping' } },
  { id: 'lost', type: 'pi', name: 'Pi', site: 'gone', monitor: { type: 'ping' } },
  { id: 'loose', type: 'other', name: 'Loose' },
];
const sites = [{ id: 'cabin', name: 'Cabin' }, { id: 'home', name: 'Home' }];

test('deviceGroups: locations in config order, the map tree inside, network elements apart', () => {
  const g = deviceGroups(nodes, sites);
  assert.deepEqual(g.map((x) => x.id), ['cabin', 'home', null]);
  const home = g[1];
  assert.equal(home.name, 'Home');
  assert.deepEqual(home.rows.map((n) => n.id), ['router', 'nas']);
  assert.deepEqual(home.quiet.map((n) => n.id), ['inet', 'sw']);
});

test('deviceGroups: no location or an unknown one goes to "other"', () => {
  const other = deviceGroups(nodes, sites).at(-1);
  assert.equal(other.name, null);
  assert.deepEqual(other.rows.map((n) => n.id), ['lost']);
  assert.deepEqual(other.quiet.map((n) => n.id), ['loose']);
});

test('deviceGroups: the search filters and drops empty locations', () => {
  const g = deviceGroups(nodes, sites, '192.168');
  assert.deepEqual(g.map((x) => x.id), ['home']);
  assert.deepEqual(g[0].rows.map((n) => n.id), ['router']);
  assert.deepEqual(g[0].quiet, []);
  assert.deepEqual(deviceGroups(nodes, sites, 'nothing like it'), []);
  assert.deepEqual(deviceGroups([], []), []);
});

test('nodeLink and linkedNode round-trip, other hashes are not a device', () => {
  assert.equal(nodeLink('nas'), '#/?node=nas');
  for (const id of ['nas', 'a b', 'x/y?z&w=1', 'čaj']) assert.equal(linkedNode(nodeLink(id)), id);
  for (const h of ['#/', '', null, '#/devices', '#/?other=1', '#/settings?node=x', '#/?node=']) assert.equal(linkedNode(h), null);
});

test('the range is remembered, anything unknown is 24h', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readRange(storage), '24h');
  writeRange(storage, '30d');
  assert.equal(store.get(RANGE_KEY), '30d');
  assert.equal(readRange(storage), '30d');
  writeRange(storage, '1y');
  assert.equal(readRange(storage), '30d');
  store.set(RANGE_KEY, 'junk');
  assert.equal(readRange(storage), '24h');
  assert.equal(readRange(null), '24h');
  assert.equal(readRange({ getItem: () => { throw new Error('private'); } }), '24h');
});

test('batcher joins the rows that ask together into one request per range', async () => {
  const calls = [];
  const b = batcher(async (ids, range) => {
    calls.push([range, ids]);
    if (range === '30d') throw new Error('down');
    return { nodes: Object.fromEntries(ids.filter((i) => i !== 'gone').map((i) => [i, { node: i, range }])) };
  }, { delay: 5, max: 3 });
  const results = await Promise.allSettled([
    b.load('a', '24h'), b.load('b', '24h'), b.load('a', '24h'), b.load('c', '24h'), b.load('d', '24h'),
    b.load('away', '24h', () => false), b.load('gone', '7d'), b.load('x', '30d'),
  ]);
  assert.deepEqual(calls, [['24h', ['a', 'b', 'c']], ['24h', ['d']], ['7d', ['gone']], ['30d', ['x']]]);
  assert.deepEqual(results.map((r) => r.status),
    ['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'rejected']);
  assert.deepEqual(results[1].value, { node: 'b', range: '24h' });
  assert.equal(results[2].value, results[0].value);
  assert.equal(results[5].value, null); // scrolled away before the request left
  // a later moment is a new request
  assert.deepEqual(await b.load('a', '24h'), { node: 'a', range: '24h' });
  assert.equal(calls.length, 5);
});
