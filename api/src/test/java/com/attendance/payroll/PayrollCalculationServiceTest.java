package com.attendance.payroll;

import com.attendance.payroll.dto.PayrollInput;
import com.attendance.payroll.dto.PayrollResult;
import com.attendance.payroll.service.PayrollCalculationService;
import com.attendance.payroll.serviceimpl.PayrollCalculationServiceImpl;
import com.attendance.worker.entity.PayType;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PayrollCalculationServiceTest {

    private final PayrollCalculationService service = new PayrollCalculationServiceImpl();

    @Test
    @DisplayName("Rounds overtime minutes down to 15-minute steps")
    void roundDownOtMinutes() {
        assertThat(service.roundDownOtMinutes(0, 15)).isZero();
        assertThat(service.roundDownOtMinutes(14, 15)).isZero();
        assertThat(service.roundDownOtMinutes(15, 15)).isEqualTo(15);
        assertThat(service.roundDownOtMinutes(29, 15)).isEqualTo(15);
        assertThat(service.roundDownOtMinutes(140, 15)).isEqualTo(135);
    }

    @Test
    @DisplayName("Computes overtime hours from check-in and check-out timestamps")
    void calculateOtHoursFromTimestamps() {
        Instant checkIn = Instant.parse("2026-11-01T03:30:00Z");
        Instant checkOut = Instant.parse("2026-11-01T13:50:00Z"); // 10h 20m = 620m

        BigDecimal otHours = service.calculateOtHoursFromTimestamps(checkIn, checkOut, 8, 15);

        assertThat(otHours).isEqualByComparingTo("2.25");
    }

    @Test
    @DisplayName("Rounds HALF_UP once at end of worker period total without premature intermediate rounding")
    void roundsOnceAtPeriodTotal() {
        // hourlyRate = 100.00 / 6 = 16.666666...
        // otPay = 1.0 * (100/6) * 1.5 = 25.00 exactly if intermediate precision is preserved
        // (premature rounding to 16.67 would yield 16.67 * 1.5 = 25.005 -> 25.01!)
        PayrollInput input = new PayrollInput(
                PayType.DAILY,
                new BigDecimal("100.00"),
                6,
                new BigDecimal("1.5"),
                1,
                0,
                0,
                0,
                null,
                null,
                new BigDecimal("1.0"),
                BigDecimal.ZERO,
                null
        );

        PayrollResult result = service.calculate(input);

        assertThat(result.hourlyRate()).isEqualByComparingTo("16.67");
        assertThat(result.otPay()).isEqualByComparingTo("25.00");
        assertThat(result.gross()).isEqualByComparingTo("125.00");
        assertThat(result.net()).isEqualByComparingTo("125.00");
    }

    @Test
    @DisplayName("Supports HOURLY pay type with overtime")
    void calculatesHourlyWorker() {
        PayrollInput input = new PayrollInput(
                PayType.HOURLY,
                new BigDecimal("100.00"),
                8,
                new BigDecimal("1.5"),
                2,
                0,
                0,
                0,
                null,
                null,
                new BigDecimal("2.0"),
                new BigDecimal("500.00"),
                null
        );

        PayrollResult result = service.calculate(input);

        assertThat(result.hourlyRate()).isEqualByComparingTo("100.00");
        assertThat(result.dayPay()).isEqualByComparingTo("1600.00");
        assertThat(result.otPay()).isEqualByComparingTo("300.00");
        assertThat(result.gross()).isEqualByComparingTo("1900.00");
        assertThat(result.net()).isEqualByComparingTo("1400.00");
    }

    @Test
    @DisplayName("Supports MONTHLY pay type divided by calendar days")
    void calculatesMonthlyWorker() {
        PayrollInput input = new PayrollInput(
                PayType.MONTHLY,
                new BigDecimal("30000.00"),
                8,
                new BigDecimal("1.5"),
                25,
                2,
                3,
                0,
                null,
                null,
                BigDecimal.ZERO,
                new BigDecimal("1000.00"),
                30
        );

        PayrollResult result = service.calculate(input);

        assertThat(result.dayPay()).isEqualByComparingTo("25000.00");
        assertThat(result.halfDayPay()).isEqualByComparingTo("1000.00");
        assertThat(result.gross()).isEqualByComparingTo("26000.00");
        assertThat(result.net()).isEqualByComparingTo("25000.00");
    }

    @Test
    @DisplayName("Rejects invalid negative or zero inputs")
    void validatesInputs() {
        assertThatThrownBy(() -> new PayrollInput(
                PayType.DAILY,
                new BigDecimal("-1.00"),
                8,
                new BigDecimal("1.5"),
                1, 0, 0, 0, null, null, BigDecimal.ZERO, BigDecimal.ZERO, null
        )).isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> service.calculateRawOtMinutes(500, 0))
                .isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> service.roundDownOtMinutes(60, 0))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
