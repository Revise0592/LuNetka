import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkLook, lookFields } from '../src/lib/links.js';
import { cleanNode } from '../src/lib/editing.js';
import { fieldText } from '../src/lib/proposals.js';

test('fiber is a cable with a medium', () => {
  assert.equal(linkLook(undefined), 'cable');
  assert.equal(linkLook({ medium: 'fiber' }), 'fiber');
  assert.equal(linkLook({ kind: 'wifi', medium: 'fiber' }), 'wifi');
  assert.deepEqual(lookFields('fiber'), { kind: 'cable', medium: 'fiber' });
  assert.deepEqual(lookFields('wifi'), { kind: 'wifi', medium: undefined });
});

test('the device form keeps fiber and the own port, and drops them where they make no sense', () => {
  const sw = (link, ports = { lan: '8', sfp: '2' }) => cleanNode({ id: 's', type: 'switch', name: 'S', parent: 'r', link, ports });
  assert.deepEqual(sw({ kind: 'cable', medium: 'fiber', uplink_socket: '9' }).link, { kind: 'cable', medium: 'fiber', uplink_socket: 9 });
  assert.deepEqual(sw({ kind: 'wifi', medium: 'fiber', uplink_socket: '9' }).link, { kind: 'wifi' });
  assert.deepEqual(sw({ kind: 'cable', uplink_socket: '9' }, { lan: '8', sfp: '' }).link, { kind: 'cable' });
});

test('assistant changes in words', () => {
  const ctx = { t: (k, p) => (p ? `${k}:${p.socket}` : k), nameOf: (x) => x };
  assert.equal(fieldText({ field: 'link.medium', from: null, to: 'fiber' }, ctx), 'link.cable → link.fiber');
  assert.equal(fieldText({ field: 'link.uplink_socket', from: null, to: 9 }, ctx), 'proposal.uplink_socket:9');
  assert.equal(fieldText({ field: 'ports.sfp', from: null, to: 2 }, ctx), 'proposal.field.ports_sfp: 2');
});
