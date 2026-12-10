<script lang="ts">
  import type { Status } from './model';

  let { status }: { status: Status } = $props();
</script>

<span class={`status-square ${status}`} aria-hidden="true"></span>
