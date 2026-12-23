package com.cblolz.replay;

import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryException;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Every game in the database by id, with a name for people ("FURIA x LØS · CBLOL 2026 Split 2
 * Playoffs, final · jogo 5"), loaded once from the worker ({@link FixedQuery#GAME_LABELS}; the
 * database never changes while the app runs). The names come from the data, never from the LLM. If
 * the load fails the catalog is empty for that call and is tried again on the next one.
 */
public final class GameCatalog {

  private static final Logger log = LoggerFactory.getLogger(GameCatalog.class);

  /** A games.id: Leaguepedia's GameId, letters, digits and underscores. */
  private static final Pattern GAME_ID = Pattern.compile("[A-Za-z0-9_]{1,64}");

  private static final Pattern NUMBERED = Pattern.compile("(Week|Day|Round) (\\d+)");

  /** One game: its name and whether it has a video to open. */
  public record Game(String id, String label, int durationSeconds, boolean hasVod) {}

  private final SqlExecutor executor;
  private volatile Map<String, Game> games;

  public GameCatalog(SqlExecutor executor) {
    this.executor = executor;
  }

  /** Whether {@code id} can be a games.id (checked before it goes anywhere). */
  static boolean isGameId(String id) {
    return id != null && GAME_ID.matcher(id).matches();
  }

  /** The game with this id, or null (also when the catalog cannot be loaded now). */
  public Game find(String id) {
    return isGameId(id) ? games().get(id) : null;
  }

  private Map<String, Game> games() {
    Map<String, Game> loaded = games;
    if (loaded != null) {
      return loaded;
    }
    synchronized (this) {
      if (games == null) {
        try {
          games = load(executor.runFixed(FixedQuery.GAME_LABELS));
          log.info("Game catalog: {} games", games.size());
        } catch (QueryException | IllegalStateException e) {
          // Without the catalog an answer just has no game buttons: it must never fail for it.
          log.warn("Cannot load the game catalog now: {}", e.getMessage());
          return Map.of();
        }
      }
      return games;
    }
  }

  /**
   * {@code result} with every text cell that is a game id replaced by the game's name: what the
   * answer writer reads, so it names the game ("LOUD x paiN Gaming · ...") instead of citing a
   * code. Rows of no game come back as they are.
   */
  public QueryResult withNames(QueryResult result) {
    if (result == null
        || result.columns().stream().noneMatch(c -> "VARCHAR".equalsIgnoreCase(c.type()))) {
      return result;
    }
    boolean changed = false;
    List<List<Object>> rows = new java.util.ArrayList<>(result.rows().size());
    for (List<Object> row : result.rows()) {
      List<Object> named = new java.util.ArrayList<>(row);
      for (int i = 0; i < named.size(); i++) {
        if (named.get(i) instanceof String id) {
          Game game = find(id);
          if (game != null) {
            named.set(i, game.label());
            changed = true;
          }
        }
      }
      rows.add(named);
    }
    return changed ? new QueryResult(result.columns(), rows, result.truncations()) : result;
  }

  static Map<String, Game> load(QueryResult result) {
    if (result.truncated()) {
      throw new IllegalStateException("The game catalog does not fit its limits");
    }
    Map<String, Game> out = new HashMap<>();
    for (List<Object> row : result.rows()) {
      Map<String, Object> r = Rows.byName(result, row);
      String id = (String) r.get("id");
      out.put(
          id,
          new Game(
              id,
              label(
                  (String) r.get("blue_team"),
                  (String) r.get("red_team"),
                  (String) r.get("tournament"),
                  (String) r.get("round_name"),
                  ((Number) r.get("game_in_series")).intValue(),
                  r.get("best_of") instanceof Number n ? n.intValue() : 1),
              ((Number) r.get("duration_seconds")).intValue(),
              Boolean.TRUE.equals(r.get("has_vod"))));
    }
    return Map.copyOf(out);
  }

  /** "Blue x Red · Tournament, round · jogo N" (no game number in a best of one). */
  static String label(
      String blue, String red, String tournament, String round, int game, int bestOf) {
    StringBuilder label = new StringBuilder(blue).append(" x ").append(red);
    label.append(" · ").append(tournament);
    String stage = round(round);
    if (stage != null) {
      label.append(", ").append(stage);
    }
    if (bestOf > 1) {
      label.append(" · jogo ").append(game);
    }
    return label.toString();
  }

  /** Leaguepedia's tab names, in Portuguese where there is a common word for them. */
  static String round(String round) {
    if (round == null || round.isBlank()) {
      return null;
    }
    Matcher numbered = NUMBERED.matcher(round);
    if (numbered.matches()) {
      String word =
          switch (numbered.group(1)) {
            case "Week" -> "semana";
            case "Day" -> "dia";
            default -> "rodada";
          };
      return word + " " + numbered.group(2);
    }
    return switch (round) {
      case "Finals" -> "final";
      case "Semifinals" -> "semifinal";
      case "Quarterfinals" -> "quartas de final";
      case "Tiebreakers" -> "desempate";
      default -> round.toLowerCase(java.util.Locale.ROOT);
    };
  }
}
