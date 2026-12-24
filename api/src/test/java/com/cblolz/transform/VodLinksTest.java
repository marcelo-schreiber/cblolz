package com.cblolz.transform;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class VodLinksTest {

  @Test
  void keepsHttpsYouTubeLinks() {
    assertThat(VodLinks.youtube("https://youtu.be/e5-stfxhmFY?t=21340"))
        .isEqualTo("https://youtu.be/e5-stfxhmFY?t=21340");
    assertThat(VodLinks.youtube(" https://www.youtube.com/watch?v=sfLfistyYl8 "))
        .isEqualTo("https://www.youtube.com/watch?v=sfLfistyYl8");
    // Older rows say http: kept, as https.
    assertThat(VodLinks.youtube("http://www.youtube.com/watch?v=ttUUvzy1Pvs&t=362s"))
        .isEqualTo("https://www.youtube.com/watch?v=ttUUvzy1Pvs&t=362");
  }

  @Test
  void writesTheStartTimeInSeconds() {
    assertThat(VodLinks.youtube("https://www.youtube.com/watch?v=umLc9wIKppU&t=9m19s"))
        .isEqualTo("https://www.youtube.com/watch?v=umLc9wIKppU&t=559");
    assertThat(VodLinks.youtube("https://www.youtube.com/watch?v=-pAUUu2dLIk#t=8m53s"))
        .isEqualTo("https://www.youtube.com/watch?v=-pAUUu2dLIk&t=533");
    assertThat(VodLinks.youtube("https://www.youtube.com/watch?v=v-QW8nSw2cA#t=8m"))
        .isEqualTo("https://www.youtube.com/watch?v=v-QW8nSw2cA&t=480");
    assertThat(VodLinks.youtube("https://youtu.be/bD3_7rX6eNY&t=499"))
        .isEqualTo("https://youtu.be/bD3_7rX6eNY?t=499");
    assertThat(VodLinks.youtube("https://youtu.be/x?t=1h2m3s"))
        .isEqualTo("https://youtu.be/x?t=3723");
    assertThat(VodLinks.youtube("https://youtu.be/x?t=soon")).isEqualTo("https://youtu.be/x");
  }

  @Test
  void dropsEverythingElse() {
    assertThat(VodLinks.youtube(null)).isNull();
    assertThat(VodLinks.youtube("  ")).isNull();
    assertThat(VodLinks.youtube("ftp://youtu.be/abc")).isNull();
    assertThat(VodLinks.youtube("https://www.twitch.tv/videos/1")).isNull();
    assertThat(VodLinks.youtube("https://youtube.com.evil.example/x")).isNull();
    assertThat(VodLinks.youtube("https://user@youtube.com/x")).isNull();
    assertThat(VodLinks.youtube("https://youtube.com:8443/x")).isNull();
    assertThat(VodLinks.youtube("javascript:alert(1)")).isNull();
    assertThat(VodLinks.youtube("not a url")).isNull();
  }

  @Test
  void countsOnlyPresentLinksAsDropped() {
    assertThat(VodLinks.dropped("")).isFalse();
    assertThat(VodLinks.dropped("https://youtu.be/x")).isFalse();
    assertThat(VodLinks.dropped("https://twitch.tv/x")).isTrue();
  }
}
