<script>
  // New devices grouped under the parent LuNetka suggests for them (backend/parents.py);
  // the ones already on the map are only listed, folded, below.
  // The user confirms or corrects name, type and parent of each; only confirmed devices
  // go to onadd(rows), and from there into the unsaved Settings draft.
  import { untrack } from 'svelte';
  import { t, locale } from '../../lib/i18n.svelte.js';
  import { firmwareVersion, humanUptime } from '../../lib/unifi.js';
  import { DEVICE_TYPES } from '../../lib/wizard.js';
  import { activeSuggestion, groupByParent, mapNode, moveFallback, movedDevices, nameForFound, nameOrigin, nameSourceLabel, networkName, parentChoices, parentName, portsText, reviewRows } from '../../lib/discover.js';

  // results: search results (with `suggestion`); nodes: the map's nodes (parents to pick);
  // onaddress(id, ip): a device on the map has a new address, change it in the draft
  // fallback: parent key for devices with no suggestion; addLabel: i18n key of the add button
  let { results = [], known = new Set(), nodes = [], fallback = '', onadd, addLabel = 'discover.add_confirmed',
    hint = '', onaddress = null, preconfirm = false, addedKey = 'discover.added', onpick = null, picked = null } = $props();
  // onpick(items): the list is the choice itself (the wizard): called on every change with
  // the ticked devices, and there is no add button. picked: addresses ticked last time.

  let rows = $state([]);
  let addedMsg = $state('');
  let details = $state(new Set()); // addresses of rows with their details shown
  function toggleDetails(ip) {
    const next = new Set(details);
    if (!next.delete(ip)) next.add(ip);
    details = next;
  }

  // new results start a new review; adding devices (which changes `known`) does not
  $effect(() => {
    const list = results;
    untrack(() => {
      rows = reviewRows(list, { known, nodes, fallback, preconfirm, nameFor: (r) => nameForFound(r, t(`node_type.${r.type}`)) });
      if (onpick && picked) for (const r of rows) if (!r.known) r.confirmed = picked.has(r.ip);
      addedMsg = '';
      changed = [];
      lastFallback = fallback;
    });
  });
  // another "connect to" choice: only the devices that had no better place follow it
  let lastFallback = '';
  $effect(() => {
    const to = fallback;
    untrack(() => {
      if (to !== lastFallback) moveFallback(rows, lastFallback, to);
      lastFallback = to;
    });
  });

  let changed = $state([]); // names of devices whose new address was put into the draft
  const moved = $derived(onaddress ? movedDevices(results, nodes) : []);
  function update(m) {
    onaddress(m.id, m.to);
    changed.push(m.name);
  }

  const ROUTERS = ['router', 'modem5g'];
  const fresh = $derived(rows.filter((r) => !r.known));
  const onMap = $derived(rows.filter((r) => r.known));
  // the network's router first (everything else hangs off it), then the groups by parent
  const groups = $derived.by(() => {
    const g = groupByParent(fresh, nodes, rows);
    const top = (x) => (!x.key && x.rows.every((r) => ROUTERS.includes(r.type)) ? 0 : 1);
    return g.sort((x, y) => top(x) - top(y));
  });
  const confirmed = $derived(fresh.filter((r) => r.confirmed));

  $effect(() => {
    if (!onpick || !rows.length) return;
    const items = $state.snapshot(confirmed).map((r) => ({ ...r, name: r.name.trim() || r.ip }));
    untrack(() => onpick(items));
  });

  const allPicked = $derived(fresh.length > 0 && fresh.every((r) => r.confirmed));
  function setAll(on) {
    for (const r of fresh) r.confirmed = on;
  }

  function add() {
    const items = $state.snapshot(confirmed).map((r) => ({ ...r, name: r.name.trim() || r.ip }));
    onadd?.(items);
    for (const r of rows) if (r.confirmed) { r.confirmed = false; r.known = true; }
    addedMsg = t(addedKey, { count: items.length });
  }

  function why(r) {
    const s = activeSuggestion(r);
    if (!s) return null;
    const bits = [t(`discover.why.${s.reason}`, s.params || {})];
    if (s.socket && r.parentKey.startsWith('node:')) bits.push(t('discover.socket', { socket: s.socket }));
    return { confidence: s.confidence, text: bits.join(' · ') };
  }

  const sourceNames = (r) => (r.seen_by || []).map((s) => t(`discover.src_${s}`)).join(', ');
</script>

