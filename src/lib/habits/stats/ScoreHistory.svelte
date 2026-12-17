<script lang="ts">
  import RangeInput from '$lib/controls/RangeInput.svelte';
  import { getSettings } from '$lib/settings';
  import ChartOptions from './ChartOptions.svelte';
  import { Spring } from 'svelte/motion';
  import { dateKey, percent, scoreChange, type ScorePoint } from './statistics';

  const settings = getSettings();
  const { t } = settings;
  const touchRadius = 32;

  function formatDate(day: number, options?: Intl.DateTimeFormatOptions) {
    return settings.date(dateKey(day), options);
  }

  let { scores, last }: { scores: ScorePoint[]; last: number } = $props();
  let range = $state(0);
  let selected = $state<number>();

  let width = $state(320);
  let height = $state(200);
  let drag: { id: number; x: number; y: number } | undefined;

  const bend = new Spring(0, { stiffness: 0.16, damping: 0.78 });
  const bendCenter = new Spring(0, { stiffness: 0.28, damping: 0.82 });

  const first = $derived(scores[0]?.day ?? last);
  const start = $derived(range ? Math.max(first, last - range + 1) : first);
  const day = $derived(Math.max(start, Math.min(last, selected ?? last)));
  const reading = $derived(scores.findLast((p) => p.day <= day)?.score);

  const ranges = [
    { value: 30, label: '30d' },
    { value: 90, label: '90d' },
    { value: 365, label: '1y' },
    { value: 0, label: 'All time' }
  ];

  function x(day: number) {
    return 4 + ((width - 8) * (day - start)) / Math.max(1, last - start);
  }

  const points = $derived.by(() => {
    if (!scores.length) return [];

    const visible = [
      { day: start, score: scores.findLast((p) => p.day <= start)!.score },
      ...scores.filter((p) => p.day > start)
    ];

    if (visible.at(-1)!.day < last)
      visible.push({ day: last, score: scores.at(-1)!.score });

    const samples: { x: number; y: number }[] = [];

    for (let i = 0; i < visible.length; i++) {
      const a = visible[i],
        b = visible[i + 1];
      const steps = b ? Math.max(1, Math.ceil((x(b.day) - x(a.day)) / 8)) : 1;
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        samples.push({
          x: x(a.day + ((b?.day ?? a.day) - a.day) * t),
          y:
            8 +
            (height - 16) *
              (1 - a.score - ((b?.score ?? a.score) - a.score) * t)
        });
      }
    }

    return samples;
  });

  function bentY(point: { x: number; y: number }) {
    const reach = width * (0.07 + (Math.abs(bend.current) / height) * 0.25);

    const distance = (point.x - bendCenter.current) / reach;
    const pull = bend.current * Math.exp(-distance * distance);
    const room = pull < 0 ? point.y + 16 : height - point.y + 16;

    return point.y + room * Math.tanh(pull / room);
  }

  const path = $derived(
    points.map((point) => point.x + ',' + bentY(point)).join(' ')
  );

  function inspect(event: PointerEvent) {
    const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();

    const fraction = Math.max(
      0,
      Math.min(1, (event.clientX - box.left - 4) / Math.max(1, width - 8))
    );

    selected = start + Math.round(fraction * (last - start));

    return 4 + fraction * Math.max(0, width - 8);
  }

  function isCurveHit(target: EventTarget | null) {
    return (
      target instanceof Element && target.classList.contains('curve-hit-area')
    );
  }

  function keepCurveDrag(svg: SVGSVGElement) {
    function moveTouch(event: TouchEvent) {
      // Touch events keep the original target while the finger moves.
      if (event.touches.length === 1 && isCurveHit(event.target)) {
        event.preventDefault();
      }
    }

    svg.addEventListener('touchmove', moveTouch, { passive: false });
    return () => svg.removeEventListener('touchmove', moveTouch);
  }

  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    if (event.pointerType === 'touch' && !isCurveHit(event.target)) return;

    (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };

    void bendCenter.set(inspect(event), { instant: true });
  }

  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;

    const center = inspect(event);

    if (settings.reducedMotion) return;

    bendCenter.target = center;
    const pull =
      (event.clientY - drag.y) * 0.85 +
      ((event.clientX - drag.x) / width) * height * 0.24;
    const limit = height * 0.4;

    bend.target = limit * Math.tanh(pull / limit);
  }

  function release(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;

    drag = undefined;
    bend.target = 0;
  }

  function changeLabel(days: number) {
    const delta = scoreChange(scores, last - days);

    if (delta === undefined) return '—';

    const points = Math.round(delta * 1000) / 10;

    return (points > 0 ? '+' : '') + points + ' pp';
  }
