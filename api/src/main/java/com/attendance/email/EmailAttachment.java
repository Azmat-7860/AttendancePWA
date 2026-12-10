package com.attendance.email;

import java.util.Objects;

public record EmailAttachment(
        String filename,
        String contentType,
        byte[] content
) {
    public EmailAttachment {
        Objects.requireNonNull(filename, "filename is required");
        Objects.requireNonNull(contentType, "contentType is required");
        Objects.requireNonNull(content, "content is required");
    }
}
