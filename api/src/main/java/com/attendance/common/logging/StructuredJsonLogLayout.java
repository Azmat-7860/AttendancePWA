package com.attendance.common.logging;

import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.LayoutBase;

import java.time.Instant;
import java.util.Map;

/**
 * Single-line JSON Logback layout for production structured logging (TRD Section 17).
 * Includes {@code requestId} from SLF4J MDC when present.
 */
public class StructuredJsonLogLayout extends LayoutBase<ILoggingEvent> {

    @Override
    public String doLayout(ILoggingEvent event) {
        StringBuilder sb = new StringBuilder(256);
        sb.append('{');
        appendField(sb, "timestamp", Instant.ofEpochMilli(event.getTimeStamp()).toString());
        sb.append(',');
        appendField(sb, "level", event.getLevel() != null ? event.getLevel().toString() : "INFO");
        sb.append(',');
        appendField(sb, "logger", event.getLoggerName());
        sb.append(',');
        appendField(sb, "thread", event.getThreadName());

        Map<String, String> mdc = event.getMDCPropertyMap();
        String requestId = mdc != null ? mdc.get("requestId") : null;
        if (requestId != null && !requestId.isBlank()) {
            sb.append(',');
            appendField(sb, "requestId", requestId);
        }

        sb.append(',');
        appendField(sb, "message", event.getFormattedMessage());

        IThrowableProxy throwable = event.getThrowableProxy();
        if (throwable != null) {
            sb.append(',');
            appendField(sb, "exception", ThrowableProxyUtil.asString(throwable));
        }

        sb.append('}').append(System.lineSeparator());
        return sb.toString();
    }

    private void appendField(StringBuilder sb, String key, String value) {
        sb.append('"');
        escapeJson(sb, key);
        sb.append("\":\"");
        escapeJson(sb, value != null ? value : "");
        sb.append('"');
    }

    private void escapeJson(StringBuilder sb, String input) {
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
    }
}
