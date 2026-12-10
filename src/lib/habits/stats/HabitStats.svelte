<script lang="ts">
  import { frequencyLabel, type Habit, type HabitChange } from '../model';
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import HabitCalendar from './HabitCalendar.svelte';
  import CompletionHistory from './CompletionHistory.svelte';
  import ScoreHistory from './ScoreHistory.svelte';
  import StreakRanking from './StreakRanking.svelte';
  import WeekdayFrequency from './WeekdayFrequency.svelte';
  import {
    dayNumber,
    habitStatistics,
    percent,
    scoreChange
  } from './statistics';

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
  const metrics = $derived([
    ['Score', percent(stats.score)],
    ['30 days', changeLabel(scoreChange(stats.scores, last - 30))],
    ['365 days', changeLabel(scoreChange(stats.scores, last - 365))],
    ['Total', stats.completions.length]
  ]);

  function changeLabel(change: number | undefined) {
    if (change === undefined) return '—';
    const points = Math.round(change * 1000) / 10;
    return (points > 0 ? '+' : '') + points + ' pp';
  }

  function streakLabel(duration = 0) {
    if (stats.score === undefined) return '—';
    return duration + (duration === 1 ? ' day' : ' days');
  }
</script>

<svelte:head>
  <title>{habit.name} · Kournal</title>
</svelte:head>

<div class="px-3 py-3 text-center">
  {#if habit.description}
    <p class="text-sm break-words whitespace-pre-wrap">{habit.description}</p>
  {/if}
  <p class="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">
    <CalendarDays size={13} />
    {frequencyLabel(habit)}
  </p>
</div>

<div class="mt-3 space-y-6 [&>section]:min-w-0">
  <section>
    <h2 class="text-sm font-bold">Overview</h2>
    <dl class="mt-3 grid grid-cols-4 gap-1 text-center">
      {#each metrics as [label, value] (label)}
        <div class="flex flex-col-reverse items-center gap-1">
          <dt class="text-[0.7rem] text-muted">{label}</dt>
          <dd class="text-xs font-bold text-done sm:text-sm">{value}</dd>
        </div>
      {/each}
    </dl>
  </section>
  <ScoreHistory scores={stats.scores} {last} />
  <CompletionHistory
    completions={stats.completions}
    first={stats.firstRecord}
    {last}
  />
  <HabitCalendar {habit} {today} {onChange} />
  <StreakRanking
    streaks={stats.streaks}
    current={streakLabel(stats.current?.duration)}
    best={streakLabel(stats.streaks[0]?.duration)}
  />
  <WeekdayFrequency
    completions={stats.completions}
    first={stats.firstRecord}
    {last}
  />
</div>
