<script lang="ts">
  import { browser } from '$app/environment';
  import X from '@lucide/svelte/icons/x';
  import { getSettings } from '$lib/settings';
  import LineInput from '$lib/controls/LineInput.svelte';
  import LineSelect from '$lib/controls/LineSelect.svelte';
  import RadioOption from '$lib/controls/RadioOption.svelte';
  import LineTextarea from '$lib/controls/LineTextarea.svelte';
  import { onMount, tick } from 'svelte';
  import {
    defaultHabitColor,
    frequencies,
    habitColors,
    type Habit,
    type HabitColor,
    type HabitDetails
  } from './model';

  const { t } = getSettings();
  const android = browser && /Android/i.test(navigator.userAgent);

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
  let keyboardInset = $state(0);
  let dragStart:
    { id: number; x: number; y: number; target: Element } | undefined;
  let dragging = $state(false);
  let dragOffset = $state(0);
  let springBack = $state(false);
  let closing = $state(false);
  let pressedOutside = false;
  let pressedOutsideOptions = false;
  let suppressClick = false;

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
    if (android) dialog.querySelector('h2')?.focus();
    else nameInput?.focus();

    const viewport = android ? window.visualViewport : null;
    if (!viewport) return;

    const updateKeyboardInset = () => {
      keyboardInset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop
      );
    };

    updateKeyboardInset();
    viewport.addEventListener('resize', updateKeyboardInset);
    viewport.addEventListener('scroll', updateKeyboardInset);

    return () => {
      viewport.removeEventListener('resize', updateKeyboardInset);
      viewport.removeEventListener('scroll', updateKeyboardInset);
    };
  });

  async function close() {
    if (busy || closing) return;

    dialog.querySelector<HTMLElement>(':popover-open')?.hidePopover();
    closing = true;
    await tick();

    const transition = dialog
      .getAnimations()
      .find(
        (animation) =>
          animation instanceof CSSTransition &&
          animation.transitionProperty === (android ? 'translate' : 'opacity')
      );
    await transition?.finished.catch(() => {});

    dialog.close();
  }

  function isOutside(event: MouseEvent) {
    if (event.target !== dialog) return false;

    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return (
      event.clientX < left ||
      event.clientX >= right ||
      event.clientY < top ||
      event.clientY >= bottom
    );
  }

  function rememberPointerDown(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;

    const options = dialog.querySelector(':popover-open');

    suppressClick = false;
    dragStart = undefined;
    pressedOutside = isOutside(event);
    pressedOutsideOptions =
      !!options && !event.composedPath().includes(options);
    if (pressedOutsideOptions) event.preventDefault();

    if (android && !busy && !closing && !pressedOutside && !options) {
      dragStart = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        target: event.target as Element
      };
    }
  }

  function dismissOnClick(event: MouseEvent) {
    if (event.detail === 0) return;

    if (suppressClick || pressedOutsideOptions) {
      // The browser may have already hidden the popover on pointerup.
      event.preventDefault();
      event.stopPropagation();
      dialog.querySelector<HTMLElement>(':popover-open')?.hidePopover();
    } else if (pressedOutside && isOutside(event)) {
      void close();
    }
  }

  function cancel(event: Event) {
    event.preventDefault();

    const options = dialog.querySelector<HTMLElement>(':popover-open');
    if (options) options.hidePopover();
    else void close();
  }

  function canScroll(element: Element | null, distance: number) {
    if (!element) return false;

    return distance > 0
      ? element.scrollTop > 1
      : element.scrollTop + element.clientHeight < element.scrollHeight - 1;
  }

  function updateDrag(x: number, y: number, touch: boolean) {
    const start = dragStart;
    if (!start) return;

    const distance = y - start.y;
    if (!dragging) {
      const horizontal = Math.abs(x - start.x);
      if (Math.max(horizontal, Math.abs(distance)) < 6) return;

      // Give the form and textarea priority while they can scroll in this direction.
      if (
        horizontal > Math.abs(distance) ||
        (touch &&
          (canScroll(start.target.closest('textarea'), distance) ||
            canScroll(start.target.closest('form'), distance)))
      ) {
        dragStart = undefined;
        return;
      }

      dialog.setPointerCapture(start.id);
      dragging = true;
      suppressClick = true;
      springBack = false;
    }

    dragOffset = distance < 0 ? (36 * distance) / (72 - distance) : distance;
  }

  function moveDrag(event: PointerEvent) {
    if (event.pointerType !== 'touch' && dragStart?.id === event.pointerId) {
      updateDrag(event.clientX, event.clientY, false);
    }
  }

  function trackTouch(node: HTMLDialogElement) {
    if (!android) return;

    function moveTouch(event: TouchEvent) {
      const finger = event.touches[0];
      if (event.touches.length !== 1 || !event.cancelable) return;

      updateDrag(finger.clientX, finger.clientY, true);
      if (dragging) event.preventDefault();
    }

    node.addEventListener('touchmove', moveTouch, { passive: false });
    return () => node.removeEventListener('touchmove', moveTouch);
  }

  function endDrag(event: PointerEvent) {
    if (dragStart?.id !== event.pointerId) return;
    if (event.type === 'lostpointercapture' && event.target !== dialog) return;

    const dismiss =
      dragging &&
      event.type === 'pointerup' &&
      event.clientY - dragStart.y >= 64;
    dragStart = undefined;
    dragging = false;

    if (dismiss && !busy) void close();
    else {
      springBack = dragOffset < 0;
      dragOffset = 0;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy || closing) return;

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
    if (saved) void close();
    else error = 'Could not save this habit. Try again.';
  }
