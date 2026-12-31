import test from 'node:test';
import assert from 'node:assert/strict';
import { countChanges, issueTarget } from '../src/lib/unsaved.js';
import { withDefaults } from '../src/lib/alerts.js';

const base = () => ({ version: 2, title: 'Home', language: 'en', refresh_seconds: 30,
  sites: [{ id: 'home', name: 'Home' }],
  nodes: [{ id: 'net', type: 'internet', name: 'Internet', site: 'home' },
    { id: 'router', type: 'router', name: 'Router', parent: 'net', link: { kind: 'internet' }, address: '192.168.1.1', monitor: { type: 'ping' } }],
  links: [] });
// what Settings does to a loaded config
const draftOf = (c) => ({ ...structuredClone(c), links: c.links || [], alerts: withDefaults(c.alerts) });

test('countChanges: an untouched draft has nothing to save', () => {
  assert.equal(countChanges(base(), draftOf(base())), 0);
  assert.equal(countChanges(null, null), 0);
});

test('countChanges: each device and location counts once, however much of it changed', () => {
  const d = draftOf(base());
  d.nodes[1].name = 'Gateway';
  d.nodes[1].address = '192.168.1.254';
  assert.equal(countChanges(base(), d), 1);
  d.nodes.push({ id: 'nas', type: 'nas', name: 'NAS', parent: 'router', link: { kind: 'cable' } });
  assert.equal(countChanges(base(), d), 2);
  d.nodes.shift(); // a removed device
  assert.equal(countChanges(base(), d), 3);
  d.sites[0].name = 'Flat';
  assert.equal(countChanges(base(), d), 4);
});

test('countChanges: general values, links and alert rules', () => {
  const d = draftOf(base());
  d.title = 'Our network';
  d.refresh_seconds = 60;
  assert.equal(countChanges(base(), d), 2);
  d.links.push({ a: 'net', b: 'router', kind: 'tailscale', label: '' });
  assert.equal(countChanges(base(), d), 3);
  d.alerts.channels = ['ntfy'];
  d.alerts.failures = 5;
  assert.equal(countChanges(base(), d), 4);
});

test('countChanges: an empty link label is the same as none', () => {
  const c = { ...base(), links: [{ a: 'net', b: 'router', kind: 'tailscale' }] };
  const d = draftOf(c);
  d.links[0].label = '';
  assert.equal(countChanges(c, d), 0);
});

test('issueTarget: a path into nodes names the device and the field', () => {
  const c = base();
  assert.deepEqual(issueTarget('nodes.1.monitor.url', c), { id: 'router', name: 'Router', field: 'monitor.url', labelKey: 'drawer.monitor' });
  assert.deepEqual(issueTarget('nodes.0', c), { id: 'net', name: 'Internet', field: '', labelKey: '' });
  assert.equal(issueTarget('nodes.9.name', c), null);
  assert.equal(issueTarget('sites.0.name', c), null);
  assert.equal(issueTarget('', c), null);
});

test('countChanges: the version check counts once, and a config without the key means on', () => {
  const d = draftOf(base());
  d.update_check = true; // the checkbox ticked on a config that never had the key
  assert.equal(countChanges(base(), d), 0);
  d.update_check = false;
  assert.equal(countChanges(base(), d), 1);
});
