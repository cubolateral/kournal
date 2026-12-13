<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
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
    dialog.querySelector<HTMLInputElement>('input')?.focus();
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;

    const title = name.trim();

    if (!title) {
      error = 'Enter a habit name.';

      return;
    }
    if (frequency === 'custom' && (!times || !days || times > days)) {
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
  bind:this={dialog}
  aria-labelledby="habit-form-title"
  onclose={onClose}
  oncancel={(event) => {
    if (busy) event.preventDefault();
  }}
>
  <div class="dialog-header">
    <h2 id="habit-form-title">{habit ? 'Edit habit' : 'New habit'}</h2>
    <button
      class="icon-button"
      type="button"
      aria-label="Close"
      onclick={() => dialog.close()}
      disabled={busy}
    >
      <X size={17} />
    </button>
  </div>

  <form class="dialog-body space-y-5" onsubmit={submit}>
    <label class="form-field">
      <span>Name</span>
      <input class="control" bind:value={name} maxlength={100} required />
    </label>

    <label class="form-field">
      <span>Description <span class="text-muted">(optional)</span></span>
      <textarea
        class="control min-h-20 resize-y"
        bind:value={description}
        maxlength={600}
        rows={3}></textarea>
    </label>

    <fieldset>
      <legend>Color</legend>
      <div class="mt-1 flex flex-wrap gap-1">
        {#each Object.keys(habitColors) as option (option)}
          {@const choice = option as HabitColor}
          <label
            class="grid size-8 cursor-pointer place-items-center"
            title={choice}
          >
            <input
              class="peer sr-only"
              type="radio"
              name="habit-color"
              value={choice}
              bind:group={color}
            />
            <span class="sr-only">{choice}</span>
            <span
              class="size-5 rounded-full peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-panel peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4"
              style:background={habitColors[choice]}
            ></span>
          </label>
        {/each}
      </div>
    </fieldset>

    <label class="form-field">
      <span>Frequency</span>
      <span class="relative">
        <select
          class="control w-full appearance-none pr-10"
          bind:value={frequency}
        >
          {#each Object.entries(frequencies) as [value, label] (value)}
            <option {value}>{label}</option>
          {/each}
        </select>
        <ChevronDown
          size={15}
          class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
        />
      </span>
    </label>

    {#if frequency === 'custom'}
      <div class="grid grid-cols-2 gap-3">
        <label class="form-field">
          <span>Times</span>
          <input
            class="control w-full"
            type="number"
            bind:value={times}
            min={1}
            max={days ?? 2147483647}
            required
          />
        </label>
        <label class="form-field">
          <span>Every (days)</span>
          <input
            class="control w-full"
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
      <p class="text-sm text-missed" role="alert">{error}</p>
    {/if}

    <div class="flex justify-end gap-2 pt-1">
      <button
        type="button"
        class="text-button"
        onclick={() => dialog.close()}
        disabled={busy}
      >
        Cancel
      </button>
      <button type="submit" class="primary-button" disabled={busy}>
        {busy ? 'Saving…' : habit ? 'Save changes' : 'Create habit'}
      </button>
    </div>
  </form>
</dialog>
