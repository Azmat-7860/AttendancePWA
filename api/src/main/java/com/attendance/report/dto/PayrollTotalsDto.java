package com.attendance.report.dto;

import java.math.BigDecimal;

public record PayrollTotalsDto(
        int presentDays,
        int halfDays,
        BigDecimal otHours,
        BigDecimal gross,
        BigDecimal advancesRecovered,
        BigDecimal net,
        BigDecimal outstandingAdvances
) {
}
