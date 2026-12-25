package com.attendance.report.dto;

import com.attendance.report.entity.MonthlyReportStatus;

import java.time.Instant;
import java.util.UUID;

public record MonthlyReportSummaryDto(
        UUID id,
        String periodMonth,
        int version,
        MonthlyReportStatus status,
        String checksum,
        Instant generatedAt,
        Instant sentAt,
        int attempts,
        String lastError
) {
}
