package com.attendance.payroll.dto;

import java.math.BigDecimal;

/**
 * Calculated payroll breakdown for a worker over a period.
 * Monetary amounts are rounded {@code HALF_UP} to 2 decimal places at the end of the calculation.
 */
public record PayrollResult(
        BigDecimal hourlyRate,
        BigDecimal dayPay,
        BigDecimal halfDayPay,
        BigDecimal otHours,
        BigDecimal otPay,
        BigDecimal gross,
        BigDecimal advancesRecovered,
        BigDecimal net,
        Integer rawOtMinutes,
        Integer roundedOtMinutes
) {
}
