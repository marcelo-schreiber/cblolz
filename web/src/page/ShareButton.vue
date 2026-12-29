<!-- "Compartilhar": the phone's own sheet, or the link copied. If neither works, the link itself. -->
<script setup lang="ts">
import { useTimeoutFn } from "@vueuse/core";
import { ref } from "vue";
import ControlIcon from "../replay/ControlIcon.vue";

/** `link`: makes the link, or null if it could not. `title` goes with it to the phone's sheet. */
const { link, title } = defineProps<{ link: () => Promise<URL | null>; title: string }>();

const LABELS = {
  idle: "Compartilhar",
  making: "Criando link…",
  copied: "Link copiado",
  failed: "Não deu, tente de novo",
};
const state = ref<keyof typeof LABELS>("idle");
/** Shown to be copied by hand. */
const shown = ref("");
const { start } = useTimeoutFn(() => (state.value = "idle"), 3_000, { immediate: false });

async function hand(url: string): Promise<keyof typeof LABELS> {
  if (window.matchMedia("(pointer: coarse)").matches && "share" in navigator) {
    try {
      await navigator.share({ title, url });
      return "idle";
    } catch (error) {
      // Closed without choosing: nothing else to do.
      if (error instanceof DOMException && error.name === "AbortError") return "idle";
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    shown.value = url;
    return "idle";
  }
}

async function share() {
  if (state.value === "making") return;
  state.value = "making";
  const url = await link();
  state.value = url ? await hand(url.href) : "failed";
  if (state.value !== "idle") start();
}
</script>

<template>
  <span class="share">
    <input
      v-if="shown"
      class="share-link"
      type="text"
      readonly
      aria-label="Link"
      :value="shown"
      @focus="($event.target as HTMLInputElement).select()"
    />
    <button class="btn-link" type="button" data-share @click="share">
      <ControlIcon name="share" /> <span role="status">{{ LABELS[state] }}</span>
    </button>
  </span>
</template>
