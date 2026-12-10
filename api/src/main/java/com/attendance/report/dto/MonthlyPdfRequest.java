package com.attendance.report.dto;

import java.time.Instant;
import java.time.YearMonth;
import java.util.Objects;
import java.util.UUID;

/**
 * Input parameters for generating a monthly attendance PDF report.
 */
public record MonthlyPdfRequest(
        UUID organizationId,
        YearMonth periodMonth,
        int version,
        Instant dataAsOf,
        boolean includeWageSummary
) {
    public MonthlyPdfRequest {
        Objects.requireNonNull(organizationId, "organizationId is required");
        Objects.requireNonNull(periodMonth, "periodMonth is required");
        if (version < 1) {
            throw new IllegalArgumentException("version must be >= 1");
        }
        if (dataAsOf == null) {
            dataAsOf = Instant.now();
        }
    }

    public MonthlyPdfRequest(UUID organizationId, YearMonth periodMonth, int version, Instant dataAsOf) {
        this(organizationId, periodMonth, version, dataAsOf, false);
    }
}
