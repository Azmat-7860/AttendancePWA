package com.attendance.email;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ResendEmailSenderTest {

    private HttpServer server;

    @AfterEach
    void tearDown() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void sendsJsonPayloadWithAttachmentAndBearerToken() throws Exception {
        AtomicReference<String> authHeader = new AtomicReference<>();
        AtomicReference<String> bodyRef = new AtomicReference<>();

        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/emails", exchange -> {
            authHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));
            bodyRef.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] resp = "{\"id\":\"email-123\"}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, resp.length);
            exchange.getResponseBody().write(resp);
            exchange.close();
        });
        server.start();

        EmailProperties props = new EmailProperties();
        props.setApiKey("test-key-123");
        props.setApiUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/emails");
        props.setFromAddress("reports@example.com");
        props.setFromName("Attendance Reports");

        ObjectMapper mapper = new ObjectMapper();
        ResendEmailSender sender = new ResendEmailSender(props, mapper);

        sender.send(new EmailMessage(
                List.of("owner@example.com"),
                "Attendance report - November 2026",
                "Summary body",
                List.of(new EmailAttachment("report.pdf", "application/pdf", "PDFDATA".getBytes(StandardCharsets.UTF_8)))
        ));

        assertThat(authHeader.get()).isEqualTo("Bearer test-key-123");
        JsonNode json = mapper.readTree(bodyRef.get());
        assertThat(json.get("from").asText()).isEqualTo("Attendance Reports <reports@example.com>");
        assertThat(json.get("to").get(0).asText()).isEqualTo("owner@example.com");
        assertThat(json.get("subject").asText()).isEqualTo("Attendance report - November 2026");
        assertThat(json.get("attachments").get(0).get("filename").asText()).isEqualTo("report.pdf");
    }

    @Test
    void throwsWhenApiKeyMissingOrProviderReturnsError() throws Exception {
        EmailProperties props = new EmailProperties();
        props.setApiKey("");
        ResendEmailSender sender = new ResendEmailSender(props, new ObjectMapper());

        EmailMessage msg = new EmailMessage(List.of("a@b.com"), "Subj", "Body", List.of());
        assertThatThrownBy(() -> sender.send(msg))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("EMAIL_PROVIDER_API_KEY");

        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/emails", exchange -> {
            exchange.sendResponseHeaders(502, -1);
            exchange.close();
        });
        server.start();

        props.setApiKey("key");
        props.setApiUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/emails");
        assertThatThrownBy(() -> sender.send(msg))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("HTTP 502");
    }
}
