package com.attendance.payroll.dto;

import com.attendance.worker.entity.PayType;
import java.math.BigDecimal;
import java.util.Objects;

/**
 * Input parameters for calculating a worker's payroll for a period.
 * All monetary and hour quantities use {@link BigDecimal} to avoid floating-point drift.
 */
public record PayrollInput(
        PayType payType,
        BigDecimal rate,
        int standardHours,
        BigDecimal otMultiplier,
        int presentDays,
        int halfDays,
        int absentDays,
        int leaveDays,
        Integer workedMinutes,
        Integer otStepMinutes,
        BigDecimal otHours,
        BigDecimal advancesRecovered,
        Integer calendarDaysInMonth
) {
    public static final int DEFAULT_STANDARD_HOURS = 8;
    public static final BigDecimal DEFAULT_OT_MULTIPLIER = new BigDecimal("1.5");
    public static final int DEFAULT_OT_STEP_MINUTES = 15;

    public PayrollInput {
        Objects.requireNonNull(payType, "payType must not be null");
        Objects.requireNonNull(rate, "rate must not be null");
        if (rate.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("rate must be non-negative");
        }
        if (standardHours <= 0) {
            throw new IllegalArgumentException("standardHours must be positive");
        }
        otMultiplier = otMultiplier != null ? otMultiplier : DEFAULT_OT_MULTIPLIER;
        if (otMultiplier.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("otMultiplier must be non-negative");
        }
        if (presentDays < 0 || halfDays < 0 || absentDays < 0 || leaveDays < 0) {
            throw new IllegalArgumentException("day counts must be non-negative");
        }
        if (workedMinutes != null && workedMinutes < 0) {
            throw new IllegalArgumentException("workedMinutes must be non-negative");
        }
        if (otStepMinutes != null && otStepMinutes <= 0) {
            throw new IllegalArgumentException("otStepMinutes must be positive");
        }
        if (otHours != null && otHours.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("otHours must be non-negative");
        }
        advancesRecovered = advancesRecovered != null ? advancesRecovered : BigDecimal.ZERO;
        if (advancesRecovered.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("advancesRecovered must be non-negative");
        }
        if (calendarDaysInMonth != null && calendarDaysInMonth <= 0) {
            throw new IllegalArgumentException("calendarDaysInMonth must be positive");
        }
    }
}
