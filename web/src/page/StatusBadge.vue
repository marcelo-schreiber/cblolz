<!-- The server's status, in the corner. -->
<script setup lang="ts">
import { t } from "../i18n";
import type { ShownStatus } from "../server";

type Shown = ShownStatus | "asking" | "waiting";

/** `asking`: a question runs; `waiting`: the API asked for a pause. */
defineProps<{ status: Shown }>();
</script>

<template>
  <span id="server-status" class="status-badge" :data-status="status" role="status">{{
    t(`status.${status}`)
  }}</span>
</template>
