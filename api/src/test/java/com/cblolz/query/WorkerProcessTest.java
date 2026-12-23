package com.cblolz.query;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assumptions.assumeThat;

import com.cblolz.query.QueryFailedException.Kind;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * RT-020: a query that ends well but leaves the worker almost no memory would make the next one,
 * anyone's, fail. The worker here is a script that reports the memory each test needs.
 */
class WorkerProcessTest {

  private static final long LIMIT_KB = 320 * 1024;

  @BeforeAll
  static void needsAShell() {
    assumeThat(Path.of("/bin/sh")).isExecutable();
  }

  /** A worker that answers every query with one row and this much memory in use and just taken. */
  private static WorkerProcess worker(long dataKb, long growthKb) {
    String ready = "{\"ready\":true,\"pid\":1,\"dataLimitBytes\":" + LIMIT_KB * 1024 + "}";
    String answer =
        "{\"id\":%s,\"result\":{\"columns\":[{\"name\":\"n\",\"type\":\"INTEGER\"}],\"rows\":[[1]],"
            + "\"truncations\":[]},\"peakRssKb\":1,\"dataKb\":"
            + dataKb
            + ",\"dataGrowthKb\":"
            + growthKb
            + "}";
    String script =
        "read -r config; echo '%s'; id=0; while read -r line; do id=${line#*:}; id=${id%%%%,*};"
                .formatted(ready)
            + " printf '"
            + answer
            + "\\n' \"$id\"; done";
    return new WorkerProcess(
        QueryTestSupport.limits(), List.of("/bin/sh", "-c", script), Duration.ofSeconds(5));
  }

  @Test
  void aWorkerWithRoomLeftIsKept() {
    try (WorkerProcess worker = worker(LIMIT_KB - 17 * 1024, 100 * 1024)) {
      assertThat(worker.query("SELECT 1").rows()).hasSize(1);
      assertThat(worker.query("SELECT 1").rows()).hasSize(1);
      assertThat(worker.starts()).isOne();
    }
  }

  @Test
  void aQueryThatTookAlmostAllOfItsMemoryCountsAsOneThatRanOut() {
    try (WorkerProcess worker = worker(LIMIT_KB - 5 * 1024, 100 * 1024)) {
      assertThatThrownBy(() -> worker.query("SELECT 1"))
          .isInstanceOfSatisfying(
              QueryFailedException.class, e -> assertThat(e.kind()).isEqualTo(Kind.MEMORY));
      worker.warmUp();
      assertThat(worker.starts()).isEqualTo(2);
    }
  }

  @Test
  void aSmallQueryOnAFullWorkerGetsItsAnswerAndTheNextOneANewWorker() {
    try (WorkerProcess worker = worker(LIMIT_KB - 5 * 1024, 100)) {
      assertThat(worker.query("SELECT 1").rows()).hasSize(1);
      worker.warmUp();
      assertThat(worker.starts()).isEqualTo(2);
    }
  }
}
