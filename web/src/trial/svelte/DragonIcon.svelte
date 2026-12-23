<!-- Decorative: the words beside it name the dragon. One silhouette per element, never color alone. -->
<script lang="ts">
  import { dragonPath } from "../shared/dragons";
  import { dragonColor } from "../shared/marks";

  let { subtype, size = 14 }: { subtype: string | null; size?: number } = $props();
</script>

<svg
  viewBox="0 0 16 16"
  width={size}
  height={size}
  style:color={dragonColor(subtype)}
  aria-hidden="true"
  focusable="false"
>
  <path fill="currentColor" fill-rule="evenodd" d={dragonPath(subtype)} />
</svg>

<style>
  svg {
    flex: none;
  }
</style>
