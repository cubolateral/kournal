import type { Status } from './model';
import {
  automaticCompletionOpacity,
  circleScale,
  glowDuration,
  glowRange,
  recordGlowBrightness,
  recordGlowDelay,
  recordedCircleRadius,
  selectedPressDuration,
  selectedPressProgress,
  selectedPressScale,
  selectedReleaseDuration,
  selectionGap,
  unknownReach,
  selectionLineWidth,
  springResponse
} from './cellEffects';

export const recordPitch = recordedCircleRadius * 2;

export type Point = { x: number; y: number };
export type RecordMark = Point & {
  id: string;
  status: Status;
  color: string;
  outlined?: boolean;
  automatic?: boolean;
  edgeExempt?: boolean;
};

export type RecordLabel = Point & {
  text: string;
  color: string;
  font: string;
  edgeExempt?: boolean;
};

type Scene = {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  pixelRatio: number;
  effectScale: number;
  marks: RecordMark[];
  labels: RecordLabel[];
  reduced: boolean;
  edgeLeft?: number;
  edgeRight?: number;
  drawOverlay?: (context: CanvasRenderingContext2D) => void;
};

export function createRecordCanvas() {
  let scene: Scene | undefined;
  let pointer: Point | undefined;
  let frame: number | undefined;
  let previousTime: number | undefined;
  let press:
    { id: string; time: number; scale: number; releasing: boolean } | undefined;
  let ripples: { id: string; time: number }[] = [];
  let scales = new Map<string, number>();
  let nextScales = new Map<string, number>();
  let positions = new Map<string, RecordMark>();
  const labelFonts = new Set<string>();

  function invalidate() {
    frame ??= requestAnimationFrame(draw);
  }

  function pressScale(time: number) {
    if (!press) return 1;

    const elapsed = Math.max(0, time - press.time);

    return press.releasing
      ? 1 + (press.scale - 1) * springResponse(elapsed / 1000)
      : 1 +
          (selectedPressScale - 1) *
            selectedPressProgress(Math.min(1, elapsed / selectedPressDuration));
  }

  function drawLabels(
    context: CanvasRenderingContext2D,
    { labels, edgeLeft = 0, edgeRight, width }: Scene
  ) {
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const { x, y, text, color, font, edgeExempt } of labels) {
      const distance = Math.min(x - edgeLeft, (edgeRight ?? width) - x);

      if (!edgeExempt && distance <= 0) continue;

      if (!labelFonts.has(font)) {
        labelFonts.add(font);
        if (!document.fonts.check(font))
          void document.fonts.load(font).then(
            () => {
              if (scene) invalidate();
            },
            () => {}
          );
      }
      context.font = font;
      context.fillStyle = color;

      if (edgeExempt || distance >= recordPitch / 2) {
        context.fillText(text, x, y);
        continue;
      }

      const bounds = context.measureText(text);
      const reach = Math.max(
        12,
        bounds.actualBoundingBoxLeft,
        bounds.actualBoundingBoxRight
      );
      const scale = Math.min(1, distance / reach);

      context.save();
      context.translate(x, y);
      context.scale(scale, scale);
      context.fillText(text, 0, 0);
      context.restore();
    }
  }

  function draw(time: number) {
    frame = undefined;
    if (!scene) return;

    const {
      canvas,
      width,
      height,
      marks,
      reduced,
      pixelRatio,
      effectScale,
      edgeLeft = 0
    } = scene;
    const edgeRight = scene.edgeRight ?? width;
    if (width <= 0 || height <= 0) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    const bitmapWidth = Math.max(
      1,
      Math.round(width * Math.min(pixelRatio, 3))
    );
    const bitmapHeight = Math.max(
      1,
      Math.round(height * Math.min(pixelRatio, 3))
    );
    if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
    if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
    context.setTransform(
      bitmapWidth / width,
      0,
      0,
      bitmapHeight / height,
      0,
      0
    );
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';

    const settle =
      1 - Math.exp(-Math.max(1, time - (previousTime ?? time - 16)) / 45);
    if (
      reduced ||
      (press?.releasing && time - press.time >= selectedReleaseDuration)
    )
      press = undefined;
    const pressedScale = pressScale(time);
    const rippleReach = glowRange * effectScale;
    const rippleStep = recordPitch * effectScale;

    ripples = reduced
      ? []
      : ripples.filter(
          (ripple) =>
            time - ripple.time <
            glowDuration + recordGlowDelay(rippleReach, rippleStep)
        );
    const sources = ripples.flatMap((ripple) => {
      const source = positions.get(ripple.id);

      return source ? [{ source, age: time - ripple.time }] : [];
    });
    let moving =
      ripples.length > 0 ||
      Boolean(
        press && (press.releasing || time - press.time < selectedPressDuration)
      );
    for (const mark of marks) {
      const { id, status, x, y, color, outlined, automatic, edgeExempt } = mark;
      const edgeDistance = Math.min(x - edgeLeft, edgeRight - x);

      if (edgeDistance <= 0 && !edgeExempt) continue;

      const shape =
        automatic || status === 'done'
          ? 'done'
          : status === 'unknown'
            ? 'unknown'
            : 'icon';
      const resting = circleScale(Infinity, shape);
      const distance =
        pointer && !reduced
          ? Math.hypot(pointer.x - x, pointer.y - y)
          : Infinity;
      const target = circleScale(distance, shape, unknownReach * effectScale);
      const previous = scales.get(id) ?? resting;
      const delta = target - previous;
      const scale =
        reduced || Math.abs(delta) < 0.001 ? target : previous + delta * settle;
      if (scale !== target) moving = true;
      if (scale !== resting) nextScales.set(id, scale);
      let brightness = 0;

      for (const { source, age } of sources) {
        const offset = Math.hypot(x - source.x, y - source.y);

        if (offset < rippleReach)
          brightness += recordGlowBrightness(
            age - recordGlowDelay(offset, rippleStep)
          );
      }
      drawMark(
        context,
        status,
        x,
        y,
        scale * (press?.id === id ? pressedScale : 1),
        Math.min(1, brightness),
        Boolean(outlined),
        color,
        Boolean(automatic),
        edgeExempt ? Infinity : edgeDistance
      );
    }
    [scales, nextScales] = [nextScales, scales];
    nextScales.clear();
    drawLabels(context, scene);
    scene.drawOverlay?.(context);
    previousTime = moving ? time : undefined;
    if (moving) invalidate();
  }

  return {
    update(next: Scene) {
      scene = next;
      positions = new Map(next.marks.map((mark) => [mark.id, mark]));
      invalidate();
    },
    hover(point?: Point) {
      if (!pointer && !point) return;

      pointer = point;
      invalidate();
    },
    press(id: string) {
      press = { id, time: performance.now(), scale: 1, releasing: false };
      invalidate();
    },
    release() {
      if (!press || press.releasing) return;

      const time = performance.now();

      press = { ...press, scale: pressScale(time), time, releasing: true };
      invalidate();
    },
    ripple(id: string) {
      ripples.push({ id, time: performance.now() });
      invalidate();
    },
    destroy() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      scene = undefined;
      previousTime = undefined;
      pointer = undefined;
      press = undefined;
      ripples = [];
      positions.clear();
      scales.clear();
      nextScales.clear();
    }
  };
}

