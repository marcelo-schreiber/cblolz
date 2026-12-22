package com.cblolz.analyst;

import com.cblolz.analyst.LlmClient.Message;
import com.cblolz.analyst.LlmClient.Role;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.List;

/**
 * The most tokens a prompt can have, without the provider's tokenizer. The system prompts are fixed
 * text of a known kind (Portuguese, SQL and column names), so a ratio is enough. Everything else
 * (the question, the SQL the model wrote, errors, names, rows) can be anything, and digits or rare
 * characters take a token per byte.
 */
final class PromptTokens {

  /**
   * Characters per token of the system prompts, below the real ratio: the provider counts 6,677
   * tokens in the 22,363 characters of the SQL one (3.35 per token, 2026-12-19). Measure again if
   * their language or the models change.
   */
  static final double SYSTEM_CHARS_PER_TOKEN = 2.5;

  private PromptTokens() {}

  static int atMost(List<Message> messages) {
    long total = 0;
    for (Message message : messages) {
      if (message.text() != null) {
        total += message.role() == Role.SYSTEM ? system(message.text()) : any(message.text());
      }
    }
    return (int) Math.min(Integer.MAX_VALUE, total);
  }

  static int system(String text) {
    return (int) Math.ceil(text.length() / SYSTEM_CHARS_PER_TOKEN);
  }

  /** One per UTF-8 byte: a byte-level tokenizer has no smaller token. */
  static int any(String text) {
    // The models' tokenizer composes the text (NFC) first, which makes a few characters longer.
    return Math.max(bytes(text), bytes(Normalizer.normalize(text, Normalizer.Form.NFC)));
  }

  static int bytes(String text) {
    return text.getBytes(StandardCharsets.UTF_8).length;
  }
}
