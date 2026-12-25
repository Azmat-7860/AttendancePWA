package com.attendance.common.logging;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.spi.LoggingEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentry.Hint;
import io.sentry.SentryEvent;
import io.sentry.protocol.Request;
import io.sentry.protocol.User;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class StructuredJsonLogLayoutTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void formatsSingleLineJsonWithRequestIdAndException() throws Exception {
        LoggerContext loggerContext = (LoggerContext) LoggerFactory.getILoggerFactory();
        StructuredJsonLogLayout layout = new StructuredJsonLogLayout();
        layout.setContext(loggerContext);
        layout.start();

        LoggingEvent event = new LoggingEvent(
                StructuredJsonLogLayoutTest.class.getName(),
                loggerContext.getLogger("com.attendance.test"),
                Level.ERROR,
                "Line \"one\"\nLine two",
                new IllegalStateException("boom"),
                null
        );
        event.setMDCPropertyMap(Map.of("requestId", "req-1234"));

        String json = layout.doLayout(event);
        assertThat(json.trim()).doesNotContain("\n");

        JsonNode node = objectMapper.readTree(json);
        assertThat(node.get("level").asText()).isEqualTo("ERROR");
        assertThat(node.get("logger").asText()).isEqualTo("com.attendance.test");
        assertThat(node.get("requestId").asText()).isEqualTo("req-1234");
        assertThat(node.get("message").asText()).isEqualTo("Line \"one\"\nLine two");
        assertThat(node.get("exception").asText()).contains("IllegalStateException: boom");
    }

    @Test
    void sentryBeforeSendScrubsPiiAndSensitiveHeaders() {
        SentryConfig config = new SentryConfig();
        var callback = config.sentryBeforeSendCallback();

        SentryEvent event = new SentryEvent();
        User user = new User();
        user.setId("user-1");
        user.setEmail("owner@example.com");
        user.setUsername("Owner");
        user.setIpAddress("203.0.113.5");
        event.setUser(user);

        Request req = new Request();
        req.setCookies("refreshToken=secret");
        Map<String, String> headers = new HashMap<>();
        headers.put("Authorization", "Bearer jwt-token");
        headers.put("X-Cron-Secret", "cron-secret");
        headers.put("X-Request-Id", "req-abc");
        req.setHeaders(headers);
        event.setRequest(req);

        SentryEvent scrubbed = callback.execute(event, new Hint());
        assertThat(scrubbed).isNotNull();
        assertThat(scrubbed.getUser().getId()).isEqualTo("user-1");
        assertThat(scrubbed.getUser().getEmail()).isNull();
        assertThat(scrubbed.getUser().getUsername()).isNull();
        assertThat(scrubbed.getUser().getIpAddress()).isNull();
        assertThat(scrubbed.getRequest().getCookies()).isNull();
        assertThat(scrubbed.getRequest().getHeaders()).containsOnlyKeys("X-Request-Id");
    }
}
