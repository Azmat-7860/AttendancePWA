package com.attendance.email;

import java.util.List;
import java.util.Objects;

public record EmailMessage(
        List<String> to,
        String subject,
        String textBody,
        List<EmailAttachment> attachments
) {
    public EmailMessage {
        Objects.requireNonNull(to, "to is required");
        if (to.isEmpty()) {
            throw new IllegalArgumentException("At least one recipient is required");
        }
        Objects.requireNonNull(subject, "subject is required");
        Objects.requireNonNull(textBody, "textBody is required");
        attachments = attachments != null ? List.copyOf(attachments) : List.of();
    }
}
