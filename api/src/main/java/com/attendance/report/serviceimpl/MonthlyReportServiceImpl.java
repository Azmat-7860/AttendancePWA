package com.attendance.report.serviceimpl;

import com.attendance.report.dto.MonthlyReportSummaryDto;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.service.MonthlyReportDeliveryService;
import com.attendance.report.service.MonthlyReportService;
import com.attendance.tenant.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.YearMonth;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
public class MonthlyReportServiceImpl implements MonthlyReportService {

    private static final Logger log = LoggerFactory.getLogger(MonthlyReportServiceImpl.class);

    private final MonthlyReportRepository monthlyReportRepository;
    private final MonthlyReportDeliveryService deliveryService;

    public MonthlyReportServiceImpl(
            MonthlyReportRepository monthlyReportRepository,
            MonthlyReportDeliveryService deliveryService
    ) {
        this.monthlyReportRepository = monthlyReportRepository;
        this.deliveryService = deliveryService;
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('OWNER')")
    public List<MonthlyReportSummaryDto> listReports() {
        UUID orgId = TenantContext.requireTenantId();
        return monthlyReportRepository
                .findByOrganizationIdAndDeletedAtIsNullOrderByPeriodMonthDescVersionDesc(orgId)
                .stream()
                .map(this::toSummary)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('OWNER')")
    public DownloadedMonthlyPdf downloadPdf(YearMonth periodMonth, Integer version) {
        UUID orgId = TenantContext.requireTenantId();
        String periodStr = periodMonth.toString();

        MonthlyReport report = (version != null
                ? monthlyReportRepository.findByOrganizationIdAndPeriodMonthAndVersionAndDeletedAtIsNull(
                        orgId, periodStr, version)
                : monthlyReportRepository.findTopByOrganizationIdAndPeriodMonthAndDeletedAtIsNullOrderByVersionDesc(
                        orgId, periodStr))
                .orElseThrow(() -> new NoSuchElementException(
                        "Monthly report not found for " + periodStr));

        if (report.getPdfData() == null || report.getPdfData().length == 0) {
            throw new NoSuchElementException("Monthly report PDF is not available for " + periodStr);
        }

        String filename = "attendance-report-" + periodStr + "-v" + report.getVersion() + ".pdf";
        return new DownloadedMonthlyPdf(filename, report.getPdfData());
    }

    @Override
    @Transactional
    @PreAuthorize("hasRole('OWNER')")
    public MonthlyReportSummaryDto regenerateAndSend(YearMonth periodMonth, boolean includeWageSummary) {
        UUID orgId = TenantContext.requireTenantId();
        String periodStr = periodMonth.toString();

        int nextVersion = monthlyReportRepository
                .findTopByOrganizationIdAndPeriodMonthAndDeletedAtIsNullOrderByVersionDesc(orgId, periodStr)
                .map(r -> r.getVersion() + 1)
                .orElse(1);

        log.info("Regenerating monthly report orgId={} period={} nextVersion={}",
                orgId, periodStr, nextVersion);

        MonthlyReport created = deliveryService.generateAndDeliver(
                orgId, periodMonth, nextVersion, includeWageSummary);
        return toSummary(created);
    }

    private MonthlyReportSummaryDto toSummary(MonthlyReport r) {
        return new MonthlyReportSummaryDto(
                r.getId(),
                r.getPeriodMonth(),
                r.getVersion(),
                r.getStatus(),
                r.getChecksum(),
                r.getGeneratedAt(),
                r.getSentAt(),
                r.getAttempts(),
                r.getLastError()
        );
    }
}
