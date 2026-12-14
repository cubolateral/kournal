<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import { getSettings } from '$lib/settings';
  import { effectScaleForViewport, recordedDefaultScale } from './cellEffects';
  import { coastVelocity, releaseVelocity } from './pan';
  import { onMount, tick } from 'svelte';
  import { getJournal } from './journal';
  import {
    createRecordCanvas,
    observeRecordPalette,
    recordPitch,
    type RecordLabel,
    type RecordMark,
    type Point
  } from './recordCanvas';
  import {
    createRecordInput,
    createRecordEdits,
    recordId
  } from './recordInput';
  import type { Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import {
    habitColors,
    automaticCompletionDays,
    habitGoalProgress,
    recentDays,
    recordStatus,
    statuses,
    type Habit,
    type HabitChange
  } from './model';

  const settings = getSettings();
  const { t } = settings;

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
  const journal = getJournal();

  onMount(async () => {
    const savedLeft = journal.historyScroll();

    if (!savedLeft) return;

    dayCount = Math.max(
      dayCount,
      Math.ceil((savedLeft + window.innerWidth) / recordPitch) + columnBuffer
    );
    await tick();
    if (viewport) viewport.scrollLeft = savedLeft;
  });
  const historyPage = 42;
  const columnBuffer = 8;
  const overpullResistance = 0.55;
  const maxOverpull = 64;
  const columnSettleDuration = 500;

  let dayCount = $state(historyPage);
  let columnStart = $state(0);
  let columnEnd = $state(16);
  let viewport = $state<HTMLDivElement>();
  let gridBody = $state<HTMLTableSectionElement>();
  let canvas = $state<HTMLCanvasElement>();
  let layer = $state<HTMLDivElement>();
  let pixelRatio = $state(1);
  let windowWidth = $state(720);
  let windowHeight = $state(720);
  const effectScale = $derived(
    effectScaleForViewport(windowWidth, windowHeight)
  );
  let left = $state(0);
  let bodyTop = $state(0);
  let clipTop = $state(0);
  let canvasHeight = $state(0);
  let rowBounds = $state<{ top: number; bottom: number }[]>([]);
  let keyboard = $state<{ habitId: string; column: number }>();
  let gridFocused = $state(false);
  let palette = $state({ ink: '', muted: '', unknown: '' });
  const renderer = createRecordCanvas();
  const edits = createRecordEdits(
    (change) => onChange(change),
    renderer.ripple
  );
  const input = createRecordInput(renderer, markPosition, hitMark, (target) => {
    if (!suppressClick && !didDrag) void edits.cycle(target);
  });
  let namePress:
    { pointerId: number; x: number; y: number; timer: number } | undefined;
  let heldName: HTMLAnchorElement | undefined;
  let dragStart: { x: number; pointerId: number } | undefined;
  let panSamples: { position: number; time: number }[] = [];
  let panPosition = 0;
  let rowDrag = $state<RowDrag>();
  let dragOverId = $state<string>();
  let didDrag = false;
  let suppressClick = false;
  let dayWidth = $state(recordPitch);
  const desktop = isTauri();
  const dayLabelFontSize = desktop ? 12 : 10;
  const dayLabelOffset = desktop ? 5 : 0;
  let habitWidth = $state(0);
  let visibleWidth = $state(0);
  let panFrame: number | undefined;
  let scrollSettleTimer: number | undefined;
  let overpullOffset = $state(0);

  const days = $derived(
    today
      ? recentDays(today, columnEnd - columnStart, columnStart).map((day) => ({
          ...day,
          label: settings.date(day.key, { dateStyle: 'full' }),
          weekday: settings.date(day.key, { weekday: 'short' })
        }))
      : []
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

  const keyboardHabit = $derived(
    displayed.find((habit) => habit.id === keyboard?.habitId) ?? displayed[0]
  );
  const keyboardDate = $derived(
    keyboard ? days[keyboard.column - columnStart] : days[0]
  );
  const keyboardId = $derived(
    gridFocused && keyboardHabit && keyboardDate
      ? recordId(keyboardHabit.id, keyboardDate.key)
      : undefined
  );

  $effect(() =>
    observeRecordPalette((colors) => {
      palette = colors;
    })
  );
  $effect(() => {
    const habits = visible;

    edits.observe((id) => habits.find((habit) => habit.id === id));
  });

  $effect(() => {
    if (!viewport || !gridBody) return;

    const observer = new ResizeObserver(measureGrid);

    observer.observe(viewport);
    observer.observe(gridBody);
    for (const row of gridBody.rows) observer.observe(row);

    return () => observer.disconnect();
  });

  $effect(() => {
    // Filtering or reordering can replace rows without changing the table size.
    if (displayed.length && gridBody) measureGrid();
  });

  $effect(() => {
    if (!canvas || !visibleWidth || !canvasHeight || !palette.unknown) return;

    const marks: RecordMark[] = [];
    const labels: RecordLabel[] = [];
    const recordLeft = left - overpullOffset;
    const firstDay = Math.max(
      0,
      Math.floor(recordLeft / dayWidth) - columnStart
    );
    const lastDay = Math.min(
      days.length,
      Math.ceil((recordLeft + visibleWidth) / dayWidth) - columnStart
    );
    const columns = days
      .slice(firstDay, Math.max(firstDay, lastDay))
      .map((day, index) => ({
        day,
        x: (columnStart + firstDay + index + 0.5) * dayWidth - recordLeft
      }));

    if (clipTop < bodyTop) {
      const center = bodyTop / 2 - clipTop + dayLabelOffset;

      for (const { day, x } of columns) {
        const color = day.key === today ? palette.ink : palette.muted;

        labels.push(
          {
            x,
            y: center - (desktop ? 9 : 6),
            text: day.weekday,
            color,
            font: `${dayLabelFontSize}px Hack, monospace`
          },
          {
            x,
            y: center + 6,
            text: String(day.number),
            color,
            font: `bold ${dayLabelFontSize}px Hack, monospace`
          }
        );
      }
    }

    for (const [row, bounds] of rowBounds.entries()) {
      if (bodyTop + bounds.bottom <= clipTop) continue;

      if (bodyTop + bounds.top >= clipTop + canvasHeight) break;

      const habit = displayed[row];

      if (!habit) break;

      const y = bodyTop + (bounds.top + bounds.bottom) / 2 - clipTop;
      const automatic = automaticCompletionDays(
        habit,
        columns.map(({ day }) => day.key)
      );
      for (const { day, x } of columns) {
        const status = recordStatus(habit, day.key);
        const id = recordId(habit.id, day.key);
        const isAutomatic = automatic.has(day.key);
        marks.push({
          id,
          status,
          y,
          x,
          color:
            isAutomatic || status !== 'unknown'
              ? habitColors[habit.color]
              : palette.unknown,
          automatic: isAutomatic,
          outlined: id === keyboardId
        });
      }
    }
    renderer.update({
      canvas,
      width: visibleWidth,
      height: canvasHeight,
      pixelRatio,
      effectScale,
      marks,
      labels,
      reduced: settings.reducedMotion
    });
  });

  function measureGrid() {
    if (!viewport || !gridBody) return;

    const header = viewport.querySelector<HTMLTableRowElement>('thead tr');

    dayWidth = header?.cells[2]?.getBoundingClientRect().width || recordPitch;
    habitWidth = header?.cells[0]?.getBoundingClientRect().width ?? 0;
    const availableWidth = viewport.getBoundingClientRect().width - habitWidth;

    // Fit whole columns so the same snap position aligns both canvas edges.
    visibleWidth =
      Math.max(0, Math.floor(availableWidth / dayWidth)) * dayWidth;
    const body = gridBody.getBoundingClientRect();

    rowBounds = Array.from(gridBody.rows, (row) => {
      const rect = row.getBoundingClientRect();

      return { top: rect.top - body.top, bottom: rect.bottom - body.top };
    });
    updateCanvasBounds();
    left = viewport.scrollLeft;
    updateColumns(left);
  }

  function updateCanvasBounds() {
    if (!viewport || !gridBody) return;

    const bounds = viewport.getBoundingClientRect();

    bodyTop = gridBody.getBoundingClientRect().top - bounds.top;
    // Bound the backing bitmap to the visible rows, with room for moving marks.
    clipTop = Math.max(0, Math.floor(-bounds.top) - recordPitch);
    canvasHeight = Math.max(
      0,
      Math.min(bounds.height, window.innerHeight - bounds.top + recordPitch) -
        clipTop
    );
  }

  function markPosition(event: MouseEvent): Point | undefined {
    const bounds = layer?.getBoundingClientRect();

    if (!bounds) return;

    if (
      event.clientX < bounds.left ||
      event.clientX >= bounds.right ||
      event.clientY < bounds.top + Math.max(0, bodyTop - clipTop) ||
      event.clientY >= bounds.bottom
    )
      return;
    return {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top
    };
  }

  function hitMark(point: Point) {
    const y = point.y + clipTop - bodyTop;
    const row = rowBounds.findIndex(
      (bounds) => y >= bounds.top && y < bounds.bottom
    );
    const habit = displayed[row];
    const x = point.x - overpullOffset;
    const day = days[Math.floor((x + left) / dayWidth) - columnStart];

    if (x >= 0 && habit && day) return { habit, day: day.key };
  }

  function keydown(event: KeyboardEvent) {
    if (event.target !== viewport || !viewport || !keyboardHabit) return;

    gridFocused = true;
    const row = displayed.indexOf(keyboardHabit);
    let column = keyboard?.column ?? Math.floor(left / dayWidth);
    let nextRow = row;

    switch (event.key) {
      case 'ArrowLeft':
        column--;
        break;
      case 'ArrowRight':
        column++;
        break;
      case 'ArrowUp':
        nextRow--;
        break;
      case 'ArrowDown':
        nextRow++;
        break;
      case 'Enter':
      case ' ':
        if (keyboardDate)
          void edits.cycle({ habit: keyboardHabit, day: keyboardDate.key });
        event.preventDefault();

        return;
      default:
        return;
    }
    nextRow = Math.max(0, Math.min(displayed.length - 1, nextRow));
    column = Math.max(0, column);
    keyboard = { habitId: displayed[nextRow].id, column };
    if (column * dayWidth < left) viewport.scrollLeft = column * dayWidth;
    else if ((column + 1) * dayWidth > left + visibleWidth)
      viewport.scrollLeft = (column + 1) * dayWidth - visibleWidth;
    gridBody?.rows[nextRow]?.cells[0].scrollIntoView({
      block: 'nearest',
      inline: 'nearest'
    });
    event.preventDefault();
  }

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
    if (event.pointerType === 'mouse') {
      const habitName =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>('.habit-name')
          : null;

      event.preventDefault();
      (habitName ?? viewport).focus({ preventScroll: true });
    }

    stopPanMotion();
    panPosition = overpullOffset
      ? -overpullOffset / overpullResistance
      : viewport.scrollLeft;
    dragStart = { x: event.clientX, pointerId: event.pointerId };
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
    if (
      namePress?.pointerId === event.pointerId &&
      Math.max(
        Math.abs(event.clientX - namePress.x),
        Math.abs(event.clientY - namePress.y)
      ) > 5
    )
      cancelNamePress(event);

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

    if (!didDrag && Math.abs(distance) > 5) {
      didDrag = true;
      input.cancel();
      renderer.hover();
      viewport.setPointerCapture(event.pointerId);
    }
    if (!didDrag) return;

    event.preventDefault();
    dragStart.x = event.clientX;
    setPanPosition(panPosition - distance);

    panSamples.push({ position: panPosition, time: event.timeStamp });
    while (panSamples.length > 2 && event.timeStamp - panSamples[0].time > 100)
      panSamples.shift();
  }

  function setPanPosition(position: number) {
    if (!viewport) return;

    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const min = settings.reducedMotion ? 0 : -maxOverpull / overpullResistance;

    panPosition = Math.max(min, Math.min(position, max));
    const scrollLeft = Math.max(0, panPosition);

    if (viewport.scrollLeft !== scrollLeft) viewport.scrollLeft = scrollLeft;
    overpullOffset = (scrollLeft - panPosition) * overpullResistance;
  }

  function stopPanMotion() {
    if (panFrame !== undefined) cancelAnimationFrame(panFrame);
    window.clearTimeout(scrollSettleTimer);
    panFrame = undefined;
    scrollSettleTimer = undefined;
  }

  function settleColumn() {
    if (!viewport || !dayWidth) return;

    const start = viewport.scrollLeft;
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const column = Math.min(
      Math.round(start / dayWidth),
      Math.floor(max / dayWidth)
    );
    const target = column * dayWidth;

    if (Math.abs(target - start) < 0.75) return;

    if (settings.reducedMotion) {
      setPanPosition(target);

      return;
    }

    const startedAt = performance.now();

    function frame(time: number) {
      const progress = Math.min(1, (time - startedAt) / columnSettleDuration);
      const eased = 1 - (1 - progress) ** 3;

      setPanPosition(start + (target - start) * eased);
      panFrame = progress < 1 ? requestAnimationFrame(frame) : undefined;
    }

    panFrame = requestAnimationFrame(frame);
  }

  function scheduleColumnSettle() {
    if (dragStart || panFrame !== undefined) return;

    window.clearTimeout(scrollSettleTimer);
    scrollSettleTimer = window.setTimeout(() => {
      scrollSettleTimer = undefined;
      if (!dragStart) settleColumn();
    }, 140);
  }

  function animatePan(velocity: number) {
    stopPanMotion();
    if (!viewport) return;
    if (settings.reducedMotion) {
      overpullOffset = 0;
      settleColumn();

      return;
    }

    if (overpullOffset) {
      const offset = overpullOffset;
      const start = performance.now();

      function settle(time: number) {
        const progress = Math.min(1, (time - start) / 180);

        overpullOffset = offset * (1 - progress) ** 2;
        panFrame = progress < 1 ? requestAnimationFrame(settle) : undefined;
      }

      panFrame = requestAnimationFrame(settle);
      return;
    }

    if (Math.abs(velocity) < 0.005 || (panPosition <= 0 && velocity < 0)) {
      settleColumn();

      return;
    }
    let previousTime = performance.now();

    function frame(time: number) {
      const elapsed = Math.min(time - previousTime, 32);

      previousTime = time;
      velocity = coastVelocity(velocity, elapsed);
      const position = panPosition + velocity * elapsed;

      setPanPosition(Math.max(0, position));
      if (
        position <= 0 ||
        position > panPosition ||
        Math.abs(velocity) < 0.005
      ) {
        stopPanMotion();
        settleColumn();

        return;
      }
      panFrame = requestAnimationFrame(frame);
    }

    panFrame = requestAnimationFrame(frame);
  }

  function endPan(event: PointerEvent) {
    cancelNamePress(event);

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
      const lastSample = panSamples.at(-1);
      const velocity =
        event.type === 'pointerup' &&
        didDrag &&
        lastSample &&
        event.timeStamp - lastSample.time < 100
          ? releaseVelocity(panSamples)
          : 0;
      panSamples = [];

      if (didDrag) animatePan(velocity);
    }
  }

  $effect(() => {
    if (!viewport) return;

    return () => {
      stopPanMotion();
      cancelNamePress();
      overpullOffset = 0;
      input.clear();
      renderer.destroy();
    };
  });
