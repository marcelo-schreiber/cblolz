package com.cblolz.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.query.QueryProblem;
import com.cblolz.query.QueryProblem.Code;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class McpFeedbackTest {

  @Test
  void everyProblemHasASentenceWithItsArguments() {
    for (Code code : Code.values()) {
      List<String> args = Collections.nCopies(code.arity(), "ARG" + code.ordinal());
      String text = McpFeedback.of(new QueryProblem(code, args));
      assertThat(text).as(code.name()).isNotBlank().doesNotContain("%s", "%d");
      for (String arg : args) {
        assertThat(text).as(code.name()).contains(arg);
      }
    }
  }

  /** The SDK would send the client the exception's message. */
  @Test
  void anUnexpectedErrorIsAFixedText() {
    var result =
        McpTools.safely(() -> {
          throw new IllegalStateException("/app/secret");
        });

    assertThat(result.isError()).isTrue();
    assertThat(result.content().toString()).contains(McpTools.INTERNAL).doesNotContain("secret");
  }
}
