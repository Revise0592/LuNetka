<script>
  // A small "?" next to a term: a click or tap opens two sentences of plain words.
  // Nothing here depends on hovering (the user's rule: what matters is visible or
  // opened by a click). Closes with another click, a click elsewhere, Escape or scrolling.
  import { tick } from 'svelte';
  import { t } from '../lib/i18n.svelte.js';
  import { bubblePlace } from '../lib/help.js';

  /** term: the i18n key under `help.` ('switch' | 'ap' | 'snmp' | 'tailscale'); name: the term as shown */
  let { term, name = '' } = $props();
  let open = $state(false);
  let btn = $state(null);
  let bubble = $state(null);
  let place = $state({ left: 0, top: 0 });
  const id = `help-${Math.random().toString(36).slice(2, 9)}`;

  async function toggle(e) {
    e.preventDefault(); // inside a <label>: do not tick its checkbox or focus its field
    e.stopPropagation();
    open = !open;
    if (!open) return;
    await tick();
    if (btn && bubble) {
      place = bubblePlace(btn.getBoundingClientRect(), bubble.getBoundingClientRect(),
        { width: window.innerWidth, height: window.innerHeight });
    }
  }
  const close = () => (open = false);
  function outside(e) {
    if (open && !btn?.contains(e.target) && !bubble?.contains(e.target)) close();
  }
  function onkey(e) {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      close();
      btn?.focus();
    }
  }
</script>

<svelte:window onpointerdown={outside} onkeydowncapture={onkey} onresize={close} />
<svelte:document onscrollcapture={close} />

<span class="help">
  <button type="button" class="q" class:on={open} bind:this={btn} onclick={toggle} aria-expanded={open} aria-controls={id}
    aria-label={t('help.what', { term: name || t(`help.${term}_name`) })}>?</button>
  {#if open}
    <span class="bubble" {id} role="note" bind:this={bubble} style:left="{place.left}px" style:top="{place.top}px">{t(`help.${term}`)}</span>
  {/if}
</span>

<style>
  .help { display: inline-block; vertical-align: middle; margin-inline-start: 6px; }
  .q {
    width: 20px; height: 20px; padding: 0; border-radius: 50%; border: 1px solid var(--line);
    background: var(--panel2); color: var(--muted); font: 600 12px/1 inherit; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .q:hover, .q.on { color: var(--text); border-color: var(--accent); }
  .q:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  /* a bigger target for a finger, the same look */
  @media (pointer: coarse) { .q { width: 26px; height: 26px; font-size: 14px; } }
  .bubble {
    position: fixed; z-index: 60; width: max-content; max-width: min(320px, calc(100vw - 16px));
    padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel2);
    color: var(--text); font-size: 13px; font-weight: 400; line-height: 1.5; text-align: start;
    white-space: normal; text-transform: none; letter-spacing: 0; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  }
</style>
