<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  import FieldFrame from './FieldFrame.svelte';

  let { value = $bindable(), ...props }: HTMLTextareaAttributes = $props();
</script>

<FieldFrame>
  <textarea
    {...props}
    bind:value
    class={['control min-h-20 resize-y', props.class]}></textarea>
</FieldFrame>
