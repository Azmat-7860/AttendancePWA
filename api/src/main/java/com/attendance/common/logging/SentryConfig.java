package com.attendance.common.logging;

import io.sentry.SentryOptions;
import io.sentry.protocol.Request;
import io.sentry.protocol.User;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.Map;
import java.util.Set;

/**
 * Configures Sentry event scrubbing so tokens, cookies, emails, and PII are never sent.
 */
@Configuration
public class SentryConfig {

    private static final Set<String> SENSITIVE_HEADERS = Set.of(
            "authorization",
            "cookie",
            "set-cookie",
            "x-cron-secret"
    );

    @Bean
    public SentryOptions.BeforeSendCallback sentryBeforeSendCallback() {
        return (event, hint) -> {
            User user = event.getUser();
            if (user != null) {
                user.setEmail(null);
                user.setUsername(null);
                user.setIpAddress(null);
            }

            Request req = event.getRequest();
            if (req != null) {
                req.setCookies(null);
                Map<String, String> headers = req.getHeaders();
                if (headers != null) {
                    headers.entrySet().removeIf(entry ->
                            entry.getKey() != null && SENSITIVE_HEADERS.contains(entry.getKey().toLowerCase()));
                }
            }
            return event;
        };
    }
}
