import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canPull, changeLink, connect, connectOwn, edgePan, joinSite, keepPlaces, linkTargets, nearest, pluggable, putBack, targetsFor, unplug,
} from '../src/lib/wiring.js';
import { portPlan } from '../src/lib/sockets.js';

const CFG = {
  version: 2,
  sites: [{ id: 'home' }, { id: 'shed' }],
  nodes: [
    { id: 'net', type: 'internet', name: 'Internet', site: 'home' },
    { id: 'r', type: 'router', name: 'Router', parent: 'net', link: { kind: 'internet' }, ports: { lan: 2, wan: 1 } },
    { id: 'sw', type: 'switch', name: 'Switch', parent: 'r', link: { kind: 'cable', label: '1 Gbit' }, ports: { lan: 5 }, snmp: true },
    { id: 'pc', type: 'desktop', name: 'PC', parent: 'sw', link: { kind: 'cable', port: 'Gi1' } },
    { id: 'tv', type: 'tv', name: 'TV', parent: 'sw' },
    { id: 'phone', type: 'phone', name: 'Phone', parent: 'r', link: { kind: 'wifi' } },
    { id: 'core', type: 'switch', name: 'Core', parent: 'r', site: 'shed', ports: { lan: 4 } },
    { id: 'nas', type: 'nas', name: 'NAS', parent: 'core' },
    { id: 'ts', type: 'tailscale', name: 'Tailscale', site: 'home' },
    { id: 'vm', type: 'server', name: 'VM', parent: 'ts', link: { kind: 'tailscale' } },
  ],
};
const get = (c, id) => c.nodes.find((n) => n.id === id);
const lan = (c, id) => portPlan(get(c, id), c.nodes).lan.map((x) => x.id);

test('what can be pulled and where it fits', () => {
  assert.deepEqual(CFG.nodes.filter(canPull).map((n) => n.id), ['r', 'sw', 'pc', 'tv', 'phone', 'core', 'nas']);
  const t = targetsFor(CFG.nodes, 'sw');
  assert.deepEqual([t.has('sw'), t.has('pc'), t.has('ts'), t.has('core'), t.has('nas')], [false, false, false, true, true]);
  assert.deepEqual([...pluggable(CFG.nodes, 'sw')], ['pc', 'tv', 'phone', 'core', 'nas']); // not the router above it
});

test('another port of the same switch: the other cables stay in theirs', () => {
  assert.deepEqual(lan(CFG, 'sw'), ['r', 'pc', 'tv', null, null]);
  const { config, before } = connect(CFG, 'pc', { parent: 'sw', socket: 5 });
  assert.deepEqual(lan(config, 'sw'), ['r', null, 'tv', null, 'pc']);
  assert.equal(get(config, 'pc').link.port, 'Gi1');
  assert.deepEqual(before.map((x) => x.id), ['pc', 'tv']);
  assert.deepEqual(putBack(config, before).config, CFG);
  assert.equal(get(CFG, 'pc').link.socket, undefined); // the input is not touched
});

test('another device: the location stays, what belonged to the old end goes', () => {
  const { config } = connect(CFG, 'pc', { parent: 'core', socket: 3 });
  assert.deepEqual(get(config, 'pc'), { id: 'pc', type: 'desktop', name: 'PC', parent: 'core', site: 'home', link: { kind: 'cable', socket: 3 } });
  assert.deepEqual(lan(config, 'sw'), ['r', null, 'tv', null, null]);
  assert.deepEqual(lan(config, 'core'), ['r', 'nas', 'pc', null]);
  const joined = joinSite(config, 'pc');
  assert.equal('site' in get(joined.config, 'pc'), false);
  assert.equal(joinSite(joined.config, 'pc'), null);
  // back into the location of its parent: no explicit site
  assert.equal('site' in get(connect(config, 'pc', { parent: 'sw' }).config, 'pc'), false);
});

