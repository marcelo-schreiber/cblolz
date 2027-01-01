package com.cblolz.mcp;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The MCP server, under {@code mcp} in application.yml.
 *
 * @param enabled off: {@code /mcp} is an unknown address
 * @param siteUrl the site that plays the replays, without a slash at the end
 */
@ConfigurationProperties(prefix = "mcp")
public record McpProperties(boolean enabled, String siteUrl) {}
