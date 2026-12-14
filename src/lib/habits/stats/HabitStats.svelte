<script lang="ts">
  import { getSettings } from '$lib/settings';
  import {
    habitColors,
    frequencies,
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

  const { t } = getSettings();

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

  const summary = $derived([
    { label: 'Current streak', value: streakLabel(stats.current?.duration) },
    { label: 'Longest streak', value: streakLabel(stats.streaks[0]?.duration) },
    { label: 'Completions', value: stats.completions.length }
  ]);

  function streakLabel(duration = 0) {
    if (stats.score === undefined) return '—';

    return duration + ' ' + t(duration === 1 ? 'day' : 'days');
  }
</script>

<svelte:head>
  <title>{habit.name} · Kournal</title>
</svelte:head>

<div
  style:--habit-color={habitColors[habit.color]}
  style:--mark-diameter={2 * recordedCircleRadius * recordedDefaultScale + 'px'}
>
  <p class="page-subtitle mt-1">
    {habit.frequency !== 'custom'
      ? t(frequencies[habit.frequency])
      : t(habit.days === 1 ? '{count} per day' : '{count} every {days} days', {
          count: t(habit.times === 1 ? '{value} time' : '{value} times', {
            value: habit.times
          }),
          days: habit.days
        })}
  </p>
  {#if habit.description}
    <p
      class="mt-5 max-w-prose text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]"
    >
      {habit.description}
    </p>
  {/if}
  <dl class="mt-8 mb-9 flex flex-wrap gap-x-8 gap-y-2 text-xs">
    {#each summary as { label, value } (label)}
      <div>
        <dt class="text-muted">{t(label)}</dt>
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
