package com.attendance.email;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Sends emails using the Resend HTTPS API ({@code POST /emails}).
 */
@Service
public class ResendEmailSender implements EmailSender {

    private static final Logger log = LoggerFactory.getLogger(ResendEmailSender.class);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(20);

    private final EmailProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    @Autowired
    public ResendEmailSender(EmailProperties properties, ObjectMapper objectMapper) {
        this(properties, objectMapper, HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
    }

    public ResendEmailSender(EmailProperties properties, ObjectMapper objectMapper, HttpClient httpClient) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = httpClient;
    }

    @Override
    public void send(EmailMessage message) {
        if (properties.getApiKey() == null || properties.getApiKey().isBlank()) {
            throw new IllegalStateException("EMAIL_PROVIDER_API_KEY is not configured");
        }

        String fromHeader = (properties.getFromName() != null && !properties.getFromName().isBlank())
                ? properties.getFromName() + " <" + properties.getFromAddress() + ">"
                : properties.getFromAddress();

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("from", fromHeader);
        payload.put("to", message.to());
        payload.put("subject", message.subject());
        payload.put("text", message.textBody());

        if (!message.attachments().isEmpty()) {
            List<Map<String, String>> encodedAttachments = message.attachments().stream()
                    .map(att -> Map.of(
                            "filename", att.filename(),
                            "content", Base64.getEncoder().encodeToString(att.content()),
                            "content_type", att.contentType()
                    ))
                    .toList();
            payload.put("attachments", encodedAttachments);
        }

        try {
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(properties.getApiUrl()))
                    .timeout(REQUEST_TIMEOUT)
                    .header("Authorization", "Bearer " + properties.getApiKey())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status < 200 || status >= 300) {
                log.warn("Email provider rejected request status={}", status);
                throw new IllegalStateException("Email provider returned HTTP " + status);
            }
            log.debug("Email dispatched via HTTPS API status={} recipientCount={}", status, message.to().size());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Email send interrupted", ex);
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to send email via HTTPS API", ex);
        }
    }
}
