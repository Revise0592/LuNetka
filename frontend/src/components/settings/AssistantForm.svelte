<script>
  // The "AI assistant" box in Settings → Integrations. Everything here (on/off,
  // model, API key) lives in secrets.yaml (`form`, kept and saved by Settings with its
  // one Save button); the key is never sent back to the browser
  // (`stored.assistant.api_key_set` only).
  import { api } from '../../lib/api.js';
  import { t } from '../../lib/i18n.svelte.js';
  import { MODEL_NAMES } from '../../lib/assistant.js';
  import TestButton from '../TestButton.svelte';

  /** form: {enabled, model, key}; onclear(body): remove the saved key */
  let { form = $bindable(), stored = null, onclear } = $props();

  const st = $derived(stored?.assistant || { enabled: false, api_key_set: false, model: 'claude-haiku-5-5', models: [] });
  const test = () => api.testIntegration({ integration: 'assistant', token: form.key.trim() || undefined, model: form.model });
</script>

<div class="box">
  <h3>✦ {t('assistant.settings_title')}</h3>
  <p class="hint">{t('assistant.settings_hint')}</p>
  <label class="check"><input type="checkbox" bind:checked={form.enabled} />{t('assistant.enable')}</label>
  <div class="grid2">
    <label class="field"><span>{t('assistant.model')}</span>
      <select class="input" bind:value={form.model}>
        {#each st.models.length ? st.models : Object.keys(MODEL_NAMES) as m (m)}
          <option value={m}>{MODEL_NAMES[m] || m} · {t(`assistant.model_${m.split('-')[1]}`)}</option>
        {/each}
      </select>
      <small>{t('assistant.model_hint')}</small></label>
    <label class="field"><span>{t('assistant.key')}</span>
      <input class="input" type="password" bind:value={form.key} autocomplete="off" spellcheck="false"
        placeholder={st.api_key_set ? t('integrations.keep') : 'sk-ant-…'} />
      <small>{t('assistant.key_hint')}</small></label>
  </div>
  <p class="hint privacy">{t('assistant.privacy_long')}</p>
  <div class="actions">
    <TestButton run={test} disabled={!form.key.trim() && !st.api_key_set} />
    {#if st.api_key_set}
      <button class="btn link" type="button" onclick={() => onclear?.({ assistant: { api_key: '', enabled: false } })}>{t('assistant.clear_key')}</button>
    {/if}
  </div>
</div>

<style>
  h3 { margin: 0 0 4px; }
  .privacy { font-size: 11.5px; }
  .actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .spacer { flex: 1; }
</style>
