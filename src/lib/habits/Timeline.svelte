<script lang="ts">
  let { initialView }: { initialView: 'year' | 'life' } = $props();
  import { onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { getJournal } from '$lib/habits/journal';
  import {
    dayNumber,
    formatDate,
    monthStart
  } from '$lib/habits/stats/statistics';
  import {
    circleScale,
    recordedCircleRadius,
    recordedDefaultScale,
    selectedPressDuration,
    selectedPressProgress,
    selectedPressScale,
    selectedReleaseDuration,
    springResponse,
    stepSpring,
    unknownReach
  } from '$lib/habits/cellEffects';

  const journal = getJournal();
  const selectionGap = 2;
  const canvasBleedX = 28;
  const canvasBleedY = 28;
  const dragThreshold = 5;
  const repulsionReachPx = 128;
  const repulsionForcePx = 32;
  const exampleBirthDate = '2000-01-01';
  const lifeWeeks = 90 * 52;
  const monthsInYear = 12;
  const daysInGrid = 31;
  const labelSize = 24;
  const view = $derived(initialView);
  type Point = { x: number; y: number };

  let canvas = $state<HTMLCanvasElement>();
  let columnLabels = $state<HTMLDivElement>();
  let rowLabels = $state<HTMLDivElement>();
  let gridWidth = $state(0);
  let gridHeight = $state(0);
  let pixelRatio = $state(1);
  let palette = $state({ ink: '', unknown: '' });
  let selectedDay = $state<number>();
  let pointer: Point | undefined;
  let lastDrawnPointer: Point | undefined;
  let releasedDrag: Point | undefined;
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

  const landscape = new MediaQuery('orientation: landscape');
  const yearLandscape = $derived(view === 'year' && landscape.current);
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
  const birthDay = dayNumber(exampleBirthDate);
  const units = $derived(view === 'year' ? yearDays.length : lifeWeeks);
  const total = $derived(
    view === 'year' ? nextYearStart - yearStart : lifeWeeks
  );
  const elapsed = $derived(
    view === 'year'
      ? today - yearStart + 1
      : Math.min(lifeWeeks, Math.floor((today - birthDay) / 7) + 1)
  );
  const remaining = $derived(total - elapsed);
  const percentage = $derived(Math.round((elapsed / total) * 100));
  const viewTitle = $derived(view === 'year' ? String(year) : 'Life');
  const lifeSummary = $derived(
    `${elapsed.toLocaleString()} / ${lifeWeeks.toLocaleString()} weeks · ${percentage}%`
  );
  const bleedX = $derived(Math.min(canvasBleedX, gridWidth * 0.12));
  const bleedY = $derived(Math.min(canvasBleedY, gridHeight * 0.12));
  const labelSpace = $derived(view === 'year' ? labelSize : 0);
  const availableWidth = $derived(
    Math.max(0, gridWidth - bleedX * 2 - labelSpace)
  );
  const availableHeight = $derived(
    Math.max(0, gridHeight - bleedY * 2 - labelSpace)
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
  const cell = $derived(
    Math.min(homeCellPitch, availableWidth / columns, availableHeight / rows)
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
  const selectionLineWidth = $derived(Math.max(1, cell * 0.045));
  const selectedDate = $derived(
    selectedDay === undefined ? undefined : dateAt(selectedDay)
  );

  function dateAt(index: number) {
    return view === 'year' ? yearDays[index] : birthDay + index * 7;
  }

  function dotScale(distance: number, unknown: boolean) {
    return circleScale(distance, unknown);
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
    context.fillStyle = palette.unknown;
    context.fill(paths[1]);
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

    const paths = [new Path2D(), new Path2D()];
    const knownRadius = dotRadius * dotScale(Infinity, false);
    const unknownRadius = dotRadius * dotScale(Infinity, true);
    for (let day = 0; day < units; day++) {
      const date = dateAt(day);
      if (date === undefined) continue;
      const unknown = date > today;
      const x = ((day % columns) + 0.5) * cell;
      const y = (Math.floor(day / columns) + 0.5) * cell;
      addDot(
        paths[Number(unknown)],
        x,
        y,
        unknown ? unknownRadius : knownRadius
      );
    }
    setGridTransform(context);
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
    const start = end && (lastDrawnPointer ?? end);
    const pathX = start && end ? end.x - start.x : 0;
    const pathY = start && end ? end.y - start.y : 0;
    const pathLength = Math.hypot(pathX, pathY);
    const directionX = pathLength ? pathX / pathLength : 0;
    const directionY = pathLength ? pathY / pathLength : 0;

    const days = new Set(offsets.keys());
    if (start && end) addNearbyDays(days, start, end, repulsionReachPx);
    if (pointer) addNearbyDays(days, pointer, pointer, unknownReach);
    releasedDrag = undefined;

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
      if (start) {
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
            targetX = dx * force;
            targetY = dy * force;
          } else if (distance > 0) {
            targetX = (dx / distance) * force;
            targetY = (dy / distance) * force;
          }
          // A fast pass may reach a dot for only one frame.
          if (closest < pathLength) elapsed = Math.max(delta, 0.032);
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

    function scaleForDay(day: number, x: number, y: number, unknown: boolean) {
      const distance = pointer
        ? Math.hypot(x - pointer.x, y - pointer.y)
        : Infinity;
      return (
        dotScale(distance, unknown) * (day === pressIndex ? pressedScale : 1)
      );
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
    context.resetTransform();
    context.clearRect(0, 0, bitmapWidth, bitmapHeight);
    context.drawImage(restingDots, 0, 0);
    setGridTransform(context);

    if (pressIndex !== undefined) days.add(pressIndex);
    const erased = new Path2D();
    const paths = [new Path2D(), new Path2D()];
    const radius = dotRadius;
    const knownScale = dotScale(Infinity, false);
    const unknownScale = dotScale(Infinity, true);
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
      const scale = scaleForDay(day, centerX, centerY, unknown);
      if (!offset && scale === (unknown ? unknownScale : knownScale)) continue;

      erased.rect(x - cell / 2, y - cell / 2, cell, cell);
      addDot(paths[Number(unknown)], centerX, centerY, radius * scale);
    }

    context.globalCompositeOperation = 'destination-out';
    context.fillStyle = '#000';
    context.fill(erased);
    context.globalCompositeOperation = 'source-over';
    drawDots(context, paths);

    if (selectedDay !== undefined && selectedDate !== undefined) {
      const offset = offsets.get(selectedDay);
      const centerX = ((selectedDay % columns) + 0.5) * cell + (offset?.x ?? 0);
      const centerY =
        (Math.floor(selectedDay / columns) + 0.5) * cell + (offset?.y ?? 0);
      const unknown = selectedDate > today;
      const scale = scaleForDay(selectedDay, centerX, centerY, unknown);
      context.beginPath();
      context.arc(
        centerX,
        centerY,
        radius * scale + selectionGap + selectionLineWidth / 2,
        0,
        Math.PI * 2
      );
      context.strokeStyle = unknown ? palette.unknown : palette.ink;
      context.lineWidth = selectionLineWidth;
      context.stroke();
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
      offsets.clear();
      previousYearLandscape = yearLandscape;
      selectedDay = undefined;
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
      position.x >= -unknownReach &&
      position.x <= mapWidth + unknownReach &&
      position.y >= -unknownReach &&
      position.y <= height + unknownReach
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
    if (column < 0 || column >= columns || row < 0 || row >= rows) return;
    const day = row * columns + column;
    if (day < units && dateAt(day) !== undefined) return day;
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

  function trackGlobalPointer(event: PointerEvent) {
    if (
      gesture ? gesture.id !== event.pointerId : event.pointerType === 'touch'
    )
      return;
    const position = point(event);
    if (!position) return;
    const previous = pointer;
    pointer = position;
    if (
      gesture &&
      !gesture.dragging &&
      Math.hypot(position.x - gesture.start.x, position.y - gesture.start.y) >=
        dragThreshold
    ) {
      gesture.dragging = true;
      releaseScale();
    }
    if (gesture || isNearMap(position) || (previous && isNearMap(previous)))
      requestDraw();
  }

  function clearPointer() {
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
      event.pointerType !== 'touch' &&
      event.relatedTarget === null
    )
      clearPointer();
  }

  function startPress(event: PointerEvent) {
    if (gesture || !event.isPrimary || event.button !== 0) return;
    const position = point(event);
    if (!position) return;
    const inSurface =
      event.target instanceof Element && event.target.closest('.map-surface');
    if (
      !inSurface &&
      event.pointerType === 'touch' &&
      !(event.target instanceof Element && event.target.closest('.year-grid'))
    )
      return;
    const index = inSurface ? hitTest(position) : undefined;
    const time = performance.now();

    pointer = position;
    lastDrawnPointer = position;
    releasedDrag = undefined;
    gesture = {
      id: event.pointerId,
      start: position,
      index,
      dragging: false
    };
    if (index !== undefined)
      press = {
        index,
        start: time,
        from: press?.index === index ? pressScaleAt(time) : 1,
        releasing: false
      };
    if (inSurface) inSurface.setPointerCapture(event.pointerId);
    requestDraw();
  }

  function endPress(event: PointerEvent) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const position = point(event);
    if (
      event.type === 'pointerup' &&
      !gesture.dragging &&
      gesture.index !== undefined &&
      gesture.index < units &&
      position &&
      Math.hypot(position.x - gesture.start.x, position.y - gesture.start.y) <
        dragThreshold
    ) {
      selectedDay = gesture.index;
    }
    if (
      event.type === 'pointerup' &&
      position &&
      (gesture.dragging ||
        Math.hypot(
          position.x - gesture.start.x,
          position.y - gesture.start.y
        ) >= dragThreshold)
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
  onpointerdown={startPress}
  onpointermove={trackGlobalPointer}
  onpointerup={endPress}
  onpointercancel={endPress}
  onlostpointercapture={endPress}
  onpointerout={clearPointerOnLeave}
  onblur={clearPointer}
/>

{#if journal.today}
  <section
    class="timeline"
    class:year-view={view === 'year'}
    class:year-landscape={yearLandscape}
  >
    <div class="timeline-layout">
      <div class="year-heading">
        <div class="heading-line">
          <div class="heading-copy">
            <h1 class="page-title">{viewTitle}</h1>
            {#if view === 'life'}
              <span class="page-subtitle range-note">
                Example · born 1 Jan 2000
              </span>
            {/if}
            <p class="page-subtitle heading-summary">
              {#if view === 'life'}
                {lifeSummary}
              {:else}
                {elapsed} days · {remaining} left · {percentage}%
              {/if}
            </p>
          </div>
          {#if selectedDay !== undefined && selectedDate !== undefined}
            <p class="page-subtitle selected-date">
              {view === 'life' ? `Week ${selectedDay + 1} · ` : ''}{formatDate(
                selectedDate,
                {
                  day: 'numeric',
                  month: 'short',
                  year: view === 'life' ? 'numeric' : undefined
                }
              )}
            </p>
          {/if}
        </div>
      </div>
      <div class="year-map">
        <div
          class="year-grid"
          bind:clientWidth={gridWidth}
          bind:clientHeight={gridHeight}
        >
          <div
            class="map-surface"
            role="group"
            style:width={canvasWidth + canvasLeft + 'px'}
            style:height={canvasHeight + 'px'}
            style:--cell={cell + 'px'}
            style:--label-size={labelSize + 'px'}
          >
            {#if view === 'year' && cell}
              {#snippet axisLabels(months: boolean)}
                {#if months}
                  {#each yearMonths as month (month)}
                    <span title={formatDate(month, { month: 'long' })}>
                      {formatDate(month, { month: 'narrow' })}
                    </span>
                  {/each}
                {:else}
                  {#each { length: daysInGrid } as _, index (index)}
                    <span>{String(index + 1).padStart(2, '0')}</span>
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
  .timeline {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 12rem;
  }
  .year-view {
    min-block-size: 32rem;
  }
  .year-landscape {
    min-block-size: 17rem;
  }
  .timeline-layout {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    gap: clamp(0.5rem, 2vw, 1.25rem);
    min-height: 0;
    min-width: 0;
    width: 100%;
  }
  .year-heading {
    width: 100%;
    min-width: 0;
  }
  .year-map {
    display: grid;
    min-width: 0;
    min-height: 0;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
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
  .year-heading h1 {
    flex: none;
    overflow-wrap: anywhere;
  }
  .year-heading p {
    min-width: 0;
    line-height: 1.35;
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
  .year-grid {
    position: relative;
    display: grid;
    min-width: 0;
    min-height: 0;
    width: 100%;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    touch-action: none;
  }
  .map-surface {
    position: relative;
    user-select: none;
  }
  .year-view .map-surface {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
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
</style>
