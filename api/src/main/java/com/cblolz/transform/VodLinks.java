package com.cblolz.transform;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Leaguepedia's VOD fields are free text edited by anyone. They end up as links in the browser, so
 * only a video on YouTube is kept, as its id and start time on an address written here: YouTube
 * also has pages that lead to other sites. Anything else is dropped (and counted by the
 * transformer).
 *
 * <p>The start time is written in many ways ({@code ?t=499}, {@code &t=484s}, {@code #t=9m19s},
 * even {@code youtu.be/ID&t=499}); it always comes out as {@code t=<seconds>}, which is what the
 * replay adds the game's time to.
 */
final class VodLinks {

  private static final Set<String> HOSTS =
      Set.of("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be");

  private static final Pattern VIDEO_ID = Pattern.compile("[A-Za-z0-9_-]{11}");

  private static final Pattern TIME =
      Pattern.compile("(?:(\\d{1,2})h)?(?:(\\d{1,4})m)?(?:(\\d{1,6})s?)?");

  private VodLinks() {}

  /**
   * @return the video's page, with its start time in seconds, or null if it is blank or not a video
   *     on YouTube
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
      String query = (path.length > 1 ? path[1] : "") + "&" + uri.getRawQuery();
      String id =
          host.equals("youtu.be")
              ? path[0].replaceFirst("^/", "")
              : path[0].startsWith("/live/")
                  ? path[0].substring("/live/".length())
                  : path[0].equals("/watch") ? parameter(query, "v") : null;
      if (id == null || !VIDEO_ID.matcher(id).matches()) {
        return null;
      }
      Integer start = seconds(parameter(query, "t"));
      if (start == null) {
        start = seconds(parameter(uri.getRawFragment(), "t"));
      }
      return "https://www.youtube.com/watch?v=" + id + (start == null ? "" : "&t=" + start);
    } catch (URISyntaxException e) {
      return null;
    }
  }

  private static String parameter(String query, String name) {
    if (query == null) {
      return null;
    }
    return Pattern.compile("&")
        .splitAsStream(query)
        .filter(parameter -> parameter.startsWith(name + "="))
        .map(parameter -> parameter.substring(name.length() + 1))
        .findFirst()
        .orElse(null);
  }

  /** "499", "484s", "9m19s" or "1h2m3s" in seconds, or null. */
  private static Integer seconds(String time) {
    if (time == null || time.isEmpty()) {
      return null;
    }
    Matcher m = TIME.matcher(time);
    if (!m.matches()) {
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
