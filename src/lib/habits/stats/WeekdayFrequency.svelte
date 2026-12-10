<script lang="ts">
  import { formatDate, monthStart, weekdayIndex } from './statistics';
  import { pan } from '../pan';

  let {
    completions,
    first,
    last
  }: {
    completions: number[];
    first?: number;
    last: number;
  } = $props();

  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let monthCount = $state(6);
  const months = $derived.by(() => {
    if (first === undefined) return [];
    return Array.from({ length: monthCount }, (_, index) => {
      const start = monthStart(last, -index);
      const end = monthStart(last, -index + 1);
      const counts = weekdays.map(() => 0);
      for (const day of completions) {
        if (day >= start && day < end) counts[weekdayIndex(day)]++;
      }
      return { start, end, counts };
    }).filter(({ end }) => end > first);
  });
  const max = $derived(Math.max(1, ...months.flatMap(({ counts }) => counts)));

  function loadOlder() {
    if (first !== undefined && (months.at(-1)?.start ?? last) > first)
      monthCount += 6;
  }
</script>

<section class="min-w-0">
  <h2 class="text-sm font-bold">Completions by weekday</h2>
  {#if months.length}
    <div
      class="mt-2 overflow-x-auto pan-rail"
      use:pan={{ onReachEnd: loadOlder }}
    >
      <div class="weekday-grid" style:--months={months.length}>
        {#each months as month (month.start)}
          <span
            class="weekday-month"
            style:grid-column={months.findIndex(
              ({ start }) => start === month.start
            ) + 1}
            style:grid-row="1"
          >
            {formatDate(month.start, { month: 'short', year: '2-digit' })}
          </span>
          {#each month.counts as count, index (index)}
            {@const intensity = count
              ? (0.25 + (count / max) * 0.75) * 100 + '%'
              : '0%'}
            <span
              class="weekday-cell"
              class:zero={count === 0}
              style:grid-column={months.findIndex(
                ({ start }) => start === month.start
              ) + 1}
              style:grid-row={index + 2}
              style:--intensity={intensity}
              aria-label={formatDate(month.start, {
                month: 'long',
                year: 'numeric'
              }) +
                ', ' +
                weekdays[index] +
                ', ' +
                count}
              title={weekdays[index] + ': ' + count}
            >
              {count}
            </span>
          {/each}
        {/each}
        {#each weekdays as weekday, index (weekday)}
          <span
            class="weekday-name"
            style:grid-column={months.length + 1}
            style:grid-row={index + 2}
          >
            {weekday}
          </span>
        {/each}
      </div>
    </div>
  {:else}
    <p class="mt-2 text-sm text-muted">No records yet.</p>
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
  .weekday-grid {
    display: grid;
    width: max-content;
    grid-template-columns: repeat(var(--months), 32px) 28px;
    grid-template-rows: 1rem repeat(7, 32px);
    gap: 0;
    padding: 2px 0;
  }
  .weekday-month,
  .weekday-name {
    align-self: center;
    overflow: hidden;
    padding-left: 2px;
    color: var(--muted);
    font-size: 0.6rem;
    white-space: nowrap;
  }
  .weekday-cell {
    display: grid;
    width: 32px;
    height: 32px;
    place-items: center;
    background: color-mix(in srgb, var(--done) var(--intensity), #fff);
    color: #000;
    font-size: 0.62rem;
  }
  .weekday-cell.zero {
    background: transparent;
    color: var(--ink);
  }
</style>