test('Wi-Fi stays Wi-Fi on a card, a port makes it a cable, the antenna Wi-Fi', () => {
  assert.equal(get(connect(CFG, 'phone', { parent: 'core' }).config, 'phone').link.kind, 'cable'); // a switch has no Wi-Fi
  const AP = { ...CFG, nodes: [...CFG.nodes, { id: 'ap', type: 'ap', name: 'AP', parent: 'sw' }] };
  assert.deepEqual(get(connect(AP, 'phone', { parent: 'ap' }).config, 'phone').link, { kind: 'wifi' }); // on an AP it stays
  assert.equal(connect(CFG, 'tv', { parent: 'core', wifi: true }), null); // no antenna there
  assert.deepEqual(get(connect(CFG, 'phone', { parent: 'sw', socket: 4 }).config, 'phone').link, { kind: 'cable', socket: 4 });
  assert.deepEqual(get(connect(CFG, 'tv', { parent: 'r', wifi: true }).config, 'tv').link, { kind: 'wifi' });
  assert.equal(get(connect(CFG, 'sw', { parent: 'net' }).config, 'sw').link.kind, 'internet');
  assert.equal(get(connect(CFG, 'r', { parent: 'core', socket: 3 })?.config || CFG, 'r').parent, 'net'); // core hangs behind it
});

test('refused: a taken port, a port that is not there, behind itself, no change', () => {
  assert.equal(connect(CFG, 'pc', { parent: 'sw', socket: 3 }), null);
  assert.equal(connect(CFG, 'pc', { parent: 'sw', socket: 9 }), null);
  assert.equal(connect(CFG, 'pc', { parent: 'sw' }), null);
  assert.equal(connect(CFG, 'sw', { parent: 'pc' }), null);
  assert.equal(connect(CFG, 'vm', { parent: 'sw' }), null);
  assert.equal(connect(CFG, 'gone', { parent: 'sw' }), null);
});

test('the own end of an uplink', () => {
  const { config, before } = connectOwn(CFG, 'sw', 4);
  assert.deepEqual(lan(config, 'sw'), [null, 'pc', 'tv', 'r', null]);
  assert.equal(get(config, 'sw').link.label, '1 Gbit');
  assert.deepEqual(putBack(config, before).config, CFG);
  assert.equal(connectOwn(CFG, 'sw', 2), null);
  assert.equal(connectOwn(CFG, 'pc', 1), null);
});

test('putBack leaves later changes and refuses a vanished device', () => {
  const { config, before } = connect(CFG, 'pc', { parent: 'core', socket: 3 });
  const later = { ...config, nodes: config.nodes.map((n) => (n.id === 'pc' ? { ...n, name: 'Work' } : n)) };
  const back = putBack(later, before).config;
  assert.deepEqual([get(back, 'pc').name, get(back, 'pc').parent], ['Work', 'sw']);
  assert.equal(putBack({ ...config, nodes: config.nodes.filter((n) => n.id !== 'sw') }, before), null);
});

test('nearest and edgePan', () => {
  const spots = [{ x: 0, y: 0, k: 'a' }, { x: 30, y: 0, k: 'b' }];
  assert.equal(nearest(spots, 20, 0, 28).k, 'b');
  assert.equal(nearest(spots, 100, 0, 28), null);
  assert.deepEqual(edgePan(300, 200, 600, 400, 0.016), { dx: 0, dy: 0 });
  assert.ok(edgePan(5, 395, 600, 400, 0.016).dx > 0 && edgePan(5, 395, 600, 400, 0.016).dy < 0);
});

test('unplugged: the device stays in its location, the other cables in their ports', () => {
  const { config, before } = unplug(CFG, 'pc');
  assert.deepEqual(get(config, 'pc'), { id: 'pc', type: 'desktop', name: 'PC', site: 'home' });
  assert.deepEqual(lan(config, 'sw'), ['r', null, 'tv', null, null]);
  assert.deepEqual(putBack(config, before).config, CFG);
  const again = connect(config, 'pc', { parent: 'sw', socket: 4 }).config; // and it can be plugged in again
  assert.deepEqual([get(again, 'pc').parent, 'site' in get(again, 'pc')], ['sw', false]);
  assert.equal(unplug(config, 'pc'), null);
  assert.equal(unplug(CFG, 'net'), null);
  // a switch: its own cables stay too, and what hangs behind it keeps its location
  assert.deepEqual(lan(unplug(CFG, 'sw').config, 'sw'), [null, 'pc', 'tv', null, null]);
});

