package lol.gume.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Collections;
import java.util.List;
import lol.gume.query.QueryProblem;
import lol.gume.query.QueryProblem.Code;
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
