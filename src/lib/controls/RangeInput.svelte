<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  let props: Omit<HTMLInputAttributes, 'type'> = $props();
</script>

<input {...props} type="range" class={['range-input', props.class]} />

<style>
  input {
    appearance: none;
    background: transparent;
    block-size: 1.75rem;
    cursor: pointer;
  }

  input::-webkit-slider-runnable-track {
    height: 2px;
    background: var(--muted);
  }

  input::-moz-range-track {
    height: 2px;
    background: var(--muted);
  }

  input::-webkit-slider-thumb {
    appearance: none;
    width: 0.75rem;
    height: 0.75rem;
    margin-top: calc(1px - 0.375rem);
    border: 0;
    border-radius: 50%;
    background: var(--ink);
    transition: scale var(--motion-feedback);
  }

  input::-moz-range-thumb {
    width: 0.75rem;
    height: 0.75rem;
    border: 0;
    border-radius: 50%;
    background: var(--ink);
    transition: scale var(--motion-feedback);
  }

  input:focus-visible::-webkit-slider-thumb,
  input:hover::-webkit-slider-thumb {
    scale: 1.15;
  }

  input:focus-visible::-moz-range-thumb,
  input:hover::-moz-range-thumb {
    scale: 1.15;
  }
</style>
