<script lang="ts">
  import { getSettings } from '$lib/settings';
  import StatBar from './StatBar.svelte';
  import { weekdayIndex } from './statistics';

  const settings = getSettings();
  const { t } = settings;
  let { completions }: { completions: number[] } = $props();
  const names = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday'
  ];
  const order = $derived(
    Array.from({ length: 7 }, (_, i) => (i + settings.journal.firstDay + 6) % 7)
  );

  const counts = $derived.by(() => {
    const result = names.map(() => 0);
    for (const day of completions) result[weekdayIndex(day)]++;

    return result;
  });
  const max = $derived(Math.max(...counts));
  const strongest = $derived(names.filter((_, i) => counts[i] === max));
</script>

<section>
  <h2>{t('Completions by weekday')}</h2>
  {#if completions.length}
    <div class="grid grid-cols-7">
      {#each order as i (i)}
        {@const name = names[i]}
        {@const share = counts[i] / completions.length}
        {@const value = new Intl.NumberFormat(settings.locale, {
          style: 'percent',
          maximumFractionDigits: 1
        }).format(share)}
        <div
          title={t(name) +
            ' · ' +
            t('{count} of {total}', {
              count: counts[i],
              total: completions.length
            })}
        >
          <span class="sr-only">
            {t('{day}, {count} completions, {value}', {
              day: t(name),
              count: counts[i],
              value
            })}
          </span>
          <span aria-hidden="true">
            <StatBar
              label={t(name)[0]}
              {value}
              fraction={counts[i] / max}
              highlight={counts[i] === max}
            />
          </span>
        </div>
      {/each}
    </div>
    <p class="mt-3 text-xs text-muted">
      {strongest.length === 7
        ? t('All weekdays tied')
        : t('Strongest · {days}', {
            days: strongest.map((day) => t(day)).join(', ')
          })}
    </p>
  {:else}
    <p class="mt-2 text-xs text-muted">{t('No completions yet.')}</p>
  {/if}
</section>
