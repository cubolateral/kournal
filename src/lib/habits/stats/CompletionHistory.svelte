<script lang="ts">
  import { getSettings } from '$lib/settings';
  import ChartOptions from './ChartOptions.svelte';
  import StatBar from './StatBar.svelte';
  import { pan } from '../pan';
  import { dateKey, monthStart, weekdayIndex } from './statistics';

  const settings = getSettings();
  const { t } = settings;

  function formatDate(day: number, options?: Intl.DateTimeFormatOptions) {
    return settings.date(dateKey(day), options);
  }

  let {
    completions,
    first,
    last
  }: { completions: number[]; first?: number; last: number } = $props();

  const intervals = ['Weekly', 'Monthly', 'Yearly'] as const;
  type Interval = (typeof intervals)[number];
  const choices = $derived(
    intervals.map((value) => ({ value, label: t(value) }))
  );
  let interval = $state<Interval>('Weekly');
  let periodCount = $state(12);
  let inspected = $state<number>();
  let rail = $state<HTMLDivElement>();

  function boundary(day: number, shift = 0) {
    switch (interval) {
      case 'Weekly':
        return (
          day -
          ((weekdayIndex(day) + 8 - settings.journal.firstDay) % 7) +
          shift * 7
        );
      case 'Monthly':
        return monthStart(day, shift);
      case 'Yearly': {
        const month = Number(formatDate(day, { month: 'numeric' })) - 1;

        return monthStart(day, shift * 12 - month);
      }
    }
  }

  function bucketLabel(start: number) {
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

  function changeInterval(value: Interval) {
    interval = value;
    periodCount = 12;
    inspected = undefined;
    if (rail) rail.scrollLeft = 0;
  }
</script>

<section class="min-w-0">
  <div class="flex flex-wrap items-center justify-between gap-x-3">
    <h2>{t('Completions')}</h2>
    <ChartOptions
      label={t('Group completions by')}
      {choices}
      value={interval}
      onchange={changeInterval}
    />
  </div>

  {#if first === undefined}
    <p class="py-3 text-sm text-muted">{t('No records yet.')}</p>
  {:else}
    <div
      class="overflow-x-auto cursor-grab active:cursor-grabbing [scrollbar-width:none]"
      bind:this={rail}
      use:pan={{ onReachEnd: loadOlder }}
    >
      <div
        class="grid grid-flow-col"
        style:grid-auto-columns={'max(4.25rem, ' +
          100 / Math.min(buckets.length, 12) +
          '%)'}
      >
        {#each buckets as bucket (bucket.start)}
          {@const label =
            bucketLabel(bucket.start) +
            ', ' +
            bucket.count +
            (bucket.count === 1 ? ' completion' : ' completions')}
          <button
            type="button"
            aria-label={label}
            aria-pressed={active?.start === bucket.start}
            onclick={() => (inspected = bucket.start)}
          >
            <StatBar
              label={bucket.label}
              value={String(bucket.count)}
              fraction={bucket.count / max}
              highlight={active?.start === bucket.start}
            />
          </button>
        {/each}
      </div>
    </div>
    {#if active}
      <p class="mt-3 text-xs text-muted">
        {formatDate(active.start)} – {formatDate(active.end)} · {active.count}
      </p>
    {/if}
  {/if}
</section>
