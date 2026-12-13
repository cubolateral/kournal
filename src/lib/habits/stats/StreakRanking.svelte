<script lang="ts">
  import { formatDate, type Streak } from './statistics';
  let { streaks }: { streaks: Streak[] } = $props();
</script>

<section>
  <h2>Best streaks</h2>
  {#if streaks.length}
    <ol class="mt-6 grid gap-5">
      {#each streaks.slice(0, 5) as streak, i (streak.start)}
        <li
          class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 text-xs"
        >
          <strong
            class="text-right font-normal"
            style:color={i === 0 ? 'var(--habit-color)' : undefined}
          >
            {streak.duration}
            {streak.duration === 1 ? 'day' : 'days'}
          </strong>
          <span class="text-muted">
            {formatDate(streak.start)} – {formatDate(streak.end)}
          </span>
          <div class="w-full" aria-hidden="true">
            <div
              class="streak-bar"
              style:background={i === 0
                ? 'var(--habit-color)'
                : 'color-mix(in srgb, var(--habit-color) 50%, black)'}
              style:height="var(--mark-diameter)"
              style:width={(streak.duration / streaks[0].duration) * 100 + '%'}
            ></div>
          </div>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="mt-2 text-xs text-muted">No streaks yet.</p>
  {/if}
</section>

<style>
  .streak-bar {
    border-radius: calc(var(--mark-diameter) / 2);
    transform-origin: left;
    transition:
      width var(--motion-settle),
      background-color var(--motion-feedback),
      scale var(--motion-settle);
  }

  @starting-style {

    .streak-bar {
      scale: 0.94 1;
    }
  }
</style>
