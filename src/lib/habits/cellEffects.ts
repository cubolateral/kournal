type GridGeometry = {
  gridBody: HTMLTableSectionElement | undefined;
  dayWidth: number;
  habitWidth: number;
  columnStart: number;
  columnCount: number;
};

export const recordedDefaultScale = 0.5;
export const unknownDefaultScale = 0.1;
const recordedEffectScale = 0.75;
const unknownEffectScale = 0.25;
const unknownReach = 128;
const glowRange = unknownReach * 2;
const rippleIntervalSeconds = 0.1;
const glowDuration = 500;
const glowMax = 0.5;
const glowRiseDuration = 100;
const selectedPressScale = 0.5;
const selectedPressDuration = 250;
const selectedReleaseDuration = 500;

export function createCellEffects(getGeometry: () => GridGeometry) {
  let pointerFrame: number | undefined;
  let mouse: { x: number; y: number } | undefined;
  let rowCenters: number[] | undefined;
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

  function queueMagnification() {
    if (!mouse || pointerFrame !== undefined) return;
    pointerFrame = requestAnimationFrame(() => {
      pointerFrame = undefined;
      const { gridBody, dayWidth, habitWidth, columnStart, columnCount } =
        getGeometry();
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
        columnCount - 1,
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
          const square = button.querySelector<HTMLElement>('.record-square');
          if (!square) continue;

          const distance = Math.sqrt(distanceSquared);
          const proximity = 1 - distance / unknownReach;
          const easedProximity = proximity ** 2 * (3 - 2 * proximity);
          const unknown = button.classList.contains('unknown');
          const defaultScale = unknown
            ? unknownDefaultScale
            : recordedDefaultScale;
          const effectScale = unknown
            ? unknownEffectScale
            : recordedEffectScale;
          nearby.set(
            square,
            defaultScale + (effectScale - defaultScale) * easedProximity
          );
        }
      }

      for (const button of enlargedSquares.keys()) {
        if (!nearby.has(button))
          button.style.removeProperty('--record-effect-scale');
      }
      for (const [button, scale] of nearby) {
        if (scale !== enlargedSquares.get(button))
          button.style.setProperty('--record-effect-scale', String(scale));
      }
      enlargedSquares = nearby;
    });
  }

  function resetUnknown() {
    mouse = undefined;
    if (pointerFrame !== undefined) cancelAnimationFrame(pointerFrame);
    pointerFrame = undefined;
    for (const square of enlargedSquares.keys())
      square.style.removeProperty('--record-effect-scale');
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

    const { gridBody, dayWidth } = getGeometry();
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

  function reset() {
    resetUnknown();
    rowCenters = undefined;
    if (glowFrame !== undefined) cancelAnimationFrame(glowFrame);
    glowFrame = undefined;
    for (const square of cellGlows.keys())
      square.style.removeProperty('--ripple-white');
    cellGlows.clear();
    for (const [square, animation] of selectedAnimations) {
      animation.cancel();
      square.style.removeProperty('--press-scale');
    }
    selectedAnimations.clear();
    pressedSquare?.element.style.removeProperty('--press-scale');
    pressedSquare = undefined;
  }

  return {
    hover(event: PointerEvent) {
      mouse = { x: event.clientX, y: event.clientY };
      queueMagnification();
    },
    invalidateRows() {
      rowCenters = undefined;
    },
    queueMagnification,
    clearHover: resetUnknown,
    startPress: startCellPress,
    releasePress: releaseCellPress,
    reset
  };
}
