<script lang="ts">
  import type { Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import { habitStatistics, percent } from './stats/statistics';
  import {
    nextStatus,
    recentDays,
    recordStatus,
    statuses,
    type Habit,
    type HabitChange
  } from './model';
  import {
    createCellEffects,
    recordedDefaultScale,
    unknownDefaultScale
  } from './cellEffects';

  let {
    visible,
    today,
    canReorder,
    expandedHabitId,
    onChange,
    onReorder,
    onOpenMenu,
    onScroll,
    empty
  }: {
    visible: Habit[];
    today: string;
    canReorder: boolean;
    expandedHabitId: string | undefined;
    onChange: (change: HabitChange) => Promise<boolean>;
    onReorder: (id: string, order: string[], targetId: string) => Promise<void>;
    onOpenMenu: (
      anchor: HTMLElement,
      habit: Habit,
      point?: { x: number; y: number }
    ) => void;
    onScroll: () => void;
    empty: Snippet;
  } = $props();

  type Day = ReturnType<typeof recentDays>[number];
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
  const columnBuffer = 8;

  let dayCount = $state(historyPage);
  let columnStart = $state(0);
  let columnEnd = $state(16);
  let viewport = $state<HTMLDivElement>();
  let gridBody = $state<HTMLTableSectionElement>();
  let namePress:
    { pointerId: number; x: number; y: number; timer: number } | undefined;
  let heldName: HTMLAnchorElement | undefined;
  let dragStart:
    { x: number; scrollLeft: number; pointerId: number } | undefined;
  let panSamples: { position: number; time: number }[] = [];
  let panPosition = 0;
  let rowDrag = $state<RowDrag>();
  let dragOverId = $state<string>();
  let didDrag = false;
  let suppressClick = false;
  let dayWidth = 0;
  let habitWidth = 0;
  let visibleWidth = 0;
  let panFrame: number | undefined;
  let overpulling = $state(false);
  let overpullTimer: number | undefined;

  const days = $derived(
    today ? recentDays(today, columnEnd - columnStart, columnStart) : []
  );
  const scoreFor = $derived.by(() => {
    const date = today;
    const scores = new WeakMap<Habit, number | undefined>();
    return (habit: Habit) => {
      if (!scores.has(habit))
        scores.set(habit, habitStatistics(habit, date).score);
      return scores.get(habit);
    };
  });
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

  const cellEffects = createCellEffects(() => ({
    gridBody,
    dayWidth,
    habitWidth,
    columnStart,
    columnCount: days.length
  }));

  function trackPointer(event: PointerEvent) {
    if (event.pointerType === 'mouse') cellEffects.hover(event);
  }

  function clearPointer(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.relatedTarget === null)
      cellEffects.clearHover();
  }

  $effect(() => {
    if (!viewport || !gridBody) return;
    const node = viewport;
    const body = gridBody;
    const resize = new ResizeObserver(() => {
      const header = node.querySelector<HTMLTableRowElement>('thead tr');
      dayWidth = header?.cells[2]?.getBoundingClientRect().width ?? 0;
      habitWidth = header?.cells[0]?.offsetWidth ?? 0;
      visibleWidth = Math.max(0, node.clientWidth - habitWidth);
      cellEffects.invalidateRows();
      updateColumns(node.scrollLeft);
      cellEffects.queueMagnification();
    });
    resize.observe(node);
    resize.observe(body);

    return () => {
      resize.disconnect();
      cellEffects.reset();
      stopPanMotion();
      cancelNamePress();
    };
  });

  $effect(() => {
    // Row order and cell status can change without resizing the table.
    if (displayed.length && days.length) {
      cellEffects.invalidateRows();
      cellEffects.queueMagnification();
    }
  });

  function updateColumns(scrollLeft: number) {
    if (!dayWidth) return;
    const first = Math.floor(Math.max(0, scrollLeft) / dayWidth);
    const last = Math.ceil((Math.max(0, scrollLeft) + visibleWidth) / dayWidth);
    if (last + columnBuffer >= dayCount)
      dayCount = Math.max(dayCount + historyPage, last + 2 * columnBuffer);

    if (
      (first - columnStart < columnBuffer / 2 && columnStart > 0) ||
      last + columnBuffer / 2 >= columnEnd ||
      first - columnStart > 2 * columnBuffer ||
      columnEnd - last > 2 * columnBuffer
    ) {
      columnStart = Math.max(0, first - columnBuffer);
      columnEnd = Math.min(dayCount, last + columnBuffer);
    }
  }

  function cancelNamePress(event?: PointerEvent) {
    if (!namePress || (event && event.pointerId !== namePress.pointerId))
      return;
    window.clearTimeout(namePress.timer);
    namePress = undefined;
  }

  function startNamePress(
    event: PointerEvent & { currentTarget: HTMLAnchorElement },
    habit: Habit
  ) {
    startRowDrag(event, habit);
    if (event.pointerType !== 'touch' || !event.isPrimary) return;

    const { currentTarget: anchor, pointerId, clientX: x, clientY: y } = event;
    cancelNamePress();
    namePress = {
      pointerId,
      x,
      y,
      timer: window.setTimeout(() => {
        namePress = undefined;
        rowDrag = undefined;
        dragOverId = undefined;
        dragStart = undefined;
        heldName = anchor;
        void onOpenMenu(anchor, habit, { x, y });
      }, 500)
    };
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
    if (overpullTimer !== undefined) window.clearTimeout(overpullTimer);
    overpullTimer = undefined;
    viewport.classList.remove('returning-overpull');
    const wasAnimating = panFrame !== undefined;
    stopPanMotion();
    panPosition = wasAnimating ? panPosition : viewport.scrollLeft;
    dragStart = {
      x: event.clientX,
      scrollLeft: panPosition,
      pointerId: event.pointerId
    };
    panSamples = [{ position: panPosition, time: event.timeStamp }];
    didDrag = false;
  }

  function startRowDrag(event: PointerEvent, habit: Habit) {
    if (!canReorder || event.button !== 0) return;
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
    if (!didDrag) return;

    const position = dragStart.scrollLeft - distance;
    setPanPosition(position);
    panSamples.push({ position, time: event.timeStamp });
    while (panSamples.length > 2 && event.timeStamp - panSamples[0].time > 100)
      panSamples.shift();
  }

  function setPanPosition(position: number) {
    if (!viewport) return;
    panPosition = position;
    viewport.scrollLeft = Math.max(0, position);
    const overpull = position < 0 ? Math.min(64, -position * 0.55) : 0;
    if (overpull) {
      if (overpullTimer !== undefined) window.clearTimeout(overpullTimer);
      overpullTimer = undefined;
      viewport.classList.remove('returning-overpull');
      viewport.style.setProperty('--pan-overpull', `${overpull}px`);
      overpulling = true;
    } else if (overpulling) {
      overpulling = false;
      viewport.classList.add('returning-overpull');
      viewport.style.setProperty('--pan-overpull', '0px');
      overpullTimer = window.setTimeout(() => {
        viewport?.classList.remove('returning-overpull');
        viewport?.style.removeProperty('--pan-overpull');
        overpullTimer = undefined;
      }, 180);
    }
    cellEffects.queueMagnification();
  }

  function stopPanMotion() {
    if (panFrame !== undefined) cancelAnimationFrame(panFrame);
    panFrame = undefined;
  }

  function animatePan(velocity: number) {
    stopPanMotion();
    if (panPosition < 0) setPanPosition(0);
    if (panPosition === 0 && velocity < 0) return;
    let previousTime = performance.now();

    function frame(time: number) {
      const elapsed = Math.min(time - previousTime, 32);
      previousTime = time;
      velocity *= Math.exp(-elapsed / 325);
      const position = panPosition + velocity * elapsed;
      if (position < 0) {
        setPanPosition(0);
        stopPanMotion();
        return;
      }
      setPanPosition(position);

      if (Math.abs(velocity) < 0.005 && panPosition >= 0) {
        stopPanMotion();
        return;
      }
      panFrame = requestAnimationFrame(frame);
    }

    if (Math.abs(velocity) >= 0.005 || panPosition < 0)
      panFrame = requestAnimationFrame(frame);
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
        void onReorder(drag.id, drag.order, targetId);
    }
    suppressClick = Boolean(drag?.active || (panning && didDrag));
    if (panning) {
      dragStart = undefined;
      const first = panSamples[0];
      const last = panSamples.at(-1);
      const elapsed = first && last ? last.time - first.time : 0;
      const velocity =
        event.type === 'pointerup' && didDrag && first && last && elapsed > 0
          ? Math.max(
              -2.5,
              Math.min(2.5, (last.position - first.position) / elapsed)
            )
          : 0;
      panSamples = [];
      animatePan(velocity);
    }
    setTimeout(() => (suppressClick = false), 0);
  }

  function cycleStatus(habit: Habit, day: Day) {
    if (suppressClick) return;
    const status = nextStatus(recordStatus(habit, day.key));
    void onChange({ type: 'record', id: habit.id, day: day.key, status });
  }
