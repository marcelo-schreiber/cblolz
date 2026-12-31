package com.cblolz.analyst;

import java.util.List;

/** One call to the LLM. Implemented by {@link OpenAiLlmClient}; tests script it. */
public interface LlmClient {

  /**
   * @throws AnalystException of an LLM kind if the call fails
   */
  LlmReply complete(List<Message> messages, Mode mode);

  /** Who says what. */
  record Message(Role role, String text) {

    public static Message system(String text) {
      return new Message(Role.SYSTEM, text);
    }

    public static Message user(String text) {
      return new Message(Role.USER, text);
    }

    public static Message assistant(String text) {
      return new Message(Role.ASSISTANT, text);
    }
  }

  enum Role {
    SYSTEM,
    USER,
    ASSISTANT
  }

  /** What the call is for. */
  enum Mode {
    /** Write the SQL: JSON out, reasoning as configured. */
    SQL,
    /** Write the answer: plain text, never reasoning. */
    ANSWER,
    /** Write a follow-up question in full ({@link FollowUp}): a short JSON, never reasoning. */
    FOLLOW_UP
  }
}
