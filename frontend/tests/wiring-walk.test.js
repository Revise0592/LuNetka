// A seeded random walk over the wiring steps (lib/wiring.js): whatever is plugged where, the
// config must stay one the backend accepts, no cable nobody touched may change its port, and
// Undo must give back what was there. The backend's rules cannot be called from node, so the
// ones a wiring step can break are repeated here (`issues`, from backend/schema.py
// semantic_issues); tests/test_wiring_schema.py feeds the outputs in
// tests/fixtures/wiring_walk.json to the real backend.schema.parse_config.
// Write that file again after a wanted change: UPDATE_FIXTURES=1 npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { connect, connectOwn, joinSite, putBack, unplug } from '../src/lib/wiring.js';
import { PORT_TYPES, portPlan } from '../src/lib/sockets.js';

const FIXTURES = new URL('../../tests/fixtures/wiring_walk.json', import.meta.url);

const SITES = [{ id: 'home', name: 'Home' }, { id: 'shed', name: 'Shed' }];
const CONFIGS = {
  // a second router behind the provider's box (link kind `internet` into a port), copper and fiber
  ont: {
    version: 2,
    sites: SITES,
    nodes: [
      { id: 'net', type: 'internet', name: 'Internet', site: 'home' },
      { id: 'ont', type: 'router', name: 'ONT', parent: 'net', link: { kind: 'internet' }, ports: { lan: 4 } },
      { id: 'r2', type: 'router', name: 'Router', parent: 'ont', link: { kind: 'internet' }, ports: { lan: 4, wan: 1 } },
      { id: 'box', type: 'streamer', name: 'TV box', parent: 'ont' },
      { id: 'sw', type: 'switch', name: 'Switch', parent: 'r2', ports: { lan: 5, sfp: 2 } },
      { id: 'pc', type: 'desktop', name: 'PC', parent: 'sw' },
      { id: 'nas', type: 'nas', name: 'NAS', parent: 'sw', link: { kind: 'cable', medium: 'fiber' }, ports: { lan: 2 } },
      { id: 'core', type: 'switch', name: 'Core', parent: 'sw', site: 'shed', link: { kind: 'cable', medium: 'fiber' }, ports: { lan: 3, sfp: 1 } },
      { id: 'cam', type: 'other', name: 'Camera', parent: 'core' },
      { id: 'ap', type: 'ap', name: 'AP', parent: 'sw', ports: { lan: 1 } },
      { id: 'phone', type: 'phone', name: 'Phone', parent: 'ap', link: { kind: 'wifi' } },
      { id: 'laptop', type: 'laptop', name: 'Laptop', parent: 'r2', link: { kind: 'wifi' } },
    ],
    links: [{ a: 'nas', b: 'sw', kind: 'cable' }],
  },
  // ids of digits only (JavaScript sorts such object keys first), more cables than ports, pins
  digits: {
    version: 2,
    sites: SITES,
    nodes: [
      { id: 'net', type: 'internet', name: 'Internet', site: 'home' },
      { id: 'r', type: 'router', name: 'Router', parent: 'net', link: { kind: 'internet' }, ports: { lan: 3, wan: 1 } },
      { id: 'sw', type: 'switch', name: 'Switch', parent: 'r', ports: { lan: 3, sfp: 1 }, link: { kind: 'cable', uplink_socket: 4, medium: 'fiber' } },
      { id: 'tv', type: 'tv', name: 'TV', parent: 'sw' },
      { id: '20', type: 'desktop', name: 'PC 20', parent: 'sw', link: { kind: 'cable', socket: 1 } },
      { id: '3', type: 'printer', name: 'Printer 3', parent: 'sw' },
      { id: 'pi', type: 'pi', name: 'Pi', parent: 'sw' },
      { id: 'ap', type: 'ap', name: 'AP', parent: 'r' },
      { id: 'tab', type: 'phone', name: 'Tablet', parent: 'ap', link: { kind: 'wifi' } },
      { id: 'lone', type: 'server', name: 'Server', site: 'shed' },
    ],
    links: [{ a: 'r', b: 'lone', kind: 'cable' }, { a: 'sw', b: 'lone', kind: 'wifi' }],
  },
};