{#each moved as m (m.id)}
  <div class="moved">
    <span><b aria-hidden="true">!</b> {t('discover.new_address', { name: m.name, from: m.from, to: m.to })}</span>
    <button class="btn small" type="button" onclick={() => update(m)}>{t('address.update')}</button>
  </div>
{/each}
{#each changed as name (name)}<p class="ok-msg" role="status">✓ {t('discover.address_changed', { name })}</p>{/each}
{#if addedMsg}<p class="ok-msg" role="status">✓ {addedMsg}</p>{/if}
{#if fresh.length}
  <p class="result" role="status">{onMap.length ? t('discover.new_and_known', { count: fresh.length, known: onMap.length }) : t('discover.new_only', { count: fresh.length })}</p>
  {#if hint}<p class="hint">{hint}</p>{/if}
  <p class="hint">{t('discover.review_hint')}</p>
{:else if !addedMsg}
  <p class="result" role="status">✓ {t('discover.nothing_new')}</p>
{/if}
{#if fresh.length}
<div class="actions top">
  <button class="btn link" type="button" onclick={() => setAll(!allPicked)}>{t(allPicked ? 'discover.select_none' : 'discover.confirm_all')}</button>
  <span class="spacer"></span>
  {#if onpick}
    <span class="tally" role="status">{t('wizard.scan.tally', { count: confirmed.length })}</span>
  {:else}
    <button class="btn" type="button" onclick={add} disabled={!confirmed.length}>{t(addLabel, { count: confirmed.length })}</button>
  {/if}
</div>
<div class="groups">
  {#each groups as g (g.key)}
    <section class="group">
      <header>
        {#if g.key}
          <span class="under">{t('discover.parent')}:</span><span class="pname">{g.name}</span>
        {:else}
          <span class="pname">{t(g.rows.every((r) => ROUTERS.includes(r.type)) ? 'discover.group_router' : 'discover.group_none')}</span>
        {/if}
        <small class="count">{g.rows.length}</small>
      </header>
      {#each g.rows as r (r.ip)}
        {@const w = why(r)}
        {@const origin = nameOrigin(r)}
        {@const shown = details.has(r.ip)}
        <div class="row" class:ok={r.confirmed}>
          <div class="line">
            <input class="pick" type="checkbox" bind:checked={r.confirmed} aria-label="{t('discover.include')}: {r.name}" title={t('discover.include')} />
            <input class="input name" bind:value={r.name} aria-label={t('common.name')} />
            <select class="input type" bind:value={r.type} aria-label={t('wizard.site.type')}>
              {#each DEVICE_TYPES as ty (ty)}<option value={ty}>{t(`node_type.${ty}`)}</option>{/each}
            </select>
          </div>
          <!-- always shown: the address, the maker, and what the device offers, in words with the port numbers -->
          <small class="meta">
            <b>{r.ip}</b>{[
              [r.manufacturer, r.model].filter(Boolean).join(' '),
              r.ports?.length ? portsText(r.ports, t) : '',
              r.seen_only ? t('discover.seen_only') : r.answers_ping === false ? t('discover.no_ping') : '',
            ].filter(Boolean).map((x) => ` · ${x}`).join('')}
            <button type="button" class="more" aria-expanded={shown} onclick={() => toggleDetails(r.ip)}>{t(shown ? 'discover.details_hide' : 'discover.details')}</button>
          </small>
          {#if shown}
          <div class="detail">
            <label class="field parent"><span>{t('discover.parent')}</span>
              <select class="input" bind:value={r.parentKey}>
                {#if !r.parentKey}<option value="">—</option>{/if}
                {#each parentChoices(r, rows, nodes) as c (c.key)}
                  <option value={c.key}>{c.name}{c.found ? ` (${t('discover.group_found')})` : ''}</option>
                {/each}
              </select></label>
            <small class="why">
              {#if w}
                <span class="conf {w.confidence}">{t(`discover.confidence.${w.confidence}`)}</span> {w.text}
              {:else if r.parentKey}
                <span class="conf none">{t('discover.confidence.none')}</span> {t('discover.no_evidence', { parent: parentName(r.parentKey, rows, nodes) })}
              {/if}
              {#if r.seen_by?.length}<span class="src"> · {t('discover.seen_by', { sources: sourceNames(r) })}</span>{/if}
            </small>
            <small class="meta">{[
                r.hostname,
                r.mac ? `MAC ${r.mac}` : '',
                r.unifi?.firmware ? t('discover.firmware', { version: firmwareVersion(r.unifi.firmware) }) : '',
                r.unifi?.uptime != null ? t('discover.uptime', { duration: humanUptime(r.unifi.uptime, locale()) }) : '',
                r.private_mac ? t('discover.private_mac') : '',
              ].filter(Boolean).join(' · ')}</small>
            {#if origin.source || origin.others.length}
              <small class="names">
                {#if origin.source}<span>{t('discover.name_from', { source: nameSourceLabel(origin.source, t) })}</span>{/if}
                {#if origin.others.length}
                  <span>{t('discover.name_others')}</span>
                  {#each origin.others as n (n.name)}
                    <button type="button" class="alt" title={t('discover.name_use', { name: n.name })}
                      onclick={() => (r.name = n.name)}>{n.name} <i>{nameSourceLabel(n.source, t)}</i></button>
                  {/each}
                {/if}
              </small>
            {/if}
          </div>
          {/if}
        </div>
      {/each}
    </section>
  {/each}
</div>
{/if}
{#if onMap.length}
  <details class="onmap">
    <summary>{t('discover.known_title', { count: onMap.length })}</summary>
    <ul>
      {#each onMap as r (r.ip)}
        {@const own = networkName(r)}
        <li>
          <span class="mapname">{mapNode(r, nodes, results)?.name || r.name}</span>
          <small><b>{r.ip}</b>{[
              [r.manufacturer, r.model].filter(Boolean).join(' '),
              own ? t('discover.on_network', { name: own.name, source: nameSourceLabel(own.source, t) }) : '',
            ].filter(Boolean).map((x) => ` · ${x}`).join('')}</small>
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .tally { color: var(--green); font-weight: 600; font-size: 13.5px; }
  .moved {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin: 8px 0;
    padding: 8px 12px; font-size: 13px; border: 1px solid var(--line); border-left: 3px solid var(--amber); border-radius: 8px;
  }
  .moved b { color: var(--amber); }
  .result { font-weight: 600; margin: 10px 0 4px; }
  .onmap { margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; }
  .onmap summary { cursor: pointer; padding: 9px 12px; color: var(--muted); font-size: 13px; }
  .onmap ul { list-style: none; margin: 0; padding: 0; max-height: 420px; overflow: auto; }
  .onmap li { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; padding: 7px 12px; border-top: 1px solid var(--line); }
  .mapname { flex: 0 1 190px; font-size: 13px; overflow-wrap: anywhere; }
  .onmap small { flex: 1 1 240px; }
  .groups { display: flex; flex-direction: column; gap: 10px; }
  .group { border: 1px solid var(--line); border-radius: 10px; }
  header { display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-bottom: 1px solid var(--line);
    background: color-mix(in srgb, var(--line) 35%, transparent); border-radius: 10px 10px 0 0; }
  .pname { font-weight: 600; font-size: 13px; }
  .under { color: var(--muted); font-size: 12.5px; margin: 0; }
  .count { color: var(--muted); }
  .tag { font-size: 11px; border: 1px solid var(--line); border-radius: 10px; padding: 1px 7px; color: var(--muted); }
  .row { display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; border-bottom: 1px solid var(--line); }
  .row:last-child { border-bottom: 0; }
  .row.ok { box-shadow: inset 3px 0 0 var(--green); }
  .line { display: flex; gap: 10px; align-items: center; }
  .pick { width: 18px; height: 18px; flex: none; accent-color: var(--green); cursor: pointer; }
  .row .meta, .row .detail { margin-left: 28px; }
  .row:not(.ok) .name, .row:not(.ok) .type { opacity: .7; }
  .detail { display: flex; flex-direction: column; gap: 6px; padding: 6px 0 2px; }
  .detail .parent { margin: 0; max-width: 340px; }
  .name { flex: 1 1 160px; min-width: 0; }
  .type { flex: 0 0 190px; }
  small { color: var(--muted); font-size: 11.5px; overflow-wrap: anywhere; }
  small b { color: var(--text); font-weight: 500; }
  .names { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
  .alt { font: inherit; color: var(--text); background: none; border: 1px solid var(--line); border-radius: 8px;
    padding: 2px 8px; cursor: pointer; max-width: 100%; overflow-wrap: anywhere; text-align: left; }
  .alt:hover, .alt:focus-visible { border-color: var(--accent); }
  .alt i { font-style: normal; color: var(--muted); }
  .conf { display: inline-block; font-size: 10.5px; border-radius: 8px; padding: 0 6px; margin-right: 4px; border: 1px solid currentColor; }
  .conf.strong { color: var(--green); }
  .conf.medium { color: var(--accent); }
  .conf.weak { color: var(--amber); }
  .conf.guess, .conf.none { color: var(--muted); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 10px; }
  /* the main button stays in view above a long list */
  .actions.top { position: sticky; top: 0; z-index: 2; background: var(--panel2); padding: 8px 0; margin: 4px 0 8px; border-bottom: 1px solid var(--line); }
  .more { font: inherit; font-size: 11.5px; background: none; border: 0; padding: 0; margin-left: 8px; color: var(--accent); cursor: pointer; text-decoration: underline; }
  .spacer { flex: 1; }
</style>
