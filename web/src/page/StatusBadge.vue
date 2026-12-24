<!-- The server's status, in the corner. -->
<script setup lang="ts">
import type { ShownStatus } from "../server";

defineProps<{ status: ShownStatus }>();

const LABELS: Record<ShownStatus, string> = {
  checking: "Conectando",
  ready: "Pronto",
  starting: "Acordando",
  offline: "Sem conexão",
  unavailable: "Indisponível",
};
</script>

<template>
  <span id="server-status" class="status-badge" :data-status="status" role="status">{{
    LABELS[status]
  }}</span>
</template>
