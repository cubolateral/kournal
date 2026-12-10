<script lang="ts">
  import Archive from '@lucide/svelte/icons/archive';
  import ArchiveRestore from '@lucide/svelte/icons/archive-arrow-up';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ListFilter from '@lucide/svelte/icons/list-filter';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Trash2 from '@lucide/svelte/icons/trash';
  import X from '@lucide/svelte/icons/x';
  import { onDestroy, tick } from 'svelte';
  import { resolve } from '$app/paths';
  import HabitEditor from './HabitEditor.svelte';
  import StatusMark from './StatusMark.svelte';
  import { habitStatistics, percent } from './stats/statistics';
  import {
    nextStatus,
    recentDays,
    recordStatus,
    statuses,
    type Habit,
    type HabitChange,
    type HabitDetails
  } from './model';

  let {
    habits,
    today,
    title,
    onChange,
    onRenameTitle
  }: {
    habits: Habit[];
    today: string;
    title: string;
    onChange: (change: HabitChange) => Promise<boolean>;
    onRenameTitle: (title: string) => Promise<boolean>;
  } = $props();

  type Day = ReturnType<typeof recentDays>[number];
  type Menu = { type: 'filters' } | { type: 'row'; habit: Habit };
  type RowDrag = {
    id: string;
    pointerId: number;
    x: number;
    y: number;
    order: string[];
    archived: boolean;
    active: boolean;
  };
  const historyPage = 42;
  const unknownReach = 128;
  const unknownMinScale = 2 / 16;

  let search = $state('');
  let sortByName = $state(false);
  let showArchived = $state(false);
  let hideDone = $state(false);
  let searchOpen = $state(false);
  let titleDraft = $state('Habits');
  let editingTitle = $state(false);
  let titleSaving = $state(false);
  let dayCount = $state(historyPage);
  let editor = $state<{ habit: Habit | null }>();
  let deleting = $state<Habit>();
  let deleteBusy = $state(false);
  let deleteError = $state(false);
  let moving = $state(false);
  let menu = $state<Menu>();
  let menuOpen = $state(false);
  let viewport = $state<HTMLDivElement>();
  let gridBody = $state<HTMLTableSectionElement>();
  let titleInput = $state<HTMLInputElement>();
  let popover: HTMLDivElement;
  let confirmDelete: HTMLDialogElement;
  let menuAnchor: HTMLButtonElement | undefined;
  let dragStart:
    { x: number; scrollLeft: number; pointerId: number } | undefined;
  let rowDrag = $state<RowDrag>();
  let dragOverId = $state<string>();
  let didDrag = false;
  let suppressClick = false;
  let pointerFrame: number | undefined;
  let enlargedSquares = new Map<HTMLElement, number>();

  onDestroy(resetUnknown);

  const days = $derived(today ? recentDays(today, dayCount) : []);
  const dateHeading = $derived(
    today
      ? new Intl.DateTimeFormat('en', { dateStyle: 'full' }).format(
          new Date(`${today}T12:00:00`)
        )
      : ''
  );
  const visible = $derived(
    habits
      .filter(
        (habit) =>
          (showArchived || !habit.archived) &&
          (!hideDone || recordStatus(habit, today) !== 'done') &&
          `${habit.name} ${habit.description}`
            .toLowerCase()
            .includes(search.trim().toLowerCase())
      )
      .sort(
        (a, b) =>
          Number(a.archived) - Number(b.archived) ||
          (sortByName
            ? a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
            : a.order.localeCompare(b.order)) ||
          a.id.localeCompare(b.id)
      )
  );
  const scores = $derived(
    new Map(
      habits.map((habit) => [habit.id, habitStatistics(habit, today).score])
    )
  );
  const displayed = $derived.by(() => {
    const drag = rowDrag;
    if (!drag?.active || !dragOverId) return visible;
    const from = visible.findIndex((habit) => habit.id === drag.id);
    const to = visible.findIndex((habit) => habit.id === dragOverId);
    if (from < 0 || to < 0) return visible;
    const rows = [...visible];
    rows.splice(to, 0, rows.splice(from, 1)[0]);
    return rows;
  });

  async function showMenu(event: MouseEvent, selection: Menu) {
    const anchor = event.currentTarget as HTMLButtonElement;
    if (popover.matches(':popover-open') && menuAnchor === anchor) {
      closeMenu();
      return;
    }
    menu = selection;
    menuAnchor = anchor;
    await tick();
    if (menuAnchor !== anchor || !anchor.isConnected) return;

    if (!popover.matches(':popover-open')) popover.showPopover();
    const position = anchor.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = popover;
    popover.style.left = `${Math.max(8, Math.min(position.right - offsetWidth, window.innerWidth - offsetWidth - 8))}px`;
    popover.style.top = `${
      position.bottom + offsetHeight + 12 <= window.innerHeight
        ? position.bottom + 4
        : Math.max(8, position.top - offsetHeight - 4)
    }px`;
    const firstOption =
      popover.querySelector<HTMLElement>('[aria-pressed="true"]') ??
      popover.querySelector<HTMLElement>('button:not(:disabled), input');
    firstOption?.focus();
  }

  function closeMenu(restoreFocus = true) {
    if (!popover?.matches(':popover-open')) return;
    popover.hidePopover();
    if (restoreFocus) menuAnchor?.focus({ preventScroll: true });
  }

  async function editTitle() {
    titleDraft = title;
    editingTitle = true;
    await tick();
    titleInput?.focus();
    titleInput?.select();
  }

  async function saveTitle() {
    if (!editingTitle || titleSaving) return;
    const nextTitle = titleDraft.trim() || 'Habits';
    editingTitle = false;
    if (nextTitle === title) return;
    titleSaving = true;
    const saved = await onRenameTitle(nextTitle);
    titleSaving = false;
    if (!saved) titleDraft = title;
  }

  function startPan(event: PointerEvent) {
    if (
      !viewport ||
      event.button !== 0 ||
      (event.pointerType !== 'mouse' &&
        !(
          event.target instanceof Element && event.target.closest('.habit-name')
        ))
    )
      return;
    dragStart = {
      x: event.clientX,
      scrollLeft: viewport.scrollLeft,
      pointerId: event.pointerId
    };
    didDrag = false;
  }

  function startRowDrag(event: PointerEvent, habit: Habit) {
    if (
      sortByName ||
      moving ||
      event.button !== 0 ||
      (event.target instanceof Element && event.target.closest('button'))
    )
      return;
    rowDrag = {
      id: habit.id,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      order: visible.map(({ id }) => id),
      archived: habit.archived,
      active: false
    };
    dragOverId = habit.id;
  }

  function pan(event: PointerEvent) {
    if (rowDrag?.pointerId === event.pointerId && viewport) {
      const dx = Math.abs(event.clientX - rowDrag.x);
      const dy = Math.abs(event.clientY - rowDrag.y);
      if (!rowDrag.active && Math.max(dx, dy) > 5) {
        if (dx >= dy) {
          rowDrag = undefined;
          dragOverId = undefined;
        } else {
          rowDrag = { ...rowDrag, active: true };
          viewport.setPointerCapture(event.pointerId);
        }
      }
      if (rowDrag?.active) {
        event.preventDefault();
        const row = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest<HTMLTableRowElement>('[data-habit-id]');
        // Resolve the position against the order before the drag preview moved rows.
        const targetId = row && rowDrag.order[row.sectionRowIndex];
        const target = visible.find((habit) => habit.id === targetId);
        if (target?.archived === rowDrag.archived) dragOverId = target.id;
      }
      if (rowDrag) return;
    }
    if (!viewport || !dragStart || dragStart.pointerId !== event.pointerId)
      return;
    const distance = event.clientX - dragStart.x;
    if (Math.abs(distance) > 5) {
      didDrag = true;
      viewport.setPointerCapture(event.pointerId);
    }
    if (didDrag) viewport.scrollLeft = dragStart.scrollLeft - distance;
  }

  function magnifyUnknown(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    const { clientX, clientY } = event;
    if (pointerFrame !== undefined) cancelAnimationFrame(pointerFrame);
    pointerFrame = requestAnimationFrame(() => {
      pointerFrame = undefined;
      const rows = gridBody?.rows;
      const firstRecord = rows?.[0]?.cells[1];
      if (!rows || !firstRecord) return;

      // Fixed-width day columns let us skip the rest of the history.
      const { left, width } = firstRecord.getBoundingClientRect();
      const first = Math.max(
        1,
        1 + Math.floor((clientX - unknownReach - left) / width)
      );
      const last = Math.min(
        rows[0].cells.length - 1,
        1 + Math.floor((clientX + unknownReach - left) / width)
      );
      const nearby = new Map<HTMLElement, number>();
      for (const row of rows) {
        const { top, height } = row.getBoundingClientRect();
        const dy = top + height / 2 - clientY;
        if (dy <= -unknownReach) continue;
        if (dy >= unknownReach) break;

        for (let index = first; index <= last; index++) {
          const dx = left + (index - 0.5) * width - clientX;
          const distance = Math.hypot(dx, dy);
          if (distance >= unknownReach) continue;

          const square = row.cells[index].querySelector<HTMLElement>(
            '.status-square.unknown'
          );
          if (!square) continue;
          const proximity = (1 - distance / unknownReach) ** 3;
          nearby.set(
            square,
            unknownMinScale + (1 - unknownMinScale) * proximity
          );
        }
      }

      for (const square of enlargedSquares.keys()) {
        if (!nearby.has(square)) square.style.removeProperty('--unknown-scale');
      }
      for (const [square, scale] of nearby) {
        if (scale !== enlargedSquares.get(square))
          square.style.setProperty('--unknown-scale', String(scale));
      }
      enlargedSquares = nearby;
    });
  }

  function resetUnknown() {
    if (pointerFrame !== undefined) cancelAnimationFrame(pointerFrame);
    pointerFrame = undefined;
    for (const square of enlargedSquares.keys())
      square.style.removeProperty('--unknown-scale');
    enlargedSquares.clear();
  }

  function endPan(event: PointerEvent) {
    const drag = rowDrag?.pointerId === event.pointerId ? rowDrag : undefined;
    const panning = dragStart?.pointerId === event.pointerId;
    if (!drag && !panning) return;

    if (drag) {
      const targetId = dragOverId;
      rowDrag = undefined;
      dragOverId = undefined;
      if (
        event.type === 'pointerup' &&
        drag.active &&
        targetId &&
        targetId !== drag.id
      )
        void reorderRows(drag, targetId);
    }
    suppressClick = Boolean(drag?.active || (panning && didDrag));
    if (panning) dragStart = undefined;
    setTimeout(() => (suppressClick = false), 0);
  }

  async function reorderRows(drag: RowDrag, targetId: string) {
    const from = drag.order.indexOf(drag.id);
    const to = drag.order.indexOf(targetId);
    if (from < 0 || to < 0) return;

    moving = true;
    const step = from < to ? 1 : -1;
    try {
      for (
        let index = from + step;
        step > 0 ? index <= to : index >= to;
        index += step
      ) {
        if (
          !(await onChange({
            type: 'move',
            id: drag.id,
            otherId: drag.order[index]
          }))
        )
          break;
      }
    } finally {
      moving = false;
    }
  }

  function cycleStatus(habit: Habit, day: Day) {
    if (suppressClick) return;
    const status = nextStatus(recordStatus(habit, day.key));
    void onChange({ type: 'record', id: habit.id, day: day.key, status });
  }

  function canMove(habit: Habit, direction: -1 | 1) {
    const index = visible.findIndex((entry) => entry.id === habit.id);
    const other = visible[index + direction];
    return (
      !sortByName && !moving && index >= 0 && other?.archived === habit.archived
    );
  }

  async function move(habit: Habit, direction: -1 | 1) {
    if (!canMove(habit, direction)) return;
    const other =
      visible[visible.findIndex((entry) => entry.id === habit.id) + direction];
    closeMenu();
    moving = true;
    await onChange({ type: 'move', id: habit.id, otherId: other.id });
    moving = false;
  }

  function save(details: HabitDetails) {
    if (editor?.habit)
      return onChange({ type: 'edit', id: editor.habit.id, details });

    const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
    return onChange({
      type: 'create',
      habit: {
        ...details,
        id,
        order: `${new Date().toISOString()}:${id}`,
        archived: false,
        records: {}
      }
    });
  }

  async function askDelete(habit: Habit) {
    closeMenu();
    deleting = habit;
    deleteError = false;
    await tick();
    confirmDelete.showModal();
  }

  async function removeHabit() {
    if (!deleting || deleteBusy) return;
    deleteBusy = true;
    deleteError = !(await onChange({ type: 'delete', id: deleting.id }));
    deleteBusy = false;
    if (!deleteError) confirmDelete.close();
  }
