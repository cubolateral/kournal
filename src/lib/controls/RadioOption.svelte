<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';

  let {
    children,
    class: className,
    title,
    ...props
  }: Omit<HTMLInputAttributes, 'type' | 'class'> & {
    children: Snippet;
    class?: string;
  } = $props();
</script>

<label class={className} {title}>
  <input {...props} class="peer sr-only" type="radio" />
  {@render children()}
</label>
