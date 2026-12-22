package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.analyst.LlmClient.Message;
import java.util.List;
import org.junit.jupiter.api.Test;

class PromptTokensTest {

  @Test
  void whatAnyoneCanWriteCountsAtOneTokenPerByte() {
    assertThat(PromptTokens.any("0123456789")).isEqualTo(10);
    assertThat(PromptTokens.any("ação")).isEqualTo(6);
    assertThat(PromptTokens.any("𐤀")).isEqualTo(4);
    // One character of 4 bytes that the tokenizer composes into three.
    assertThat(PromptTokens.any("\uD834\uDD60")).isEqualTo(12);
  }

  /** The provider counts 6,677 tokens in the 22,363 characters of the SQL prompt (2026-12-19). */
  @Test
  void theFixedPromptsCountAboveTheirRealTokens() {
    assertThat(PromptTokens.system("x".repeat(22_363))).isBetween(8_000, 9_000);
  }

  @Test
  void onlySystemMessagesUseTheRatio() {
    assertThat(
            PromptTokens.atMost(
                List.of(
                    Message.system("x".repeat(100)),
                    Message.user("x".repeat(100)),
                    Message.assistant("x".repeat(100)),
                    Message.assistant(null))))
        .isEqualTo(40 + 100 + 100);
  }
}
