<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { getJournal } from '$lib/habits/journal';
  import HabitStats from '$lib/habits/stats/HabitStats.svelte';

  // The tracker and its detail route are both static pages.
  const journal = getJournal();
  const habit = $derived(
    journal.habits.find(({ id }) => id === page.url.searchParams.get('id'))
  );
</script>

<div class="mx-auto max-w-6xl">
  <header class="mb-3 flex items-center gap-2 border-b border-line/40 pb-2">
    <a
      href={resolve('/')}
      class="icon-button"
      aria-label={'Back to ' + journal.title}
      title={journal.title}
    >
      <ArrowLeft size={18} />
    </a>
    <h1 class="text-xl font-bold break-words">
      {habit?.name ?? 'Habit unavailable'}
    </h1>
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