</script>

<section>
  <div class="flex flex-wrap items-center justify-between gap-x-3">
    <h2>{t('Score')}</h2>
    <ChartOptions
      label={t('Score date range')}
      choices={ranges.map((choice) => ({ ...choice, label: t(choice.label) }))}
      value={range}
      onchange={(value) => {
        range = value;
        selected = undefined;
      }}
    />
  </div>
  {#if scores.length}
    <p class="text-xs text-muted">
      <strong class="text-ink">{percent(reading)}</strong> · {formatDate(day)}
    </p>
    <div class="my-5 flex items-stretch gap-3">
      <div
        class="flex flex-col justify-between py-[2px] text-right text-xs leading-3 text-muted"
      >
        {#each [100, 75, 50, 25, 0] as level (level)}
          <span>{level}%</span>
        {/each}
      </div>
      <div
        class="min-w-0 flex-1 h-[clamp(13rem,23vw,22rem)]"
        bind:clientWidth={width}
        bind:clientHeight={height}
      >
        <svg
          class="block w-full overflow-visible"
          role="img"
          aria-label={t('Score history')}
          viewBox={'0 0 ' + width + ' ' + height}
          style:height={height + 'px'}
          {@attach keepCurveDrag}
          onpointerdown={down}
          onpointermove={move}
          onpointerup={release}
          onpointercancel={release}
          onlostpointercapture={release}
        >
          {#key range}
            <g class="trace">
              {#if points.length === 1}
                <circle
                  class="curve-hit-area"
                  cx={points[0].x}
                  cy={bentY(points[0])}
                  r={touchRadius}
                  fill="transparent"
                />
                <circle
                  cx={points[0].x}
                  cy={bentY(points[0])}
                  r="2"
                  fill="var(--habit-color)"
                />
              {:else}
                <polyline
                  class="curve-hit-area"
                  points={path}
                  stroke="transparent"
                  fill="none"
                  stroke-width={2 * touchRadius}
                  stroke-linejoin="round"
                  stroke-linecap="round"
                  vector-effect="non-scaling-stroke"
                />
                <polyline
                  points={path}
                  stroke="var(--habit-color)"
                  fill="none"
                  stroke-width="2.8"
                  stroke-linejoin="round"
                  stroke-linecap="round"
                />
              {/if}
            </g>
          {/key}
        </svg>
      </div>
    </div>
    {#if start < last}
      <RangeInput
        class="sr-only focus:not-sr-only focus:w-full"
        aria-label={t('Inspect score by date')}
        aria-valuetext={formatDate(day) + ', ' + percent(reading)}
        min={start}
        max={last}
        value={day}
        oninput={(e) => (selected = e.currentTarget.valueAsNumber)}
      />
    {/if}
    <p class="flex flex-wrap gap-x-6 text-xs text-muted">
      <span>30-day change · {changeLabel(30)}</span><span>
        1-year change · {changeLabel(365)}
      </span>
    </p>
  {:else}
    <p class="mt-2 text-xs text-muted">{t('No score yet.')}</p>
  {/if}
</section>

<style>
  .trace {
    pointer-events: none;
    transition: opacity var(--motion-settle);
  }

  .curve-hit-area {
    pointer-events: painted;
  }

  @starting-style {
    .trace {
      opacity: 0;
    }
  }
</style>