export function recordPalette(style: CSSStyleDeclaration) {
  return {
    ink: style.getPropertyValue('--ink'),
    muted: style.getPropertyValue('--muted'),
    unknown: style.getPropertyValue('--unknown'),
    page: style.getPropertyValue('--page')
  };
}

export function observeRecordPalette(
  update: (palette: ReturnType<typeof recordPalette>) => void
) {
  const root = document.documentElement;
  const read = () => update(recordPalette(getComputedStyle(root)));
  read();
  const observer = new MutationObserver(read);

  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  return () => observer.disconnect();
}

function drawMark(
  context: CanvasRenderingContext2D,
  status: Status,
  x: number,
  y: number,
  scale: number,
  brightness: number,
  outlined: boolean,
  markColor: string,
  automatic: boolean,
  edgeDistance: number
) {
  const icon = status === 'skipped' || status === 'missed';
  const endpoint = recordedCircleRadius * scale;
  const stroke = 8 * scale;
  const radius = icon
    ? (status === 'missed' ? Math.hypot(endpoint, endpoint) : endpoint) +
      stroke / 2
    : recordedCircleRadius * scale;
  const lineWidth = selectionLineWidth(recordPitch);
  const outlineRadius = radius + selectionGap + lineWidth / 2;
  const edgeRange = Math.max(
    12,
    outlined ? outlineRadius + lineWidth / 2 : radius
  );
  const edgeScale = Math.min(1, edgeDistance / edgeRange);

  context.beginPath();
  if (icon) {
    const arm = endpoint * edgeScale;

    if (status === 'missed') {
      context.moveTo(x - arm, y - arm);
      context.lineTo(x + arm, y + arm);
      context.moveTo(x + arm, y - arm);
      context.lineTo(x - arm, y + arm);
    } else {
      context.moveTo(x - arm, y);
      context.lineTo(x + arm, y);
    }
    context.lineWidth = stroke * edgeScale;
    context.strokeStyle = markColor;
    context.stroke();
  } else {
    context.arc(x, y, radius * edgeScale, 0, Math.PI * 2);
    context.fillStyle = markColor;
    if (automatic) context.globalAlpha = automaticCompletionOpacity;
    context.fill();
    context.globalAlpha = 1;
  }

  if (brightness) {
    context.globalAlpha = brightness;
    context.strokeStyle = context.fillStyle = 'white';
    if (icon) context.stroke();
    else context.fill();
    context.globalAlpha = 1;
  }

  if (outlined) {
    context.beginPath();
    context.arc(x, y, outlineRadius * edgeScale, 0, Math.PI * 2);
    context.lineWidth = lineWidth * edgeScale;
    context.strokeStyle = markColor;
    context.stroke();
  }
}
