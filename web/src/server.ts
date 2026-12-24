/**
 * Whether the server would answer a question now. Render's free plan sleeps after 15 min without
 * requests and its worker can be restarting, so the page keeps one view of the server here.
 */
import { promiseTimeout, until } from "@vueuse/core";
import { computed, onScopeDispose, ref } from "vue";
import { fetchStatus, type CallOptions, type ServerStatus } from "./api";

export type ShownStatus = ServerStatus | "checking";

interface ServerOptions {
  call: CallOptions;
  /** Between status checks, by the last status seen. */
  delays: Record<ServerStatus, number>;
  /** A status check slower than this means the server is waking up. */
  slowCheckMs: number;
  /** How old a "ready" may be before it is checked again. */
  refreshMs: number;
}

export function useServer({ call, delays, slowCheckMs, refreshMs }: ServerOptions) {
  const status = ref<ShownStatus>("checking");
  const polling = ref(false);
  const slow = ref(false);
  /** When the status was last read, and until when to keep reading it. */
  let checkedAt = 0;
  let pollUntil = 0;
  let stopped = false;
  onScopeDispose(() => (stopped = true));

  /**
   * What the corner says. While the page still checks, a slow or failed check is a server waking up
   * (Render holds the first request ~40 s, and its proxy may answer without CORS meanwhile); "Sem
   * conexão" only once the page gives up.
   */
  const shown = computed<ShownStatus>(() => {
    const waking =
      (status.value === "checking" && slow.value) || (status.value === "offline" && polling.value);
    return waking ? "starting" : status.value;
  });

  /** Checks until ready or `forMs` passes; one loop at a time, extended by later calls. */
  async function poll(forMs: number) {
    pollUntil = Math.max(pollUntil, Date.now() + forMs);
    if (polling.value) return;
    polling.value = true;
    while (!stopped) {
      const timer = setTimeout(() => (slow.value = true), slowCheckMs);
      const next = await fetchStatus(call);
      clearTimeout(timer);
      slow.value = false;
      checkedAt = Date.now();
      status.value = next;
      if (next === "ready" || checkedAt >= pollUntil) break;
      await promiseTimeout(delays[next]);
    }
    polling.value = false;
  }

  /** True once the server is ready, false after the timeout. */
  async function waitForReady(timeout: number): Promise<boolean> {
    void poll(timeout);
    return (await until(status).toBe("ready", { timeout })) === "ready";
  }

  /** An old "ready" is not trusted: the server may have gone back to sleep. */
  function expire() {
    if (status.value === "ready" && Date.now() - checkedAt >= refreshMs) status.value = "checking";
  }

  return { status, shown, polling, poll, waitForReady, expire };
}
