package com.attendance.report.dto;

import java.math.BigDecimal;

/**
 * Generated monthly attendance PDF bytes, integrity checksum, and summary metrics.
 */
public record MonthlyPdfResult(
        byte[] pdfBytes,
        String sha256Checksum,
        int totalWorkers,
        int totalPresentDays,
        BigDecimal totalOvertimeHours,
        int siteCount
) {
}