</script>

<svelte:window
  onresize={() => closeMenu(false)}
  onkeydown={(event) => {
    if (event.key === 'Escape' && popover?.matches(':popover-open')) {
      event.preventDefault();
      closeMenu();
    }
  }}
/>

<div class="mb-7 flex items-start justify-between gap-3 sm:mb-9">
  <div>
    <div class="title-heading">
      {#if editingTitle}
        <form
          class="title-form"
          onsubmit={(event) => {
            event.preventDefault();
            saveTitle();
          }}
        >
          <input
            class="title-input"
            bind:this={titleInput}
            bind:value={titleDraft}
            aria-label="Rename title"
            maxlength="40"
            onblur={saveTitle}
            onkeydown={(event) => {
              if (event.key === 'Escape') {
                editingTitle = false;
                titleDraft = title;
              }
            }}
          />
        </form>
      {:else}
        <h1 class="text-3xl font-normal tracking-tight">{title}</h1>
        <button
          type="button"
          class="icon-button title-edit-button"
          aria-label="Rename title"
          onclick={editTitle}
        >
          <Pencil size={16} />
        </button>
      {/if}
    </div>
    {#if dateHeading}
      <p class="mt-2 text-xs text-muted sm:text-sm">{dateHeading}</p>
    {/if}
  </div>
  <div class="flex items-center gap-1">
    <button
      type="button"
      class="icon-button"
      aria-label="Search"
      aria-pressed={searchOpen}
      onclick={() => (searchOpen = !searchOpen)}
    >
      <Search size={18} />
    </button>
    <button
      type="button"
      class="icon-button"
      class:active={sortByName || showArchived || hideDone}
      aria-label="Filter habits"
      aria-expanded={menuOpen && menu?.type === 'filters'}
      onclick={(event) => showMenu(event, { type: 'filters' })}
    >
      <ListFilter size={18} />
    </button>
    <button
      type="button"
      class="icon-button"
      onclick={() => (editor = { habit: null })}
      aria-label="New habit"
    >
      <Plus size={19} />
    </button>
  </div>
</div>

<section class="tracker" aria-label="Habit tracker">
  {#if searchOpen}
    <div class="mb-3">
      <label class="search-field">
        <input
          class="min-w-0 grow bg-transparent outline-none!"
          type="search"
          placeholder="Search habits"
          aria-label="Search habits"
          bind:value={search}
        />
      </label>
    </div>
  {/if}

  {#if visible.length && days.length}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll the history region directly.) -->
    <div
      class="viewport"
      bind:this={viewport}
      role="region"
      aria-label="Daily habit records"
      tabindex="0"
      onpointerdown={startPan}
      onpointermove={(event) => {
        pan(event);
        magnifyUnknown(event);
      }}
      onpointerleave={resetUnknown}
      onpointerup={endPan}
      onpointercancel={endPan}
      onclickcapture={(event) => {
        if (suppressClick && event.detail) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onscroll={(event) => {
        closeMenu(false);
        const target = event.currentTarget;
        if (target.scrollLeft + target.clientWidth >= target.scrollWidth - 160)
          dayCount += historyPage;
      }}
    >
      <table>
        <colgroup>
          <col class="habit-track-column" />
          {#each days as day (day.key)}<col class="day-track-column" />{/each}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" class="habit-column">
              <span class="sr-only">Habit</span>
            </th>
            {#each days as day (day.key)}
              <th
                scope="col"
                class="day-column"
                class:today={day.key === today}
                aria-label={day.label + (day.key === today ? ' (today)' : '')}
              >
                <span class="block text-xs">{day.weekday}</span>
                <span class="block font-bold">
                  {String(day.number).padStart(2, '0')}
                </span>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody bind:this={gridBody}>
          {#each displayed as habit (habit.id)}
            {@const score = scores.get(habit.id)}
            <tr
              class="habit-row"
              class:dragging={rowDrag?.active && rowDrag.id === habit.id}
              data-habit-id={habit.id}
            >
              <th
                scope="row"
                class="habit-column"
                onpointerdown={(event) => startRowDrag(event, habit)}
              >
                <div class="flex items-center gap-1 sm:gap-2">
                  <a
                    class="habit-name flex min-w-0 grow items-center gap-1.5 py-1"
                    draggable={false}
                    href={resolve('/habits') +
                      '/?' +
                      new URLSearchParams({ id: habit.id })}
                  >
                    <span
                      class="score-ring grid size-3.5 shrink-0 place-items-center rounded-full"
                      style:--score={(score ?? 0) * 100 + '%'}
                      title={score === undefined
                        ? 'No score yet'
                        : 'Habit score · ' + percent(score)}
                    >
                      <span class="sr-only">Score {percent(score)}.</span>
                    </span>
                    <span
                      class="line-clamp-2 text-sm leading-tight font-normal break-words"
                    >
                      {habit.name}
                    </span>
                  </a>
                  <button
                    type="button"
                    class="icon-button row-options"
                    aria-label={`Actions for ${habit.name}`}
                    aria-expanded={menuOpen &&
                      menu?.type === 'row' &&
                      menu.habit.id === habit.id}
                    onclick={(event) => showMenu(event, { type: 'row', habit })}
                  >
                    <Ellipsis size={17} />
                  </button>
                </div>
              </th>
              {#each days as day (day.key)}
                {@const status = recordStatus(habit, day.key)}
                <td class:today={day.key === today}>
                  <button
                    type="button"
                    class="record-button"
                    aria-label={`${habit.name}, ${day.label}: ${statuses[status]}`}
                    onclick={() => cycleStatus(habit, day)}
                  >
                    <StatusMark {status} />
                  </button>
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <div class="empty-state">
      {#if search.trim() || habits.length}
        <p>No matching habits.</p>
        <button
          type="button"
          class="text-button mt-2"
          onclick={() => {
            search = '';
            showArchived = true;
            hideDone = false;
          }}
        >
          Show all habits
        </button>
      {:else}
        <p>No habits yet.</p>
        <button
          type="button"
          class="text-button mt-2"
          onclick={() => (editor = { habit: null })}
        >
          Create a habit
        </button>
      {/if}
    </div>
  {/if}
</section>

<div
  class="popover"
  popover="auto"
  bind:this={popover}
  ontoggle={(event) => (menuOpen = event.newState === 'open')}
>
  {#if menu?.type === 'filters'}
    <label class="menu-option">
      <input type="checkbox" bind:checked={showArchived} /> Show archived
    </label>
    <label class="menu-option">
      <input type="checkbox" bind:checked={hideDone} /> Hide habits done today
    </label>
    <label class="menu-option">
      <input type="checkbox" bind:checked={sortByName} /> Sort by name
    </label>
  {:else if menu?.type === 'row'}
    {@const habit = menu.habit}
    <button
      type="button"
      class="menu-option"
      onclick={() => {
        closeMenu();
        editor = { habit };
      }}
    >
      <Pencil size={15} /> Edit
    </button>
    <button
      type="button"
      class="menu-option"
      onclick={() => {
        closeMenu();
        void onChange({
          type: 'archive',
          id: habit.id,
          archived: !habit.archived
        });
      }}
    >
      {#if habit.archived}<ArchiveRestore size={15} /> Restore{:else}<Archive
          size={15}
        /> Archive{/if}
    </button>
    {#if !sortByName}
      <button
        type="button"
        class="menu-option"
        disabled={!canMove(habit, -1)}
        onclick={() => move(habit, -1)}
      >
        <ArrowUp size={15} /> Move up
      </button>
      <button
        type="button"
        class="menu-option"
        disabled={!canMove(habit, 1)}
        onclick={() => move(habit, 1)}
      >
        <ArrowDown size={15} /> Move down
      </button>
    {/if}
    <button
      type="button"
      class="menu-option text-missed"
      onclick={() => askDelete(habit)}
    >
      <Trash2 size={15} /> Delete
    </button>
  {/if}
</div>

{#if editor}
  <HabitEditor
    habit={editor.habit}
    onSave={save}
    onClose={() => (editor = undefined)}
  />
{/if}

<dialog
  bind:this={confirmDelete}
  aria-labelledby="delete-title"
  onclose={() => (deleting = undefined)}
  oncancel={(event) => {
    if (deleteBusy) event.preventDefault();
  }}
>
  <div class="dialog-header">
    <h2 id="delete-title">Delete habit</h2>
    <button
      type="button"
      class="icon-button"
      aria-label="Close"
      onclick={() => confirmDelete.close()}
      disabled={deleteBusy}
    >
      <X size={17} />
    </button>
  </div>
  {#if deleting}
    <div class="dialog-body">
      <p class="text-sm">
        Delete <strong>{deleting.name}</strong> and its daily records?
      </p>
      {#if deleteError}<p class="mt-3 text-sm text-missed" role="alert">
          Could not delete this habit. Try again.
        </p>{/if}
      <div class="mt-5 flex justify-end gap-2">
        <button
          type="button"
          class="text-button"
          onclick={() => confirmDelete.close()}
          disabled={deleteBusy}
        >
          Cancel
        </button>
        <button
          type="button"
          class="primary-button"
          onclick={removeHabit}
          disabled={deleteBusy}
        >
          {deleteBusy ? 'Deleting…' : 'Delete habit'}
        </button>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .score-ring {
    background: conic-gradient(var(--done) var(--score), var(--line) 0);
  }
  .score-ring::before {
    content: '';
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--page);
  }
</style>
