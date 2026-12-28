<script>
  // The "Prometheus metrics" box in Settings → General. On/off and the optional
  // bearer token live in secrets.yaml (`form`, kept and saved by Settings with its one
  // Save button); the token is never sent back to the browser
  // (`stored.metrics.token_set` only), so a saved one is shown once (`shown`).
  import { t } from '../../lib/i18n.svelte.js';
  import { metricsUrl, newToken, scrapeTarget } from '../../lib/metrics.js';

  /** form: {enabled, token}; shown: the token just saved; onclear(body): remove the saved token */
  let { form = $bindable(), stored = null, shown = '', onclear } = $props();

  const st = $derived(stored?.metrics || { enabled: false, token_set: false });
  const url = metricsUrl(location.href);
  const target = scrapeTarget(url);

  const sample = $derived([
    'scrape_configs:',
    '  - job_name: lunetka',
    `    scheme: ${target.scheme}`,
    `    metrics_path: ${target.path}`,
    ...(st.token_set || form.token.trim()
      ? ['    authorization:', '      type: Bearer', '      credentials_file: /etc/prometheus/lunetka.token']
      : []),
    '    static_configs:',
    `      - targets: ['${target.target}']`,
  ].join('\n'));

</script>

<div class="box">
  <h3>{t('metrics.title')}</h3>
  <p class="hint">{t('metrics.hint')}</p>
  <label class="check"><input type="checkbox" bind:checked={form.enabled} />{t('metrics.enable')}</label>
  <p class="hint">{t('metrics.url')} <code>{url}</code></p>
  <div class="field"><span>{t('metrics.token')}</span>
    <div class="row">
      <input class="input mono" bind:value={form.token} aria-label={t('metrics.token')} autocomplete="off" spellcheck="false"
        placeholder={st.token_set ? t('integrations.keep') : t('metrics.token_none')} />
      <button class="btn secondary small" type="button" onclick={() => (form.token = newToken())}>{t('metrics.generate')}</button>
    </div>
    <small>{t('metrics.token_hint')}</small></div>
  {#if shown && st.token_set}
    <p class="hint">{t('metrics.copy_now')} <code class="mono">{shown}</code></p>
  {/if}
  <details>
    <summary class="hint">{t('metrics.sample')}</summary>
    <pre>{sample}</pre>
  </details>
  {#if st.token_set}
    <div class="actions">
      <button class="btn link" type="button" onclick={() => onclear?.({ metrics: { token: '' } })}>{t('metrics.clear_token')}</button>
    </div>
  {/if}
</div>

<style>
  h3 { margin: 0 0 4px; }
  .row { display: flex; gap: 8px; align-items: center; }
  .row .input { flex: 1; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  code { word-break: break-all; }
  pre { background: rgba(0, 0, 0, 0.25); border: 1px solid var(--line); border-radius: 8px; padding: 10px; font-size: 12px; overflow-x: auto; }
  summary { cursor: pointer; margin: 6px 0; }
  .actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .spacer { flex: 1; }
</style>
