<script lang="ts">
  import { getSettings } from '$lib/settings';
  import X from '@lucide/svelte/icons/x';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { getJournal } from '$lib/habits/journal';
  import HabitStats from '$lib/habits/stats/HabitStats.svelte';

  const { t } = getSettings();

  // The tracker and its detail route are both static pages.
  const journal = getJournal();
  const habit = $derived(
    journal.habits.find(({ id }) => id === page.url.searchParams.get('id'))
  );
</script>

<div class="habit-detail">
  <header class="flex items-start justify-between gap-3">
    <h1 class="page-title min-w-0 [overflow-wrap:anywhere]">
      {habit?.name ?? t('Habit unavailable')}
    </h1>
    <a
      href={resolve('/')}
      class="icon-button"
      aria-label={t('Close habit details')}
      title={t('Close habit details')}
    >
      <X size={18} />
    </a>
  </header>
  {#if habit}
    {#key habit.id}
      <HabitStats
        {habit}
        today={journal.today}
        onChange={journal.changeHabit}
      />
    {/key}
  {/if}
</div>

<style>
  .habit-detail {
    transition: opacity var(--motion-settle);
  }

  @starting-style {
    .habit-detail {
      opacity: 0;
    }
  }
</style>
