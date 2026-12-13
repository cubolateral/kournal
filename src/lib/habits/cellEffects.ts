export const selectionGap = 2;
export const selectionLineWidth = (cell: number) => Math.max(1, cell * 0.045);

export const recordedDefaultScale = 0.5;
export const recordedCircleRadius = 16;
export const automaticCompletionOpacity = 0.25;
export const unknownDefaultScale = 0.1;
export const recordedEffectScale = 0.65;
export const unknownEffectScale = 0.2;
export const recordIconDefaultScale = 0.2;
export const recordIconMaxScale = 0.3;
export const unknownReach = 128;

export const effectScaleForViewport = (width: number, height: number) =>
  Math.min(width, height) / 720;

const springDamping = 10;
const springFrequency = 13;
const springDampingRatio = 0.8;

export const glowRange = unknownReach * 2;
const rippleIntervalSeconds = 0.1;
export const glowDuration = 500;
const glowRiseDuration = 100;

export const selectedPressScale = 0.5;
export const selectedPressDuration = 250;
export const selectedReleaseDuration = 500;

export function selectedPressProgress(progress: number) {
  let start = 0;
  let end = 1;

  for (let step = 0; step < 12; step++) {
    const parameter = (start + end) / 2;
    const inverse = 1 - parameter;
    const position =
      3 * inverse ** 2 * parameter * 0.2 +
      3 * inverse * parameter ** 2 * 0.2 +
      parameter ** 3;
    if (position < progress) start = parameter;

    else end = parameter;
  }

  const parameter = (start + end) / 2;
  const inverse = 1 - parameter;

  return (
    3 * inverse ** 2 * parameter * 0.8 +
    3 * inverse * parameter ** 2 * 1 +
    parameter ** 3
  );
}

export function circleScale(
  distance: number,
  status: 'done' | 'icon' | 'unknown',
  reach = unknownReach
) {
  const defaultScale = {
    done: recordedDefaultScale,
    icon: recordIconDefaultScale,
    unknown: unknownDefaultScale
  }[status];
  const effectScale = {
    done: recordedEffectScale,
    icon: recordIconMaxScale,
    unknown: unknownEffectScale
  }[status];
  const proximity = Math.max(0, 1 - distance / reach);
  const easedProximity = proximity ** 2 * (3 - 2 * proximity);

  return defaultScale + (effectScale - defaultScale) * easedProximity;
}

export function springResponse(time: number) {
  const dampedFrequency =
    springFrequency * Math.sqrt(1 - springDampingRatio ** 2);
  return Math.exp(-springDamping * time) * Math.cos(dampedFrequency * time);
}

export function stepSpring(
  position: number,
  velocity: number,
  target: number,
  elapsed: number
) {
  const acceleration =
    springFrequency ** 2 * (target - position) -
    2 * springDampingRatio * springFrequency * velocity;
  const nextVelocity = velocity + acceleration * elapsed;

  return [position + nextVelocity * elapsed, nextVelocity] as const;
}

export function recordGlowDelay(distance: number, cellWidth: number) {
  return Math.ceil(distance / cellWidth) * rippleIntervalSeconds * 1000;
}

export function recordGlowBrightness(age: number) {
  if (age < 0 || age >= glowDuration) return 0;

  const progress =
    age < glowRiseDuration
      ? age / glowRiseDuration
      : 1 - (age - glowRiseDuration) / (glowDuration - glowRiseDuration);
  return progress * progress * (3 - 2 * progress);
}
