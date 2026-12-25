<!-- The server's status, in the corner. -->
<script setup lang="ts">
import type { ShownStatus } from "../server";

type Shown = ShownStatus | "asking" | "waiting";

/** `asking`: a question runs; `waiting`: the API asked for a pause. */
defineProps<{ status: Shown }>();

const LABELS: Record<Shown, string> = {
  checking: "Conectando",
  ready: "Pronto",
  starting: "Acordando",
  offline: "Sem conexão",
  unavailable: "Indisponível",
  asking: "Respondendo",
  waiting: "Em pausa",
};
</script>

<template>
  <span id="server-status" class="status-badge" :data-status="status" role="status">{{
    LABELS[status]
  }}</span>
</template>
