// Port counts of routers / switches / APs / NAS (`node.ports` in the config), drawn as
// sockets on the device's card. Pure helpers, tested with `npm test`.
// (`ports.js` is the open-port scan; this is the physical ports.)

import { linkLook } from './links.js';

/** Device types that can have a port count; only a router has WAN ports (backend/schema.py). */
export const PORT_TYPES = ['router', 'switch', 'ap', 'nas'];
export const MAX_LAN_PORTS = 52;
export const MAX_WAN_PORTS = 2;

const kindOf = (n) => n?.link?.kind || 'cable';
// links that take a physical port: a cable, or the line from the internet node to a router's WAN
const wired = (kind) => kind === 'cable' || kind === 'internet';

/**
 * Which socket each device connected to `node` sits in. Returns null when the
 * device has no port count (the card is drawn as before). The same rules as
 * `assign_sockets` in backend/layout.py:
 *
 * - The sockets are numbered 1..lan (RJ45), then the SFP slots (`ports.sfp`, marked `sfp: true`).
 * - The device's own uplink takes its `link.uplink_socket`, cable children with a
 *   pinned socket (`link.socket`) take that one.
 * - An uplink without a pin (a cable or internet link to its parent) goes into
 *   the first WAN port of a router (drawn on the card's top edge); on a switch or
 *   AP, or a router without a WAN port, it takes the lowest LAN port left, which
 *   is port 1 unless a child is pinned there.
 * - Without a pin a fiber cable looks for a free SFP slot first, a copper one for a free
 *   RJ45 port; when there is none, either takes what is left.
 * - The other cable children fill the free LAN ports in config order; those that
 *   do not fit end up in `over`. A pin the backend would refuse (out of range,
 *   taken) is treated as no pin.
 * - Wi-Fi children go to the antenna (`wifi`); Tailscale children take no port.
 *
 * - Extra cables (`links`, the config's list) take what is left after all of these, like the
 *   second cable of a NAS. They are only drawn there: the backend does not count them.
 *
 * nodes: {id: node} or [node]
 * → {lan: [{n, id, up, pinned, sfp?, extra?: index in links}], wan: [{n, id, up}], total, used, free, over: [id], wifi: [id], up: 'wan'|'lan'|null}
 */
export function portPlan(node, nodes, links = []) {
  if (!node?.ports || !PORT_TYPES.includes(node.type)) return null;
  const rj45 = Math.max(0, Math.min(MAX_LAN_PORTS, Number(node.ports.lan) || 0));
  const total = Math.max(rj45, Math.min(MAX_LAN_PORTS, rj45 + (Number(node.ports.sfp) || 0)));
  if (!total) return null;
  const wanCount = node.type === 'router' ? Math.max(0, Math.min(MAX_WAN_PORTS, Number(node.ports.wan) || 0)) : 0;
  const lan = Array.from({ length: total }, (_, i) => ({ n: i + 1, id: null, up: false, pinned: false, ...(i >= rj45 ? { sfp: true } : {}) }));
  const wan = Array.from({ length: wanCount }, (_, i) => ({ n: i + 1, id: null, up: false }));

  const list = Array.isArray(nodes) ? nodes : Object.values(nodes || {});
  const kids = list.filter((c) => c && c.parent === node.id && c.id !== node.id);
  const cables = kids.filter((c) => wired(kindOf(c)));
  const placed = new Set();
  const freeFor = (n) => {
    const left = lan.filter((x) => !x.id);
    return left.find((x) => !!x.sfp === (linkLook(n.link) === 'fiber')) || left[0] || null;
  };

  let up = null;
  const uplink = !!node.parent && wired(kindOf(node));
  const own = uplink ? lan[uplinkPinOf(node) - 1] : null;
  if (own) {
    Object.assign(own, { id: node.parent, up: true, pinned: true });
    up = 'lan';
  }
  for (const c of cables) {
    const s = pinOf(c);
    if (s && s <= total && !lan[s - 1].id) {
      Object.assign(lan[s - 1], { id: c.id, pinned: true });
      placed.add(c.id);
    }
  }

  if (uplink && !up) {
    if (wan.length) { wan[0] = { n: 1, id: node.parent, up: true }; up = 'wan'; }
    else {
      const free = freeFor(node);
      if (free) { free.id = node.parent; free.up = true; up = 'lan'; }
    }
  }

  const over = [];
  for (const c of cables) {
    if (placed.has(c.id)) continue;
    const free = freeFor(c);
    if (free) free.id = c.id;
    else over.push(c.id);
  }
  links.forEach((l, i) => {
    if ((l.kind || 'cable') !== 'cable' || l.a === l.b || (l.a !== node.id && l.b !== node.id)) return;
    const free = freeFor({ link: l });
    if (free) Object.assign(free, { id: l.a === node.id ? l.b : l.a, extra: i });
  });
  const wifi = kids.filter((c) => kindOf(c) === 'wifi').map((c) => c.id);
  const used = lan.filter((s) => s.id).length;
  return { lan, wan, total, used, free: total - used, over, wifi, up };
}

