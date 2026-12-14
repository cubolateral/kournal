<script lang="ts">
  import { getSettings } from '$lib/settings';
  import { effectScaleForViewport } from '../cellEffects';
  import { onDestroy, onMount, tick } from 'svelte';
  import { getJournal } from '../journal';
  import {
    createRecordCanvas,
    observeRecordPalette,
    recordPitch as pitch,
    type Point,
    type RecordLabel,
    type RecordMark
  } from '../recordCanvas';
  import {
    createRecordEdits,
    createRecordInput,
    recordId
  } from '../recordInput';
  import {
    automaticCompletionDays,
    habitColors,
    recordStatus,
    statuses,
    type Habit,
    type HabitChange
  } from '../model';
  import { pan } from '../pan';
  import { dateKey, dayNumber, weekdayIndex } from './statistics';

  const settings = getSettings();
  const { t } = settings;

  function formatDate(day: number, options?: Intl.DateTimeFormatOptions) {
    return settings.date(dateKey(day), options);
  }

  let {
    habit,
    today,
    onChange
  }: {
    habit: Habit;
    today: string;
    onChange: (change: HabitChange) => Promise<boolean>;
  } = $props();
  const journal = getJournal();
  onMount(async () => {
    const savedLeft = journal.historyScroll(habit.id);

    if (!savedLeft) return;

    left = savedLeft;
    await tick();
    if (viewport) viewport.scrollLeft = savedLeft;
  });

  const weekdays = $derived(
    Array.from({ length: 7 }, (_, index) =>
      settings.date(dateKey(3 + settings.journal.firstDay + index), {
        weekday: 'narrow'
      })
    )
  );
  const headerHeight = 32;
  const height = headerHeight + 7 * pitch;
  const last = $derived(dayNumber(today));
  const weekStart = $derived(
    last - ((weekdayIndex(last) + 8 - settings.journal.firstDay) % 7)
  );
  const color = $derived(habitColors[habit.color]);

  let canvas = $state<HTMLCanvasElement>();
  let viewport = $state<HTMLDivElement>();
  let width = $state(0);
  let left = $state(0);
  let pixelRatio = $state(1);
  let windowWidth = $state(720);
  let windowHeight = $state(720);
  let activePointer: number | undefined;
  let scrollSettleTimer: number | undefined;
  let settleFrame: number | undefined;
  const effectScale = $derived(
    effectScaleForViewport(windowWidth, windowHeight)
  );
  let keyboardDay = $state<number>();
  let palette = $state({ ink: '', muted: '', unknown: '', page: '' });
  const scrollWidth = $derived(
    Math.ceil((left + width) / pitch) * pitch + 16 * pitch
  );
  const visibleColumns = $derived(
    Math.floor(Math.max(0, width - pitch) / pitch)
  );
  const edgeRight = $derived(pitch + visibleColumns * pitch);
  const firstColumn = $derived(Math.floor(left / pitch));
  const lastColumn = $derived(Math.ceil((left + width) / pitch));
  const weeks = $derived.by(() => {
    if (!Number.isFinite(weekStart)) return [];

    return Array.from({ length: lastColumn - firstColumn + 1 }, (_, index) => {
      const column = firstColumn + index;
      const week = weekStart - column * 7;
      const day = Number(dateKey(week).slice(-2));
      const number = String(day);
      const month =
        column === 0 || day <= 7 ? formatDate(week, { month: 'short' }) : '';
      return { column, week, number, month };
    });
  });
  const cursor = $derived(keyboardDay ?? last);
  const columnSettleDuration = 500;

  const renderer = createRecordCanvas();
  const edits = createRecordEdits(
    (change) => onChange(change),
    renderer.ripple
  );
  const input = createRecordInput(
    renderer,
    position,
    (point) => {
      const day = dateAt(point);

      return day === undefined ? undefined : { habit, day: dateKey(day) };
    },
    edits.cycle
  );

  $effect(() =>
    observeRecordPalette((value) => {
      palette = value;
    })
  );
  $effect(() => {
    const currentHabit = habit;

    edits.observe(() => currentHabit);
  });

  $effect(() => {
    if (!canvas || !width || !palette.page) return;

    const marks: RecordMark[] = [];
    const labels: RecordLabel[] = [];
    const colors = palette;
    const font = '11.2px Hack, monospace';
    const automatic = automaticCompletionDays(
      habit,
      weeks.flatMap(({ week }) => weekdays.map((_, row) => dateKey(week + row)))
    );
    for (const { column, week, number, month } of weeks) {
      const x = (column + 1.5) * pitch - left;

      if (month)
        labels.push({
          x,
          y: 8,
          text: month,
          font,
          color: colors.muted
        });
      labels.push({
        x,
        y: 24,
        text: number,
        font,
        color: colors.muted
      });
      for (const [row] of weekdays.entries()) {
        const day = week + row;
        const key = dateKey(day);
        const status = recordStatus(habit, key);
        const isAutomatic = automatic.has(key);
        marks.push({
          id: recordId(habit.id, key),
          x,
          y: headerHeight + (row + 0.5) * pitch,
          status,
          color: isAutomatic || status !== 'unknown' ? color : colors.unknown,
          automatic: isAutomatic,
          outlined: day === keyboardDay
        });
      }
    }

    renderer.update({
      canvas,
      width,
      height,
      pixelRatio,
      effectScale,
      marks,
      labels,
      reduced: settings.reducedMotion,
      edgeLeft: pitch,
      edgeRight,
      drawOverlay(context) {
        context.font = font;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = colors.page;
        context.fillRect(0, 0, pitch, height);
        context.fillStyle = colors.muted;
        for (const [row, weekday] of weekdays.entries()) {
          context.fillText(
            weekday,
            pitch / 2,
            headerHeight + (row + 0.5) * pitch
          );
        }
      }
    });
  });

  function position(event: PointerEvent): Point | undefined {
    const bounds = canvas?.getBoundingClientRect();

    if (!bounds) return;

    const x = event.clientX - bounds.left,
      y = event.clientY - bounds.top;
    if (x >= 0 && x < width && y >= 0 && y < height) return { x, y };
  }

  function dateAt(point: Point) {
    if (point.x < pitch || point.y < headerHeight) return;

    const column = Math.floor((point.x + left - pitch) / pitch);
    const day =
      weekStart - column * 7 + Math.floor((point.y - headerHeight) / pitch);
    if (day <= last) return day;
  }

  function keydown(event: KeyboardEvent) {
    const offsets: Record<string, number> = {
      ArrowLeft: 7,
      ArrowRight: -7,
      ArrowUp: -1,
      ArrowDown: 1
    };
    const offset = offsets[event.key];
    if (offset) {
      keyboardDay = Math.min(last, cursor + offset);
      const column = Math.floor((weekStart - keyboardDay + 6) / 7);
      const x = (column + 1) * pitch;
      if (x < left + pitch) viewport!.scrollLeft = x - pitch;
      else if (x + pitch > left + width)
        viewport!.scrollLeft = x + pitch - width;
    } else if (event.key === 'Enter' || event.key === ' ') {
      void edits.cycle({ habit, day: dateKey(cursor) });
    } else return;
    event.preventDefault();
  }

  function cancelColumnSettle() {
    window.clearTimeout(scrollSettleTimer);
    if (settleFrame !== undefined) cancelAnimationFrame(settleFrame);
    scrollSettleTimer = undefined;
    settleFrame = undefined;
  }

  function settleColumn() {
    if (!viewport) return;

    const start = viewport.scrollLeft;
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const target = Math.max(
      0,
      Math.min(
        Math.round(start / pitch) * pitch,
        Math.floor(max / pitch) * pitch
      )
    );

    if (Math.abs(target - start) < 0.75) return;

    if (settings.reducedMotion) {
      viewport.scrollLeft = target;
      left = target;

      return;
    }

    const startedAt = performance.now();

    function frame(time: number) {
      if (!viewport) return;

      const progress = Math.min(1, (time - startedAt) / columnSettleDuration);
      const eased = 1 - (1 - progress) ** 3;

      viewport.scrollLeft = start + (target - start) * eased;
      left = viewport.scrollLeft;
      settleFrame = progress < 1 ? requestAnimationFrame(frame) : undefined;
    }

    settleFrame = requestAnimationFrame(frame);
  }

  function scheduleColumnSettle() {
    if (activePointer !== undefined) return;

    window.clearTimeout(scrollSettleTimer);
    scrollSettleTimer = window.setTimeout(() => {
      scrollSettleTimer = undefined;
      settleColumn();
    }, 140);
  }

  function beginPan(event: PointerEvent) {
    if (!event.isPrimary) return;

    activePointer = event.pointerId;
    cancelColumnSettle();
  }

  function endPan(event: PointerEvent) {
    if (activePointer !== event.pointerId) return;

    activePointer = undefined;
    scheduleColumnSettle();
  }

  onDestroy(() => {
    cancelColumnSettle();
    input.clear();
    renderer.destroy();
  });
