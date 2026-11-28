package com.attendance.payroll.serviceimpl;

import com.attendance.payroll.dto.PayrollInput;
import com.attendance.payroll.dto.PayrollResult;
import com.attendance.payroll.service.PayrollCalculationService;
import com.attendance.worker.entity.PayType;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import org.springframework.stereotype.Service;

/**
 * Default implementation of {@link PayrollCalculationService} following TRD §12.
 */
@Service
public class PayrollCalculationServiceImpl implements PayrollCalculationService {

    private static final int MONETARY_SCALE = 2;
    private static final int MINUTES_PER_HOUR = 60;
    private static final BigDecimal HALF_DAY_WEIGHT = new BigDecimal("0.5");
    private static final BigDecimal SIXTY = BigDecimal.valueOf(MINUTES_PER_HOUR);
    private static final MathContext INTERMEDIATE_PRECISION = MathContext.DECIMAL128;

    @Override
    public PayrollResult calculate(PayrollInput input) {
        Objects.requireNonNull(input, "input must not be null");

        Integer rawOtMinutes = null;
        Integer roundedOtMinutes = null;
        BigDecimal effectiveOtHours;

        if (input.workedMinutes() != null) {
            rawOtMinutes = calculateRawOtMinutes(input.workedMinutes(), input.standardHours());
            int step = input.otStepMinutes() != null
                    ? input.otStepMinutes()
                    : PayrollInput.DEFAULT_OT_STEP_MINUTES;
            roundedOtMinutes = roundDownOtMinutes(rawOtMinutes, step);
            effectiveOtHours = otMinutesToHours(roundedOtMinutes);
        } else {
            effectiveOtHours = input.otHours() != null ? input.otHours() : BigDecimal.ZERO;
        }

        BigDecimal standardHoursBd = BigDecimal.valueOf(input.standardHours());
        BigDecimal presentDaysBd = BigDecimal.valueOf(input.presentDays());
        BigDecimal halfDaysBd = BigDecimal.valueOf(input.halfDays());

        BigDecimal rawHourlyRate;
        BigDecimal rawDayPay;
        BigDecimal rawHalfDayPay;

        switch (input.payType()) {
            case DAILY -> {
                rawHourlyRate = input.rate().divide(standardHoursBd, INTERMEDIATE_PRECISION);
                rawDayPay = presentDaysBd.multiply(input.rate());
                rawHalfDayPay = halfDaysBd.multiply(HALF_DAY_WEIGHT).multiply(input.rate());
            }
            case HOURLY -> {
                rawHourlyRate = input.rate();
                if (input.workedMinutes() != null) {
                    int regularMinutes = Math.min(
                            input.workedMinutes(),
                            input.standardHours() * MINUTES_PER_HOUR
                    );
                    BigDecimal regularHours = BigDecimal.valueOf(regularMinutes)
                            .divide(SIXTY, INTERMEDIATE_PRECISION);
                    rawDayPay = regularHours.multiply(rawHourlyRate);
                    rawHalfDayPay = BigDecimal.ZERO;
                } else {
                    rawDayPay = presentDaysBd.multiply(standardHoursBd).multiply(rawHourlyRate);
                    rawHalfDayPay = halfDaysBd.multiply(HALF_DAY_WEIGHT)
                            .multiply(standardHoursBd)
                            .multiply(rawHourlyRate);
                }
            }
            case MONTHLY -> {
                int calendarDays = input.calendarDaysInMonth() != null
                        ? input.calendarDaysInMonth()
                        : 30;
                BigDecimal dailyEquivalent = input.rate()
                        .divide(BigDecimal.valueOf(calendarDays), INTERMEDIATE_PRECISION);
                rawHourlyRate = dailyEquivalent.divide(standardHoursBd, INTERMEDIATE_PRECISION);
                rawDayPay = presentDaysBd.multiply(dailyEquivalent);
                rawHalfDayPay = halfDaysBd.multiply(HALF_DAY_WEIGHT).multiply(dailyEquivalent);
            }
            default -> throw new IllegalArgumentException("Unsupported payType: " + input.payType());
        }

        BigDecimal rawOtPay = effectiveOtHours
                .multiply(rawHourlyRate)
                .multiply(input.otMultiplier());

        // Round HALF_UP to 2 decimals once at the end of the worker's period total.
        BigDecimal rawGross = rawDayPay.add(rawHalfDayPay).add(rawOtPay);
        BigDecimal gross = roundMoney(rawGross);
        BigDecimal advancesRecovered = roundMoney(input.advancesRecovered());
        BigDecimal net = roundMoney(gross.subtract(advancesRecovered));

        return new PayrollResult(
                roundMoney(rawHourlyRate),
                roundMoney(rawDayPay),
                roundMoney(rawHalfDayPay),
                effectiveOtHours,
                roundMoney(rawOtPay),
                gross,
                advancesRecovered,
                net,
                rawOtMinutes,
                roundedOtMinutes
        );
    }

    @Override
    public int calculateRawOtMinutes(int workedMinutes, int standardHours) {
        if (workedMinutes < 0) {
            throw new IllegalArgumentException("workedMinutes must be non-negative");
        }
        if (standardHours <= 0) {
            throw new IllegalArgumentException("standardHours must be positive");
        }
        int standardMinutes = Math.multiplyExact(standardHours, MINUTES_PER_HOUR);
        return Math.max(0, workedMinutes - standardMinutes);
    }

    @Override
    public int roundDownOtMinutes(int rawOtMinutes, int otStepMinutes) {
        if (rawOtMinutes < 0) {
            throw new IllegalArgumentException("rawOtMinutes must be non-negative");
        }
        if (otStepMinutes <= 0) {
            throw new IllegalArgumentException("otStepMinutes must be positive");
        }
        return (rawOtMinutes / otStepMinutes) * otStepMinutes;
    }

    @Override
    public BigDecimal otMinutesToHours(int roundedOtMinutes) {
        if (roundedOtMinutes < 0) {
            throw new IllegalArgumentException("roundedOtMinutes must be non-negative");
        }
        return BigDecimal.valueOf(roundedOtMinutes).divide(SIXTY, INTERMEDIATE_PRECISION);
    }

    @Override
    public BigDecimal calculateOtHoursFromTimestamps(
            Instant checkIn,
            Instant checkOut,
            int standardHours,
            int otStepMinutes
    ) {
        Objects.requireNonNull(checkIn, "checkIn must not be null");
        Objects.requireNonNull(checkOut, "checkOut must not be null");
        if (checkOut.isBefore(checkIn)) {
            throw new IllegalArgumentException("checkOut must not be before checkIn");
        }
        long workedMinutesLong = Duration.between(checkIn, checkOut).toMinutes();
        int workedMinutes = Math.toIntExact(workedMinutesLong);
        int rawOt = calculateRawOtMinutes(workedMinutes, standardHours);
        int roundedOt = roundDownOtMinutes(rawOt, otStepMinutes);
        return otMinutesToHours(roundedOt);
    }

    private static BigDecimal roundMoney(BigDecimal amount) {
        return amount.setScale(MONETARY_SCALE, RoundingMode.HALF_UP);
    }
}
