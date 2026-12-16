<script lang="ts">
  import { getSettings } from '$lib/settings';
  import { resolve } from '$app/paths';
  import { onMount, untrack } from 'svelte';
  import { getJournal } from '$lib/habits/journal';
  import { habitColors, type Habit } from '$lib/habits/model';
  import { dayNumber, dateKey, monthStart } from '$lib/habits/stats/statistics';
  import {
    circleScale,
    effectScaleForViewport,
    recordedCircleRadius,
    recordedDefaultScale,
    selectedPressDuration,
    selectedPressProgress,
    selectedPressScale,
    selectedReleaseDuration,
    springResponse,
    selectionGap,
    selectionLineWidth,
    stepSpring,
    unknownDefaultScale,
    unknownReach
  } from '$lib/habits/cellEffects';

  const settings = getSettings();
  const { t } = settings;
  let { initialView }: { initialView: 'year' | 'life' } = $props();

  const journal = getJournal();
  const canvasBleedX = 28;
  const canvasBleedY = 28;
  const dragThreshold = 12;

  const lifeWeeks = $derived(settings.journal.lifeSpan * 52);

  function formatDate(day: number, options?: Intl.DateTimeFormatOptions) {
    return settings.date(dateKey(day), options);
  }
  const monthsInYear = 12;
  const daysInGrid = 31;
  const labelSize = 24;
  const lifeMinPitch = 5;
  const yearCompactPitch = 17;
  const yearWidePitch = 22;
  const yearMinHabitScale = 0.4;
  const yearMaxHabitScale = 0.75;
  const filterDuration = 240;
  const view = $derived(initialView);

  type Point = { x: number; y: number };

  let canvas = $state<HTMLCanvasElement>();
  let columnLabels = $state<HTMLDivElement>();
  let rowLabels = $state<HTMLDivElement>();
  let layoutWidth = $state(0);
  let gridWidth = $state(0);
  let gridHeight = $state(0);
  let pixelRatio = $state(1);
  let windowWidth = $state(720);
  let windowHeight = $state(720);
  const effectScale = $derived(
    effectScaleForViewport(windowWidth, windowHeight)
  );
  let palette = $state({ ink: '', unknown: '' });
  let selectedDay = $state<number>();
  let hiddenHabits = $state(new Set<string>());

  type HabitSnapshot = { days: Map<number, Habit[]>; total: number };
  type WeightedSnapshot = { snapshot: HabitSnapshot; weight: number };
  let filterTransition: { from: WeightedSnapshot[]; start: number } | undefined;
  let pointer: Point | undefined;
  let lastDrawnPointer: Point | undefined;
  let releasedDrag: Point | undefined;
  type Sweep = { position: Point; previous: Point };
  const touches = new Map<
    number,
    Sweep & { start: Point; dragging: boolean }
  >();
  const releasedTouches: Sweep[] = [];
  let restingDots: HTMLCanvasElement | undefined;
  let gesture:
    | { id: number; start: Point; index: number | undefined; dragging: boolean }
    | undefined;
  let press:
    | { index: number; start: number; from: number; releasing: boolean }
    | undefined;
  const offsets = new Map<
    number,
    { x: number; y: number; vx: number; vy: number }
  >();
  let animationFrame: number | undefined;
  let previousFrame = 0;
  let previousYearLandscape = false;

  const legendWidth = $derived(
    Math.min(224, Math.max(116, windowWidth * 0.19))
  );
  const legendGap = $derived(Math.min(20, Math.max(10, windowWidth * 0.02)));
  const sidebarBleed = $derived(Math.min(canvasBleedX, windowWidth * 0.045));
  const stackedBleed = $derived(Math.min(canvasBleedX, windowWidth * 0.035));
  const sidebarGridWidth = $derived(
    layoutWidth - legendWidth - legendGap - labelSize - sidebarBleed * 2
  );
  // Keep enough room between two-digit labels before placing the legend beside 31 columns.
  const yearLandscape = $derived(
    view === 'year' && sidebarGridWidth >= daysInGrid * yearWidePitch
  );
  const yearSidebar = $derived(
    view === 'year' && sidebarGridWidth >= monthsInYear * 16
  );
  const today = $derived(dayNumber(journal.today));
  const year = $derived(Number(journal.today.slice(0, 4)));
  const yearStart = $derived(dayNumber(`${year}-01-01`));
  const nextYearStart = $derived(dayNumber(`${year + 1}-01-01`));
  const yearMonths = $derived(
    Array.from({ length: monthsInYear }, (_, month) =>
      monthStart(yearStart, month)
    )
  );
  const yearDays = $derived(
    Array.from({ length: monthsInYear * daysInGrid }, (_, index) => {
      const month = yearLandscape
        ? Math.floor(index / daysInGrid)
        : index % monthsInYear;
      const day = yearLandscape
        ? index % daysInGrid
        : Math.floor(index / monthsInYear);
      const date = yearMonths[month] + day;

      return date < (yearMonths[month + 1] ?? nextYearStart) ? date : undefined;
    })
  );
  const birthDay = $derived(dayNumber(settings.journal.birthDate));
  const units = $derived(view === 'year' ? yearDays.length : lifeWeeks);
  const total = $derived(
    view === 'year' ? nextYearStart - yearStart : lifeWeeks
  );
  const elapsed = $derived(
    view === 'year'
      ? today - yearStart + 1
      : Math.min(lifeWeeks, Math.max(0, Math.floor((today - birthDay) / 7) + 1))
  );
  const remaining = $derived(total - elapsed);
  const percentage = $derived(Math.round((elapsed / total) * 100));
  const viewTitle = $derived(view === 'year' ? String(year) : t('Life'));
  const lifeSummary = $derived(
    t('{elapsed} / {total} weeks · {percentage}%', {
      elapsed: elapsed.toLocaleString(settings.locale),
      total: lifeWeeks.toLocaleString(settings.locale),
      percentage
    })
  );
  const repulsionReachPx = $derived(
    settings.reducedMotion ? 0 : unknownReach * effectScale
  );
  const repulsionForcePx = $derived(repulsionReachPx / 4);
  const bleedX = $derived(
    view === 'life'
      ? Math.min(canvasBleedX, gridWidth * 0.12)
      : yearSidebar
        ? sidebarBleed
        : stackedBleed
  );
  const bleedY = $derived(
    view === 'year' ? bleedX : Math.min(canvasBleedY, gridHeight * 0.12)
  );
  const labelSpace = $derived(view === 'year' ? labelSize : 0);
  const availableWidth = $derived(
    Math.max(0, gridWidth - bleedX * 2 - labelSpace)
  );
  const availableHeight = $derived(
    Math.max(0, gridHeight - bleedY * 2 - labelSpace)
  );
  const lifeGridMinHeight = $derived(
    view === 'life' && availableWidth >= lifeMinPitch
      ? Math.ceil(units / Math.floor(availableWidth / lifeMinPitch)) *
          lifeMinPitch +
          canvasBleedY * 2
      : 0
  );
  const homeCellPitch = recordedCircleRadius * 2;
  const columns = $derived.by(() => {
    if (view === 'year') return yearLandscape ? daysInGrid : monthsInYear;

    if (availableWidth <= 0 || availableHeight <= 0) return 1;

    const preferred = Math.max(1, Math.floor(availableWidth / homeCellPitch));

    if (Math.ceil(units / preferred) * homeCellPitch <= availableHeight)
      return Math.min(units, preferred);

    const balanced = Math.sqrt((units * availableWidth) / availableHeight);
    const fit = (count: number) =>
      Math.min(
        availableWidth / count,
        availableHeight / Math.ceil(units / count)
      );
    const floor = Math.max(1, Math.min(units, Math.floor(balanced)));
    const ceil = Math.min(units, floor + 1);

    return fit(floor) >= fit(ceil) ? floor : ceil;
  });
  const rows = $derived(Math.ceil(units / columns));
  // Year can scroll with the page. Keep a usable pitch on short screens instead
  // of shrinking the dates to fit above the navigation and habit filters.
  const yearPitch = $derived(
    Math.min(
      yearLandscape ? 30 : 24,
      Math.max(
        yearLandscape ? yearWidePitch : yearCompactPitch,
        (windowHeight - (yearLandscape ? 152 : 180)) / rows
      )
    )
  );
  const cell = $derived(
    Math.min(
      homeCellPitch,
      availableWidth / columns,
      view === 'year' ? yearPitch : availableHeight / rows
    )
  );
  const mapWidth = $derived(columns * cell);
  const dotRadius = $derived(Math.min(recordedCircleRadius, cell / 2));
  const canvasLeft = $derived(
    view === 'year' ? 0 : dotRadius * recordedDefaultScale - cell / 2 - bleedX
  );
  const height = $derived(rows * cell);
  const canvasWidth = $derived(mapWidth + bleedX * 2);
  const canvasHeight = $derived(height + bleedY * 2);
  const paddingX = $derived(Math.max(0, repulsionForcePx * 1.5 - bleedX));
  const paddingY = $derived(Math.max(0, repulsionForcePx * 1.5 - bleedY));
  const surfaceWidth = $derived(canvasWidth + paddingX * 2);
  const surfaceHeight = $derived(canvasHeight + paddingY * 2);
  const bitmapWidth = $derived(
    Math.round(surfaceWidth * Math.min(pixelRatio, 3))
  );
  const bitmapHeight = $derived(
    Math.round(surfaceHeight * Math.min(pixelRatio, 3))
  );
  const selectionStroke = $derived(selectionLineWidth(cell));
  const selectedDate = $derived(
    selectedDay === undefined ? undefined : dateAt(selectedDay)
  );
  const selectedMonthStart = $derived(
    selectedDate === undefined ? undefined : monthStart(selectedDate)
  );
  const selectedDayNumber = $derived(
    selectedDate === undefined
      ? undefined
      : Number(dateKey(selectedDate).slice(-2))
  );
  const orderedHabits = $derived(
    [...journal.habits].sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        a.order.localeCompare(b.order) ||
        a.id.localeCompare(b.id)
    )
  );
  const activeHabits = $derived(
    view === 'year'
      ? orderedHabits.filter((habit) => !hiddenHabits.has(habit.id))
      : []
  );
  const habitSnapshot = $derived.by((): HabitSnapshot => {
    const days = new Map<number, Habit[]>();

    for (const habit of activeHabits) {
      for (const [key, status] of Object.entries(habit.records)) {
        if (status !== 'done' || !key.startsWith(`${year}-`)) continue;

        const date = dayNumber(key);
        const completed = days.get(date);
        if (completed) completed.push(habit);
        else days.set(date, [habit]);
      }
    }

    return { days, total: activeHabits.length };
  });

  function snapshotWeights(time: number): WeightedSnapshot[] {
    const target = { snapshot: habitSnapshot, weight: 1 };

    if (!filterTransition || settings.reducedMotion) return [target];

    const progress = Math.max(
      0,
      Math.min(1, (time - filterTransition.start) / filterDuration)
    );

    if (progress >= 1) return [target];

    const eased = progress ** 2 * (3 - 2 * progress);

    return [
      ...filterTransition.from
        .map(({ snapshot, weight }) => ({
          snapshot,
          weight: weight * (1 - eased)
        }))
        .filter(({ weight }) => weight > 0.001),
      { ...target, weight: eased }
    ];
  }

  function toggleHabit(id: string) {
    const time = performance.now();

    filterTransition = settings.reducedMotion
      ? undefined
      : { from: snapshotWeights(time), start: time };
    const next = new Set(hiddenHabits);

    if (!next.delete(id)) next.add(id);
    hiddenHabits = next;
    requestDraw();
  }

  function dateAt(index: number) {
    return view === 'year' ? yearDays[index] : birthDay + index * 7;
  }

  function dotScale(distance: number, unknown: boolean) {
    return circleScale(
      distance,
      unknown ? 'unknown' : 'done',
      repulsionReachPx
    );
  }

  function habitScaleBonus(snapshot: HabitSnapshot, date: number) {
    if (date > today) return unknownDefaultScale;

    if (snapshot.total === 0) return yearMaxHabitScale;

    const proportion = (snapshot.days.get(date)?.length ?? 0) / snapshot.total;

    return (
      yearMinHabitScale + (yearMaxHabitScale - yearMinHabitScale) * proportion
    );
  }

  function dayBaseScale(snapshots: WeightedSnapshot[], date: number) {
    if (view === 'life') return dotScale(Infinity, date > today);

    return snapshots.reduce(
      (sum, { snapshot, weight }) =>
        sum + habitScaleBonus(snapshot, date) * weight,
      0
    );
  }

  function requestDraw() {
    if (animationFrame === undefined)
      animationFrame = requestAnimationFrame(draw);
  }

  // The grid itself is the spatial index. Intersect each row's band with the sweep.

  function addNearbyDays(
    days: Set<number>,
    start: Point,
    end: Point,
    reach: number
  ) {
    const firstRow = Math.max(
      0,
      Math.floor((Math.min(start.y, end.y) - reach) / cell)
    );
    const lastRow = Math.min(
      rows - 1,
      Math.floor((Math.max(start.y, end.y) + reach) / cell)
    );

    const dy = end.y - start.y;
    const dx = end.x - start.x;
    for (let row = firstRow; row <= lastRow; row++) {
      const y = (row + 0.5) * cell;
      const minY = y - reach;
      const maxY = y + reach;

      if (dy === 0 && (start.y < minY || start.y > maxY)) continue;

      const first =
        dy === 0 ? 0 : Math.max(0, ((dy > 0 ? minY : maxY) - start.y) / dy);
      const last =
        dy === 0 ? 1 : Math.min(1, ((dy > 0 ? maxY : minY) - start.y) / dy);
      if (first > last) continue;

      const firstX = start.x + first * dx;
      const lastX = start.x + last * dx;
      const from = Math.max(
        0,
        Math.floor((Math.min(firstX, lastX) - reach) / cell)
      );
      const to = Math.min(
        columns - 1,
        Math.floor((Math.max(firstX, lastX) + reach) / cell)
      );

      for (let column = from; column <= to; column++) {
        const day = row * columns + column;

        if (day < units) days.add(day);
      }
    }
  }

  function drawDots(context: CanvasRenderingContext2D, paths: Path2D[]) {
    context.fillStyle = palette.ink;
    context.fill(paths[0]);
    context.fillStyle = baseDotColor(true);
    context.fill(paths[1]);
  }

  function baseDotColor(unknown: boolean) {
    return unknown ? palette.unknown : palette.ink;
  }

  function habitPaint(
    context: CanvasRenderingContext2D,
    habits: Habit[],
    x: number,
    y: number,
    radius: number
  ) {
    if (habits.length === 1) return habitColors[habits[0].color];

    const gradient = context.createLinearGradient(x - radius, y, x + radius, y);

    habits.forEach((habit, index) => {
      gradient.addColorStop(
        (index + 0.5) / habits.length,
        habitColors[habit.color]
      );
    });

    return gradient;
  }

  function drawHabitDot(
    context: CanvasRenderingContext2D,
    habits: Habit[],
    x: number,
    y: number,
    radius: number
  ) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = habitPaint(context, habits, x, y, radius);
    context.fill();
  }

  function paintDay(
    context: CanvasRenderingContext2D,
    snapshots: WeightedSnapshot[],
    date: number,
    x: number,
    y: number,
    radius: number,
    outline = false
  ) {
    context.beginPath();
    context.arc(
      x,
      y,
      radius + (outline ? selectionGap + selectionStroke / 2 : 0),
      0,
      Math.PI * 2
    );
    let totalWeight = 0;

    for (const { snapshot, weight } of snapshots) {
      if (!weight) continue;

      totalWeight += weight;
      const habits = snapshot.days.get(date);
      const paint = habits
        ? habitPaint(context, habits, x, y, radius)
        : baseDotColor(date > today);
      context.globalAlpha = weight / totalWeight;
      if (outline) {
        context.strokeStyle = paint;
        context.lineWidth = selectionStroke;
        context.stroke();
      } else {
        context.fillStyle = paint;
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function addDot(path: Path2D, x: number, y: number, radius: number) {
    path.moveTo(x + radius, y);
    path.arc(x, y, radius, 0, Math.PI * 2);
  }

  function setGridTransform(context: CanvasRenderingContext2D) {
    const scaleX = bitmapWidth / surfaceWidth;
    const scaleY = bitmapHeight / surfaceHeight;
    context.setTransform(
      scaleX,
      0,
      0,
      scaleY,
      (bleedX + paddingX) * scaleX,
      (bleedY + paddingY) * scaleY
    );
  }

  function cacheRestingDots() {
    const layer = document.createElement('canvas');

    layer.width = bitmapWidth;
    layer.height = bitmapHeight;
    const context = layer.getContext('2d');

    if (!context) return;

    setGridTransform(context);
    const paths = [new Path2D(), new Path2D()];
    const knownRadius = dotRadius * dotScale(Infinity, false);
    const unknownRadius = dotRadius * dotScale(Infinity, true);

    for (let day = 0; day < units; day++) {
      const date = dateAt(day);

      if (date === undefined) continue;

      const unknown = date > today;
      const x = ((day % columns) + 0.5) * cell;
      const y = (Math.floor(day / columns) + 0.5) * cell;
      const radius =
        dotRadius *
        dayBaseScale([{ snapshot: habitSnapshot, weight: 1 }], date);
      const habits = habitSnapshot.days.get(date);

      if (habits) drawHabitDot(context, habits, x, y, radius);
      else addDot(paths[Number(unknown)], x, y, radius);
    }
    drawDots(context, paths);

    return layer;
  }

  function draw(time: number) {
    animationFrame = undefined;
    const surface = canvas;

    if (!surface || !cell || !bitmapWidth || !bitmapHeight) return;

    if (surface.width !== bitmapWidth) surface.width = bitmapWidth;
    if (surface.height !== bitmapHeight) surface.height = bitmapHeight;

    const delta = previousFrame
      ? Math.max(0, Math.min((time - previousFrame) / 1000, 0.032))
      : 1 / 60;
    previousFrame = time;
    let moving = false;

    const end = releasedDrag ?? (gesture?.dragging ? pointer : undefined);
    const activeTouches = [...touches.values()].filter(
      (touch) => touch.dragging
    );
    const sweeps = [...activeTouches, ...releasedTouches];
    if (end) sweeps.push({ position: end, previous: lastDrawnPointer ?? end });

    const days = new Set(offsets.keys());
    const trajectories = sweeps.map(({ previous: start, position: end }) => {
      const pathX = end.x - start.x;
      const pathY = end.y - start.y;
      const length = Math.hypot(pathX, pathY);

      addNearbyDays(days, start, end, repulsionReachPx);

      return {
        start,
        length,
        directionX: length ? pathX / length : 0,
        directionY: length ? pathY / length : 0
      };
    });
    if (pointer) addNearbyDays(days, pointer, pointer, repulsionReachPx);
    releasedDrag = undefined;
    releasedTouches.length = 0;
    for (const touch of activeTouches) touch.previous = touch.position;

    const pressIndex = press?.index;
    const pressedScale = pressScaleAt(time);
    if (press) {
      const duration = press.releasing
        ? selectedReleaseDuration
        : selectedPressDuration;
      if (time - press.start < duration) moving = true;
      else if (press.releasing) press = undefined;
    }

    function offsetFor(index: number, x: number, y: number) {
      let targetX = 0;
      let targetY = 0;
      let elapsed = delta;

      for (const {
        start,
        length: pathLength,
        directionX,
        directionY
      } of trajectories) {
        const along = (x - start.x) * directionX + (y - start.y) * directionY;
        const closest = Math.min(pathLength, Math.max(0, along));
        let dx = x - (start.x + directionX * closest);
        let dy = y - (start.y + directionY * closest);
        const distance = Math.hypot(dx, dy);

        if (distance < repulsionReachPx) {
          const proximity = 1 - distance / repulsionReachPx;
          const force = repulsionForcePx * proximity ** 2 * (3 - 2 * proximity);

          // Pick a consistent side when the sweep crosses a center directly.
          if (distance < 0.01 && pathLength > 0) {
            const side =
              directionX < 0 || (directionX === 0 && directionY < 0) ? -1 : 1;
            dx = -directionY * side;

            dy = directionX * side;
            targetX += dx * force;
            targetY += dy * force;
          } else if (distance > 0) {
            targetX += (dx / distance) * force;
            targetY += (dy / distance) * force;
          }
          // A fast pass may reach a dot for only one frame.
          if (closest < pathLength) elapsed = Math.max(delta, 0.032);
        }
      }

      if (trajectories.length > 1) {
        const strength = Math.hypot(targetX, targetY);

        if (strength > repulsionForcePx) {
          targetX *= repulsionForcePx / strength;
          targetY *= repulsionForcePx / strength;
        }
      }

      let offset = offsets.get(index);

      if (!offset) {
        if (!targetX && !targetY) return;

        offset = { x: 0, y: 0, vx: 0, vy: 0 };
        offsets.set(index, offset);
      }
      [offset.x, offset.vx] = stepSpring(offset.x, offset.vx, targetX, elapsed);
      [offset.y, offset.vy] = stepSpring(offset.y, offset.vy, targetY, elapsed);

      if (
        Math.abs(offset.x - targetX) +
          Math.abs(offset.y - targetY) +
          Math.abs(offset.vx) +
          Math.abs(offset.vy) >
        0.02
      ) {
        moving = true;

        return offset;
      }
      if (!targetX && !targetY) {
        offsets.delete(index);

        return;
      }

      return offset;
    }

    function scaleForDay(
      day: number,
      x: number,
      y: number,
      unknown: boolean,
      date: number,
      snapshots: WeightedSnapshot[]
    ) {
      let distance = pointer
        ? Math.hypot(x - pointer.x, y - pointer.y)
        : Infinity;
      for (const { position } of activeTouches)
        distance = Math.min(
          distance,
          Math.hypot(x - position.x, y - position.y)
        );

      const baseScale = dayBaseScale(snapshots, date);
      const proximity =
        dotScale(distance, unknown) - dotScale(Infinity, unknown);
      return (baseScale + proximity) * (day === pressIndex ? pressedScale : 1);
    }

    function drawLabels(labels: HTMLDivElement, isRow: boolean) {
      for (let slot = 0; slot < labels.children.length; slot++) {
        const label = labels.children[slot] as HTMLElement;
        const index = units + (isRow ? columns : 0) + slot;
        const along = (slot + 0.5) * cell;
        const across = -labelSize / 2;
        const offset = offsetFor(
          index,
          isRow ? across : along,
          isRow ? along : across
        );
        const scale = index === pressIndex ? pressedScale : 1;
        const transform =
          offset || scale !== 1
            ? `translate(${offset?.x ?? 0}px, ${offset?.y ?? 0}px) scale(${scale})`
            : '';
        if (label.style.transform !== transform)
          label.style.transform = transform;
      }
    }

    if (view === 'year' && columnLabels && rowLabels) {
      drawLabels(columnLabels, false);
      drawLabels(rowLabels, true);
    }

    const context = surface.getContext('2d');
    if (!context || !restingDots) return;

    const snapshots = snapshotWeights(time);
    const filtering = snapshots.length > 1;
    if (filtering) moving = true;
    else filterTransition = undefined;
    context.resetTransform();
    context.clearRect(0, 0, bitmapWidth, bitmapHeight);
    if (!filtering) context.drawImage(restingDots, 0, 0);
    setGridTransform(context);

    if (filtering) for (let day = 0; day < units; day++) days.add(day);
    if (pressIndex !== undefined) days.add(pressIndex);
    const erased = new Path2D();
    const paths = [new Path2D(), new Path2D()];
    const habitDots: { date: number; x: number; y: number; radius: number }[] =
      [];
    const radius = dotRadius;
    for (const day of days) {
      if (day >= units) continue;

      const date = dateAt(day);
      if (date === undefined) continue;

      const x = ((day % columns) + 0.5) * cell;
      const y = (Math.floor(day / columns) + 0.5) * cell;
      const offset = offsetFor(day, x, y);
      const centerX = x + (offset?.x ?? 0);
      const centerY = y + (offset?.y ?? 0);
      const unknown = date > today;
      const scale = scaleForDay(
        day,
        centerX,
        centerY,
        unknown,
        date,
        snapshots
      );
      if (!filtering && !offset && scale === dayBaseScale(snapshots, date))
        continue;

      if (!filtering) erased.rect(x - cell / 2, y - cell / 2, cell, cell);
      if (snapshots.some(({ snapshot }) => snapshot.days.has(date)))
        habitDots.push({
          date,
          x: centerX,
          y: centerY,
          radius: radius * scale
        });
      else addDot(paths[Number(unknown)], centerX, centerY, radius * scale);
    }

    context.globalCompositeOperation = 'destination-out';
    context.fillStyle = '#000';
    context.fill(erased);
    context.globalCompositeOperation = 'source-over';
    drawDots(context, paths);
    for (const dot of habitDots)
      paintDay(context, snapshots, dot.date, dot.x, dot.y, dot.radius);

    if (selectedDay !== undefined && selectedDate !== undefined) {
      const offset = offsets.get(selectedDay);
      const centerX = ((selectedDay % columns) + 0.5) * cell + (offset?.x ?? 0);
      const centerY =
        (Math.floor(selectedDay / columns) + 0.5) * cell + (offset?.y ?? 0);
      const unknown = selectedDate > today;
      const scale = scaleForDay(
        selectedDay,
        centerX,
        centerY,
        unknown,
        selectedDate,
        snapshots
      );
      paintDay(
        context,
        snapshots,
        selectedDate,
        centerX,
        centerY,
        radius * scale,
        true
      );
    }

    if (moving) requestDraw();
    else previousFrame = 0;
    lastDrawnPointer = pointer;
  }

  onMount(() => {
    const root = document.documentElement;

    function readTheme() {
      const style = getComputedStyle(root);

      palette = {
        ink: style.getPropertyValue('--ink'),
        unknown: style.getPropertyValue('--unknown')
      };
    }
    readTheme();
    const observer = new MutationObserver(readTheme);

    observer.observe(root, { attributeFilter: ['data-theme'] });

    return () => observer.disconnect();
  });

  $effect(() => {
    // Each orientation assigns different dates to the canvas slots.
    if (previousYearLandscape !== yearLandscape) {
      const index = untrack(() => selectedDay);

      if (index !== undefined) {
        const month = previousYearLandscape
          ? Math.floor(index / daysInGrid)
          : index % monthsInYear;
        const day = previousYearLandscape
          ? index % daysInGrid
          : Math.floor(index / monthsInYear);

        selectedDay = yearLandscape
          ? month * daysInGrid + day
          : day * monthsInYear + month;
      }
      offsets.clear();
      touches.clear();
      releasedTouches.length = 0;
      previousYearLandscape = yearLandscape;
      pointer = undefined;
      gesture = undefined;
      press = undefined;
      releasedDrag = undefined;
      lastDrawnPointer = undefined;
    }
    if (
      canvas &&
      (view === 'life' || (columnLabels && rowLabels)) &&
      bitmapWidth &&
      bitmapHeight &&
      palette.ink &&
      Number.isFinite(today)
    ) {
      restingDots = cacheRestingDots();
      untrack(() => draw(performance.now()));
    }

    return () => {
      if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
      animationFrame = undefined;
    };
  });

  function point(event: PointerEvent) {
    const bounds = canvas?.getBoundingClientRect();

    if (!bounds || !cell) return;

    return {
      x: event.clientX - bounds.left - bleedX - paddingX,
      y: event.clientY - bounds.top - bleedY - paddingY
    };
  }

  function isNearMap(position: { x: number; y: number }) {
    return (
      position.x >= -repulsionReachPx &&
      position.x <= mapWidth + repulsionReachPx &&
      position.y >= -repulsionReachPx &&
      position.y <= height + repulsionReachPx
    );
  }

  function hitTest({ x, y }: Point) {
    const column = Math.floor(x / cell);
    const row = Math.floor(y / cell);
    if (view === 'year') {
      if (column >= 0 && column < columns && y >= -labelSize && y < 0)
        return units + column;
      if (row >= 0 && row < rows && x >= -labelSize && x < 0)
        return units + columns + row;
    }

    const inGrid = column >= 0 && column < columns && row >= 0 && row < rows;
    const day = inGrid ? row * columns + column : undefined;
    if (view === 'life') {
      if (day !== undefined && day < units) return day;

      return;
    }
    if (x < 0 || x >= mapWidth || y < 0 || y >= height) return;

    const candidates = Array.from({ length: units }, (_, index) => index);
    const time = performance.now();
    const snapshots = snapshotWeights(time);
    let closest: number | undefined;
    let closestDistance = Infinity;

    for (const index of candidates) {
      const date = dateAt(index);

      if (date === undefined) continue;

      const offset = offsets.get(index);
      const centerX = ((index % columns) + 0.5) * cell + (offset?.x ?? 0);
      const centerY =
        (Math.floor(index / columns) + 0.5) * cell + (offset?.y ?? 0);
      const distance = Math.hypot(x - centerX, y - centerY);

      if (distance < closestDistance) {
        closest = index;
        closestDistance = distance;
      }
    }

    return closest;
  }

  function pressScaleAt(time: number) {
    if (!press) return 1;

    const elapsed = Math.max(0, time - press.start);

    if (press.releasing) {
      if (elapsed >= selectedReleaseDuration) return 1;

      return 1 + (press.from - 1) * springResponse(elapsed / 1000);
    }

    const progress = Math.min(1, elapsed / selectedPressDuration);

    return (
      press.from +
      (selectedPressScale - press.from) * selectedPressProgress(progress)
    );
  }

  function releaseScale() {
    if (!press || press.releasing) return;

    const time = performance.now();

    press = {
      ...press,
      start: time,
      from: pressScaleAt(time),
      releasing: true
    };
  }

  function movedBeyondThreshold(start: Point, position: Point) {
    return (
      Math.hypot(position.x - start.x, position.y - start.y) >= dragThreshold
    );
  }

  function trackGlobalPointer(event: PointerEvent) {
    const touch = touches.get(event.pointerId);
    const ownsPress = gesture?.id === event.pointerId;

    if (!touch && !ownsPress && (gesture || event.pointerType === 'touch'))
      return;

    const position = point(event);

    if (!position) return;

    const previous = pointer;
    if (touch) {
      touch.position = position;
      touch.dragging ||= movedBeyondThreshold(touch.start, position);
    }
    if (event.pointerType !== 'touch') pointer = position;
    if (
      ownsPress &&
      gesture &&
      !gesture.dragging &&
      movedBeyondThreshold(gesture.start, position)
    ) {
      gesture.dragging = true;
      releaseScale();
    }
    if (
      event.pointerType === 'touch'
        ? touch?.dragging
        : gesture || isNearMap(position) || (previous && isNearMap(previous))
    )
      requestDraw();
  }

  function clearPointer() {
    touches.clear();
    releasedTouches.length = 0;
    gesture = undefined;
    pointer = undefined;
    lastDrawnPointer = undefined;
    releasedDrag = undefined;
    releaseScale();
    requestDraw();
  }

  function clearPointerOnLeave(event: PointerEvent) {
    if (
      !gesture &&
      !touches.size &&
      event.pointerType !== 'touch' &&
      event.relatedTarget === null
    )
      clearPointer();
  }

  function startPress(event: PointerEvent) {
    if (event.button !== 0) return;

    const target = event.target instanceof Element ? event.target : undefined;

    if (target?.closest('.habit-filter')) return;

    const position = point(event);

    if (!position) return;

    const inSurface = target?.closest('.map-surface');
    const isTouch = event.pointerType === 'touch';

    if (isTouch && target?.closest('.timeline-frame')) {
      touches.set(event.pointerId, {
        position,
        previous: position,
        start: position,
        dragging: false
      });
      pointer = undefined;

      if (gesture) {
        gesture.dragging = true;
        releaseScale();
      }
      requestDraw();
    }

    if (gesture || !event.isPrimary || touches.size > 1) return;

    if (
      !inSurface &&
      event.pointerType === 'touch' &&
      !target?.closest('.year-grid') &&
      !(view === 'year' && selectedDay !== undefined)
    )
      return;
    const index = inSurface ? hitTest(position) : undefined;
    const time = performance.now();

    pointer = isTouch ? undefined : position;
    lastDrawnPointer = pointer;
    releasedDrag = undefined;
    gesture = {
      id: event.pointerId,
      start: position,
      index,
      dragging: false
    };
    if (index !== undefined && !settings.reducedMotion)
      press = {
        index,
        start: time,
        from: press?.index === index ? pressScaleAt(time) : 1,
        releasing: false
      };
    if (inSurface && !isTouch) inSurface.setPointerCapture(event.pointerId);
    requestDraw();
  }

  function endPress(event: PointerEvent) {
    const touch = touches.get(event.pointerId);

    if (!touch && gesture?.id !== event.pointerId) return;

    const position = point(event);

    if (touch) {
      touches.delete(event.pointerId);
      if (
        event.type === 'pointerup' &&
        position &&
        (touch.dragging || movedBeyondThreshold(touch.start, position))
      )
        releasedTouches.push({ position, previous: touch.previous });
      requestDraw();
    }

    if (!gesture || gesture.id !== event.pointerId) return;

    if (
      event.type === 'pointerup' &&
      !gesture.dragging &&
      position &&
      !movedBeyondThreshold(gesture.start, position)
    ) {
      const day =
        gesture.index !== undefined && gesture.index < units
          ? gesture.index
          : undefined;
      if (view === 'year') selectedDay = day === selectedDay ? undefined : day;
      else if (day !== undefined) selectedDay = day;
    }
    if (
      event.type === 'pointerup' &&
      event.pointerType !== 'touch' &&
      position &&
      (gesture.dragging || movedBeyondThreshold(gesture.start, position))
    )
      releasedDrag = position;
    gesture = undefined;
    pointer =
      event.type === 'pointerup' && event.pointerType !== 'touch'
        ? position
        : undefined;
    releaseScale();
    requestDraw();
  }
</script>

<svelte:head>
  <title>{viewTitle} · Kournal</title>
</svelte:head>

<svelte:window
  bind:devicePixelRatio={pixelRatio}
  bind:innerWidth={windowWidth}
  bind:innerHeight={windowHeight}
  onpointerdown={startPress}
  onpointermove={trackGlobalPointer}
  onpointerup={endPress}
  onpointercancel={endPress}
  onlostpointercapture={endPress}
  onpointerout={clearPointerOnLeave}
  onblur={clearPointer}
/>

{#if view === 'life' && !settings.journal.birthDate}
  <section class="life-empty" aria-labelledby="life-empty-title">
    <h1 id="life-empty-title" class="page-title">{t('Life')}</h1>
    <p class="life-empty-copy">{t('Set your date of birth')}</p>
    <a class="life-empty-link" href={resolve('/settings') + '/#life'}>
      {t('Choose a birth date')}
    </a>
  </section>
{:else if journal.today}
  <section
    class="timeline"
    class:year-view={view === 'year'}
    class:year-sidebar={yearSidebar}
  >
    <div
      class="timeline-layout"
      bind:clientWidth={layoutWidth}
      style:--grid-min-height={lifeGridMinHeight + 'px'}
      style:--year-map-width={columns * yearPitch +
        bleedX * 2 +
        labelSpace +
        'px'}
      style:--year-legend-width={legendWidth + 'px'}
      style:--year-legend-gap={legendGap + 'px'}
      style:--year-heading-offset={labelSize + bleedY + 'px'}
    >
      <div class="timeline-details">
        <div class="timeline-heading">
          <div class="heading-line">
            <div class="heading-copy">
              <h1 class="page-title">{viewTitle}</h1>
              {#if view === 'life'}
                <span class="page-subtitle range-note">
                  {t('Born {date}', {
                    date: settings.date(settings.journal.birthDate)
                  })}
                </span>
              {/if}
              <p class="page-subtitle heading-summary">
                {#if view === 'life'}
                  {lifeSummary}
                {:else}
                  {t('{elapsed} days · {remaining} left · {percentage}%', {
                    elapsed,
                    remaining,
                    percentage
                  })}
                {/if}
              </p>
            </div>
            {#if selectedDay !== undefined && selectedDate !== undefined}
              <div class="selected-date">
                <p class="page-subtitle">
                  {view === 'life'
                    ? t('Week {week} · ', { week: selectedDay + 1 })
                    : ''}{formatDate(selectedDate, {
                    day: 'numeric',
                    month: view === 'year' ? 'long' : 'short',
                    year: view === 'life' ? 'numeric' : undefined
                  })}
                </p>
              </div>
            {/if}
          </div>
        </div>
        {#if view === 'year' && orderedHabits.length}
          <ul
            class="habit-filters"
            aria-label={t('Habits shown on the calendar')}
          >
            {#each orderedHabits as habit (habit.id)}
              <li>
                <button
                  type="button"
                  class="habit-filter"
                  title={habit.name}
                  aria-pressed={!hiddenHabits.has(habit.id)}
                  style:--habit-color={habitColors[habit.color]}
                  onclick={() => toggleHabit(habit.id)}
                >
                  <span class="habit-dot" aria-hidden="true"></span>
                  <span class="habit-filter-name">{habit.name}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
      <div class="year-map">
        <div
          class="year-grid"
          bind:clientWidth={gridWidth}
          bind:clientHeight={gridHeight}
          style:--label-size={labelSize + 'px'}
        >
          <div
            class="map-surface"
            role="group"
            style:width={canvasWidth + canvasLeft + 'px'}
            style:height={canvasHeight + 'px'}
            style:--cell={cell + 'px'}
          >
            {#if view === 'year' && cell}
              {#snippet axisLabels(months: boolean)}
                {#if months}
                  {#each yearMonths as month (month)}
                    <span
                      class:axis-selected={selectedMonthStart === month}
                      title={formatDate(month, { month: 'long' })}
                    >
                      {formatDate(month, { month: 'narrow' })}
                    </span>
                  {/each}
                {:else}
                  {#each { length: daysInGrid } as _, index (index)}
                    <span class:axis-selected={selectedDayNumber === index + 1}>
                      {index + 1}
                    </span>
                  {/each}
                {/if}
              {/snippet}
              <div
                class="column-labels"
                bind:this={columnLabels}
                class:day-labels={yearLandscape}
                style:top={bleedY - labelSize + 'px'}
                style:left={bleedX + 'px'}
              >
                {@render axisLabels(!yearLandscape)}
              </div>
              <div
                class="row-labels"
                bind:this={rowLabels}
                class:day-labels={!yearLandscape}
                style:top={bleedY + 'px'}
                style:left={bleedX - labelSize + 'px'}
              >
                {@render axisLabels(yearLandscape)}
              </div>
            {/if}
            <canvas
              class="pointer-events-none absolute block"
              style:left={canvasLeft - paddingX + 'px'}
              style:top={-paddingY + 'px'}
              style:width={surfaceWidth + 'px'}
              style:height={surfaceHeight + 'px'}
              bind:this={canvas}
              aria-hidden="true"
            ></canvas>
          </div>
        </div>
      </div>
    </div>
  </section>
{/if}

<style>
  /* Keep the measured width stable when the legend makes the page scroll. */
  :global(html:has(.year-view)) {
    scrollbar-gutter: stable;
  }

  @supports not (scrollbar-gutter: stable) {
    :global(html:has(.year-view)) {
      overflow-y: scroll;
    }
  }

  .life-empty {
    display: flex;
    flex: 1;
    min-height: min(58dvh, 36rem);
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    padding: 2rem 1rem;
    text-align: center;
  }

  .life-empty-copy {
    margin-block-start: 0.25rem;
    color: var(--muted);
    font-size: 0.875rem;
  }

  .life-empty-link {
    margin-block-start: 0.5rem;
    color: var(--ink);
    font-size: 1rem;
    text-decoration: none;
    text-underline-offset: 0;
    transition: color var(--motion-feedback);
  }

  .life-empty-link:hover,
  .life-empty-link:focus-visible {
    color: var(--muted);
  }

  :global(.timeline-frame:has(.timeline)) {
    touch-action: none;
  }

  .timeline {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 12rem;
  }

  .timeline-layout {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(var(--grid-min-height), 1fr);
    gap: clamp(0.5rem, 2vw, 1.25rem);
    min-height: 0;
    min-width: 0;
    width: 100%;
  }

  .year-view .timeline-layout {
    grid-template-areas: 'heading' 'map' 'filters';
    grid-template-columns: minmax(0, var(--year-map-width));
    grid-template-rows: auto auto 1fr;
    justify-content: center;
  }

  .timeline-details {
    display: contents;
  }

  .year-view .timeline-heading {
    grid-area: heading;
  }

  .year-view .heading-line {
    display: grid;
    grid-template-columns: minmax(0, 1fr) min(37%, 12rem);
    gap: 0.5rem;
  }

  .year-map {
    display: grid;
    min-width: 0;
    min-height: 0;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
  }

  .year-view .year-map {
    grid-area: map;
    grid-template-rows: auto;
    align-self: start;
  }

  .year-view .year-grid {
    padding: var(--label-size) 0 0 var(--label-size);
  }

  .timeline-heading {
    min-width: 0;
  }

  .heading-line {
    display: flex;
    flex-wrap: wrap;
    min-height: 2.5rem;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
  }

  .heading-copy {
    display: flex;
    min-width: 0;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
  }

  .timeline-heading h1 {
    flex: none;
    overflow-wrap: anywhere;
  }

  .timeline-heading p {
    min-width: 0;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .heading-summary {
    margin: 0;
  }

  .range-note {
    color: var(--muted);
  }

  .selected-date {
    margin-inline-start: auto;
    padding-top: 0.125rem;
    text-align: right;
  }

  .habit-filters {
    display: flex;
    grid-area: filters;
    flex-direction: column;
  }

  .habit-filters li {
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .habit-filter {
    display: flex;
    min-block-size: 1.625rem;
    inline-size: 100%;
    align-items: center;
    gap: 0.625rem;
    padding-block: 0.125rem;
    font-size: 0.875rem;
    line-height: 1.25;
    overflow-wrap: anywhere;
    text-align: start;
    transition: color var(--motion-feedback);
  }

  .habit-filter[aria-pressed='true']:is(:hover, :focus-visible) {
    color: var(--habit-color);
  }

  .habit-filter[aria-pressed='false'] {
    color: var(--muted);
  }

  .habit-dot {
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--habit-color);
    transition: background-color var(--motion-feedback);
  }

  .habit-filter[aria-pressed='false'] .habit-dot {
    background-color: var(--muted);
  }

  .year-grid {
    position: relative;
    display: grid;
    min-width: 0;
    min-height: 0;
    width: 100%;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
  }

  .map-surface {
    position: relative;
    user-select: none;
  }

  .column-labels,
  .row-labels {
    position: absolute;
    z-index: 1;
    display: grid;
    place-items: center;
    color: var(--muted);
    font-size: min(0.75rem, calc(var(--cell) * 0.8));
    line-height: 1;
  }

  .column-labels span,
  .row-labels span {
    transition: color var(--motion-feedback);
  }

  .axis-selected {
    color: var(--ink);
    font-weight: bold;
  }

  .column-labels {
    block-size: var(--label-size);
    grid-auto-flow: column;
    grid-auto-columns: var(--cell);
  }

  .row-labels {
    inline-size: var(--label-size);
    grid-auto-rows: var(--cell);
  }

  .day-labels {
    font-weight: bold;
  }

  .column-labels.day-labels {
    font-size: clamp(0.625rem, calc(var(--cell) * 0.58), 0.75rem);
  }

  .year-sidebar .timeline-layout {
    grid-template-areas: 'map details';
    grid-template-columns: minmax(0, var(--year-map-width)) var(
        --year-legend-width
      );
    grid-template-rows: auto;
    justify-content: center;
    align-content: safe center;
    column-gap: var(--year-legend-gap);
  }

  .year-sidebar .timeline-details {
    display: block;
    grid-area: details;
    min-inline-size: 0;
    padding-block-start: var(--year-heading-offset);
  }

  .year-sidebar .heading-line {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .year-sidebar .page-title {
    font-size: 1.875rem;
  }

  .year-sidebar .selected-date {
    margin-inline-start: 0;
    text-align: start;
  }

  .year-sidebar .habit-filters {
    margin-block-start: 0.75rem;
  }

  .year-sidebar .habit-filter-name {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
</style>
