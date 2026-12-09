package com.attendance.report;

import com.attendance.advance.entity.Advance;
import com.attendance.advance.repository.AdvanceRepository;
import com.attendance.attendance.entity.Attendance;
import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.attendance.repository.AttendanceRepository;
import com.attendance.payroll.serviceimpl.PayrollCalculationServiceImpl;
import com.attendance.report.dto.PayrollReportResponse;
import com.attendance.report.serviceimpl.PayrollReportServiceImpl;
import com.attendance.tenant.TenantContext;
import com.attendance.worker.entity.PayType;
import com.attendance.worker.entity.Worker;
import com.attendance.worker.repository.WorkerRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PayrollReportServiceTest {

    @Mock
    private WorkerRepository workerRepository;

    @Mock
    private AttendanceRepository attendanceRepository;

    @Mock
    private AdvanceRepository advanceRepository;

    private PayrollReportServiceImpl service;
    private UUID orgId;

    @BeforeEach
    void setUp() {
        orgId = UUID.randomUUID();
        TenantContext.setTenantId(orgId);
        service = new PayrollReportServiceImpl(
                workerRepository,
                attendanceRepository,
                advanceRepository,
                new PayrollCalculationServiceImpl()
        );
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    @DisplayName("Calculates per-worker payroll and totals matching shared payroll engine")
    void calculatesPerWorkerPayrollAndTotals() {
        UUID siteId = UUID.randomUUID();
        Worker ramesh = new Worker("Ramesh", "9999999999", "Mason", PayType.DAILY, new BigDecimal("600.00"));
        ramesh.setId(UUID.randomUUID());
        ramesh.setOrganizationId(orgId);

        Worker sita = new Worker("Sita", "8888888888", "Helper", PayType.DAILY, new BigDecimal("500.00"));
        sita.setId(UUID.randomUUID());
        sita.setOrganizationId(orgId);

        Attendance a1 = attendance(ramesh.getId(), siteId, LocalDate.of(2026, 11, 2), AttendanceStatus.PRESENT, 120);
        Attendance a2 = attendance(ramesh.getId(), siteId, LocalDate.of(2026, 11, 3), AttendanceStatus.HALF_DAY, 0);
        Attendance a3 = attendance(sita.getId(), siteId, LocalDate.of(2026, 11, 2), AttendanceStatus.PRESENT, 0);
        // Outside range — should be ignored
        Attendance outside = attendance(sita.getId(), siteId, LocalDate.of(2026, 10, 31), AttendanceStatus.PRESENT, 0);

        Advance rec = new Advance();
        rec.setId(UUID.randomUUID());
        rec.setOrganizationId(orgId);
        rec.setWorkerId(ramesh.getId());
        rec.setAmount(BigDecimal.ZERO);
        rec.setRecoveredAmount(new BigDecimal("200.00"));
        rec.setAdvanceDate(LocalDate.of(2026, 11, 10));

        when(workerRepository.findByOrganizationId(orgId)).thenReturn(List.of(ramesh, sita));
        when(attendanceRepository.findByOrganizationId(orgId)).thenReturn(List.of(a1, a2, a3, outside));
        when(advanceRepository.findByOrganizationId(orgId)).thenReturn(List.of(rec));

        PayrollReportResponse report = service.getPayrollReport(
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 30),
                null
        );

        assertThat(report.workers()).hasSize(2);

        // Ramesh: 1 present (600) + 1 half-day (300) + 2h OT (2 * 75 * 1.5 = 225) = 1125.00 gross, 200.00 recovered, 925.00 net
        var rameshLine = report.workers().get(0);
        assertThat(rameshLine.workerName()).isEqualTo("Ramesh");
        assertThat(rameshLine.presentDays()).isEqualTo(1);
        assertThat(rameshLine.halfDays()).isEqualTo(1);
        assertThat(rameshLine.otHours()).isEqualByComparingTo("2.00");
        assertThat(rameshLine.gross()).isEqualByComparingTo("1125.00");
        assertThat(rameshLine.advancesRecovered()).isEqualByComparingTo("200.00");
        assertThat(rameshLine.net()).isEqualByComparingTo("925.00");

        // Sita: 1 present = 500.00 gross, 0 recovered, 500.00 net
        var sitaLine = report.workers().get(1);
        assertThat(sitaLine.gross()).isEqualByComparingTo("500.00");
        assertThat(sitaLine.net()).isEqualByComparingTo("500.00");

        // Totals
        assertThat(report.totals().presentDays()).isEqualTo(2);
        assertThat(report.totals().halfDays()).isEqualTo(1);
        assertThat(report.totals().otHours()).isEqualByComparingTo("2.00");
        assertThat(report.totals().gross()).isEqualByComparingTo("1625.00");
        assertThat(report.totals().advancesRecovered()).isEqualByComparingTo("200.00");
        assertThat(report.totals().net()).isEqualByComparingTo("1425.00");
    }

    @Test
    @DisplayName("Rejects invalid date range where to is before from")
    void rejectsInvalidDateRange() {
        assertThatThrownBy(() -> service.getPayrollReport(
                LocalDate.of(2026, 11, 30),
                LocalDate.of(2026, 11, 1),
                null
        )).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("Deducts advances given in the period from net pay")
    void deductsAdvancesGivenInPeriodFromNetPay() {
        UUID siteId = UUID.randomUUID();
        Worker ramesh = new Worker("Ramesh", "9999999999", "Mason", PayType.DAILY, new BigDecimal("600.00"));
        ramesh.setId(UUID.randomUUID());
        ramesh.setOrganizationId(orgId);

        Attendance a1 = attendance(ramesh.getId(), siteId, LocalDate.of(2026, 11, 5), AttendanceStatus.PRESENT, 0);

        Advance adv = new Advance();
        adv.setId(UUID.randomUUID());
        adv.setOrganizationId(orgId);
        adv.setWorkerId(ramesh.getId());
        adv.setAmount(new BigDecimal("250.00"));
        adv.setRecoveredAmount(BigDecimal.ZERO);
        adv.setAdvanceDate(LocalDate.of(2026, 11, 5));

        when(workerRepository.findByOrganizationId(orgId)).thenReturn(List.of(ramesh));
        when(attendanceRepository.findByOrganizationId(orgId)).thenReturn(List.of(a1));
        when(advanceRepository.findByOrganizationId(orgId)).thenReturn(List.of(adv));

        PayrollReportResponse report = service.getPayrollReport(
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 30),
                null
        );

        assertThat(report.workers()).hasSize(1);
        assertThat(report.workers().get(0).gross()).isEqualByComparingTo("600.00");
        assertThat(report.workers().get(0).advancesRecovered()).isEqualByComparingTo("250.00");
        assertThat(report.workers().get(0).net()).isEqualByComparingTo("350.00");
        assertThat(report.workers().get(0).outstandingAdvance()).isEqualByComparingTo("250.00");
    }

    private Attendance attendance(UUID workerId, UUID siteId, LocalDate date, AttendanceStatus status, int otMinutes) {
        Attendance a = new Attendance();
        a.setId(UUID.randomUUID());
        a.setOrganizationId(orgId);
        a.setWorkerId(workerId);
        a.setSiteId(siteId);
        a.setWorkDate(date);
        a.setStatus(status);
        a.setOtMinutes(otMinutes);
        return a;
    }
}
