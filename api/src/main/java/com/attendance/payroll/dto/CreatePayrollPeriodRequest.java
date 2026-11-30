package com.attendance.payroll.dto;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

public record CreatePayrollPeriodRequest(
        @NotNull(message = "startDate is required")
        LocalDate startDate,

        @NotNull(message = "endDate is required")
        LocalDate endDate
) {
}