</script>

<dialog
  class="habit-editor-dialog"
  class:bottom-sheet={android}
  class:dragging
  class:spring-back={springBack}
  class:closing
  style:--keyboard-inset={`${keyboardInset}px`}
  style:--sheet-lift={`${Math.max(0, -dragOffset)}px`}
  style:--sheet-slide={`${Math.max(0, dragOffset)}px`}
  bind:this={dialog}
  {@attach trackTouch}
  aria-labelledby="habit-form-title"
  onclose={onClose}
  oncancel={cancel}
  onpointerdowncapture={rememberPointerDown}
  onpointermove={moveDrag}
  onpointerup={endDrag}
  onpointercancel={endDrag}
  onlostpointercapture={endDrag}
  onclickcapture={dismissOnClick}
>
  <div class="dialog-header">
    <h2 id="habit-form-title" tabindex="-1">
      {t(habit ? 'Edit habit' : 'New habit')}
    </h2>
    {#if !android}
      <button
        type="button"
        class="icon-button"
        aria-label={t('Close')}
        onclick={() => void close()}
      >
        <X size={17} />
      </button>
    {/if}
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

    <div class="pt-2">
      <button
        type="submit"
        class="primary-button min-h-12 w-full"
        disabled={busy}
      >
        {t(busy ? 'Saving…' : habit ? 'Save changes' : 'Create habit')}
      </button>
    </div>
  </form>
</dialog>

<style>
  .habit-editor-dialog {
    opacity: 1;
    transition: opacity var(--motion-settle);
  }

  .habit-editor-dialog.closing {
    pointer-events: none;
  }

  .habit-editor-dialog:not(.bottom-sheet).closing {
    opacity: 0;
  }

  .habit-editor-dialog::backdrop {
    opacity: 1;
    transition: opacity var(--motion-settle);
  }

  .habit-editor-dialog.closing::backdrop {
    opacity: 0;
  }

  .habit-editor-dialog .dialog-header {
    padding-block-start: 1.125rem;
  }

  .habit-editor-dialog h2:focus-visible {
    outline: none;
  }

  dialog.bottom-sheet[open] {
    display: flex;
    position: fixed;
    flex-direction: column;
    inset: auto 0 var(--keyboard-inset);
    margin: 0;
    max-inline-size: none;
    max-block-size: calc(
      100dvh - var(--keyboard-inset) - env(safe-area-inset-top, 0px) - 3rem +
        var(--sheet-lift)
    );
    padding-block-end: var(--sheet-lift);
    padding-inline: env(safe-area-inset-left, 0px)
      env(safe-area-inset-right, 0px);
    border-end-start-radius: 0;
    border-end-end-radius: 0;
    overflow: hidden;
    translate: 0 var(--sheet-slide);
    transition:
      translate var(--motion-settle),
      padding-block-end var(--motion-settle),
      max-block-size var(--motion-settle);
  }

  dialog.bottom-sheet.dragging {
    transition: none;
  }

  dialog.bottom-sheet.spring-back:not(.closing) {
    transition-timing-function: cubic-bezier(0.2, 1.45, 0.45, 1);
  }

  dialog.bottom-sheet.closing {
    translate: 0 calc(100% + var(--keyboard-inset));
  }

  @starting-style {
    .habit-editor-dialog:not(.bottom-sheet)[open],
    .habit-editor-dialog[open]::backdrop {
      opacity: 0;
    }

    dialog.bottom-sheet[open] {
      translate: 0 100%;
    }
  }

  dialog.bottom-sheet .dialog-header {
    flex-shrink: 0;
  }

  dialog.bottom-sheet .dialog-body {
    min-block-size: 0;
    padding-block-end: calc(1.25rem + env(safe-area-inset-bottom, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
  }
</style>