</script>

<svelte:window
  bind:devicePixelRatio={pixelRatio}
  bind:innerWidth={windowWidth}
  bind:innerHeight={windowHeight}
  onpointermove={input.move}
  onpointerup={(event) => {
    input.end(event);
    endPan(event);
  }}
  onpointercancel={(event) => {
    input.end(event);
    endPan(event);
  }}
  onblur={input.clear}
/>

<section>
  <h2>{t('Calendar')}</h2>
  <div
    class="mt-3 overflow-x-auto select-none [scrollbar-width:none]"
    data-history-scroll
    bind:this={viewport}
    bind:clientWidth={width}
    use:pan
    onwheel={cancelColumnSettle}
    onscroll={(event) => {
      left = event.currentTarget.scrollLeft;
      input.cancel();
      scheduleColumnSettle();
    }}
  >
    <div style:width={scrollWidth + 'px'}>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (The canvas is one keyboard-operated calendar.) -->
      <canvas
        class="sticky left-0 block focus-visible:outline-offset-[-2px]"
        bind:this={canvas}
        style:-webkit-touch-callout="none"
        style:width={width + 'px'}
        style:height={height + 'px'}
        tabindex="0"
        aria-label={t(
          'Habit calendar. Arrow keys move, Enter or Space changes status.'
        )}
        onkeydown={keydown}
        onpointerdown={(event) => {
          beginPan(event);
          keyboardDay = undefined;
          input.start(event);
        }}
        oncontextmenu={(event) => event.preventDefault()}
        onblur={() => (keyboardDay = undefined)}
      ></canvas>
    </div>
  </div>
  <span class="sr-only" aria-live="polite">
    {formatDate(cursor, { dateStyle: 'full' })} · {t(
      statuses[recordStatus(habit, dateKey(cursor))]
    )}
  </span>
</section>
