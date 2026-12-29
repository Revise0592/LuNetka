// The device list (#/devices): every device under its location with its history
// chart. Pure helpers, tested with `npm test`.
import { RANGES } from './history.js';
import { siteOf } from './editing.js';
import { matchNode, siteTree } from './sites.js';

export const RANGE_KEY = 'lunetka.devicesRange';

/** The range the list was last shown with (this browser), '24h' by default. */
export function readRange(storage) {
  try {
    const v = storage?.getItem(RANGE_KEY);
    return RANGES.includes(v) ? v : '24h';
  } catch {
    return '24h';
  }
}

export function writeRange(storage, range) {
  try {
    if (RANGES.includes(range)) storage?.setItem(RANGE_KEY, range);
  } catch {
    /* private mode: remembered until a reload */
  }
}

/**
 * The list, one group per location in config order, then a group for devices
 * without a location (id null). In a group the devices follow the map's tree
 * (siteTree). `rows`: monitored devices (they have a history); `quiet`: network
 * elements without a check (no history to draw). Only what matches `query`
 * (lib/sites.js matchNode); empty groups are left out.
 * → [{id, name, rows: [node], quiet: [node]}]
 */
export function deviceGroups(nodes = [], sites = [], query = '') {
  const known = new Set(sites.map((s) => s.id));
  const out = [];
  const add = (group, list) => {
    list = list.filter((n) => matchNode(n, query));
    const rows = list.filter((n) => n.monitor);
    const quiet = list.filter((n) => !n.monitor);
    if (rows.length || quiet.length) out.push({ ...group, rows, quiet });
  };
  for (const s of sites) add({ id: s.id, name: s.name || s.id }, siteTree(nodes, s.id).map((x) => x.node));
  // no location, or one that is not in `sites`: "other", in config order
  add({ id: null, name: null }, nodes.filter((n) => !known.has(siteOf(nodes, n.id))));
  return out;
}

/** The map with a device's detail open: a link and a deep link. */
export const nodeLink = (id) => `#/?node=${encodeURIComponent(id)}`;

/** The device a map hash asks for ('#/?node=<id>'), or null. */
export function linkedNode(hash) {
  const m = String(hash ?? '').match(/^#\/\?(.*)$/);
  if (!m) return null;
  try {
    return new URLSearchParams(m[1]).get('node') || null;
  } catch {
    return null;
  }
}

/**
 * Many small requests as few big ones. load(id, range, wanted) waits `delay` ms
 * for the other rows that ask in the same moment (a screen of rows scrolling into
 * view, the minute refresh of every visible row), then calls fetchMany(ids, range)
 * once per range and per `max` ids; it resolves with that id's part of the answer
 * ({nodes: {id: …}}), with null when `wanted()` is false by then (the row scrolled
 * away) and rejects when the request fails or has nothing for the id.
 */
export function batcher(fetchMany, { delay = 25, max = 40 } = {}) {
  let pending = [];
  let timer = null;
  const flush = () => {
    timer = null;
    const asked = pending;
    pending = [];
    const byRange = new Map();
    for (const p of asked) {
      if (!p.wanted()) p.resolve(null);
      else byRange.set(p.range, [...(byRange.get(p.range) || []), p]);
    }
    for (const [range, list] of byRange) {
      const ids = [...new Set(list.map((p) => p.id))];
      for (let i = 0; i < ids.length; i += max) {
        const part = new Set(ids.slice(i, i + max));
        const mine = list.filter((p) => part.has(p.id));
        Promise.resolve()
          .then(() => fetchMany([...part], range))
          .then(
            (res) => mine.forEach((p) => {
              const d = res?.nodes?.[p.id];
              if (d) p.resolve(d);
              else p.reject(new Error('no history'));
            }),
            (e) => mine.forEach((p) => p.reject(e)),
          );
      }
    }
  };
  return {
    load(id, range, wanted = () => true) {
      return new Promise((resolve, reject) => {
        pending.push({ id, range, wanted, resolve, reject });
        timer ??= setTimeout(flush, delay);
      });
    },
  };
}
