package com.attendance.report.serviceimpl;

import com.attendance.advance.entity.Advance;
import com.attendance.advance.repository.AdvanceRepository;
import com.attendance.attendance.entity.Attendance;
import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.attendance.repository.AttendanceRepository;
import com.attendance.payroll.dto.PayrollInput;
import com.attendance.payroll.dto.PayrollResult;
import com.attendance.payroll.service.PayrollCalculationService;
import com.attendance.report.dto.PayrollReportResponse;
import com.attendance.report.dto.PayrollTotalsDto;
import com.attendance.report.dto.WorkerPayrollLineDto;
import com.attendance.report.service.PayrollReportService;
import com.attendance.tenant.TenantContext;
import com.attendance.worker.entity.PayType;
import com.attendance.worker.entity.Worker;
import com.attendance.worker.repository.WorkerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class PayrollReportServiceImpl implements PayrollReportService {

    private static final Logger log = LoggerFactory.getLogger(PayrollReportServiceImpl.class);

    private final WorkerRepository workerRepository;
    private final AttendanceRepository attendanceRepository;
    private final AdvanceRepository advanceRepository;
    private final PayrollCalculationService payrollCalculationService;

    public PayrollReportServiceImpl(
            WorkerRepository workerRepository,
            AttendanceRepository attendanceRepository,
            AdvanceRepository advanceRepository,
            PayrollCalculationService payrollCalculationService
    ) {
        this.workerRepository = workerRepository;
        this.attendanceRepository = attendanceRepository;
        this.advanceRepository = advanceRepository;
        this.payrollCalculationService = payrollCalculationService;
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('OWNER', 'SUPERVISOR')")
    public PayrollReportResponse getPayrollReport(LocalDate from, LocalDate to, UUID siteId) {
        if (from == null || to == null) {
            throw new IllegalArgumentException("from and to dates are required");
        }
        if (to.isBefore(from)) {
            throw new IllegalArgumentException("to date must not be before from date");
        }

        UUID orgId = TenantContext.requireTenantId();

        List<Worker> allWorkers = workerRepository.findByOrganizationId(orgId).stream()
                .filter(w -> w.getDeletedAt() == null)
                .sorted(Comparator.comparing(Worker::getName, String.CASE_INSENSITIVE_ORDER))
                .toList();

        Map<UUID, List<Attendance>> attendanceByWorker = new HashMap<>();
        for (Attendance att : attendanceRepository.findByOrganizationId(orgId)) {
            if (att.getDeletedAt() != null) continue;
            if (att.getWorkDate().isBefore(from) || att.getWorkDate().isAfter(to)) continue;
            if (siteId != null && !siteId.equals(att.getSiteId())) continue;
            attendanceByWorker.computeIfAbsent(att.getWorkerId(), k -> new ArrayList<>()).add(att);
        }

        Map<UUID, BigDecimal> advancedInPeriodByWorker = new HashMap<>();
        Map<UUID, BigDecimal> recoveredInPeriodByWorker = new HashMap<>();
        Map<UUID, BigDecimal> outstandingByWorker = new HashMap<>();
        for (Advance adv : advanceRepository.findByOrganizationId(orgId)) {
            if (adv.getDeletedAt() != null) continue;
            BigDecimal amt = adv.getAmount() != null ? adv.getAmount() : BigDecimal.ZERO;
            BigDecimal rec = adv.getRecoveredAmount() != null ? adv.getRecoveredAmount() : BigDecimal.ZERO;
            outstandingByWorker.merge(adv.getWorkerId(), amt.subtract(rec), BigDecimal::add);
            if (adv.getAdvanceDate().isBefore(from) || adv.getAdvanceDate().isAfter(to)) continue;
            advancedInPeriodByWorker.merge(adv.getWorkerId(), amt, BigDecimal::add);
            recoveredInPeriodByWorker.merge(adv.getWorkerId(), rec, BigDecimal::add);
        }

        int calendarDays = resolveCalendarDaysInMonth(from, to);

        List<WorkerPayrollLineDto> lines = new ArrayList<>();
        int totalPresent = 0;
        int totalHalf = 0;
        BigDecimal totalOtHours = BigDecimal.ZERO;
        BigDecimal totalGross = BigDecimal.ZERO;
        BigDecimal totalRecovered = BigDecimal.ZERO;
        BigDecimal totalNet = BigDecimal.ZERO;
        BigDecimal totalOutstanding = BigDecimal.ZERO;

        for (Worker worker : allWorkers) {
            List<Attendance> workerAtt = attendanceByWorker.getOrDefault(worker.getId(), List.of());
            BigDecimal periodAdvanced = advancedInPeriodByWorker.getOrDefault(worker.getId(), BigDecimal.ZERO);
            BigDecimal periodRecovered = recoveredInPeriodByWorker.getOrDefault(worker.getId(), BigDecimal.ZERO);
            BigDecimal rawDeducted = periodAdvanced.compareTo(BigDecimal.ZERO) > 0
                    ? periodAdvanced.subtract(periodRecovered).max(BigDecimal.ZERO)
                    : periodRecovered;
            BigDecimal workerOutstanding = outstandingByWorker.getOrDefault(worker.getId(), BigDecimal.ZERO)
                    .setScale(2, RoundingMode.HALF_UP);

            if (!worker.isActive()
                    && workerAtt.isEmpty()
                    && rawDeducted.compareTo(BigDecimal.ZERO) == 0
                    && workerOutstanding.compareTo(BigDecimal.ZERO) == 0) {
                continue;
            }

            int presentDays = 0;
            int halfDays = 0;
            int absentDays = 0;
            int leaveDays = 0;
            int totalOtMinutes = 0;

            for (Attendance att : workerAtt) {
                AttendanceStatus status = att.getStatus();
                if (status == AttendanceStatus.PRESENT) presentDays++;
                else if (status == AttendanceStatus.HALF_DAY) halfDays++;
                else if (status == AttendanceStatus.ABSENT) absentDays++;
                else if (status == AttendanceStatus.LEAVE) leaveDays++;
                totalOtMinutes += Math.max(0, att.getOtMinutes());
            }

            BigDecimal otHours = BigDecimal.valueOf(totalOtMinutes)
                    .divide(BigDecimal.valueOf(60), 6, RoundingMode.HALF_UP)
                    .stripTrailingZeros();
            if (otHours.scale() < 0) {
                otHours = otHours.setScale(0, RoundingMode.UNNECESSARY);
            }

            BigDecimal advancesRecovered = rawDeducted.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);

            PayrollInput input = new PayrollInput(
                    worker.getPayType(),
                    worker.getRate(),
                    PayrollInput.DEFAULT_STANDARD_HOURS,
                    PayrollInput.DEFAULT_OT_MULTIPLIER,
                    presentDays,
                    halfDays,
                    absentDays,
                    leaveDays,
                    null,
                    null,
                    otHours,
                    advancesRecovered,
                    worker.getPayType() == PayType.MONTHLY ? calendarDays : null
            );

            PayrollResult result = payrollCalculationService.calculate(input);

            lines.add(new WorkerPayrollLineDto(
                    worker.getId(),
                    worker.getName(),
                    worker.getSkill(),
                    worker.getPayType(),
                    worker.getRate(),
                    presentDays,
                    halfDays,
                    absentDays,
                    leaveDays,
                    result.otHours(),
                    result.gross(),
                    result.advancesRecovered(),
                    result.net(),
                    workerOutstanding
            ));

            totalPresent += presentDays;
            totalHalf += halfDays;
            totalOtHours = totalOtHours.add(result.otHours());
            totalGross = totalGross.add(result.gross());
            totalRecovered = totalRecovered.add(result.advancesRecovered());
            totalNet = totalNet.add(result.net());
            totalOutstanding = totalOutstanding.add(workerOutstanding);
        }

        PayrollTotalsDto totals = new PayrollTotalsDto(
                totalPresent,
                totalHalf,
                totalOtHours.setScale(2, RoundingMode.HALF_UP),
                totalGross.setScale(2, RoundingMode.HALF_UP),
                totalRecovered.setScale(2, RoundingMode.HALF_UP),
                totalNet.setScale(2, RoundingMode.HALF_UP),
                totalOutstanding.setScale(2, RoundingMode.HALF_UP)
        );

        log.debug("Generated payroll report for organizationId={}, workers={}", orgId, lines.size());
        return new PayrollReportResponse(from, to, siteId, List.copyOf(lines), totals);
    }

    private static int resolveCalendarDaysInMonth(LocalDate from, LocalDate to) {
        if (from.getYear() == to.getYear() && from.getMonth() == to.getMonth()) {
            return from.lengthOfMonth();
        }
        return (int) (ChronoUnit.DAYS.between(from, to) + 1);
    }
}
