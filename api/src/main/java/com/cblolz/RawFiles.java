package com.cblolz;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Names in {@code raw/} that both sides agree on: the ingest writes them, the transform reads them.
 * Shared here so neither package depends on the other.
 */
public final class RawFiles {

  /** The wiki's pages for Riot's data. Any other page is somebody's own: a user page, a sandbox. */
  private static final Pattern RIOT_PAGE = Pattern.compile("V[45] data:(.+)");

  private RawFiles() {}

  /**
   * The file name of a game's Riot JSON and timeline: "V5 data:LOLTMNT01 191597" becomes
   * "LOLTMNT01_191597".
   *
   * @throws IllegalStateException if it is not a page for Riot's data
   */
  public static String gameId(String statsPage) {
    Matcher page = RIOT_PAGE.matcher(statsPage);
    if (!page.matches()) {
      throw new IllegalStateException("Not a page for Riot's data: '%s'".formatted(statsPage));
    }
    return page.group(1).strip().replaceAll("[^A-Za-z0-9._-]+", "_");
  }
}