/** What backend/schema.py would refuse of a wiring step's result: [code]. */
function issues(config) {
  const out = [];
  const nodes = new Map(config.nodes.map((n) => [n.id, n]));
  const total = (n) => (n.ports && PORT_TYPES.includes(n.type) ? (n.ports.lan || 0) + (n.ports.sfp || 0) : 0);
  const kind = (n) => n.link?.kind || 'cable';
  const taken = new Set();
  for (const n of config.nodes) {
    if (n.parent && !nodes.has(n.parent)) out.push(`parent_not_found ${n.id}`);
    if (!n.parent && !n.site) out.push(`node_without_site ${n.id}`);
    if (n.link?.medium && kind(n) !== 'cable') out.push(`medium_not_cable ${n.id}`);
    for (const key of ['socket', 'uplink_socket']) {
      const s = n.link?.[key];
      if (s != null && (!Number.isInteger(s) || s < 1)) out.push(`invalid_field ${n.id}.${key}`);
    }
  }
  for (const n of config.nodes) {
    const s = n.link?.uplink_socket;
    if (s == null || !nodes.has(n.parent)) continue;
    if (!['cable', 'internet'].includes(kind(n))) out.push(`socket_not_cable ${n.id} (uplink)`);
    else if (!total(n)) out.push(`socket_without_ports ${n.id} (uplink)`);
    else if (s > total(n)) out.push(`socket_out_of_range ${n.id} (uplink)`);
    else taken.add(`${n.id}|${s}`);
  }
  for (const n of config.nodes) {
    const s = n.link?.socket;
    if (s == null || !nodes.has(n.parent)) continue;
    const p = nodes.get(n.parent);
    if (kind(n) !== 'cable') out.push(`socket_not_cable ${n.id}`);
    else if (!total(p)) out.push(`socket_without_ports ${n.id}`);
    else if (s > total(p)) out.push(`socket_out_of_range ${n.id}`);
    else if (taken.has(`${p.id}|${s}`)) out.push(`socket_taken ${n.id}`);
    else taken.add(`${p.id}|${s}`);
  }
  return out;
}

/**
 * The port every cable end is in: {'<device>|<child or ^ for its own uplink>': n}.
 * A child on an `internet` link (the second router behind an ONT) is left out: the config has
 * no way to pin it (`socket_not_cable`), it takes the first free port by the rules.
 */
function places(config) {
  const out = {};
  for (const n of config.nodes) {
    for (const x of portPlan(n, config.nodes)?.lan || []) {
      if (!x.id) continue;
      if (!x.up && (config.nodes.find((c) => c.id === x.id).link?.kind || 'cable') !== 'cable') continue;
      out[`${n.id}|${x.up ? '^' : x.id}`] = x.n;
    }
  }
  return out;
}

/** The cable ends, other than those of `moved`, that are in another port than before. */
function shifted(before, after, moved) {
  return Object.keys(before).filter((k) => !k.endsWith(`|${moved}`) && k !== `${moved}|^` && k in after && after[k] !== before[k])
    .map((k) => `${k}: ${before[k]} → ${after[k]}`);
}

// mulberry32: small, seeded, the same numbers on every machine
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomStep(config, rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const ids = config.nodes.map((n) => n.id);
  const id = pick(ids);
  const roll = rand();
  if (roll < 0.15) return { name: `unplug ${id}`, id, run: () => unplug(config, id) };
  if (roll < 0.25) {
    const socket = 1 + Math.floor(rand() * 6);
    return { name: `connectOwn ${id} ${socket}`, id, run: () => connectOwn(config, id, socket) };
  }
  if (roll < 0.3) return { name: `joinSite ${id}`, id, run: () => joinSite(config, id) };
  const parent = pick(ids);
  const how = rand();
  const to = how < 0.5 ? { parent, socket: 1 + Math.floor(rand() * 6) } : how < 0.65 ? { parent, wifi: true } : { parent };
  return { name: `connect ${id} ${JSON.stringify(to)}`, id, run: () => connect(config, id, to) };
}

