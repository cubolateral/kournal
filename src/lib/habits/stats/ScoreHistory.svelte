<script lang="ts">
  import { formatDate, percent, type ScorePoint } from './statistics';

  let { scores, last }: { scores: ScorePoint[]; last: number } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let range = $state(90);
  let selected = $state<number>();
  const first = $derived(scores[0]?.day);
  const start = $derived(range ? Math.max(first, last - range + 1) : first);
  const day = $derived(Math.max(start, Math.min(last, selected ?? last)));
  const reading = $derived(scores.findLast((point) => point.day <= day)?.score);
  const levels = [1, 0.8, 0.6, 0.4, 0.2, 0];
  const ticks = $derived(
    Array.from(
      { length: Math.min(5, last - start + 1) },
      (_, index) =>
        start +
        Math.round(
          ((last - start) * index) / Math.max(1, Math.min(4, last - start))
        )
    )
  );

  $effect(() => {
    if (!canvas || start === undefined || reading === undefined) return;
    const target = canvas;
    const startDay = start;
    const points = [
      {
        day: start,
        score: scores.findLast((point) => point.day <= start)!.score
      },
      ...scores.filter((point) => point.day > start),
      { day: last, score: scores.at(-1)!.score }
    ];
    const end = last;
    const cursor = day;
    const value = reading;
    const markers = [...ticks];
    const draw = () => {
      const { clientWidth: width, clientHeight: height } = target;
      const scale = window.devicePixelRatio;
      target.width = width * scale;
      target.height = height * scale;
      const ctx = target.getContext('2d');
      if (!ctx) return;
      ctx.scale(scale, scale);
      const color = getComputedStyle(target);
      const x = (date: number) =>
        4 + ((width - 8) * (date - startDay)) / Math.max(1, end - startDay);
      const y = (score: number) => 4 + (height - 8) * (1 - score);

      ctx.strokeStyle = color.getPropertyValue('--line');
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      for (const level of levels) {
        ctx.moveTo(0, y(level));
        ctx.lineTo(width, y(level));
      }
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = ctx.fillStyle = color.getPropertyValue('--done');
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x(points[0].day), y(points[0].score));
      for (const point of points.slice(1))
        ctx.lineTo(x(point.day), y(point.score));
      ctx.stroke();

      const dots =
        points.length <= 20
          ? points
          : markers.map((date) =>
              points.findLast((point) => point.day <= date)!
            );
      for (const point of dots) {
        ctx.beginPath();
        ctx.arc(x(point.day), y(point.score), 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x(cursor), y(value), 3.5, 0, Math.PI * 2);
      ctx.fill();
    };

    const resize = new ResizeObserver(draw);
    resize.observe(target);
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, {
      attributeFilter: ['data-theme']
    });
    draw();
    return () => {
      resize.disconnect();
      theme.disconnect();
    };
  });

  function inspect(event: PointerEvent) {
    if (!canvas) return;
    const { left, width } = canvas.getBoundingClientRect();
    const fraction = Math.max(
      0,
      Math.min(1, (event.clientX - left - 4) / (width - 8))
    );
    selected = start + Math.round(fraction * (last - start));
  }
</script>

<section class="min-w-0">
  <div class="flex items-center justify-between gap-2">
    <h2 class="text-sm font-bold">Score</h2>
    <select
      class="min-h-9 bg-page text-xs text-muted"
      aria-label="Score date range"
      bind:value={range}
      onchange={() => (selected = undefined)}
    >
      <option value={30}>30 days</option>
      <option value={90}>90 days</option>
      <option value={365}>1 year</option>
      <option value={0}>All time</option>
    </select>
  </div>

  {#if first === undefined}
    <p class="text-xs text-muted">No score yet.</p>
  {:else}
    <div class="mt-2 flex gap-2">
      <div
        class="flex h-36 flex-col justify-between text-right text-[0.65rem] leading-none text-muted"
        aria-hidden="true"
      >
        {#each levels as level (level)}<span>
            {Math.round(level * 100)}%
          </span>{/each}
      </div>
      <div class="min-w-0 flex-1">
        <canvas
          bind:this={canvas}
          class="h-36 w-full"
          aria-hidden="true"
          onpointerdown={inspect}
        ></canvas>
        <div
          class="mt-1 flex justify-between gap-1 text-[0.65rem] text-muted"
          aria-hidden="true"
        >
          {#each ticks as tick (tick)}<span>
              {formatDate(tick, { month: 'short', day: 'numeric' })}
            </span>{/each}
        </div>
      </div>
    </div>
    {#if start < last}
      <input
        class="sr-only accent-done focus:not-sr-only focus:mt-2 focus:w-full"
        type="range"
        aria-label="Inspect score by date"
        aria-valuetext={formatDate(day) + ', ' + percent(reading)}
        min={start}
        max={last}
        value={day}
        oninput={(event) => (selected = event.currentTarget.valueAsNumber)}
      />
    {/if}
    <p class="mt-2 text-right text-[0.65rem] text-muted">
      {formatDate(day)} · <strong class="text-ink">{percent(reading)}</strong>
    </p>
  {/if}
</section>
