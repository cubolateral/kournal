<script lang="ts">
  import StatBar from './StatBar.svelte';
  import { weekdayIndex } from './statistics';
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
  const counts = $derived.by(() => {
    const result = names.map(() => 0);
    for (const day of completions) result[weekdayIndex(day)]++;

    return result;
  });
  const max = $derived(Math.max(...counts));
  const strongest = $derived(names.filter((_, i) => counts[i] === max));
</script>

<section>
  <h2>Completions by weekday</h2>
  {#if completions.length}
    <div class="grid grid-cols-7">
      {#each names as name, i (name)}
        {@const share = counts[i] / completions.length}
        {@const value = new Intl.NumberFormat('en', {
          style: 'percent',
          maximumFractionDigits: 1
        }).format(share)}
        <div title={name + ' · ' + counts[i] + ' of ' + completions.length}>
          <span class="sr-only">{name}, {counts[i]} completions, {value}</span>
          <span aria-hidden="true">
            <StatBar
              label={name[0]}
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
        ? 'All weekdays tied'
        : 'Strongest · ' + strongest.join(', ')}
    </p>
  {:else}
    <p class="mt-2 text-xs text-muted">No completions yet.</p>
  {/if}
</section>
