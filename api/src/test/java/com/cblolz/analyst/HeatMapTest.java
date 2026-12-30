package com.cblolz.analyst;

import static com.cblolz.analyst.HeatMap.Region.BARON_RIVER;
import static com.cblolz.analyst.HeatMap.Region.BLUE_BASE;
import static com.cblolz.analyst.HeatMap.Region.BLUE_JUNGLE;
import static com.cblolz.analyst.HeatMap.Region.BOT;
import static com.cblolz.analyst.HeatMap.Region.DRAGON_RIVER;
import static com.cblolz.analyst.HeatMap.Region.MID;
import static com.cblolz.analyst.HeatMap.Region.RED_BASE;
import static com.cblolz.analyst.HeatMap.Region.RED_JUNGLE;
import static com.cblolz.analyst.HeatMap.Region.TOP;
import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.query.QueryResult;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class HeatMapTest {

  private static final String SQL = "SELECT x, y FROM t";

  private static QueryResult result(String x, String type, List<List<Object>> rows) {
    return new QueryResult(
        List.of(new QueryResult.Column(x, type), new QueryResult.Column("Posição Y", type)),
        rows,
        Set.of());
  }

  /** Where Riot puts its buildings and monsters. */
  @Test
  void knowsTheRegionOfEachLandmark() {
    assertThat(HeatMap.Region.of(9_866, 4_414)).isEqualTo(DRAGON_RIVER);
    assertThat(HeatMap.Region.of(5_007, 10_471)).isEqualTo(BARON_RIVER);
    // Outer and inner towers, then the ones of the inhibitors.
    assertThat(HeatMap.Region.of(981, 10_441)).isEqualTo(TOP);
    assertThat(HeatMap.Region.of(7_943, 13_411)).isEqualTo(TOP);
    assertThat(HeatMap.Region.of(5_846, 6_396)).isEqualTo(MID);
    assertThat(HeatMap.Region.of(9_767, 10_113)).isEqualTo(MID);
    assertThat(HeatMap.Region.of(10_504, 1_029)).isEqualTo(BOT);
    assertThat(HeatMap.Region.of(13_327, 8_226)).isEqualTo(BOT);
    assertThat(HeatMap.Region.of(3_651, 3_696)).isEqualTo(BLUE_BASE);
    assertThat(HeatMap.Region.of(11_134, 11_207)).isEqualTo(RED_BASE);
    // The blue and the red buff of the blue side, and the red side's blue buff.
    assertThat(HeatMap.Region.of(3_821, 7_901)).isEqualTo(BLUE_JUNGLE);
    assertThat(HeatMap.Region.of(7_765, 4_020)).isEqualTo(BLUE_JUNGLE);
    assertThat(HeatMap.Region.of(11_031, 6_990)).isEqualTo(RED_JUNGLE);
  }

  @Test
  void onlyNumericPositionsAreCounted() {
    List<List<Object>> rows = List.of(List.of(1, 2));
    assertThat(HeatMap.countingSql(SQL, result("Posição X", "INTEGER", rows))).contains(SQL);
    assertThat(HeatMap.countingSql(SQL, result("posicao x", "DOUBLE", rows))).contains(SQL);
    assertThat(HeatMap.countingSql(SQL, result("Jogador", "INTEGER", rows))).isNull();
    assertThat(HeatMap.countingSql(SQL, result("Posição X", "VARCHAR", rows))).isNull();
    assertThat(HeatMap.countingSql(SQL, result("Posição X", "INTEGER", List.of()))).isNull();
  }
}
