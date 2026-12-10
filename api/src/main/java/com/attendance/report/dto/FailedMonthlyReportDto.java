package com.attendance.report.dto;

import java.time.Instant;
import java.util.UUID;

public record FailedMonthlyReportDto(
        UUID id,
        String periodMonth,
        int version,
        int attempts,
        String lastError,
        Instant updatedAt
) {
}
