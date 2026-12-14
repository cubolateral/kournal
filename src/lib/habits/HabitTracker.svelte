<script lang="ts">
  import LineInput from '$lib/controls/LineInput.svelte';
  import { getSettings } from '$lib/settings';
  import ListFilter from '@lucide/svelte/icons/list-filter';
  import FieldFrame from '$lib/controls/FieldFrame.svelte';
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
  import { readLocal, writeLocal } from '$lib/preferences';
  import { untrack } from 'svelte';

  const settings = getSettings();
  const { t } = settings;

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

  const saved = untrack(() =>
    settings.device.rememberFilters
      ? readLocal(settings.filterStorageKey, {
          sortByName: false,
          showArchived: false,
          hideDone: false
        })
      : { sortByName: false, showArchived: false, hideDone: false }
  );

  let search = $state('');
  let sortByName = $state(saved.sortByName);
  let showArchived = $state(saved.showArchived);
  let hideDone = $state(saved.hideDone);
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

  $effect(() => {
    if (settings.device.rememberFilters)
      writeLocal(settings.filterStorageKey, {
        sortByName,
        showArchived,
        hideDone
      });
  });

  const dateHeading = $derived(
    today ? settings.date(today, { dateStyle: 'full' }) : ''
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
            ? a.name.localeCompare(b.name, settings.locale, {
                sensitivity: 'base'
              })
            : a.order.localeCompare(b.order)) ||
          a.id.localeCompare(b.id)
      )
  );

  async function editTitle() {
    titleDraft = title;
    editingTitle = true;
    if (titleInput) {
      titleInput.readOnly = false;
      titleInput.focus();
    }
    await tick();
    titleInput?.select();
  }

  async function saveTitle() {
    if (!editingTitle || titleSaving) return;

    const nextTitle = titleDraft.trim() || t('Habits');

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

<div
  class="mb-7 grid grid-cols-[minmax(0,1fr)_auto] items-start sm:mb-9 sm:gap-x-3"
>
  <div class="min-w-0">
    <FieldFrame revealArrow>
      <form
        class="min-w-0 flex-1"
        onsubmit={(event) => {
          event.preventDefault();
          saveTitle();
        }}
      >
        <h1 class="sr-only">{title}</h1>
        <LineInput
          showArrow={false}
          inputClass="h-10 py-0! [font-size:var(--page-title-size)]! leading-10! font-normal tracking-tight read-only:text-ellipsis"
          bind:element={titleInput}
          bind:value={
            () => (editingTitle ? titleDraft : title),
            (value) => (titleDraft = value)
          }
          readonly={!editingTitle}
          aria-label={t('Rename title')}
          maxlength={40}
          onclick={() => {
            if (!editingTitle) void editTitle();
          }}
          onblur={saveTitle}
          onkeydown={(event) => {
            if (
              !editingTitle &&
              (event.key === 'Enter' || event.key === 'F2')
            ) {
              event.preventDefault();
              void editTitle();
            } else if (editingTitle && event.key === 'Escape') {
              event.preventDefault();
              editingTitle = false;
              titleDraft = title;
            }
          }}
        />
      </form>
    </FieldFrame>
  </div>
  <div
    class="journal-actions relative z-1 flex shrink-0 items-start self-stretch gap-1 bg-page"
  >
    <button
      type="button"
      class="icon-button"
      class:active={searchOpen}
      aria-label={t('Search')}
      aria-pressed={searchOpen}
      onclick={() => (searchOpen = !searchOpen)}
    >
      <Search size={18} />
    </button>
    <button
      type="button"
      class="icon-button"
      class:active={sortByName || showArchived || hideDone}
      aria-label={t('Filter habits')}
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
      aria-label={t('New habit')}
    >
      <Plus size={19} />
    </button>
  </div>
  {#if dateHeading}
    <p class="page-subtitle col-span-full mt-2">{dateHeading}</p>
  {/if}
</div>

<section class="tracker" aria-label={t('Habit tracker')}>
  <div class="collapsible" class:open={searchOpen} inert={!searchOpen}>
    <div class="collapsible-content">
      <LineInput
        class="mb-3"
        type="search"
        placeholder={t('Search habits')}
        aria-label={t('Search habits')}
        bind:value={search}
      />
    </div>
  </div>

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
          <p>{t('No matching habits.')}</p>
          <button
            type="button"
            class="text-button mt-2"
            onclick={() => {
              search = '';
              showArchived = true;
              hideDone = false;
            }}
          >
            {t('Show all habits')}
          </button>
        {:else}
          <p>{t('No habits yet.')}</p>
          <button
            type="button"
            class="text-button mt-2"
            onclick={() => (editor = { habit: null })}
          >
            {t('Create a habit')}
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
    <h2 id="delete-title">{t('Delete habit')}</h2>
    <button
      type="button"
      class="icon-button"
      aria-label={t('Close')}
      onclick={() => confirmDelete.close()}
      disabled={deleteBusy}
    >
      <X size={17} />
    </button>
  </div>
  {#if deleting}
    <div class="dialog-body">
      <p class="text-sm [overflow-wrap:anywhere]">
        {t('Delete')} <strong>{deleting.name}</strong> and its daily records?
      </p>
      {#if deleteError}
        <p class="mt-3 text-sm text-missed" role="alert">
          {t('Could not delete this habit. Try again.')}
        </p>
      {/if}
      <div class="mt-5 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          class="text-button"
          onclick={() => confirmDelete.close()}
          disabled={deleteBusy}
        >
          {t('Cancel')}
        </button>
        <button
          type="button"
          class="primary-button"
          onclick={removeHabit}
          disabled={deleteBusy}
        >
          {t(deleteBusy ? 'Deleting…' : 'Delete habit')}
        </button>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .journal-actions::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-end: 100%;
    inline-size: 1.125rem;
    background: linear-gradient(to left, var(--page) 10%, transparent);
    pointer-events: none;
  }
</style>
