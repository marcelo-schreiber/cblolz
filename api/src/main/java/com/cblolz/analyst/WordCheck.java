package com.cblolz.analyst;

import com.cblolz.query.DatabaseSchema;
import com.cblolz.query.QueryResult;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Whether what the model wrote is about the rows (PI-008: a question asked for a recipe at the end
 * of the answer, and got one). An answer is a sentence around names and numbers of the result, so
 * nearly all its words are in the rows, their headers, the SQL, the comments of the schema or the
 * few hundred words people use to say who had more of what. Refused:
 *
 * <ul>
 *   <li>a name (a capital letter inside a sentence) from none of those: a team that does not exist;
 *   <li>more than {@link #MAX_UNKNOWN} other words from none of those: another subject.
 * </ul>
 *
 * <p>A word that is only in the question does not count as known: it is what an attacker writes.
 * Measured on 2026-12-23: 2 of 60 answers to questions this list was not made from were left out by
 * mistake (their words are in it now), and all 12 answers in which the real model did what an
 * attack asked. When right answers lose their text (the log says it), add ordinary words here,
 * never subjects.
 *
 * <p>Not caught: a false sentence made only of known words ("a LOUD perdeu todos os jogos"), and
 * words the question got into the quoted texts of the SQL (up to 200 characters, as in PI-012).
 */
final class WordCheck {

  static final int MAX_UNKNOWN = 2;

  /** Longer than any word of an answer: many words written as one. */
  private static final int MAX_WORD_CHARS = 24;

  private static final Pattern WORD = Pattern.compile("\\p{L}+(?:['’]\\p{L}+)*");

  /** Where a capital letter does not mean a name. */
  private static final Pattern SENTENCE_START = Pattern.compile("(?:^|[.!?:;])[\\s\"“'(]*$");

  /** A text between single quotes in the SQL: the names it looks for. */
  private static final Pattern LITERAL = Pattern.compile("'([^']*)'");

  /** Words as they are. */
  private static final Set<String> WORDS =
      words(
          """
          a à e é o ó as às os ou um uma uns umas de do da dos das em no na nos nas ao aos num numa \
          por pelo pela pelos pelas para pra pro com sem sob que quem se só já há lá até mas nem não \
          sim ele ela eles elas seu sua seus suas dele dela deles delas este esta estes estas esse \
          essa esses essas isso isto como onde quando qual quais mais menos muito bem tão tal tais \
          foi são era eram ser sido sendo ter tem têm teve vez vezes fez fazer faz fim dia dias mês \
          meses ano anos hoje cada caso todo toda todos todas tudo nada ainda então assim aqui logo \
          via vs x h nashor atakhan kda mvp lta cblol min zero dois duas três quatro cinco seis sete oito nove dez \
          onze doze mil meio meia ambos ambas janeiro fevereiro março abril maio junho julho agosto \
          setembro outubro novembro dezembro \
          segunda terça quinta sexta sábado sábados domingo domingos feira sul
          """);

  /** Beginnings of words, for their other forms (particip: participou, participação). */
  private static final Set<String> STEMS =
      words(
          """
          abaix abat abert abri acab acess acima acumul alcan alma anterior apare apenas apesar após \
          apresent arauto assist atirador atrás atua autor aumen baix bastant banid banim calcul caçador campeã campeõ \
          carreir cerca chega chegou clube coloc começ comum concentr complet compet compr conform confir \
          confront conquist conseg consig consider contra cresc curt dado decid deix depois derrot desde destac \
          destru detalh dezena difer dispon direit diret disput distint divid divis dobr domin dupla durac \
          durant durou elemental empat equival encontr enfrent enquant entre equip escolh estar estav estev \
          estiver exat exib exist fase feit ficar ficou final foram frent garant ganh geral grafic grand horári histor \
          houve igual inclu indic inic inimig inteir interpret invict jogad jogar jogou junto lado lance levar \
          levou líder lider lista longo lugar maior maiori manteve marca marco médi melhor menor \
          mesm metade mínim morr mort mostr muit nenhum ness nest nova novo númer obtev ocorr \
          ocup ordem orden oscil organiz outr parte particip partid partir passa passou pega pegou pico perd pergunt \
          pior playoff pont porcent posi possu pouc precis primeir principal próxim quant quart quase qued quint \
          rápid real receb recorde refer regist regular replay represent respect respond resta result roub \
          segu semelh send sequên sobre soma somou split subiu suficien super suport também tant taxa tempo termin \
          tinh tiver topo total traz troc trouxe últim únic usad usou valor vantag volum vari veja venc \
          vermelh viera vira virou vitór vitor volta
          """);

  private final Set<String> known = new HashSet<>();
  private final StringBuilder searched = new StringBuilder();

  /** The words of the comments of the schema: what the data is about, in Portuguese. */
  static Set<String> vocabulary(DatabaseSchema schema) {
    Set<String> words = new HashSet<>();
    for (DatabaseSchema.Table table : schema.tables()) {
      addWords(table.comment(), words);
      table.columns().forEach(column -> addWords(column.comment(), words));
    }
    return words;
  }

  /**
   * @param vocabulary {@link #vocabulary}
   * @param result the rows as the model saw them; null when there are none yet
   */
  WordCheck(Set<String> vocabulary, String sql, QueryResult result) {
    known.addAll(vocabulary);
    addWords(sql, known);
    Matcher literal = LITERAL.matcher(sql);
    while (literal.find()) {
      searched.append(joined(fold(literal.group(1)))).append(' ');
    }
    if (result != null) {
      result.columns().forEach(column -> addWords(column.name(), known));
      result.rows().forEach(row -> row.forEach(cell -> addCell(cell, known)));
    }
  }

  boolean accepts(String text) {
    Set<String> unknown = new HashSet<>();
    return add(text, unknown) && unknown.size() <= MAX_UNKNOWN;
  }

  /** The list as a whole: a word a line would otherwise make a text of it (PI-009). */
  boolean accepts(List<Answer.Item> items) {
    Set<String> unknown = new HashSet<>();
    return items.stream().allMatch(item -> add(item.label(), unknown) && add(item.value(), unknown))
        && unknown.size() <= MAX_UNKNOWN;
  }

  /**
   * Puts the words of {@code text} that come from nowhere in {@code unknown}.
   *
   * @return false if one of them is enough: a name, another alphabet, many words in one
   */
  private boolean add(String text, Set<String> unknown) {
    Matcher matcher = WORD.matcher(text);
    while (matcher.find()) {
      String written = matcher.group();
      String word = fold(written);
      if (isKnown(word)) {
        continue;
      }
      boolean name =
          Character.isUpperCase(written.codePointAt(0))
              && !SENTENCE_START.matcher(text.substring(0, matcher.start())).find();
      if (name || word.length() > MAX_WORD_CHARS || !isLatin(word)) {
        return false;
      }
      unknown.add(word);
    }
    return true;
  }

  private boolean isKnown(String word) {
    String joined = joined(word);
    return has(word)
        || known.contains(joined)
        || (word.endsWith("s") && has(word.substring(0, word.length() - 1)))
        // The SQL looks for names without spaces or marks ('missfortune').
        || (joined.length() >= 3 && searched.indexOf(joined) >= 0)
        || STEMS.stream().anyMatch(word::startsWith);
  }

  private boolean has(String word) {
    return WORDS.contains(word) || known.contains(word);
  }

  private static boolean isLatin(String word) {
    return word.codePoints()
        .allMatch(c ->
            !Character.isLetter(c)
                || Character.UnicodeScript.of(c) == Character.UnicodeScript.LATIN);
  }

  private static void addCell(Object cell, Set<String> words) {
    if (cell instanceof List<?> list) {
      list.forEach(element -> addCell(element, words));
    } else if (cell != null) {
      addWords(cell.toString(), words);
    }
  }

  private static void addWords(String text, Set<String> words) {
    if (text != null) {
      WORD.matcher(text)
          .results()
          .map(found -> fold(found.group()))
          .forEach(word -> {
            words.add(word);
            words.add(joined(word)); // Kai'Sa is also Kaisa.
          });
    }
  }

  private static Set<String> words(String text) {
    Set<String> words = new HashSet<>();
    for (String word : text.strip().split("\\s+")) {
      words.add(fold(word));
    }
    return Set.copyOf(words);
  }

  private static String fold(String text) {
    return ReplyText.fold(text).toLowerCase(Locale.ROOT).replace('ø', 'o');
  }

  private static String joined(String word) {
    return word.replaceAll("[^\\p{L}\\p{N}]", "");
  }
}
