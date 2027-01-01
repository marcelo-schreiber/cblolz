package com.cblolz.mcp;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;

/**
 * The MCP server and its limits, under {@code mcp} in application.yml.
 *
 * @param enabled off: {@code /mcp} is an unknown address
 * @param siteUrl the site that plays the replays, without a slash at the end
 * @param requestsPerMinute requests of any kind per client per minute, past which it gets a 429
 * @param perMinute queries per client per minute
 * @param perHour queries per client per hour
 * @param slotWait how long a query waits for the one before it
 * @param workPerMinute time of the SQL worker for everyone's queries together: the burst, and what
 *     comes back per minute
 * @param heavyCharge what a query that ran out of time or memory costs on top of its own time (it
 *     may have cost a new worker)
 * @param maxResponseBytes of the rows of one answer
 * @param bytesPerDay sent to everyone together: the burst, and what comes back per day
 * @param sharedNetworks addresses that many people share, where no client has a limit of its own
 */
@ConfigurationProperties(prefix = "mcp")
public record McpProperties(
    boolean enabled,
    String siteUrl,
    int requestsPerMinute,
    int perMinute,
    int perHour,
    Duration slotWait,
    Duration workPerMinute,
    Duration heavyCharge,
    DataSize maxResponseBytes,
    DataSize bytesPerDay,
    List<String> sharedNetworks) {

  public McpProperties {
    sharedNetworks = List.copyOf(sharedNetworks);
  }
}
