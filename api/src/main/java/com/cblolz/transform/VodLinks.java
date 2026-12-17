package com.cblolz.transform;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.Set;

/**
 * Leaguepedia's VOD fields are free text edited by anyone. They end up as links in the browser, so
 * only YouTube URLs are kept, always as https (some older rows say http); anything else is dropped
 * (and counted by the transformer).
 */
final class VodLinks {

  private static final Set<String> HOSTS =
      Set.of("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be");

  private VodLinks() {}

  /**
   * @return the link as https, normalized by {@link URI}, or null if it is blank or not a YouTube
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
      return new URI("https", null, host, -1, uri.getRawPath(), null, null).toASCIIString()
          + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery());
    } catch (URISyntaxException e) {
      return null;
    }
  }

  /** True when a raw value was present but did not survive {@link #youtube}. */
  static boolean dropped(String raw) {
    return raw != null && !raw.isBlank() && youtube(raw) == null;
  }
}
