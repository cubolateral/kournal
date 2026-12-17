<script module lang="ts">
  import type { Habit, HabitChange } from './model';

  export type Menu = { type: 'filters' } | { type: 'row'; habit: Habit };
</script>

<script lang="ts">
  import DotCheckbox from '$lib/controls/DotCheckbox.svelte';
  import { getSettings } from '$lib/settings';
  import Archive from '@lucide/svelte/icons/archive';
  import ArchiveRestore from '@lucide/svelte/icons/archive-arrow-up';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Trash2 from '@lucide/svelte/icons/trash';
  import { tick } from 'svelte';

  const { t } = getSettings();

  let {
    menu = $bindable(),
    menuOpen = $bindable(),
    showArchived = $bindable(),
    hideDone = $bindable(),
    sortByName = $bindable(),
    canMove,
    onMove,
    onEdit,
    onDelete,
    onChange
  }: {
    menu: Menu | undefined;
    menuOpen: boolean;
    showArchived: boolean;
    hideDone: boolean;
    sortByName: boolean;
    canMove: (habit: Habit, direction: -1 | 1) => boolean;
    onMove: (habit: Habit, direction: -1 | 1) => Promise<void>;
    onEdit: (habit: Habit) => void;
    onDelete: (habit: Habit) => Promise<void>;
    onChange: (change: HabitChange) => Promise<boolean>;
  } = $props();

  let popover: HTMLDivElement;
  let menuAnchor: HTMLElement | undefined;

  export async function show(
    anchor: HTMLElement,
    selection: Menu,
    point?: { x: number; y: number }
  ) {
    if (
      selection.type === 'filters' &&
      popover.matches(':popover-open') &&
      menuAnchor === anchor
    ) {
      close();

      return;
    }
    menu = selection;
    menuAnchor = anchor;
    await tick();
    if (menuAnchor !== anchor || !anchor.isConnected) return;

    if (!popover.matches(':popover-open')) popover.showPopover();
    const bounds = anchor.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = popover;
    const x = point?.x ?? bounds.right - offsetWidth;
    const y = point?.y ?? bounds.bottom;
    const top =
      y + offsetHeight + 12 <= window.innerHeight
        ? y + 4
        : (point?.y ?? bounds.top) - offsetHeight - 4;
    popover.style.left = `${Math.max(8, Math.min(x, window.innerWidth - offsetWidth - 8))}px`;

    popover.style.top = `${Math.max(8, top)}px`;
    const firstOption =
      popover.querySelector<HTMLElement>('[aria-pressed="true"]') ??
      popover.querySelector<HTMLElement>('button:not(:disabled), input');
    firstOption?.focus();
  }

  export function close(restoreFocus = true) {
    if (!popover?.matches(':popover-open')) return;

    popover.hidePopover();
    if (restoreFocus) menuAnchor?.focus({ preventScroll: true });
  }
</script>

<svelte:window
  onresize={() => close(false)}
  onpointerdown={(event) => {
    if (!(event.target instanceof Node) || popover?.contains(event.target))
      return;
    if (menu?.type === 'filters' && menuAnchor?.contains(event.target)) return;
    close(false);
  }}
  onkeydown={(event) => {
    if (event.key === 'Escape' && popover?.matches(':popover-open')) {
      event.preventDefault();
      close();
    }
  }}
/>

<!-- Light dismiss would close the menu when the finger that opened it lifts. -->
<div
  class="popover"
  popover="manual"
  bind:this={popover}
  ontoggle={(event) => (menuOpen = event.newState === 'open')}
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  {#if menu?.type === 'filters'}
    <label class="menu-option">
      <DotCheckbox bind:checked={showArchived} />
      {t('Show archived')}
    </label>
    <label class="menu-option">
      <DotCheckbox bind:checked={hideDone} />
      {t('Hide habits done today')}
    </label>
    <label class="menu-option">
      <DotCheckbox bind:checked={sortByName} />
      {t('Sort by name')}
    </label>
  {:else if menu?.type === 'row'}
    {@const habit = menu.habit}
    <button
      type="button"
      class="menu-option"
      onclick={() => {
        close();
        onEdit(habit);
      }}
    >
      <Pencil size={15} />
      {t('Edit')}
    </button>
    <button
      type="button"
      class="menu-option"
      onclick={() => {
        close();
        void onChange({
          type: 'archive',
          id: habit.id,
          archived: !habit.archived
        });
      }}
    >
      {#if habit.archived}
        <ArchiveRestore size={15} /> {t('Restore')}
      {:else}
        <Archive size={15} /> {t('Archive')}
      {/if}
    </button>
    {#if !sortByName}
      <button
        type="button"
        class="menu-option"
        disabled={!canMove(habit, -1)}
        onclick={() => onMove(habit, -1)}
      >
        <ArrowUp size={15} />
        {t('Move up')}
      </button>
      <button
        type="button"
        class="menu-option"
        disabled={!canMove(habit, 1)}
        onclick={() => onMove(habit, 1)}
      >
        <ArrowDown size={15} />
        {t('Move down')}
      </button>
    {/if}
    <button
      type="button"
      class="menu-option text-missed"
      onclick={() => onDelete(habit)}
    >
      <Trash2 size={15} />
      {t('Delete')}
    </button>
  {/if}
</div>