/** The pinned socket of a cable child (`link.socket`), or null. */
export function pinOf(n) {
  if (kindOf(n) !== 'cable') return null;
  const s = Math.trunc(Number(n?.link?.socket));
  return Number.isFinite(s) && s >= 1 ? s : null;
}

/** The device's own socket its uplink is pinned to (`link.uplink_socket`), or null. */
export function uplinkPinOf(n) {
  if (!wired(kindOf(n))) return null;
  const s = Math.trunc(Number(n?.link?.uplink_socket));
  return Number.isFinite(s) && s >= 1 ? s : null;
}

/** The LAN socket `childId` sits in on `plan`'s device, or null. */
export function socketOf(plan, childId) {
  return plan?.lan.find((x) => x.id === childId && !x.up && x.extra == null)?.n ?? null;
}

/**
 * Choices for the "Port on <parent>" select in the device form: every LAN port
 * of `parent` that no other cable child is pinned to, so the current pin stays
 * listed. → [{n, by, sfp?}] where `by` is the device placed there automatically now
 * (an unpinned child or the uplink; it moves when this port is picked), or [] when
 * the parent has no port count.
 */
export function socketChoices(parent, nodes, childId) {
  if (!parent?.ports || !PORT_TYPES.includes(parent.type)) return [];
  const list = (Array.isArray(nodes) ? nodes : Object.values(nodes || {})).filter((c) => c?.id !== childId);
  const plan = portPlan(parent, list);
  if (!plan) return [];
  return choicesOf(plan);
}

const choicesOf = (plan) => plan.lan.filter((x) => !x.pinned).map((x) => ({ n: x.n, by: x.id, ...(x.sfp ? { sfp: true } : {}) }));

/**
 * Choices for "Port on this device" (`link.uplink_socket`): the device's own ports that no
 * child is pinned to; [] without a port count or a wired uplink. `node` may be a form copy.
 */
export function uplinkChoices(node, nodes) {
  if (!node?.parent || !wired(kindOf(node))) return [];
  const plan = portPlan({ ...node, parent: null }, nodes);
  return plan ? choicesOf(plan) : [];
}

/** Port plans of every device that has a port count: {id: plan}. */
export function portPlans(nodes, links = []) {
  const out = {};
  const list = Array.isArray(nodes) ? nodes : Object.values(nodes || {});
  for (const n of list) {
    const p = portPlan(n, list, links);
    if (p) out[n.id] = p;
  }
  return out;
}

/**
 * Where the line of a tree link a (parent) → b (child) ends on the cards, as
 * socket keys (the `data-sock` attributes on the card): {a: key|null, b: key|null}.
 * null = the card's centre, as before. Keys: 'lan-<n>', 'wan-<n>', 'over', 'wifi'.
 */
export function socketEnds(plans, a, b) {
  const pa = plans[a];
  const pb = plans[b];
  let ka = null;
  if (pa) {
    const s = pa.lan.find((x) => x.id === b && !x.up && x.extra == null);
    if (s) ka = `lan-${s.n}`;
    else if (pa.over.includes(b)) ka = 'over';
    else if (pa.wifi.includes(b)) ka = 'wifi';
  }
  let kb = null;
  if (pb && pb.up) {
    const s = (pb.up === 'wan' ? pb.wan : pb.lan).find((x) => x.up && x.id === a);
    if (s) kb = `${pb.up}-${s.n}`;
  }
  return { a: ka, b: kb };
}

/** The same for the extra link a – b with this index in the config's `links`. */
export function extraEnds(plans, a, b, index) {
  const key = (id) => {
    const s = plans[id]?.lan.find((x) => x.extra === index);
    return s ? `lan-${s.n}` : null;
  };
  return { a: key(a), b: key(b) };
}