</script>

<svelte:window
  onpointermove={trackPointer}
  onpointerout={clearPointer}
  onblur={cellEffects.clearHover}
/>

{#if visible.length && days.length}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll the history region directly.) -->
  <div
    class="viewport"
    class:overpulling
    bind:this={viewport}
    role="region"
    aria-label="Daily habit records"
    tabindex="0"
    onpointerdown={(event) => {
      if (event.isPrimary) heldName = undefined;
      startPan(event);
      cellEffects.startPress(event);
    }}
    onpointermove={(event) => {
      if (
        namePress?.pointerId === event.pointerId &&
        Math.max(
          Math.abs(event.clientX - namePress.x),
          Math.abs(event.clientY - namePress.y)
        ) > 5
      )
        cancelNamePress(event);
      pan(event);
    }}
    onpointerup={(event) => {
      cancelNamePress(event);
      cellEffects.releasePress(event);
      endPan(event);
    }}
    onpointercancel={(event) => {
      cancelNamePress(event);
      cellEffects.releasePress(event);
      endPan(event);
    }}
    onclickcapture={(event) => {
      if ((suppressClick || heldName) && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
    }}
    onscroll={(event) => {
      onScroll();
      updateColumns(event.currentTarget.scrollLeft);
      cellEffects.queueMagnification();
    }}
  >
    <table
      aria-colcount={dayCount + 1}
      style:--history-days={dayCount}
      style:--days-before={columnStart}
      style:--days-after={dayCount - columnEnd}
    >
      <colgroup>
        <col class="habit-track-column" />
        <col class="history-before" />
        {#each days as day (day.key)}<col class="day-track-column" />{/each}
        <col class="history-after" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" class="habit-column" aria-colindex="1">
            <span class="sr-only">Habit</span>
          </th>
          <td aria-hidden="true"></td>
          {#each days as day, index (day.key)}
            <th
              scope="col"
              aria-colindex={columnStart + index + 2}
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
          <td aria-hidden="true"></td>
        </tr>
      </thead>
      <tbody bind:this={gridBody}>
        {#each displayed as habit (habit.id)}
          {@const score = scoreFor(habit)}
          <tr
            class="habit-row"
            class:dragging={rowDrag?.active && rowDrag.id === habit.id}
            data-habit-id={habit.id}
          >
            <th scope="row" aria-colindex="1" class="habit-column">
              <a
                class="habit-name flex min-h-8 items-center gap-1.5 py-1"
                draggable={false}
                href={resolve('/habits') +
                  '/?' +
                  new URLSearchParams({ id: habit.id })}
                aria-expanded={expandedHabitId === habit.id}
                aria-keyshortcuts="Shift+F10 ContextMenu"
                onpointerdown={(event) => startNamePress(event, habit)}
                oncontextmenu={(event) => {
                  event.preventDefault();
                  if (
                    namePress ||
                    heldName === event.currentTarget ||
                    (event instanceof PointerEvent &&
                      event.pointerType === 'touch')
                  )
                    return;
                  const point =
                    event.clientX || event.clientY
                      ? { x: event.clientX, y: event.clientY }
                      : undefined;
                  onOpenMenu(event.currentTarget, habit, point);
                }}
                onkeydown={(event) => {
                  if (
                    event.key !== 'ContextMenu' &&
                    !(event.shiftKey && event.key === 'F10')
                  )
                    return;
                  event.preventDefault();
                  onOpenMenu(event.currentTarget, habit);
                }}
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
            </th>
            <td aria-hidden="true"></td>
            {#each days as day, index (day.key)}
              {@const status = recordStatus(habit, day.key)}
              <td
                class:today={day.key === today}
                aria-colindex={columnStart + index + 2}
              >
                <button
                  type="button"
                  class={`record-button ${status}`}
                  aria-label={`${habit.name}, ${day.label}: ${statuses[status]}`}
                  onclick={() => cycleStatus(habit, day)}
                >
                  <span
                    class="record-square"
                    style:--record-default-scale={status === 'unknown'
                      ? unknownDefaultScale
                      : recordedDefaultScale}
                  ></span>
                </button>
              </td>
            {/each}
            <td aria-hidden="true"></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{:else}
  {@render empty()}
{/if}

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
