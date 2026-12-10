<script lang="ts">
  import Archive from '@lucide/svelte/icons/archive';
  import ArchiveRestore from '@lucide/svelte/icons/archive-arrow-up';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import ListFilter from '@lucide/svelte/icons/list-filter';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Trash2 from '@lucide/svelte/icons/trash';
  import X from '@lucide/svelte/icons/x';
  import { tick } from 'svelte';
  import { resolve } from '$app/paths';
  import HabitEditor from './HabitEditor.svelte';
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
  const columnBuffer = 8;
  const unknownReach = 128;
  const unknownMinScale = 2 / 16;
  const glowRange = unknownReach * 2;
  const rippleIntervalSeconds = 0.1;
  const glowDuration = 500;
  const glowMax = 0.5;
  const glowRiseDuration = 100;
  const selectedPressScale = 0.5;
  const selectedPressDuration = 250;
  const selectedReleaseDuration = 500;

  let search = $state('');
  let sortByName = $state(false);
  let showArchived = $state(false);
  let hideDone = $state(false);
  let searchOpen = $state(false);
  let titleDraft = $state('Habits');
  let editingTitle = $state(false);
  let titleSaving = $state(false);
  let dayCount = $state(historyPage);
  let columnStart = $state(0);
  let columnEnd = $state(16);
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
  let menuAnchor: HTMLElement | undefined;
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
  let pointerFrame: number | undefined;
  let mouse: { x: number; y: number } | undefined;
  let rowCenters: number[] | undefined;
  let dayWidth = 0;
  let habitWidth = 0;
  let visibleWidth = 0;
  let panFrame: number | undefined;
  let overpulling = $state(false);
  let overpullTimer: number | undefined;
  let enlargedSquares = new Map<HTMLElement, number>();
  let pressedSquare:
    | { element: HTMLElement; pointerId: number; x: number; y: number }
    | undefined;
  const selectedAnimations = new Map<HTMLElement, Animation>();
  const cellGlows = new Map<
    HTMLElement,
    { pulses: number[]; brightness: number }
  >();
  let glowFrame: number | undefined;

  const days = $derived(
    today ? recentDays(today, columnEnd - columnStart, columnStart) : []
  );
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

  $effect(() => {
    if (!viewport || !gridBody) return;
    const node = viewport;
    const body = gridBody;
    const resize = new ResizeObserver(() => {
      const header = node.querySelector<HTMLTableRowElement>('thead tr');
      dayWidth = header?.cells[2]?.getBoundingClientRect().width ?? 0;
      habitWidth = header?.cells[0]?.offsetWidth ?? 0;
      visibleWidth = Math.max(0, node.clientWidth - habitWidth);
      rowCenters = undefined;
      updateColumns(node.scrollLeft);
      queueMagnification();
    });
    resize.observe(node);
    resize.observe(body);

    return () => {
      resize.disconnect();
      resetUnknown();
      stopPanMotion();
      cancelNamePress();
    };
  });

  $effect(() => {
    // Row order and cell status can change without resizing the table.
    if (displayed.length && days.length) {
      rowCenters = undefined;
      queueMagnification();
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

  async function showMenu(
    anchor: HTMLElement,
    selection: Menu,
    point?: { x: number; y: number }
  ) {
    if (
      selection.type === 'filters' &&
      popover.matches(':popover-open') &&
      menuAnchor === anchor
    ) {
      closeMenu();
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

  function closeMenu(restoreFocus = true) {
    if (!popover?.matches(':popover-open')) return;
    popover.hidePopover();
    if (restoreFocus) menuAnchor?.focus({ preventScroll: true });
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
        void showMenu(anchor, { type: 'row', habit }, { x, y });
      }, 500)
    };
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
    if (sortByName || moving || event.button !== 0) return;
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
    queueMagnification();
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

  function queueMagnification() {
    if (!mouse || pointerFrame !== undefined) return;
    pointerFrame = requestAnimationFrame(() => {
      pointerFrame = undefined;
      if (!gridBody || !mouse || !dayWidth) return;

      const rows = gridBody.rows;
      const { left, top } = gridBody.getBoundingClientRect();
      const firstDayLeft = left + habitWidth + columnStart * dayWidth;
      const { x, y } = mouse;
      const first = Math.max(
        0,
        Math.floor((x - unknownReach - firstDayLeft) / dayWidth)
      );
      const last = Math.min(
        days.length - 1,
        Math.floor((x + unknownReach - firstDayLeft) / dayWidth)
      );
      const radiusSquared = unknownReach ** 2;

      rowCenters ??= Array.from(rows, (row) => {
        const bounds = row.getBoundingClientRect();
        return bounds.top - top + bounds.height / 2;
      });

      const nearby = new Map<HTMLElement, number>();
      for (let i = 0; i < rowCenters.length; i++) {
        const dy = top + rowCenters[i] - y;
        if (dy <= -unknownReach) continue;
        if (dy >= unknownReach) break;

        for (let index = first; index <= last; index++) {
          const dx = firstDayLeft + (index + 0.5) * dayWidth - x;
          const distanceSquared = dx * dx + dy * dy;
          if (distanceSquared >= radiusSquared) continue;

          const button = rows[i].cells[index + 2]?.firstElementChild;
          if (!(button instanceof HTMLElement)) continue;
          if (!button.classList.contains('unknown')) continue;

          const proximity =
            (1 - Math.sqrt(distanceSquared) / unknownReach) ** 3;
          nearby.set(
            button,
            unknownMinScale + (1 - unknownMinScale) * proximity
          );
        }
      }

      for (const button of enlargedSquares.keys()) {
        if (!nearby.has(button)) button.style.removeProperty('--record-scale');
      }
      for (const [button, scale] of nearby) {
        if (scale !== enlargedSquares.get(button))
          button.style.setProperty('--record-scale', String(scale));
      }
      enlargedSquares = nearby;
    });
  }

  function resetUnknown() {
    mouse = undefined;
    if (pointerFrame !== undefined) cancelAnimationFrame(pointerFrame);
    pointerFrame = undefined;
    for (const square of enlargedSquares.keys())
      square.style.removeProperty('--record-scale');
    enlargedSquares.clear();
  }

  function scheduleGlow(element: HTMLElement, delay: number) {
    const glow = cellGlows.get(element) ?? { pulses: [], brightness: 0 };
    glow.pulses.push(performance.now() + delay);
    cellGlows.set(element, glow);
    if (glowFrame === undefined) glowFrame = requestAnimationFrame(updateGlows);
  }

  function updateGlows(time: number) {
    let active = false;
    for (const [element, glow] of cellGlows) {
      let brightness = 0;
      glow.pulses = glow.pulses.filter((start) => {
        const age = time - start;
        if (age < 0) {
          active = true;
          return true;
        }
        if (age >= glowDuration) return false;

        active = true;
        const progress =
          age < glowRiseDuration
            ? age / glowRiseDuration
            : 1 - (age - glowRiseDuration) / (glowDuration - glowRiseDuration);
        const eased = progress * progress * (3 - 2 * progress);
        brightness += glowMax * eased;
        return true;
      });
      brightness = Math.min(glowMax, brightness);
      if (brightness !== glow.brightness) {
        glow.brightness = brightness;
        if (brightness)
          element.style.setProperty('--ripple-white', String(brightness));
        else element.style.removeProperty('--ripple-white');
      }
      if (glow.pulses.length) active = true;
      else if (!brightness) cellGlows.delete(element);
    }

    if (active) glowFrame = requestAnimationFrame(updateGlows);
    else glowFrame = undefined;
  }

  function startCellPress(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!(event.target instanceof Element)) return;
    const square = event.target
      .closest<HTMLButtonElement>('.record-button')
      ?.querySelector<HTMLElement>('.record-square');
    if (!square) return;
    const currentScale =
      Number(getComputedStyle(square).getPropertyValue('--press-scale')) || 1;
    pressedSquare = {
      element: square,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY
    };
    selectedAnimations.get(square)?.cancel();
    const animation = square.animate(
      [
        { '--press-scale': currentScale, offset: 0 },
        { '--press-scale': selectedPressScale, offset: 1 }
      ],
      {
        duration: selectedPressDuration,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        fill: 'forwards'
      }
    );
    selectedAnimations.set(square, animation);
    animation.onfinish = () => {
      square.style.setProperty('--press-scale', String(selectedPressScale));
      selectedAnimations.delete(square);
      animation.cancel();
    };
  }

  function releaseCellPress(event: PointerEvent) {
    if (pressedSquare?.pointerId !== event.pointerId) return;
    const pressed = pressedSquare;
    pressedSquare = undefined;
    const currentScale =
      Number(
        getComputedStyle(pressed.element).getPropertyValue('--press-scale')
      ) || selectedPressScale;
    selectedAnimations.get(pressed.element)?.cancel();
    const frames: Keyframe[] = [];
    const damping = 9;
    const frequency = 15;
    const dampedFrequency = frequency * Math.sqrt(1 - 0.45 ** 2);
    for (let step = 0; step <= 24; step++) {
      const progress = step / 24;
      const time = (selectedReleaseDuration * progress) / 1000;
      const response =
        Math.exp(-damping * time) * Math.cos(dampedFrequency * time);
      frames.push({
        '--press-scale': String(1 + (currentScale - 1) * response),
        offset: progress
      });
    }
    const returnAnimation = pressed.element.animate(frames, {
      duration: selectedReleaseDuration,
      easing: 'linear',
      fill: 'both'
    });
    selectedAnimations.set(pressed.element, returnAnimation);
    returnAnimation.onfinish = () => {
      pressed.element.style.removeProperty('--press-scale');
      selectedAnimations.delete(pressed.element);
      returnAnimation.cancel();
    };
    if (
      event.type !== 'pointerup' ||
      Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 5
    )
      return;

    const source = pressed.element;
    const bounds = source.getBoundingClientRect();
    const sourceX = bounds.left + bounds.width / 2;
    const sourceY = bounds.top + bounds.height / 2;
    scheduleGlow(source, 0);

    for (const row of gridBody?.rows ?? []) {
      const rowBounds = row.getBoundingClientRect();
      const dy = rowBounds.top + rowBounds.height / 2 - sourceY;
      if (Math.abs(dy) >= glowRange) continue;
      for (const cell of row.cells) {
        const square = cell.querySelector<HTMLElement>(
          '.record-button .record-square'
        );
        if (!square || square === source) continue;
        const squareBounds = square.getBoundingClientRect();
        const dx = squareBounds.left + squareBounds.width / 2 - sourceX;
        const distance = Math.hypot(dx, dy);
        if (distance >= glowRange) continue;
        const ring = Math.ceil(distance / (dayWidth || 32));
        scheduleGlow(square, ring * rippleIntervalSeconds * 1000);
      }
    }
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
  onpointerdown={(event) => {
    if (!(event.target instanceof Node) || popover?.contains(event.target))
      return;
    if (menu?.type === 'filters' && menuAnchor?.contains(event.target)) return;
    closeMenu(false);
  }}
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
      onclick={(event) => showMenu(event.currentTarget, { type: 'filters' })}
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
      class:overpulling
      bind:this={viewport}
      role="region"
      aria-label="Daily habit records"
      tabindex="0"
      onpointerdown={(event) => {
        if (event.isPrimary) heldName = undefined;
        startPan(event);
        startCellPress(event);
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
        if (event.pointerType === 'mouse') {
          mouse = { x: event.clientX, y: event.clientY };
          queueMagnification();
        }
      }}
      onpointerleave={resetUnknown}
      onpointerup={(event) => {
        cancelNamePress(event);
        releaseCellPress(event);
        endPan(event);
      }}
      onpointercancel={(event) => {
        cancelNamePress(event);
        releaseCellPress(event);
        endPan(event);
      }}
      onclickcapture={(event) => {
        if ((suppressClick || heldName) && event.detail) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onscroll={(event) => {
        closeMenu(false);
        updateColumns(event.currentTarget.scrollLeft);
        queueMagnification();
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
                  aria-expanded={menuOpen &&
                    menu?.type === 'row' &&
                    menu.habit.id === habit.id}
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
                    void showMenu(
                      event.currentTarget,
                      { type: 'row', habit },
                      point
                    );
                  }}
                  onkeydown={(event) => {
                    if (
                      event.key !== 'ContextMenu' &&
                      !(event.shiftKey && event.key === 'F10')
                    )
                      return;
                    event.preventDefault();
                    void showMenu(event.currentTarget, { type: 'row', habit });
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
                    <span class="record-square"></span>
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

<!-- Light dismiss would close the menu when the finger that opened it lifts. -->
<div
  class="popover"
  popover="manual"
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