/**
 * A device without a port count still has a port for every cable in it: where the line meets
 * the card's edge a jack is drawn. Several cables on one side get one each, next to each other
 * in the order of where they lead; everything else on that side (Wi-Fi, internet, Tailscale)
 * shares one place after them.
 * ends: [{id, side, cable, cx, cy, w, h, to: {cx, cy}}] (w, h: the card) → [{cx, cy, jack}]
 */
export function spreadJacks(ends) {
  const out = ends.map((e) => ({ cx: e.cx, cy: e.cy, jack: !!e.cable }));
  const groups = new Map();
  ends.forEach((e, i) => {
    const k = `${e.id}|${e.side}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  for (const list of groups.values()) {
    const first = ends[list[0]];
    const [axis, room, size] = first.side === 'left' || first.side === 'right' ? ['cy', first.h, 13] : ['cx', first.w, 15];
    const places = list.filter((i) => ends[i].cable).sort((i, j) => ends[i].to[axis] - ends[j].to[axis]).map((i) => [i]);
    if (!places.length) continue;
    const rest = list.filter((i) => !ends[i].cable);
    if (rest.length) places.push(rest);
    const step = Math.min(size, (room - 24) / places.length);
    places.forEach((ids, n) => ids.forEach((i) => { out[i][axis] += (n - (places.length - 1) / 2) * step; }));
  }
  return out;
}

/** Rows of LAN sockets on the card: at most `per` sockets a row (the socket size is fixed). */
export function socketRows(count, per = 8) {
  if (count <= 0) return [];
  const rows = Math.ceil(count / per);
  const size = Math.ceil(count / rows);
  return Array.from({ length: rows }, (_, i) => [i * size, Math.min(count, (i + 1) * size)]);
}

/**
 * How the sockets are laid out on the card: rows of RJ45 ports and of SFP slots as [from, to]
 * index ranges into plan.lan. The SFP slots stand to the right of the RJ45 rows, as on a real
 * switch; when that would make them taller than three rows they go above (`stacked`).
 * rows = the height of the whole block in rows.
 */
export function socketBlocks(lan) {
  const rj45 = lan.filter((x) => !x.sfp).length;
  const count = lan.length - rj45;
  const left = socketRows(rj45);
  const cols = left.length ? left[0][1] - left[0][0] : 0;
  let sfp = socketRows(count, Math.max(2, Math.min(8, 10 - cols)));
  const stacked = !!rj45 && sfp.length > Math.max(3, left.length);
  if (stacked) sfp = socketRows(count);
  return {
    rj45: left, sfp: sfp.map(([a, b]) => [a + rj45, b + rj45]), stacked,
    rows: stacked ? left.length + sfp.length : Math.max(left.length, sfp.length),
  };
}

/** Form value → config `link.uplink_socket`: only on a wired link, within the device's own ports. */
export function cleanUplinkSocket(kind, value, ports) {
  if (!wired(kind || 'cable') || !String(value ?? '').trim()) return undefined;
  const s = Math.trunc(Number(value));
  return Number.isFinite(s) && s >= 1 && s <= (ports?.lan || 0) + (ports?.sfp || 0) ? s : undefined;
}

/** Form value → config `link.socket`: a port number, or undefined (automatic). */
export function cleanSocket(kind, value) {
  if ((kind || 'cable') !== 'cable') return undefined;
  const s = Math.trunc(Number(value));
  return String(value ?? '').trim() && Number.isFinite(s) && s >= 1 && s <= MAX_LAN_PORTS ? s : undefined;
}

/** Form value → config value: {lan, sfp?, wan?} or undefined (no port count / wrong type). */
export function cleanPorts(type, lan, wan, sfp) {
  if (!PORT_TYPES.includes(type)) return undefined;
  const count = (v) => Math.max(0, Math.min(MAX_LAN_PORTS, Math.trunc(Number(v)) || 0));
  const l = count(lan);
  const f = Math.min(count(sfp), MAX_LAN_PORTS - l);
  if (!l && !f) return undefined;
  const out = { lan: l };
  if (f) out.sfp = f;
  const w = Math.trunc(Number(wan));
  if (type === 'router' && Number.isFinite(w) && w > 0) out.wan = Math.min(MAX_WAN_PORTS, w);
  return out;
}
