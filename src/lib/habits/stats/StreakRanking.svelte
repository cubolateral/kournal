<script lang="ts">
  import { formatDate, type Streak } from './statistics';

  let {
    streaks,
    current,
    best
  }: { streaks: Streak[]; current: string; best: string } = $props();
</script>

<section class="min-w-0">
  <h2 class="text-sm font-bold">Best streaks</h2>
  <dl class="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
    <div class="flex gap-2">
      <dt class="text-muted">Current</dt>
      <dd>{current}</dd>
    </div>
    <div class="flex gap-2">
      <dt class="text-muted">Longest</dt>
      <dd>{best}</dd>
    </div>
  </dl>
  {#if streaks.length}
    <ol class="mt-4 grid gap-4">
      {#each streaks.slice(0, 5) as streak (streak.start)}
        <li>
          <div class="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs">
            <span class="text-muted">
              {formatDate(streak.start)} – {formatDate(streak.end)}
            </span>
            <span>
              {streak.duration}
              {streak.duration === 1 ? 'day' : 'days'}
            </span>
          </div>
          <div class="mt-1.5 h-1 bg-line/20" aria-hidden="true">
            <div
              class="h-full bg-done"
              style:width={(streak.duration / streaks[0].duration) * 100 + '%'}
            ></div>
          </div>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="mt-4 text-sm text-muted">No streaks yet.</p>
  {/if}
</section>
