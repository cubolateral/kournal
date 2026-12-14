<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  import FieldFrame from './FieldFrame.svelte';

  let {
    class: className,
    inputClass,
    showArrow = true,
    element = $bindable(),
    value = $bindable(),
    ...props
  }: HTMLInputAttributes & {
    element?: HTMLInputElement;
    inputClass?: string;
    showArrow?: boolean;
  } = $props();
</script>

{#snippet input()}
  <input
    {...props}
    bind:this={element}
    bind:value
    class={['control', inputClass, !showArrow && className]}
  />
{/snippet}

{#if showArrow}
  <FieldFrame class={className}>
    {@render input()}
  </FieldFrame>
{:else}
  {@render input()}
{/if}

<style>
  input[type='number'] {
    appearance: textfield;
    -moz-appearance: textfield;
  }

  input::-webkit-inner-spin-button,
  input::-webkit-outer-spin-button {
    appearance: none;
    -webkit-appearance: none;
    margin: 0;
  }
</style>
