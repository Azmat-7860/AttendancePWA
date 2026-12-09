package com.attendance.report.dto;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record PayrollReportResponse(
        LocalDate from,
        LocalDate to,
        UUID siteId,
        List<WorkerPayrollLineDto> workers,
        PayrollTotalsDto totals
) {
}
