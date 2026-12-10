package com.attendance.report.dto;

import java.time.Instant;
import java.util.UUID;

public record ReportRecipientDto(
        UUID id,
        String email,
        String name,
        boolean active,
        Instant createdAt,
        Instant updatedAt
) {
}
