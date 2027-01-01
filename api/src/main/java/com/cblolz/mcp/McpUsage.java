package com.cblolz.mcp;

import com.cblolz.api.ApiMetrics;
import java.time.Clock;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;

/**
 * How much the MCP server is used, as counts in the {@code API_STATS} line: nothing about who or
 * what. Without a login nobody can count people: {@code MCP_CHAT_*} is close to conversations (an
 * assistant reads the schema once in each), and {@code MCP_CHATGPT_PERSON} is the people of the
 * day, from the anonymous id ChatGPT sends; Claude sends none.
 */
final class McpUsage {

  private static final int MAX_PEOPLE = 10_000;

  private final ApiMetrics metrics;
  private final Clock clock;

  /** Hashes, of today only and in memory only. */
  private final Set<String> people = new HashSet<>();

  private LocalDate day;

  McpUsage(ApiMetrics metrics, Clock clock) {
    this.metrics = metrics;
    this.clock = clock;
  }

  void conversation(McpCaller caller) {
    metrics.count("MCP_CHAT_" + caller.assistant());
    if (caller.subject() != null && isNewToday(caller.subject())) {
      metrics.count("MCP_CHATGPT_PERSON");
    }
  }

  void query(String outcome) {
    metrics.count("MCP_QUERY_" + outcome);
  }

  private synchronized boolean isNewToday(String person) {
    LocalDate today = LocalDate.now(clock);
    if (!today.equals(day)) {
      day = today;
      people.clear();
    }
    return people.size() < MAX_PEOPLE && people.add(person);
  }
}
