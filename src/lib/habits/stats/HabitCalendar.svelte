<script lang="ts">
  import {
    nextStatus,
    recordStatus,
    statuses,
    type Habit,
    type HabitChange
  } from '../model';
  import { dateKey, dayNumber, formatDate, weekdayIndex } from './statistics';
  import { pan } from '../pan';

  let {
    habit,
    today,
    onChange
  }: {
    habit: Habit;
    today: string;
    onChange: (change: HabitChange) => Promise<boolean>;
  } = $props();

  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let weekCount = $state(13);
  const last = $derived(dayNumber(today));
  const currentWeek = $derived(last - weekdayIndex(last));
  const weeks = $derived(
    Array.from({ length: weekCount }, (_, index) => {
      const start = currentWeek - index * 7;
      const end = Math.min(start + 6, last);
      return {
        index,
        days: Array.from(
          { length: Math.max(0, end - start + 1) },
          (_, day) => end - day
        ),
        month: formatDate(end, { month: 'short' }),
        showMonth:
          index === 0 ||
          formatDate(end, { month: 'numeric', year: 'numeric' }) !==
            formatDate(Math.min(start - 1, last), {
              month: 'numeric',
              year: 'numeric'
            })
      };
    })
  );

  function loadOlder() {
    weekCount += 13;
  }
</script>

<section class="min-w-0">
  <h2 class="text-sm font-bold">Calendar</h2>

  <div
    class="mt-2 overflow-x-auto pan-rail"
    use:pan={{ onReachEnd: loadOlder }}
  >
    <div class="calendar-grid" style:--weeks={weekCount}>
      {#each weeks as week (week.index)}
        {#if week.showMonth}
          <span
            class="calendar-month"
            style:grid-column={week.index + 1}
            style:grid-row="1"
          >
            {week.month}
          </span>
        {/if}
        {#each week.days as day (day)}
          {@const key = dateKey(day)}
          {@const status = recordStatus(habit, key)}
          {@const label =
            formatDate(day, { dateStyle: 'full' }) + ', ' + statuses[status]}
          <button
            type="button"
            class="calendar-day"
            class:unknown={status === 'unknown'}
            class:done={status === 'done'}
            class:missed={status === 'missed'}
            class:skipped={status === 'skipped'}
            aria-current={key === today ? 'date' : undefined}
            aria-label={label}
            title={label}
            style:grid-column={week.index + 1}
            style:grid-row={weekdayIndex(day) + 2}
            onclick={() =>
              void onChange({
                type: 'record',
                id: habit.id,
                day: key,
                status: nextStatus(status)
              })}
          >
            {Number(key.slice(-2))}
          </button>
        {/each}
      {/each}
      {#each weekdays as weekday, index (weekday)}
        <span
          class="calendar-weekday"
          style:grid-column={weekCount + 1}
          style:grid-row={index + 2}
        >
          {weekday}
        </span>
      {/each}
    </div>
  </div>
</section>

<style>
  .pan-rail {
    cursor: grab;
    scrollbar-width: none;
  }
  .pan-rail:active {
    cursor: grabbing;
  }
  .pan-rail::-webkit-scrollbar {
    display: none;
  }
  .calendar-grid {
    display: grid;
    width: max-content;
    grid-template-columns: repeat(var(--weeks), 32px) 28px;
    grid-template-rows: 1rem repeat(7, 32px);
    gap: 0;
    padding: 2px 0;
  }
  .calendar-month,
  .calendar-weekday {
    align-self: center;
    padding-left: 2px;
    color: var(--muted);
    font-size: 0.62rem;
  }
  .calendar-month {
    overflow: hidden;
    text-overflow: clip;
    white-space: nowrap;
  }
  .calendar-day {
    display: grid;
    width: 32px;
    height: 32px;
    place-items: center;
    background: color-mix(in srgb, var(--line) 28%, var(--page));
    color: var(--ink);
    font-size: 0.65rem;
  }
  .calendar-day.unknown {
    background: transparent;
    color: var(--ink);
  }
  .calendar-day.done {
    background: var(--done);
    color: #000;
  }
  .calendar-day.missed {
    background: var(--missed);
    color: #000;
  }
  .calendar-day.skipped {
    background: var(--skipped);
    color: #000;
  }
  .calendar-day:hover {
    opacity: 0.7;
  }
  .calendar-day[aria-current='date'] {
    font-weight: bold;
    text-decoration: underline;
  }
</style>
