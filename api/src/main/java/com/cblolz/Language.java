package com.cblolz;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * The language an answer is written in: the page's, never guessed from the question. The prompts
 * stay in Portuguese (what the evals measured) and only say which language to write.
 */
public enum Language {
  @JsonProperty("pt-BR")
  PORTUGUESE,
  @JsonProperty("en")
  ENGLISH;

  /** The one of the two texts that is in this language. */
  public String pick(String portuguese, String english) {
    return this == ENGLISH ? english : portuguese;
  }
}