function checkStep(config, step, trail) {
  const res = step.run();
  if (!res) return config;
  const where = `${trail}\n→ ${step.name}`;
  assert.deepEqual(issues(res.config), [], `the backend would refuse the config after:${where}`);
  assert.deepEqual(shifted(places(config), places(res.config), step.id), [], `a cable nobody touched moved after:${where}`);
  assert.deepEqual(putBack(res.config, res.before)?.config, config, `Undo does not give back the config after:${where}`);
  return res.config;
}

test('the sample configs are ones the backend accepts', () => {
  for (const config of Object.values(CONFIGS)) assert.deepEqual(issues(config), []);
});

test('random walk: every step leaves a valid config, the other cables in place, and can be undone', () => {
  let steps = 0;
  for (const [name, start] of Object.entries(CONFIGS)) {
    for (let seed = 1; seed <= 60; seed++) {
      const rand = rng(seed);
      let config = start;
      let trail = `${name}, seed ${seed}`;
      for (let i = 0; i < 40; i++) {
        const step = randomStep(config, rand);
        const next = checkStep(config, step, trail);
        if (next !== config) { trail += `\n  ${step.name}`; steps++; }
        config = next;
      }
    }
  }
  assert.ok(steps > 1000, `only ${steps} steps changed anything`);
});

// ---- the outputs the real backend schema is asked about (tests/test_wiring_schema.py)

const SCENARIOS = {
  // 85: the ONT's own cable into another port, with the second router on an `internet` link beside it
  internet_child_not_pinned: () => connectOwn(CONFIGS.ont, 'ont', 4).config,
  // 86: one more device on a switch with RJ45 and SFP ports
  fiber_stays_in_sfp: () => connect(CONFIGS.ont, 'cam', { parent: 'sw' }).config,
  unplug_keeps_the_rest: () => unplug(CONFIGS.ont, 'pc').config,
  own_uplink_into_sfp: () => connectOwn(CONFIGS.ont, 'core', 2).config,
  // 90: Wi-Fi dropped on a switch is a cable; a cable from an SFP slot is fiber
  wifi_on_a_switch_is_a_cable: () => connect(CONFIGS.ont, 'phone', { parent: 'sw' }).config,
  cable_into_sfp_is_fiber: () => connect(unplug(CONFIGS.ont, 'nas').config, 'pc', { parent: 'sw', socket: 6 }).config,
  fiber_into_rj45_is_copper: () => connect(CONFIGS.ont, 'nas', { parent: 'r2', socket: 4 }).config,
  antenna_makes_wifi: () => connect(CONFIGS.ont, 'pc', { parent: 'ap', wifi: true }).config,
  digit_ids: () => unplug(CONFIGS.digits, '20').config,
  walk: () => {
    const rand = rng(7);
    let config = CONFIGS.digits;
    for (let i = 0; i < 40; i++) config = randomStep(config, rand).run()?.config || config;
    return config;
  },
};

test('the fixtures for tests/test_wiring_schema.py are what wiring.js gives now', () => {
  const now = Object.fromEntries(Object.entries(SCENARIOS).map(([name, run]) => [name, run()]));
  for (const [name, config] of Object.entries(now)) assert.deepEqual(issues(config), [], name);
  if (process.env.UPDATE_FIXTURES) writeFileSync(FIXTURES, `${JSON.stringify(now, null, 1)}\n`);
  assert.deepEqual(JSON.parse(readFileSync(FIXTURES, 'utf8')), JSON.parse(JSON.stringify(now)),
    'tests/fixtures/wiring_walk.json is stale: UPDATE_FIXTURES=1 npm test, then run pytest tests/test_wiring_schema.py');
});
