package com.attendance.payroll.service;

import com.attendance.payroll.dto.PayrollInput;
import com.attendance.payroll.dto.PayrollResult;
import java.math.BigDecimal;
import java.time.Instant;

/**
 * Authoritative server-side payroll and overtime calculation service (TRD §12).
 */
public interface PayrollCalculationService {

    /**
     * Calculates a worker's period payroll using exact {@link BigDecimal} arithmetic,
     * rounding {@code HALF_UP} to 2 decimal places once at the end of the worker's period total.
     */
    PayrollResult calculate(PayrollInput input);

    /**
     * Computes raw overtime minutes beyond the standard shift duration.
     */
    int calculateRawOtMinutes(int workedMinutes, int standardHours);

    /**
     * Rounds raw overtime minutes down to the nearest configured step (e.g. 15 minutes).
     */
    int roundDownOtMinutes(int rawOtMinutes, int otStepMinutes);

    /**
     * Converts rounded overtime minutes to decimal hours using exact {@link BigDecimal} division.
     */
    BigDecimal otMinutesToHours(int roundedOtMinutes);

    /**
     * Computes rounded overtime hours from check-in and check-out timestamps.
     */
    BigDecimal calculateOtHoursFromTimestamps(
            Instant checkIn,
            Instant checkOut,
            int standardHours,
            int otStepMinutes
    );
}
