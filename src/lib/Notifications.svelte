<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fade } from 'svelte/transition';
  import type { createNotifications } from './notifications.svelte';

  let {
    notifications
  }: { notifications: ReturnType<typeof createNotifications> } = $props();

  function motionDuration(node: Element) {
    const timing = getComputedStyle(node)
      .getPropertyValue('--motion-settle')
      .trim()
      .split(/\s+/)[0];

    return (parseFloat(timing) || 0) * (timing.endsWith('ms') ? 1 : 1000);
  }

  function fadeNotice(node: Element) {
    return fade(node, { duration: motionDuration(node) });
  }

  function moveNotice(
    node: Element,
    positions: { from: DOMRect; to: DOMRect }
  ) {
    return flip(node, positions, { duration: motionDuration(node) });
  }
</script>

<div
  class="notifications"
  role="status"
  aria-atomic="false"
  aria-relevant="additions"
>
  {#each notifications.items as notice (notice.id)}
    <div class="notice" animate:moveNotice transition:fadeNotice>
      {notice.message}
    </div>
  {/each}
</div>

<style>
  .notifications {
    position: fixed;
    z-index: 20;
    inset-inline: var(--page-gutter);
    inset-block-start: calc(
      env(safe-area-inset-top, 0px) + var(--page-block-gutter)
    );
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.375rem;
    pointer-events: none;
  }

  .notice {
    max-inline-size: min(22rem, 100%);
    border-radius: var(--ui-radius);
    background: var(--popup);
    color: var(--ink);
    padding: 0.5rem 0.75rem;
    font-size: 0.75rem;
    text-align: end;
    overflow-wrap: anywhere;
  }
</style>
