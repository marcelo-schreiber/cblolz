package com.cblolz.mcp;

import com.cblolz.api.ClientIp;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Who sent a tool call, as far as anyone can tell without a login.
 *
 * @param ip the client's address ({@link ClientIp#of})
 * @param sharedIp whether many people share that address (Claude's servers)
 * @param subject a hash of the anonymous id ChatGPT sends of its user, or null. Anybody can write
 *     it, so it may only add a limit, never lift one
 */
record McpCaller(String ip, boolean sharedIp, String subject) {

  private static final String SUBJECT = "openai/subject";

  static McpCaller of(String ip, boolean sharedIp, Map<String, Object> meta) {
    return new McpCaller(
        ip,
        sharedIp,
        meta != null && meta.get(SUBJECT) instanceof String id ? ClientIp.hash(id) : null);
  }

  /** What the limits per client count: every one of these must have room. */
  List<String> keys() {
    List<String> keys = new ArrayList<>(2);
    if (!sharedIp) {
      keys.add(ip);
    }
    if (subject != null) {
      keys.add(SUBJECT + ":" + subject);
    }
    return keys;
  }

  /** Only for the counts. */
  String assistant() {
    return subject != null ? "CHATGPT" : sharedIp ? "CLAUDE" : "OTHER";
  }
}