</script>

<svelte:window
  bind:devicePixelRatio={pixelRatio}
  bind:innerWidth={windowWidth}
  bind:innerHeight={windowHeight}
  onscroll={updateCanvasBounds}
  onpointermove={(event) => {
    pan(event);
    if (
      (dragStart?.pointerId === event.pointerId && didDrag) ||
      rowDrag?.active
    )
      renderer.hover();
    else input.move(event);
  }}
  onpointerup={(event) => {
    endPan(event);
    input.end(event);
  }}
  onpointercancel={(event) => {
    endPan(event);
    input.end(event);
  }}
  onblur={input.clear}
/>

{#if visible.length && days.length}
  <div class="relative">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (The history region is one keyboard-operated grid.) -->
    <div
      class="viewport"
      data-history-scroll
      bind:this={viewport}
      role="region"
      aria-label={t(
        'Daily habit records. Arrow keys move, Enter or Space changes status.'
      )}
      onfocus={() => {
        gridFocused = viewport?.matches(':focus-visible') ?? false;
        const first = Math.floor(left / dayWidth);
        const last = Math.ceil((left + visibleWidth) / dayWidth);
        if (
          !keyboard ||
          keyboard.column < first ||
          keyboard.column >= last ||
          !displayed.some((habit) => habit.id === keyboard?.habitId)
        ) {
          keyboard = { habitId: displayed[0].id, column: first };
        }
      }}
      onblur={() => {
        gridFocused = false;
      }}
      onkeydown={keydown}
      oncontextmenu={(event) => {
        const position = markPosition(event);
        if (position && hitMark(position)) event.preventDefault();
      }}
      tabindex="0"
      onpointerdown={(event) => {
        if (!event.isPrimary) return;
        stopPanMotion();
        heldName = undefined;
        didDrag = false;
        suppressClick = false;
        startPan(event);
        input.start(event);
      }}
      onlostpointercapture={(event) => {
        if (event.target === event.currentTarget) endPan(event);
      }}
      onclickcapture={(event) => {
        if ((suppressClick || heldName) && event.detail) {
          suppressClick = false;
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onwheel={stopPanMotion}
      onscroll={(event) => {
        onScroll();
        left = event.currentTarget.scrollLeft;
        input.cancel();
        updateColumns(left);
        scheduleColumnSettle();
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
          {#each days as day (day.key)}
            <col class="day-track-column" />
          {/each}
          <col class="history-after" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" class="habit-column" aria-colindex="1">
              <span class="sr-only">{t('Habit')}</span>
            </th>
            <td aria-hidden="true"></td>
            {#each days as day, index (day.key)}
              <th
                scope="col"
                aria-colindex={columnStart + index + 2}
                class="day-column"
                aria-label={day.label +
                  (day.key === today ? t(' (today)') : '')}
              ></th>
            {/each}
            <td aria-hidden="true"></td>
          </tr>
        </thead>
        <tbody bind:this={gridBody}>
          {#each displayed as habit (habit.id)}
            {@const goal = habitGoalProgress(habit, today)}
            <tr
              class="habit-row"
              class:dragging={rowDrag?.active && rowDrag.id === habit.id}
              style:--habit-color={habitColors[habit.color]}
              style:--goal-diameter={recordPitch * recordedDefaultScale + 'px'}
              data-habit-id={habit.id}
            >
              <th scope="row" aria-colindex="1" class="habit-column">
                <a
                  class="habit-name flex min-h-8 items-center gap-3 py-1"
                  draggable={false}
                  title={habit.name}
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
                    class="goal-progress"
                    aria-hidden="true"
                    style:--goal-progress={goal.scale * 100 + '%'}
                  ></span>
                  <span
                    class="line-clamp-2 min-w-0 text-sm leading-tight font-normal [overflow-wrap:anywhere]"
                  >
                    {habit.name}
                  </span>
                  <span class="sr-only">
                    , {goal.completed} of {goal.target}
                    {goal.period}
                  </span>
                </a>
              </th>
              <td aria-hidden="true" colspan={days.length + 2}></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <div
      class="record-layer"
      bind:this={layer}
      style:left={habitWidth + 'px'}
      style:width={visibleWidth + 'px'}
      style:top={clipTop + 'px'}
      style:height={canvasHeight + 'px'}
    >
      <canvas
        bind:this={canvas}
        aria-hidden="true"
        style:width={visibleWidth + 'px'}
        style:height={canvasHeight + 'px'}
      ></canvas>
    </div>
    {#if gridFocused && keyboardHabit && keyboardDate}
      <span class="sr-only" aria-live="polite">
        {keyboardHabit.name}, {keyboardDate.label}: {t(
          statuses[recordStatus(keyboardHabit, keyboardDate.key)]
        )}
      </span>
    {/if}
  </div>
{:else}
  {@render empty()}
{/if}

<style>
  .viewport {
    overflow-anchor: none;
  }

  .record-layer {
    position: absolute;
    overflow: hidden;
    pointer-events: none;
  }

  .record-layer canvas {
    display: block;
  }

  .habit-name {
    transition: color var(--motion-feedback);
  }

  .goal-progress {
    display: block;
    width: var(--goal-diameter);
    height: var(--goal-diameter);
    flex: none;
    border-radius: 50%;
    background: conic-gradient(
      var(--habit-color) 0 var(--goal-progress),
      color-mix(in srgb, var(--habit-color) 25%, transparent)
        var(--goal-progress) 100%
    );
    transition: --goal-progress var(--motion-feedback);
  }

  .habit-name:hover,
  .habit-name:focus-visible {
    color: var(--habit-color);
  }
</style>
