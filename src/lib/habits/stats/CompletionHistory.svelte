<script lang="ts">
  import { pan } from '../pan';
  import { formatDate, monthStart, weekdayIndex } from './statistics';

  let {
    completions,
    first,
    last
  }: { completions: number[]; first?: number; last: number } = $props();

  const intervals = ['Weekly', 'Monthly', 'Quarterly', 'Yearly'] as const;
  type Interval = (typeof intervals)[number];
  let interval = $state<Interval>('Monthly');
  let periodCount = $state(12);
  let inspected = $state<number>();
  let rail = $state<HTMLDivElement>();

  function boundary(day: number, shift = 0) {
    switch (interval) {
      case 'Weekly':
        return day - weekdayIndex(day) + shift * 7;
      case 'Monthly':
        return monthStart(day, shift);
      case 'Quarterly': {
        const month = Number(formatDate(day, { month: 'numeric' })) - 1;
        return monthStart(day, shift * 3 - (month % 3));
      }
      case 'Yearly': {
        const month = Number(formatDate(day, { month: 'numeric' })) - 1;
        return monthStart(day, shift * 12 - month);
      }
    }
  }

  function bucketLabel(start: number) {
    if (interval === 'Quarterly') {
      const quarter = Math.ceil(
        Number(formatDate(start, { month: 'numeric' })) / 3
      );
      return 'Q' + quarter + ' ' + formatDate(start, { year: '2-digit' });
    }
    if (interval === 'Yearly') return formatDate(start, { year: 'numeric' });
    if (interval === 'Monthly')
      return formatDate(start, { month: 'short', year: '2-digit' });
    return formatDate(start, { month: 'short', day: 'numeric' });
  }

  const buckets = $derived.by(() => {
    if (first === undefined) return [];
    return Array.from({ length: periodCount }, (_, index) => {
      const start = boundary(last, -index);
      const end = Math.min(boundary(last, -index + 1) - 1, last);
      return {
        start,
        end,
        label: bucketLabel(start),
        count: completions.filter((day) => start <= day && day <= end).length
      };
    }).filter(({ end }) => end >= first);
  });
  const max = $derived(Math.max(1, ...buckets.map(({ count }) => count)));
  const active = $derived(
    buckets.find(({ start }) => start === inspected) ?? buckets[0]
  );
  const canLoadOlder = $derived(
    first !== undefined && (buckets.at(-1)?.start ?? last) > first
  );

  function loadOlder() {
    if (canLoadOlder) periodCount += 12;
  }

  function changeInterval(event: Event) {
    interval = (event.currentTarget as HTMLSelectElement).value as Interval;
    periodCount = 12;
    inspected = undefined;
    if (rail) rail.scrollLeft = 0;
  }
</script>

<section class="min-w-0">
  <div class="flex min-h-9 items-center justify-between gap-x-3">
    <h2 class="text-sm font-bold">History</h2>
    <select
      class="min-h-9 bg-page text-xs text-muted hover:text-ink"
      aria-label="Group completions by"
      value={interval}
      onchange={changeInterval}
    >
      {#each intervals as option (option)}<option>{option}</option>{/each}
    </select>
  </div>

  {#if first === undefined}
    <p class="py-3 text-sm text-muted">No records yet.</p>
  {:else}
    <div
      class="overflow-x-auto pan-rail"
      bind:this={rail}
      use:pan={{ onReachEnd: loadOlder }}
    >
      <div class="history-grid" style:--periods={buckets.length}>
        {#each buckets as bucket (bucket.start)}
          {@const label =
            bucketLabel(bucket.start) +
            ', ' +
            bucket.count +
            (bucket.count === 1 ? ' completion' : ' completions')}
          {@const height = (bucket.count / max) * 100 + '%'}
          <button
            type="button"
            class="history-period"
            class:active={active?.start === bucket.start}
            style:--bar-height={height}
            aria-label={label}
            aria-pressed={active?.start === bucket.start}
            title={label}
            onclick={() => (inspected = bucket.start)}
          >
            <span class="history-chart">
              <span class="history-count" class:empty={bucket.count === 0}>
                {bucket.count}
              </span>
              <span class="history-bar"></span>
            </span>
            <span class="history-label">{bucketLabel(bucket.start)}</span>
          </button>
        {/each}
      </div>
    </div>
    {#if active}
      <p class="mt-2 text-xs text-muted">
        {bucketLabel(active.start)} ·
        <strong class="text-ink">{active.count}</strong>
      </p>
    {/if}
  {/if}
</section>

<style>
  .pan-rail {
    cursor: grab;
    scrollbar-width: none;
  }
  .pan-rail:active {
    cursor: grabbing;
  }
  .pan-rail::-webkit-scrollbar {
    display: none;
  }
  .history-grid {
    display: grid;
    grid-template-columns: repeat(var(--periods), 32px);
    width: max-content;
  }
  @media (min-width: 48rem) {
    .history-grid {
      grid-template-columns: repeat(var(--periods), 100px);
    }
  }
  .history-period {
    display: grid;
    min-width: 0;
    grid-template-rows: 7.5rem auto;
    justify-items: center;
    color: var(--muted);
    font-size: 0.65rem;
  }
  .history-period:hover,
  .history-period.active {
    color: var(--done);
  }
  .history-chart {
    position: relative;
    display: flex;
    width: 100%;
    height: 7.5rem;
    align-items: end;
    justify-content: center;
  }
  .history-count {
    position: absolute;
    bottom: calc(var(--bar-height) + 2px);
    color: #fff;
    font-size: 0.65rem;
  }
  .history-count.empty {
    color: var(--ink);
  }
  .history-bar {
    width: 66%;
    max-width: 2rem;
    height: var(--bar-height);
    background: var(--done);
  }
  .history-label {
    max-width: 100%;
    overflow: hidden;
    padding-top: 0.25rem;
    text-overflow: clip;
    white-space: nowrap;
  }
</style>
