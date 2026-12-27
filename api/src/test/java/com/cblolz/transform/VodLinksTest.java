package com.cblolz.transform;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class VodLinksTest {

  private static final String ID = "e5-stfxhmFY";
  private static final String VIDEO = "https://www.youtube.com/watch?v=" + ID;

  @ParameterizedTest
  @ValueSource(
      strings = {
        "https://youtu.be/e5-stfxhmFY",
        " https://www.youtube.com/watch?v=e5-stfxhmFY ",
        // Older rows say http: kept, as https.
        "http://www.youtube.com/watch?v=e5-stfxhmFY",
        "https://youtube.com/watch?v=e5-stfxhmFY&ab_channel=CBLOL",
        "https://www.youtube.com/live/e5-stfxhmFY?si=RMMLJwZ9IrdsIzp3",
        "https://youtu.be/e5-stfxhmFY?t=soon",
      })
  void keepsAVideoAsItsPage(String link) {
    assertThat(VodLinks.youtube(link)).isEqualTo(VIDEO);
  }

  @ParameterizedTest
  @CsvSource({
    "https://youtu.be/e5-stfxhmFY?t=21340, 21340",
    "https://youtu.be/e5-stfxhmFY?si=w5k7rsEVTqNmU7D2&t=12, 12",
    "https://youtu.be/e5-stfxhmFY&t=499, 499",
    "https://youtu.be/e5-stfxhmFY?t=1h2m3s, 3723",
    "https://www.youtube.com/watch?v=e5-stfxhmFY&t=362s, 362",
    "https://www.youtube.com/watch?v=e5-stfxhmFY&t=9m19s, 559",
    "https://www.youtube.com/watch?v=e5-stfxhmFY#t=8m53s, 533",
  })
  void writesTheStartTimeInSeconds(String link, int seconds) {
    assertThat(VodLinks.youtube(link)).isEqualTo(VIDEO + "&t=" + seconds);
  }

  @Test
  void dropsEverythingElse() {
    assertThat(VodLinks.youtube(null)).isNull();
    assertThat(VodLinks.youtube("  ")).isNull();
    assertThat(VodLinks.youtube("ftp://youtu.be/e5-stfxhmFY")).isNull();
    assertThat(VodLinks.youtube("https://www.twitch.tv/videos/1")).isNull();
    assertThat(VodLinks.youtube("https://youtube.com.evil.example/watch?v=e5-stfxhmFY")).isNull();
    assertThat(VodLinks.youtube("https://user@youtube.com/watch?v=e5-stfxhmFY")).isNull();
    assertThat(VodLinks.youtube("https://youtube.com:8443/watch?v=e5-stfxhmFY")).isNull();
    assertThat(VodLinks.youtube("javascript:alert(1)")).isNull();
    assertThat(VodLinks.youtube("not a url")).isNull();
    // On YouTube, but no video: some of its pages lead to other sites (SC-007).
    assertThat(VodLinks.youtube("https://www.youtube.com/redirect?q=https%3A%2F%2Fevil.example"))
        .isNull();
    assertThat(VodLinks.youtube("https://www.youtube.com/@channel")).isNull();
    assertThat(VodLinks.youtube("https://www.youtube.com")).isNull();
  }

  @Test
  void countsOnlyPresentLinksAsDropped() {
    assertThat(VodLinks.dropped("")).isFalse();
    assertThat(VodLinks.dropped("https://youtu.be/" + ID)).isFalse();
    assertThat(VodLinks.dropped("https://twitch.tv/x")).isTrue();
  }
}
