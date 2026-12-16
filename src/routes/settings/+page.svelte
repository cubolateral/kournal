<script lang="ts">
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Download from '@lucide/svelte/icons/download';
  import Upload from '@lucide/svelte/icons/upload';
  import { confirm, open, save } from '@tauri-apps/plugin-dialog';
  import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
  import { decodeJournal } from '$lib/habits/backup';
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import { asset } from '$app/paths';
  import { MediaQuery } from 'svelte/reactivity';
  import { version } from '../../../package.json';
  import DotCheckbox from '$lib/controls/DotCheckbox.svelte';
  import LineInput from '$lib/controls/LineInput.svelte';
  import LineSelect from '$lib/controls/LineSelect.svelte';
  import { getJournal } from '$lib/habits/journal';
  import { getSettings } from '$lib/settings';

  const settings = getSettings();
  const journal = getJournal();
  const { t } = settings;
  const systemDark = new MediaQuery('prefers-color-scheme: dark');
  const logo = $derived(
    settings.device.appearance === 'system'
      ? systemDark.current
        ? asset('/dark-icon.svg')
        : asset('/light-icon.svg')
      : asset('/' + settings.device.appearance + '-icon.svg')
  );
  const repository = 'https://github.com/cubolateral/kournal';
  const about = [
    { path: '', label: 'Source code' },
    { path: '/issues/new', label: 'Report an issue' }
  ];
  let feedback = $state('');
  let dataMessage = $state('');
  let dataError = $state(false);
  let transferring = $state(false);
  let fileInput: HTMLInputElement;
  const jsonFilters = [{ name: 'JSON', extensions: ['json'] }];
  const calendarToday = $derived.by(() => {
    // The birth date uses the calendar day, even before the journal rolls over.
    const now = new Date();

    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-');
  });

  function formatDigits(
    input: HTMLInputElement,
    separator: string,
    groups: number[]
  ) {
    input.setCustomValidity('');
    const digits = input.value.replace(/[^0-9]/g, '');
    let start = 0;
    const parts = groups.map((length) => {
      const part = digits.slice(start, start + length);

      start += length;

      return part;
    });

    const value = parts.filter(Boolean).join(separator);

    if (input.value !== value) input.value = value;
  }

  function saveBirthDate(input: HTMLInputElement) {
    const value = input.value;
    const date = new Date(value + 'T00:00:00Z');
    const valid =
      !value ||
      (value >= '0001-01-01' &&
        value <= calendarToday &&
        Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value);

    input.setCustomValidity(valid ? '' : t('Enter a valid date of birth.'));

    if (input.reportValidity()) settings.changeJournal({ birthDate: value });
  }

  async function exportJournal() {
    const filename = 'kournal-' + journal.today + '.json';

    dataMessage = '';
    dataError = false;
    transferring = true;
    try {
      if (isTauri()) {
        const path = await save({
          defaultPath: filename,
          filters: jsonFilters
        });

        if (!path) return;

        await writeTextFile(path, await settings.exportJournal());
        dataMessage = t('Journal exported.');
        return;
      }

      const contents = await settings.exportJournal();
      const file = new Blob([contents], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');

      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      dataError = true;
      dataMessage = t('Could not export your journal.');
    } finally {
      transferring = false;
    }
  }

  async function importJournal(file?: File) {
    if (!isTauri() && !file) {
      fileInput.click();
      return;
    }

    dataMessage = '';
    dataError = false;
    transferring = true;
    try {
      let contents: string;

      if (file) {
        contents = await file.text();
      } else {
        const path = await open({ filters: jsonFilters });

        if (!path) return;

        contents = await readTextFile(path);
      }

      let backup: ReturnType<typeof decodeJournal>;

      try {
        backup = decodeJournal(contents);
      } catch {
        dataError = true;
        dataMessage = t('Choose a valid Kournal JSON file.');
        return;
      }

      const message = t('Import this file and replace the current journal?');
      const accepted = isTauri()
        ? await confirm(message, { title: t('Import journal') })
        : window.confirm(message);

      if (!accepted) return;
      if (!(await settings.importJournal(backup))) throw new Error();

      dataMessage = t('Journal imported.');
    } catch {
      dataError = true;
      dataMessage = t('Could not import your journal.');
    } finally {
      transferring = false;
    }
  }

  async function openAbout(event: MouseEvent, path: string) {
    if (!isTauri()) return;

    event.preventDefault();
    feedback = '';
    try {
      await invoke('open_about', { path });
    } catch {
      feedback = 'Could not open your browser.';
    }
  }
</script>

<svelte:head>
  <title>{t('Settings')} · Kournal</title>
</svelte:head>

<div class="settings">
  <h1 class="page-title">{t('Settings')}</h1>

  <div class="sections">
    <div class="group">
      <section aria-labelledby="general">
        <h2 id="general">{t('General')}</h2>
        <div class="field">
          <span>{t('Language')}</span>
          <LineSelect
            label={t('Language')}
            value={settings.device.language}
            options={[
              { value: 'system', label: t('System') },
              { value: 'en', label: 'English' },
              { value: 'pt-BR', label: 'Português' }
            ]}
            onchange={(language) => settings.changeDevice({ language })}
          />
        </div>
        <div class="field">
          <span>{t('Appearance')}</span>
          <LineSelect
            label={t('Appearance')}
            value={settings.device.appearance}
            options={[
              { value: 'system', label: t('System') },
              { value: 'light', label: t('Light') },
              { value: 'dark', label: t('Dark') }
            ]}
            onchange={(appearance) => settings.changeDevice({ appearance })}
          />
        </div>
        <div class="field">
          <span>{t('Date format')}</span>
          <LineSelect
            label={t('Date format')}
            value={settings.journal.dateFormat}
            disabled={!settings.canEditJournal}
            options={[
              { value: 'system', label: t('Language default') },
              { value: 'dmy', label: 'DD/MM/YYYY' },
              { value: 'mdy', label: 'MM/DD/YYYY' },
              { value: 'ymd', label: 'YYYY-MM-DD' }
            ]}
            onchange={(dateFormat) => settings.changeJournal({ dateFormat })}
          />
        </div>
        <div class="field">
          <span>{t('First day of week')}</span>
          <LineSelect
            label={t('First day of week')}
            value={settings.journal.firstDay}
            disabled={!settings.canEditJournal}
            options={[
              { value: 0, label: t('Sunday') },
              { value: 1, label: t('Monday') },
              { value: 6, label: t('Saturday') }
            ]}
            onchange={(firstDay) => settings.changeJournal({ firstDay })}
          />
        </div>
        <label class="checkbox-row">
          <span>{t('Reduce motion')}</span>
          <DotCheckbox
            checked={settings.device.reduceMotion}
            onchange={(event) =>
              settings.changeDevice({
                reduceMotion: event.currentTarget.checked
              })}
          />
        </label>
      </section>

      <section aria-labelledby="journal">
        <h2 id="journal">{t('Journal')}</h2>
        <label class="field">
          <span>{t('Start of day')}</span>
          <LineInput
            inputmode="numeric"
            placeholder="HH:MM"
            pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
            required
            disabled={!settings.canEditJournal}
            value={settings.journal.startOfDay}
            oninput={(event) => formatDigits(event.currentTarget, ':', [2, 2])}
            onchange={(event) => {
              const input = event.currentTarget;

              if (input.reportValidity())
                settings.changeJournal({ startOfDay: input.value });
            }}
          />
        </label>
        <label class="checkbox-row">
          <span>{t('Remember filters')}</span>
          <DotCheckbox
            checked={settings.device.rememberFilters}
            onchange={(event) =>
              settings.changeDevice({
                rememberFilters: event.currentTarget.checked
              })}
          />
        </label>
      </section>

      <section aria-labelledby="life">
        <h2 id="life">{t('Life')}</h2>
        <label class="field">
          <span>{t('Date of birth')}</span>
          <LineInput
            inputmode="numeric"
            placeholder={t('YYYY-MM-DD')}
            pattern={'[0-9]{4}-[0-9]{2}-[0-9]{2}'}
            disabled={!settings.canEditJournal}
            value={settings.journal.birthDate}
            oninput={(event) =>
              formatDigits(event.currentTarget, '-', [4, 2, 2])}
            onchange={(event) => saveBirthDate(event.currentTarget)}
          />
        </label>
        {#if settings.journal.birthDate}
          <button
            class="row secondary"
            onclick={() => settings.changeJournal({ birthDate: '' })}
            disabled={!settings.canEditJournal}
          >
            {t('Clear date of birth')}
          </button>
        {/if}
        <label class="field">
          <span>{t('Life span (years)')}</span>
          <LineInput
            class="number-control"
            type="number"
            inputmode="numeric"
            min="1"
            max="150"
            required
            disabled={!settings.canEditJournal}
            value={settings.journal.lifeSpan}
            onchange={(event) => {
              const input = event.currentTarget;

              if (input.reportValidity())
                settings.changeJournal({ lifeSpan: input.valueAsNumber });
            }}
          />
        </label>
      </section>
    </div>
    <div class="group">
      <section aria-labelledby="data">
        <h2 id="data">{t('Data')}</h2>
        <button
          class="row"
          onclick={exportJournal}
          disabled={!settings.canExport || transferring}
        >
          <Download size={16} aria-hidden="true" />
          {t('Export journal')}
        </button>
        <button
          class="row"
          onclick={() => importJournal()}
          disabled={transferring}
        >
          <Upload size={16} aria-hidden="true" />
          {t('Import journal')}
        </button>
        <input
          type="file"
          accept=".json"
          hidden
          bind:this={fileInput}
          onchange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];

            input.value = '';
            if (file) void importJournal(file);
          }}
        />
        {#if dataMessage}
          <p
            class="email"
            class:text-missed={dataError}
            class:text-muted={!dataError}
            role={dataError ? 'alert' : 'status'}
          >
            {dataMessage}
          </p>
        {/if}
      </section>

      <section aria-labelledby="about">
        <h2 id="about">{t('About')}</h2>
        <div class="flex items-center gap-2">
          <img
            class="-ml-2 shrink-0"
            src={logo}
            alt=""
            width="56"
            height="56"
          />
          <div>
            <p class="font-bold">Kournal</p>
            <p class="mt-1 text-xs text-muted">{t('Version')} {version}</p>
          </div>
        </div>
        {#each about as { path, label } (path)}
          <a
            class="row"
            href={repository + path}
            target="_blank"
            rel="noopener noreferrer"
            onclick={(event) => openAbout(event, path)}
          >
            <ArrowUpRight size={16} aria-hidden="true" />
            {t(label)}
          </a>
        {/each}
        {#if feedback}<p role="alert" class="text-missed">{t(feedback)}</p>{/if}
      </section>
    </div>
  </div>
</div>

<style>
  .settings {
    font-size: 0.875rem;
  }

  .sections {
    display: grid;
    gap: 1.75rem clamp(2rem, 6vw, 6rem);
    margin-block-start: var(--page-block-gutter);
  }

  .group {
    display: grid;
    align-content: start;
    min-inline-size: 0;
    gap: 1.75rem;
  }

  h2 {
    color: var(--muted);
    font-size: 0.75rem;
    margin-block-end: 0.375rem;
  }

  .field,
  .checkbox-row,
  .row {
    display: grid;
    align-items: center;
    gap: 0.75rem;
    min-block-size: 2.75rem;
    inline-size: 100%;
    text-align: start;
  }

  .field {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    padding-block: 0.125rem;
  }

  .row {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .checkbox-row {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .row :global(svg),
  .secondary,
  .email {
    color: var(--muted);
  }

  .row :global(svg) {
    transition: color var(--motion-feedback);
  }

  .row:is(:hover, :focus-visible) :global(svg) {
    color: var(--ink);
  }

  .email {
    overflow-wrap: anywhere;
  }

  .field :global(.control) {
    min-inline-size: 0;
  }

  .field :global(input.control:disabled) {
    opacity: 0.42;
  }

  .field :global(.number-control) {
    inline-size: 8ch;
    max-inline-size: 100%;
  }

  @media (max-width: 25rem) {
    .field,
    .checkbox-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
      padding-block: 0.375rem;
    }
  }

  @media (min-width: 56rem) {
    .sections {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
