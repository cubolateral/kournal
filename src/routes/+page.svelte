<script lang="ts">
  import HabitTracker from '$lib/habits/HabitTracker.svelte';
  import { getJournal } from '$lib/habits/journal';

  const journal = getJournal();
</script>

<HabitTracker
  habits={journal.habits}
  today={journal.today}
  title={journal.title}
  onChange={journal.changeHabit}
  onRenameTitle={journal.renameHabitTitle}
/>
