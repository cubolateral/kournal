<script lang="ts">
  import { getSettings } from '$lib/settings';
  import { dateKey, type Streak } from './statistics';

  const settings = getSettings();
  const { t } = settings;

  function formatDate(day: number, options?: Intl.DateTimeFormatOptions) {
    return settings.date(dateKey(day), options);
  }
  let { streaks }: { streaks: Streak[] } = $props();
</script>

<section>
  <h2>{t('Best streaks')}</h2>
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
            {t(streak.duration === 1 ? 'day' : 'days')}
          </strong>
          <span class="text-muted">
            {formatDate(streak.start)} – {formatDate(streak.end)}
          </span>
          <div class="w-full" aria-hidden="true">
            <div
              class="streak-bar"
              style:background="var(--habit-color)"
              style:opacity={i === 0 ? 1 : 0.5}
              style:height="var(--mark-diameter)"
              style:width={(streak.duration / streaks[0].duration) * 100 + '%'}
            ></div>
          </div>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="mt-2 text-xs text-muted">{t('No streaks yet.')}</p>
  {/if}
</section>

<style>
  .streak-bar {
    border-radius: calc(var(--mark-diameter) / 2);
    transform-origin: left;
    transition:
      width var(--motion-settle),
      background-color var(--motion-feedback),
      opacity var(--motion-feedback),
      scale var(--motion-settle);
  }

  @starting-style {
    .streak-bar {
      scale: 0.94 1;
    }
  }
</style>