test('an extra link: led elsewhere, removed, put back', () => {
  const cfg = { ...CFG, links: [{ a: 'tv', b: 'nas', label: 'backup' }, { a: 'pc', b: 'nas' }] };
  const link = { a: 'tv', b: 'nas', kind: 'cable', label: 'backup' }; // as the map has it
  const t = linkTargets(cfg.nodes, cfg.links, link, 'a');
  assert.deepEqual(['tv', 'nas', 'pc', 'core', 'ts', 'phone'].map((id) => t.has(id)), [true, false, false, false, false, true]);
  const moved = changeLink(cfg, link, 'a', 'phone');
  assert.deepEqual(moved.config.links[0], { a: 'phone', b: 'nas', label: 'backup' });
  assert.deepEqual(putBack(moved.config, moved.before).config, cfg);
  const gone = changeLink(cfg, link);
  assert.deepEqual(gone.config.links, [{ a: 'pc', b: 'nas' }]);
  assert.deepEqual(putBack(gone.config, gone.before).config, cfg);
  assert.equal(changeLink(gone.config, link), null);
  assert.equal(changeLink(cfg, link, 'a', 'pc'), null);
});

test('cards keep their place while plugging; one that went to another location goes below its parent', () => {
  const base = {
    sites: [{ id: 'home', levels: [['net'], ['r'], ['sw'], ['pc', 'tv']] }, { id: 'shed', levels: [['core'], ['nas']] }],
    parents: { r: 'net', sw: 'r', pc: 'sw', tv: 'sw', core: 'r', nas: 'core' },
  };
  const now = { ...base.parents, pc: 'nas' };
  const stays = keepPlaces(base, [{ id: 'home', name: 'Home', levels: [['net'], ['r'], ['sw'], ['tv', 'pc']] }, base.sites[1]], (id) => now[id]);
  assert.deepEqual(stays.sites.map((s) => s.levels), base.sites.map((s) => s.levels));
  assert.deepEqual([stays.parents.pc, stays.sites[0].name], ['sw', 'Home']);
  const joined = keepPlaces(base, [{ id: 'home', levels: [['net'], ['r'], ['sw'], ['tv']] }, { id: 'shed', levels: [['core'], ['nas'], ['pc']] }], (id) => now[id]);
  assert.deepEqual(joined.sites.map((s) => s.levels), [[['net'], ['r'], ['sw'], ['tv']], [['core'], ['nas'], ['pc']]]);
  assert.equal(joined.parents.pc, 'nas');
});

// ---- found by the random walk (wiring-walk.test.js) and by reading; kept as plain cases

const FIBER = {
  version: 2,
  sites: [{ id: 'home', name: 'Home' }],
  nodes: [
    { id: 'net', type: 'internet', name: 'Internet', site: 'home' },
    { id: 'ont', type: 'router', name: 'ONT', parent: 'net', link: { kind: 'internet' }, ports: { lan: 4 } },
    { id: 'r2', type: 'router', name: 'Router', parent: 'ont', link: { kind: 'internet' }, ports: { lan: 4, wan: 1 } },
    { id: 'box', type: 'streamer', name: 'TV box', parent: 'ont' },
    { id: 'sw', type: 'switch', name: 'Switch', parent: 'r2', ports: { lan: 3, sfp: 2 } },
    { id: 'pc', type: 'desktop', name: 'PC', parent: 'sw' },
    { id: 'nas', type: 'nas', name: 'NAS', parent: 'sw', link: { kind: 'cable', medium: 'fiber' }, ports: { lan: 2 } },
    { id: 'tv', type: 'tv', name: 'TV', parent: 'sw' },
    { id: 'cam', type: 'other', name: 'Camera', parent: 'sw', link: { kind: 'cable', medium: 'fiber' } },
    { id: 'pi', type: 'pi', name: 'Pi', parent: 'r2' },
  ],
};

