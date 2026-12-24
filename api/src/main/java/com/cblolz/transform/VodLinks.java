package com.cblolz.transform;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Leaguepedia's VOD fields are free text edited by anyone. They end up as links in the browser, so
 * only YouTube URLs are kept, always as https (some older rows say http); anything else is dropped
 * (and counted by the transformer).
 *
 * <p>The start time is written in many ways ({@code ?t=499}, {@code &t=484s}, {@code #t=9m19s},
 * even {@code youtu.be/ID&t=499}); it always comes out as {@code t=<seconds>}, the last parameter,
 * which is what the replay adds the game's time to.
 */
final class VodLinks {

  private static final Set<String> HOSTS =
      Set.of("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be");

  private static final Pattern TIME =
      Pattern.compile("(?:(\\d{1,2})h)?(?:(\\d{1,4})m)?(?:(\\d{1,6})s?)?");

  private VodLinks() {}

  /**
   * @return the link as https, its start time in seconds, or null if it is blank or not a YouTube
   *     URL
   */
  static String youtube(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      URI uri = new URI(raw.strip());
      String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
      String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
      if (!(scheme.equals("https") || scheme.equals("http"))
          || !HOSTS.contains(host)
          || uri.getUserInfo() != null
          || uri.getPort() != -1) {
        return null;
      }
      // No YouTube path has an "&": it starts the parameters of a link that lacks its "?".
      String[] path = uri.getRawPath().split("&", 2);
      String query =
          withSeconds(path.length > 1 ? path[1] : "", uri.getRawQuery(), uri.getRawFragment());
      return new URI("https", null, host, -1, path[0], null, null).toASCIIString()
          + (query.isEmpty() ? "" : "?" + query);
    } catch (URISyntaxException e) {
      return null;
    }
  }

  /** The link's parameters, with the start time (if it can be read) last and in seconds. */
  private static String withSeconds(String inPath, String query, String fragment) {
    List<String> kept = new ArrayList<>();
    Integer seconds = null;
    for (String parameter : (inPath + "&" + (query == null ? "" : query)).split("&")) {
      if (parameter.startsWith("t=")) {
        seconds = seconds(parameter.substring(2));
      } else if (!parameter.isEmpty()) {
        kept.add(parameter);
      }
    }
    if (seconds == null && fragment != null && fragment.startsWith("t=")) {
      seconds = seconds(fragment.substring(2));
    }
    if (seconds != null) {
      kept.add("t=" + seconds);
    }
    return String.join("&", kept);
  }

  /** "499", "484s", "9m19s" or "1h2m3s" in seconds, or null. */
  private static Integer seconds(String time) {
    Matcher m = TIME.matcher(time);
    if (time.isEmpty() || !m.matches()) {
      return null;
    }
    return 3600 * number(m.group(1)) + 60 * number(m.group(2)) + number(m.group(3));
  }

  private static int number(String digits) {
    return digits == null ? 0 : Integer.parseInt(digits);
  }

  /** True when a raw value was present but did not survive {@link #youtube}. */
  static boolean dropped(String raw) {
    return raw != null && !raw.isBlank() && youtube(raw) == null;
  }
}
