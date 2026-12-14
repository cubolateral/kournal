<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  let {
    children,
    class: className,
    revealArrow = false
  }: {
    children: Snippet;
    class?: HTMLAttributes<HTMLElement>['class'];
    revealArrow?: boolean;
  } = $props();
</script>

<span class={['field-frame', className]} class:reveal-arrow={revealArrow}>
  <ChevronRight size={15} aria-hidden="true" />
  {@render children()}
</span>

<style>
  .field-frame {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-inline-size: 0;
  }

  .field-frame :global(svg) {
    flex: none;
    color: var(--muted);
    transition:
      translate var(--motion-feedback),
      color var(--motion-feedback),
      opacity var(--motion-feedback);
  }

  @starting-style {
    .field-frame :global(svg) {
      opacity: 0;
      translate: -0.25rem;
      color: var(--muted);
    }
  }

  .field-frame:has(:global(textarea)) {
    align-items: flex-start;
  }

  .field-frame:has(:global(textarea)) :global(svg) {
    margin-block-start: 0.75rem;
  }

  .reveal-arrow {
    gap: 0;
    transition: gap var(--motion-settle);
  }

  .reveal-arrow :global(svg) {
    inline-size: 0;
    opacity: 0;
    transition:
      inline-size var(--motion-settle),
      opacity var(--motion-settle),
      translate var(--motion-settle),
      color var(--motion-feedback);
  }

  .reveal-arrow:focus-within {
    gap: 0.625rem;
  }

  .reveal-arrow:focus-within :global(svg) {
    inline-size: 15px;
    opacity: 1;
  }

  @media (hover: hover) {
    .reveal-arrow:hover {
      gap: 0.625rem;
    }

    .reveal-arrow:hover :global(svg) {
      inline-size: 15px;
      opacity: 1;
    }
  }

  .field-frame:focus-within :global(svg) {
    translate: 0.25rem;
    color: var(--ink);
  }
</style>
