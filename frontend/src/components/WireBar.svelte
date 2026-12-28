<script>
  // The bar of the map's wiring mode: the button that opens it, what to do now, and what was
  // just plugged with Undo. A cable is saved when it is plugged in, there is no Save here.
  import { t } from '../lib/i18n.svelte.js';

  // held: {mode, name, n} the cable in hand (see TopologyMap), or null
  // held.out: over empty space, letting go takes the cable out · onunplug: null = nothing to take out
  // onwire(change): see `wire` in App.svelte
  let { on = false, held = null, onwire, onopen, onclose, oncancel, onunplug = null } = $props();

  let done = $state.raw(null); // what `onwire` returned for the last change
  let error = $state.raw(null); // {key, params}
  let note = $state.raw(null); // {key, params}: said while a cable is in hand (it stays there)
  let busy = $state(false);

  export function clear() {
    error = null;
    note = null;
    if (!busy) done = null;
  }
  export function say(key, params) {
    done = null;
    error = { key, params };
  }
  /** Why the cable in hand cannot go where it was just put; shown until it is taken again or let go. */
  export function warn(key, params) {
    note = { key, params };
  }
  export async function run(change) {
    const before = change.join ? done?.before : null;
    busy = true;
    error = null;
    note = null;
    try {
      const res = await onwire(change);
      // Undo after "Move to …" takes back both
      const kept = before && new Map([...res.before, ...before].map((x) => [x.id, x]));
      done = kept ? { ...res, before: [...kept.values()] } : res;
    } catch (e) {
      done = null;
      error = { key: e?.key || 'wire.failed' };
    }
    busy = false;
    // the mode was closed while this was being saved: no Undo left over for the next opening
    if (!on) done = null;
  }
  function close() {
    clear();
    onclose?.();
  }

  const text = $derived(
    held && note && !held.out ? t(note.key, note.params)
      : held ? t(held.out ? 'wire.drop_out' : { new: 'wire.held_port', own: 'wire.held_own' }[held.mode] || 'wire.held', { name: held.name, n: held.n })
      : error ? t(error.key, error.params)
        : busy ? t('wire.saving')
          : done?.undone ? t('wire.undone')
            : done?.unplugged ? t('wire.unplugged', { name: done.name })
            : done?.joined ? t('wire.joined', { name: done.name, site: done.site })
              : done?.own ? t('map.port', { n: done.port, name: done.name })
                : done ? t(done.port ? 'wire.moved_port' : 'wire.moved', { name: done.name, to: done.to, n: done.port })
                : t('wire.hint'));
</script>

<div class="wirebar" class:on role="group" aria-label={t('wire.start')}>
  {#if !on}
    <button type="button" class="open" onclick={onopen} title={t('wire.start_hint')}>
      <svg viewBox="0 0 18 16" aria-hidden="true"><path d="M2 3v2.5C2 14 16 14 16 5.5V3" /><path class="end" d="M2 1.5v3M16 1.5v3" /></svg>
      <span>{t('wire.start')}</span></button>
  {:else}
    <span class="text" class:err={held ? note && !held.out : error} role="status">{text}</span>
    {#if held}
      {#if onunplug}<button type="button" onclick={onunplug}>{t('wire.unplug')}</button>{/if}
      <button type="button" onclick={oncancel}>{t('common.cancel')}</button>
    {:else}
      {#if done && !done.undone}
        <button type="button" disabled={busy} onclick={() => run({ back: done.before })}>{t('wire.undo')}</button>
        {#if done.site && !done.joined}
          <button type="button" disabled={busy} onclick={() => run({ id: done.id, join: true })}>{t('wire.join', { site: done.site })}</button>
        {/if}
      {/if}
      <button type="button" class="main" onclick={close}>{t('common.done')}</button>
    {/if}
  {/if}
</div>

<style>
  .wirebar {
    position: absolute; left: 14px; bottom: 14px; z-index: 6; display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
    max-width: calc(100% - 210px); padding: 3px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35); cursor: default;
  }
  .wirebar.on { padding: 6px 8px 6px 12px; border-color: var(--accent); }
  button {
    height: 28px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: none; color: var(--text);
    font: inherit; font-size: 12.5px; cursor: pointer;
  }
  .open { display: inline-flex; align-items: center; gap: 7px; border-color: transparent; }
  button:hover:not(:disabled), button:focus-visible { background: var(--panel2); outline: none; }
  button:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  button:disabled { opacity: 0.45; cursor: default; }
  .main { border-color: var(--accent); }
  .text { font-size: 12.5px; line-height: 1.4; margin-right: 4px; }
  .err { color: var(--red); }
  svg { width: 17px; height: 15px; fill: none; stroke: var(--cable); stroke-width: 1.8; stroke-linecap: round; }
  .end { stroke: currentColor; stroke-width: 2.6; }
  /* a phone: the open bar takes the width above the zoom buttons */
  @media (max-width: 760px) {
    .wirebar { left: 10px; bottom: 10px; }
    .wirebar.on { right: 10px; bottom: 62px; max-width: none; }
    button { height: 36px; }
    .text { flex: 1 1 190px; }
  }
</style>
