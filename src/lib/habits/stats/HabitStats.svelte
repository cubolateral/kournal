<script lang="ts">
  import {
    habitColors,
    frequencyLabel,
    type Habit,
    type HabitChange
  } from '../model';
  import { recordedCircleRadius, recordedDefaultScale } from '../cellEffects';
  import HabitCalendar from './HabitCalendar.svelte';
  import CompletionHistory from './CompletionHistory.svelte';
  import ScoreHistory from './ScoreHistory.svelte';
  import StreakRanking from './StreakRanking.svelte';
  import WeekdayFrequency from './WeekdayFrequency.svelte';
  import { dayNumber, habitStatistics } from './statistics';

  let {
    habit,
    today,
    onChange
  }: {
    habit: Habit;
    today: string;
    onChange: (change: HabitChange) => Promise<boolean>;
  } = $props();

  const stats = $derived(habitStatistics(habit, today));
  const last = $derived(dayNumber(today));

  function streakLabel(duration = 0) {
    if (stats.score === undefined) return '—';

    return duration + (duration === 1 ? ' day' : ' days');
  }
</script>

<svelte:head>
  <title>{habit.name} · Kournal</title>
</svelte:head>

<div
  style:--habit-color={habitColors[habit.color]}
  style:--mark-diameter={2 * recordedCircleRadius * recordedDefaultScale + 'px'}
>
  <p class="page-subtitle mt-1">{frequencyLabel(habit)}</p>
  {#if habit.description}
    <p
      class="mt-5 max-w-prose text-sm leading-relaxed whitespace-pre-wrap break-words"
    >
      {habit.description}
    </p>
  {/if}
  <dl class="mt-8 mb-9 flex flex-wrap gap-x-8 gap-y-2 text-xs">
    {#each [['Current streak', streakLabel(stats.current?.duration)], ['Longest streak', streakLabel(stats.streaks[0]?.duration)], ['Completions', stats.completions.length]] as [label, value] (label)}
      <div>
        <dt class="text-muted">{label}</dt>
        <dd
          class="mt-1 text-sm"
          style:color={label === 'Current streak'
            ? 'var(--habit-color)'
            : undefined}
        >
          {value}
        </dd>
      </div>
    {/each}
  </dl>
  <div class="space-y-12 md:space-y-16 [&>section]:min-w-0">
    <HabitCalendar {habit} {today} {onChange} />
    <ScoreHistory scores={stats.scores} {last} />
    <CompletionHistory
      completions={stats.completions}
      first={stats.firstRecord}
      {last}
    />
    <WeekdayFrequency completions={stats.completions} />
    <StreakRanking streaks={stats.streaks} />
  </div>
</div>
