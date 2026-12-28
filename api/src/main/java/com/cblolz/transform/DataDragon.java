package com.cblolz.transform;

import static com.cblolz.transform.Values.letters;

import com.cblolz.transform.Tables.Champions;
import com.cblolz.transform.Tables.Items;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** Riot's names for champions, items, runes and summoner spells, by id. */
final class DataDragon {

  final Map<Integer, Row> champions = new TreeMap<>();
  final Map<Integer, Row> items = new TreeMap<>();
  final Map<Integer, String> runes = new HashMap<>();
  final Map<Integer, String> summonerSpells = new HashMap<>();
  private final Map<String, Integer> championIdByLetters = new HashMap<>();

  DataDragon(RawSnapshot raw) {
    List<String> versions = raw.ddragonVersions();
    String latest = versions.get(versions.size() - 1);
    JsonNode titles = raw.ddragon(latest, "pt_BR", "champion.json").path("data");
    for (JsonNode champion : raw.ddragon(latest, "en_US", "champion.json").path("data")) {
      Row row = Champions.TABLE.row();
      row.set(Champions.ID, Integer.parseInt(champion.path("key").asText()));
      row.set(Champions.DDRAGON_KEY, champion.path("id").asText());
      row.set(Champions.NAME, champion.path("name").asText());
      row.set(
          Champions.TITLE, titles.path(champion.path("id").asText()).path("title").asText(null));
      List<String> tags = new ArrayList<>();
      champion.path("tags").forEach(tag -> tags.add(tag.asText()));
      row.set(Champions.CLASSES, tags);
      champions.put(row.get(Champions.ID), row);
      championIdByLetters.put(letters(row.get(Champions.NAME)), row.get(Champions.ID));
    }
    // Oldest to newest, so each item keeps its most recent name and price.
    for (String version : versions) {
      JsonNode portuguese = raw.ddragon(version, "pt_BR", "item.json").path("data");
      raw.ddragon(version, "en_US", "item.json")
          .path("data")
          .properties()
          .forEach(entry -> {
            Row row = Items.TABLE.row();
            row.set(Items.ID, Integer.parseInt(entry.getKey()));
            row.set(
                Items.NAME_PT,
                portuguese
                    .path(entry.getKey())
                    .path("name")
                    .asText(entry.getValue().path("name").asText()));
            row.set(Items.NAME_EN, entry.getValue().path("name").asText());
            row.set(Items.TOTAL_COST, entry.getValue().path("gold").path("total").asInt());
            items.put(row.get(Items.ID), row);
          });
      for (JsonNode spell : raw.ddragon(version, "en_US", "summoner.json").path("data")) {
        summonerSpells.put(
            Integer.parseInt(spell.path("key").asText()), spell.path("name").asText());
      }
      for (JsonNode tree : raw.ddragon(version, "en_US", "runesReforged.json")) {
        runes.put(tree.path("id").asInt(), tree.path("name").asText());
        for (JsonNode slot : tree.path("slots")) {
          for (JsonNode rune : slot.path("runes")) {
            runes.put(rune.path("id").asInt(), rune.path("name").asText());
          }
        }
      }
    }
  }

  Integer championId(String name) {
    Integer championId = championIdByLetters.get(letters(name));
    if (championId == null) {
      throw new IllegalStateException("Unknown champion " + name);
    }
    return championId;
  }
}
