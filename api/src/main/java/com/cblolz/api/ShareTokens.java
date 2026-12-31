package com.cblolz.api;

import com.cblolz.Language;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.util.Base64;
import java.util.zip.GZIPOutputStream;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Signs an answer so that it can be shared: the Worker in {@code feedback/} stores only what
 * carries this signature, so a shared link shows something the API did answer, never a text made up
 * by whoever sends it. The token holds the question and the answer: {@code base64url(gzip(json)) +
 * "." + base64url(HMAC-SHA256(key, first part))}. Only who asked gets it, so it also proves to the
 * Worker whose answer it is: the time makes it another one for whoever asks the same. Without a key
 * there are no tokens, and the site offers no sharing.
 */
class ShareTokens {

  /** Shorter keys could be guessed from a token. */
  private static final int MIN_KEY_CHARS = 32;

  private static final String ALGORITHM = "HmacSHA256";
  private static final Base64.Encoder BASE64 = Base64.getUrlEncoder().withoutPadding();

  /** What a token holds. */
  private record Shared(String question, String at, Language language, AskResponse response) {}

  private final SecretKeySpec key;
  private final ObjectMapper json;

  ShareTokens(String key, ObjectMapper json) {
    if (!key.isBlank() && key.length() < MIN_KEY_CHARS) {
      throw new IllegalArgumentException(
          "SHARE_KEY needs at least " + MIN_KEY_CHARS + " characters (openssl rand -hex 32)");
    }
    this.key =
        key.isBlank() ? null : new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), ALGORITHM);
    this.json = json;
  }

  /** The answer with its token, or as it is when there is no key. */
  AskResponse sign(String question, Language language, AskResponse response) {
    if (key == null) {
      return response;
    }
    String at = Instant.now().toString();
    String body = BASE64.encodeToString(gzip(new Shared(question.strip(), at, language, response)));
    try {
      Mac mac = Mac.getInstance(ALGORITHM);
      mac.init(key);
      byte[] signature = mac.doFinal(body.getBytes(StandardCharsets.US_ASCII));
      return response.withShare(body + "." + BASE64.encodeToString(signature));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("HMAC-SHA256 is missing", e);
    }
  }

  private byte[] gzip(Shared shared) {
    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    try (GZIPOutputStream out = new GZIPOutputStream(bytes)) {
      out.write(json.writeValueAsBytes(shared));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("An answer that is not JSON", e);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return bytes.toByteArray();
  }
}
