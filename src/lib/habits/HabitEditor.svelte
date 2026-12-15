<script lang="ts">
  import { getSettings } from '$lib/settings';
  import LineInput from '$lib/controls/LineInput.svelte';
  import LineSelect from '$lib/controls/LineSelect.svelte';
  import RadioOption from '$lib/controls/RadioOption.svelte';
  import LineTextarea from '$lib/controls/LineTextarea.svelte';
  import X from '@lucide/svelte/icons/x';
  import { onMount } from 'svelte';
  import {
    defaultHabitColor,
    frequencies,
    habitColors,
    type Habit,
    type HabitColor,
    type HabitDetails
  } from './model';

  const { t } = getSettings();

  let {
    habit,
    onSave,
    onClose
  }: {
    habit: Habit | null;
    onSave: (details: HabitDetails) => Promise<boolean>;
    onClose: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let name = $state('');
  let nameInput: HTMLInputElement | undefined = $state();
  let nameInvalid = $state(false);
  const nameErrorId = $props.id();
  let description = $state('');
  let color = $state<HabitColor>(defaultHabitColor);
  let frequency = $state<HabitDetails['frequency']>('daily');
  let times = $state<number | undefined>(1);
  let days = $state<number | undefined>(7);
  let busy = $state(false);
  let error = $state('');

  onMount(() => {
    if (habit) {
      name = habit.name;
      description = habit.description;
      color = habit.color;
      frequency = habit.frequency;
      if (frequency === 'custom') {
        times = habit.times;
        days = habit.days;
      }
    }
    dialog.showModal();
    nameInput?.focus();
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;

    const title = name.trim();

    if (!title) {
      error = '';
      nameInvalid = true;
      nameInput?.focus();

      return;
    }
    nameInvalid = false;
    if (
      frequency === 'custom' &&
      (!times ||
        !days ||
        times < 1 ||
        times > days ||
        days > 2147483647 ||
        !Number.isInteger(times) ||
        !Number.isInteger(days))
    ) {
      error = 'Enter a frequency between one time and once per day.';

      return;
    }

    error = '';
    busy = true;
    const saved = await onSave({
      name: title,
      description: description.trim(),
      color,
      frequency,
      times: frequency === 'custom' ? (times ?? 1) : 1,
      days: frequency === 'custom' ? (days ?? 1) : 1
    });

    busy = false;
    if (saved) dialog.close();
    else error = 'Could not save this habit. Try again.';
  }
</script>

<dialog
  class="habit-editor-dialog"
  bind:this={dialog}
  aria-labelledby="habit-form-title"
  onclose={onClose}
  oncancel={(event) => {
    if (busy) event.preventDefault();
  }}
>
  <div class="dialog-header">
    <h2 id="habit-form-title">{t(habit ? 'Edit habit' : 'New habit')}</h2>
    <button
      class="icon-button"
      type="button"
      aria-label={t('Close')}
      onclick={() => dialog.close()}
      disabled={busy}
    >
      <X size={17} />
    </button>
  </div>

  <form class="dialog-body space-y-5" onsubmit={submit} novalidate>
    <label class="form-field">
      <span>{t('Name')}</span>
      <div>
        <LineInput
          bind:element={nameInput}
          bind:value={name}
          maxlength={100}
          required
          aria-invalid={nameInvalid}
          aria-describedby={nameInvalid ? nameErrorId : undefined}
          oninput={() => (nameInvalid = false)}
        />
        <div
          class="collapsible"
          class:open={nameInvalid}
          aria-hidden={!nameInvalid}
        >
          <div class="min-h-0">
            <span
              id={nameErrorId}
              class="block pt-1 text-sm text-missed"
              role="alert"
            >
              {t('Enter a habit name.')}
            </span>
          </div>
        </div>
      </div>
    </label>

    <label class="form-field">
      <span>
        {t('Description')} <span class="text-muted">{t('(optional)')}</span>
      </span>
      <LineTextarea bind:value={description} maxlength={600} rows={3} />
    </label>

    <fieldset>
      <legend>{t('Color')}</legend>
      <div class="mt-1 flex flex-wrap gap-1">
        {#each Object.keys(habitColors) as option (option)}
          {@const choice = option as HabitColor}
          <RadioOption
            class="grid size-8 cursor-pointer place-items-center"
            title={t(choice)}
            name="habit-color"
            checked={color === choice}
            onchange={() => (color = choice)}
          >
            <span class="sr-only">{t(choice)}</span>
            <span
              class="size-5 rounded-full peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-panel peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 [transition:scale_var(--motion-feedback)] hover:scale-110"
              style:background={habitColors[choice]}
            ></span>
          </RadioOption>
        {/each}
      </div>
    </fieldset>

    <div class="form-field">
      <span>{t('Frequency')}</span>
      <LineSelect
        label={t('Frequency')}
        value={frequency}
        options={Object.entries(frequencies).map(([value, label]) => ({
          value: value as HabitDetails['frequency'],
          label: t(label)
        }))}
        onchange={(value) => (frequency = value)}
      />
    </div>

    {#if frequency === 'custom'}
      <div class="grid grid-cols-2 gap-3">
        <label class="form-field">
          <span>{t('Times')}</span>
          <LineInput
            type="number"
            bind:value={times}
            min={1}
            max={days ?? 2147483647}
            required
          />
        </label>
        <label class="form-field">
          <span>{t('Every (days)')}</span>
          <LineInput
            type="number"
            bind:value={days}
            min={1}
            max={2147483647}
            required
          />
        </label>
      </div>
    {/if}

    {#if error}
      <p class="control-reveal text-sm text-missed" role="alert">{t(error)}</p>
    {/if}

    <div class="flex justify-end gap-2 pt-1">
      <button
        type="button"
        class="text-button"
        onclick={() => dialog.close()}
        disabled={busy}
      >
        {t('Cancel')}
      </button>
      <button type="submit" class="primary-button" disabled={busy}>
        {t(busy ? 'Saving…' : habit ? 'Save changes' : 'Create habit')}
      </button>
    </div>
  </form>
</dialog>
