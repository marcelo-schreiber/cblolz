package com.cblolz.api;

import com.cblolz.Language;
import com.cblolz.analyst.FollowUp;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

/**
 * Body of {@code POST /api/ask}. The question must be a JSON string: Jackson would turn a number or
 * a boolean into text ({@code 123} into "123") and send it to the LLM.
 *
 * @param previous the last questions of the conversation this one goes on from, oldest first, each
 *     with its answer as the page showed it; empty when it goes on from none. The analyst checks
 *     them ({@link FollowUp})
 * @param language of the answer, one of the enum's codes and never free text; Portuguese when it is
 *     missing
 */
public record AskRequest(
    @JsonDeserialize(using = AskRequest.StrictString.class) String question,
    List<FollowUp.Turn> previous,
    Language language) {

  public AskRequest {
    // May hold a null, which List.copyOf would refuse here instead of the analyst.
    previous = previous == null ? List.of() : Collections.unmodifiableList(previous);
    language = Objects.requireNonNullElse(language, Language.PORTUGUESE);
  }

  /**
   * A JSON string as it is; any other token (number, boolean, array, object), or a second one, is
   * refused.
   */
  static final class StrictString extends StdDeserializer<String> {

    private static final long serialVersionUID = 1L;

    StrictString() {
      super(String.class);
    }

    @Override
    public String deserialize(JsonParser parser, DeserializationContext context)
        throws IOException {
      if (parser.currentToken() != JsonToken.VALUE_STRING) {
        return (String) context.handleUnexpectedToken(String.class, parser);
      }
      if (context.getAttribute(StrictString.class) != null) {
        return context.reportInputMismatch(String.class, "The question comes twice"); // BB-005
      }
      context.setAttribute(StrictString.class, true);
      return parser.getText();
    }
  }
}
