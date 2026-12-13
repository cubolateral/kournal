<script lang="ts">
  import ListFilter from '@lucide/svelte/icons/list-filter';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  import { tick } from 'svelte';
  import HabitEditor from './HabitEditor.svelte';
  import HabitGrid from './HabitGrid.svelte';
  import TrackerMenu, { type Menu } from './TrackerMenu.svelte';
  import {
    recordStatus,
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

  let search = $state('');
  let sortByName = $state(false);
  let showArchived = $state(false);
  let hideDone = $state(false);
  let searchOpen = $state(false);
  let titleDraft = $state('Habits');
  let editingTitle = $state(false);
  let titleSaving = $state(false);
  let editor = $state<{ habit: Habit | null }>();
  let deleting = $state<Habit>();
  let deleteBusy = $state(false);
  let deleteError = $state(false);
  let moving = $state(false);
  let menu = $state<Menu>();
  let menuOpen = $state(false);
  let trackerMenu: TrackerMenu;
  let titleInput = $state<HTMLInputElement>();
  let confirmDelete: HTMLDialogElement;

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

  async function reorderRows(id: string, order: string[], targetId: string) {
    const from = order.indexOf(id);
    const to = order.indexOf(targetId);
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
            id,
            otherId: order[index]
          }))
        )
          break;
      }
    } finally {
      moving = false;
    }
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
    trackerMenu.close();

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
    trackerMenu.close();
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

<div class="mb-7 flex flex-wrap items-start justify-between gap-3 sm:mb-9">
  <div class="min-w-0">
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
        <h1 class="page-title break-words">{title}</h1>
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
      <p class="page-subtitle mt-2">{dateHeading}</p>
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
      onclick={(event) =>
        trackerMenu.show(event.currentTarget, { type: 'filters' })}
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

  <HabitGrid
    {visible}
    {today}
    canReorder={!sortByName && !moving}
    expandedHabitId={menuOpen && menu?.type === 'row'
      ? menu.habit.id
      : undefined}
    {onChange}
    onReorder={reorderRows}
    onOpenMenu={(anchor, habit, point) =>
      trackerMenu.show(anchor, { type: 'row', habit }, point)}
    onScroll={() => trackerMenu.close(false)}
  >
    {#snippet empty()}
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
    {/snippet}
  </HabitGrid>
</section>

<TrackerMenu
  bind:this={trackerMenu}
  bind:menu
  bind:menuOpen
  bind:sortByName
  bind:showArchived
  bind:hideDone
  {canMove}
  onMove={move}
  onEdit={(habit) => (editor = { habit })}
  onDelete={askDelete}
  {onChange}
/>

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
      {#if deleteError}
        <p class="mt-3 text-sm text-missed" role="alert">
          Could not delete this habit. Try again.
        </p>
      {/if}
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