test('a child on an internet link gets no port number (the backend refuses it)', () => {
  assert.deepEqual(lan(FIBER, 'ont'), ['net', 'r2', 'box', null]);
  for (const res of [connectOwn(FIBER, 'ont', 4), unplug(FIBER, 'ont')]) {
    assert.equal('socket' in get(res.config, 'r2').link, false);
    assert.equal(get(res.config, 'box').link.socket, 3); // the cable beside it stays
  }
});

test('a switch with RJ45 and SFP: one more device moves no other cable', () => {
  // copper fills 1-3, fiber the SFP slots 4-5
  assert.deepEqual(lan(FIBER, 'sw'), ['r2', 'pc', 'tv', 'nas', 'cam']);
  // the PC goes away, a fiber device and a copper one come: everything else is where it was
  let c = unplug(FIBER, 'pc').config;
  assert.deepEqual(lan(c, 'sw'), ['r2', null, 'tv', 'nas', 'cam']);
  c = unplug(c, 'nas').config;
  assert.deepEqual(lan(c, 'sw'), ['r2', null, 'tv', null, 'cam']);
  c = connect(c, 'pi', { parent: 'sw' }).config;
  assert.deepEqual(lan(c, 'sw'), ['r2', 'pi', 'tv', null, 'cam']);
  // pinning the copper cables one by one must not push the fiber ones off their slots
  const full = { ...FIBER, nodes: FIBER.nodes.map((n) => (n.id === 'sw' ? { ...n, ports: { lan: 2, sfp: 3 } } : n)) };
  assert.deepEqual(lan(full, 'sw'), ['r2', 'pc', 'nas', 'tv', 'cam']);
  assert.deepEqual(lan(unplug(full, 'pc').config, 'sw'), ['r2', null, 'nas', 'tv', 'cam']);
  assert.deepEqual(lan(unplug(full, 'nas').config, 'sw'), ['r2', 'pc', null, 'tv', 'cam']);
  assert.deepEqual(lan(connect(full, 'sw', { parent: 'r2', wifi: true }).config, 'sw'), [null, 'pc', 'nas', 'tv', 'cam']);
});

test('what a cable is made of follows the port: fiber in an SFP slot, copper in RJ45', () => {
  const free = unplug(unplug(FIBER, 'pc').config, 'nas').config; // port 2 and SFP slot 4 are free
  assert.deepEqual(get(connect(free, 'pi', { parent: 'sw', socket: 4 }).config, 'pi').link, { kind: 'cable', socket: 4, medium: 'fiber' });
  assert.deepEqual(get(connect(free, 'cam', { parent: 'sw', socket: 2 }).config, 'cam').link, { kind: 'cable', socket: 2 });
  assert.equal(get(connect(free, 'cam', { parent: 'r2' }).config, 'cam').link.medium, 'fiber'); // on a card: as it was
});

test('a port with an extra cable in it is taken', () => {
  const X = { ...CFG, links: [{ a: 'nas', b: 'sw', kind: 'cable' }] };
  const drawn = (c, id) => portPlan(get(c, id), c.nodes, c.links).lan.map((x) => x.id);
  assert.deepEqual(drawn(X, 'sw'), ['r', 'pc', 'tv', 'nas', null]);
  assert.equal(connect(X, 'phone', { parent: 'sw', socket: 4 }), null);
  assert.equal(connectOwn(X, 'sw', 4), null);
  // dropped on the card: the free port, not the one the backend would count as free
  const { config, before } = connect(X, 'phone', { parent: 'sw' });
  assert.deepEqual(drawn(config, 'sw'), ['r', 'pc', 'tv', 'nas', 'phone']);
  assert.deepEqual(putBack(config, before).config, X);
  // no port left on the map: it goes where the rules put it
  const full = connect(config, 'nas', { parent: 'sw' }).config;
  assert.equal(get(full, 'nas').link?.socket, undefined);
});

test('only a cable has an own end to put into a port', () => {
  const W = { ...CFG, nodes: CFG.nodes.map((n) => (n.id === 'core' ? { ...n, link: { kind: 'wifi' } } : n)) };
  assert.equal(connectOwn(W, 'core', 2), null);
});
