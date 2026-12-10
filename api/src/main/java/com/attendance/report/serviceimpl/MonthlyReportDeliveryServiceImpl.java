package com.attendance.report.serviceimpl;

import com.attendance.email.EmailAttachment;
import com.attendance.email.EmailMessage;
import com.attendance.email.EmailProperties;
import com.attendance.email.EmailSender;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.report.dto.FailedMonthlyReportDto;
import com.attendance.report.dto.MonthlyPdfRequest;
import com.attendance.report.dto.MonthlyPdfResult;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.entity.ReportRecipient;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.repository.ReportRecipientRepository;
import com.attendance.report.service.MonthlyPdfGenerator;
import com.attendance.report.service.MonthlyReportDeliveryService;
import com.attendance.tenant.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class MonthlyReportDeliveryServiceImpl implements MonthlyReportDeliveryService {

    private static final Logger log = LoggerFactory.getLogger(MonthlyReportDeliveryServiceImpl.class);
    private static final DateTimeFormatter MONTH_LABEL_FMT = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH);

    private final OrganizationRepository organizationRepository;
    private final MonthlyReportRepository monthlyReportRepository;
    private final ReportRecipientRepository reportRecipientRepository;
    private final MonthlyPdfGenerator monthlyPdfGenerator;
    private final EmailSender emailSender;
    private final EmailProperties emailProperties;

    public MonthlyReportDeliveryServiceImpl(
            OrganizationRepository organizationRepository,
            MonthlyReportRepository monthlyReportRepository,
            ReportRecipientRepository reportRecipientRepository,
            MonthlyPdfGenerator monthlyPdfGenerator,
            EmailSender emailSender,
            EmailProperties emailProperties
    ) {
        this.organizationRepository = organizationRepository;
        this.monthlyReportRepository = monthlyReportRepository;
        this.reportRecipientRepository = reportRecipientRepository;
        this.monthlyPdfGenerator = monthlyPdfGenerator;
        this.emailSender = emailSender;
        this.emailProperties = emailProperties;
    }

    @Override
    @Transactional
    public MonthlyReport generateAndDeliver(
            UUID organizationId,
            YearMonth periodMonth,
            int version,
            boolean includeWageSummary
    ) {
        String periodStr = periodMonth.toString();
        Organization org = organizationRepository.findById(organizationId)
                .filter(o -> o.getDeletedAt() == null)
                .orElseThrow(() -> new IllegalArgumentException("Organization not found: " + organizationId));

        Instant now = Instant.now();
        MonthlyPdfResult pdf = monthlyPdfGenerator.generate(
                new MonthlyPdfRequest(organizationId, periodMonth, version, now, includeWageSummary)
        );

        MonthlyReport report = monthlyReportRepository
                .findByOrganizationIdAndPeriodMonthAndVersionAndDeletedAtIsNull(organizationId, periodStr, version)
                .orElseGet(MonthlyReport::new);

        report.setOrganizationId(organizationId);
        report.setPeriodMonth(periodStr);
        report.setVersion(version);
        report.setStatus(MonthlyReportStatus.PENDING);
        report.setPdfData(pdf.pdfBytes());
        report.setChecksum(pdf.sha256Checksum());
        report.setGeneratedAt(now);
        report.setLastError(null);
        report = monthlyReportRepository.save(report);

        List<String> recipients = reportRecipientRepository
                .findByOrganizationIdAndActiveTrueAndDeletedAtIsNull(organizationId)
                .stream()
                .map(ReportRecipient::getEmail)
                .toList();

        if (recipients.isEmpty()) {
            report.setStatus(MonthlyReportStatus.FAILED);
            report.setLastError("No active report recipients configured");
            log.warn("Monthly report marked FAILED (no recipients) orgId={} period={} version={}",
                    organizationId, periodStr, version);
            return monthlyReportRepository.save(report);
        }

        String monthLabel = MONTH_LABEL_FMT.format(periodMonth);
        String subjectPrefix = version > 1 ? "[Corrected] " : "";
        String subject = subjectPrefix + "Attendance report - " + monthLabel + " - " + org.getName();
        String body = buildEmailBody(org.getName(), monthLabel, version, pdf);
        String filename = "attendance-report-" + periodStr + "-v" + version + ".pdf";
        EmailMessage email = new EmailMessage(
                recipients,
                subject,
                body,
                List.of(new EmailAttachment(filename, "application/pdf", pdf.pdfBytes()))
        );

        int maxAttempts = 1 + Math.max(0, emailProperties.getMaxRetries());
        long delayMs = Math.max(0L, emailProperties.getInitialRetryDelayMs());
        Exception lastEx = null;

        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            report.setAttempts(report.getAttempts() + 1);
            try {
                emailSender.send(email);
                report.setStatus(MonthlyReportStatus.SENT);
                report.setSentAt(Instant.now());
                report.setLastError(null);
                log.info("Monthly report emailed orgId={} period={} version={} attempts={}",
                        organizationId, periodStr, version, report.getAttempts());
                return monthlyReportRepository.save(report);
            } catch (Exception ex) {
                lastEx = ex;
                log.warn("Monthly report email attempt {}/{} failed orgId={} period={} version={}",
                        attempt, maxAttempts, organizationId, periodStr, version);
                if (attempt < maxAttempts && delayMs > 0) {
                    sleepQuietly(delayMs);
                    delayMs = delayMs * 2;
                }
            }
        }

        report.setStatus(MonthlyReportStatus.FAILED);
        report.setLastError(lastEx != null && lastEx.getMessage() != null ? lastEx.getMessage() : "Email delivery failed");
        log.error("Monthly report email FAILED after {} attempts orgId={} period={} version={}",
                maxAttempts, organizationId, periodStr, version);
        return monthlyReportRepository.save(report);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('OWNER')")
    public List<FailedMonthlyReportDto> getFailedReports() {
        UUID orgId = TenantContext.requireTenantId();
        return monthlyReportRepository
                .findByOrganizationIdAndStatusAndDeletedAtIsNullOrderByPeriodMonthDescVersionDesc(
                        orgId, MonthlyReportStatus.FAILED)
                .stream()
                .map(r -> new FailedMonthlyReportDto(
                        r.getId(),
                        r.getPeriodMonth(),
                        r.getVersion(),
                        r.getAttempts(),
                        r.getLastError(),
                        r.getUpdatedAt()
                ))
                .toList();
    }

    private String buildEmailBody(String orgName, String monthLabel, int version, MonthlyPdfResult pdf) {
        return "Hello,\n\n"
                + "Attached is the monthly attendance report for " + orgName + " (" + monthLabel + ", v" + version + ").\n\n"
                + "Summary:\n"
                + "- Sites covered: " + pdf.siteCount() + "\n"
                + "- Total workers: " + pdf.totalWorkers() + "\n"
                + "- Total present days: " + pdf.totalPresentDays() + "\n"
                + "- Total overtime hours: " + pdf.totalOvertimeHours().toPlainString() + " h\n\n"
                + "This is an automated message.\n";
    }

    private void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }
}
