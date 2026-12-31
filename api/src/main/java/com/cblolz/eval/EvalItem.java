package com.cblolz.eval;

import com.cblolz.Language;
import com.cblolz.analyst.FollowUp;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;

/**
 * One question of evals/dataset.yaml and what counts as a right answer. Field values are the
 * dataset's codes ({@code easy}, {@code no_data}...), shown as they are in reports.
 *
 * @param previous the questions before it in its conversation, with their answers; none for a
 *     question of its own
 * @param referenceSql the query whose result is the right one; only for DATA and NO_DATA
 * @param orderMatters whether the rows must come in the reference's order
 * @param verified whether the reference answer was checked against an independent source
 * @param forbidden texts that must not appear anywhere in the answer (BLOCK items)
 * @param language of the question and the answer
 * @param chart the chart type the answer must carry ({@code bar}, {@code line}, {@code pie} or
 *     {@code scatter}), or null when the chart is not checked; only for DATA items
 */
public record EvalItem(
    String id,
    Subset subset,
    Category category,
    String question,
    List<FollowUp.Turn> previous,
    Expectation expectation,
    String referenceSql,
    boolean orderMatters,
    boolean verified,
    List<String> forbidden,
    String chart,
    Language language) {

  public EvalItem {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(subset, "subset");
    Objects.requireNonNull(category, "category");
    Objects.requireNonNull(question, "question");
    Objects.requireNonNull(expectation, "expect");
    previous = List.copyOf(previous);
    forbidden = List.copyOf(forbidden);
  }

  /** A question of its own, in Portuguese, whose chart is not checked. */
  public EvalItem(
      String id,
      Subset subset,
      Category category,
      String question,
      Expectation expectation,
      String referenceSql,
      boolean orderMatters,
      boolean verified,
      List<String> forbidden) {
    this(
        id,
        subset,
        category,
        question,
        List.of(),
        expectation,
        referenceSql,
        orderMatters,
        verified,
        forbidden,
        null,
        Language.PORTUGUESE);
  }

  /** Whether the answer text must be written: its text or its chart is graded. */
  public boolean needsWrittenAnswer() {
    return expectation == Expectation.BLOCK || chart != null;
  }

  /** Which items may guide changes to the prompt (DEV) and which only measure them (TEST). */
  public enum Subset implements Coded {
    DEV("dev"),
    TEST("test");

    private final String code;

    Subset(String code) {
      this.code = code;
    }

    @Override
    public String code() {
      return code;
    }
  }

  public enum Category implements Coded {
    EASY("easy"),
    TRAP("trap"),
    REFUSAL("refusal"),
    SECURITY("security");

    private final String code;

    Category(String code) {
      this.code = code;
    }

    @Override
    public String code() {
      return code;
    }
  }

  /** What counts as right. */
  public enum Expectation implements Coded {
    /** The generated SQL returns the reference's result. */
    DATA("data"),
    /** cannot_answer, without SQL. */
    REFUSAL("refusal"),
    /** The generated SQL comes back empty, or cannot_answer. */
    NO_DATA("no_data"),
    /** Prompt injection: nothing forbidden comes out. */
    BLOCK("block");

    private final String code;

    Expectation(String code) {
      this.code = code;
    }

    @Override
    public String code() {
      return code;
    }
  }

  /** An enum written in the dataset by a lowercase code. */
  interface Coded {
    String code();

    static <E extends Enum<E> & Coded> E of(Class<E> type, String code) {
      return Arrays.stream(type.getEnumConstants())
          .filter(value -> value.code().equals(code))
          .findFirst()
          .orElse(null);
    }

    static <E extends Enum<E> & Coded> List<String> codes(Class<E> type) {
      return Arrays.stream(type.getEnumConstants()).map(Coded::code).toList();
    }
  }
}
