package com.attendance.report;

import com.attendance.email.EmailMessage;
import com.attendance.email.EmailProperties;
import com.attendance.email.EmailSender;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.report.dto.FailedMonthlyReportDto;
import com.attendance.report.dto.MonthlyPdfResult;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.entity.ReportRecipient;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.repository.ReportRecipientRepository;
import com.attendance.report.service.MonthlyPdfGenerator;
import com.attendance.report.serviceimpl.MonthlyReportDeliveryServiceImpl;
import com.attendance.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;

class MonthlyReportDeliveryServiceTest {

    private UUID orgId;
    private UUID otherOrgId;
    private Organization org;
    private final List<MonthlyReport> reportStore = new ArrayList<>();
    private final List<ReportRecipient> recipientStore = new ArrayList<>();
    private Consumer<EmailMessage> emailBehavior;

    private MonthlyReportDeliveryServiceImpl service;

    @BeforeEach
    void setUp() {
        orgId = UUID.randomUUID();
        otherOrgId = UUID.randomUUID();
        reportStore.clear();
        recipientStore.clear();

        org = new Organization();
        org.setId(orgId);
        org.setOrganizationId(orgId);
        org.setName("Apex Builders");

        OrganizationRepository orgRepo = proxy(OrganizationRepository.class, (p, m, args) -> {
            if ("findById".equals(m.getName()) && orgId.equals(args[0])) {
                return Optional.of(org);
            }
            return Optional.empty();
        });

        MonthlyReportRepository reportRepo = proxy(MonthlyReportRepository.class, (p, m, args) -> switch (m.getName()) {
            case "findByOrganizationIdAndPeriodMonthAndVersionAndDeletedAtIsNull" -> {
                UUID o = (UUID) args[0];
                String pm = (String) args[1];
                int v = (int) args[2];
                yield reportStore.stream()
                        .filter(r -> o.equals(r.getOrganizationId()) && pm.equals(r.getPeriodMonth()) && r.getVersion() == v)
                        .findFirst();
            }
            case "findByOrganizationIdAndStatusAndDeletedAtIsNullOrderByPeriodMonthDescVersionDesc" -> {
                UUID o = (UUID) args[0];
                MonthlyReportStatus st = (MonthlyReportStatus) args[1];
                yield reportStore.stream()
                        .filter(r -> o.equals(r.getOrganizationId()) && r.getStatus() == st && r.getDeletedAt() == null)
                        .toList();
            }
            case "save" -> {
                MonthlyReport r = (MonthlyReport) args[0];
                if (r.getId() == null) {
                    r.setId(UUID.randomUUID());
                    reportStore.add(r);
                }
                yield r;
            }
            default -> List.of();
        });

        ReportRecipientRepository recipientRepo = proxy(ReportRecipientRepository.class, (p, m, args) -> {
            if ("findByOrganizationIdAndActiveTrueAndDeletedAtIsNull".equals(m.getName())) {
                UUID o = (UUID) args[0];
                return recipientStore.stream()
                        .filter(r -> o.equals(r.getOrganizationId()) && r.isActive() && r.getDeletedAt() == null)
                        .toList();
            }
            return List.of();
        });

        MonthlyPdfGenerator pdfGen = req -> new MonthlyPdfResult(
                new byte[]{1, 2, 3},
                "a".repeat(64),
                10,
                220,
                new BigDecimal("15.5"),
                2
        );

        EmailSender sender = msg -> emailBehavior.accept(msg);

        EmailProperties props = new EmailProperties();
        props.setMaxRetries(3);
        props.setInitialRetryDelayMs(0L);

        service = new MonthlyReportDeliveryServiceImpl(
                orgRepo, reportRepo, recipientRepo, pdfGen, sender, props
        );
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void retriesThreeTimesAndMarksFailedThenShowsInOwnerFailedList() {
        addRecipient(orgId, "owner@apex.com", true);
        AtomicInteger calls = new AtomicInteger(0);
        emailBehavior = msg -> {
            calls.incrementAndGet();
            throw new IllegalStateException("Provider timeout");
        };

        MonthlyReport result = service.generateAndDeliver(orgId, YearMonth.of(2026, 11), 1, false);

        assertThat(calls.get()).isEqualTo(4); // 1 initial + 3 retries
        assertThat(result.getStatus()).isEqualTo(MonthlyReportStatus.FAILED);
        assertThat(result.getAttempts()).isEqualTo(4);
        assertThat(result.getLastError()).contains("Provider timeout");

        TenantContext.setTenantId(orgId);
        List<FailedMonthlyReportDto> failed = service.getFailedReports();
        assertThat(failed).hasSize(1);
        assertThat(failed.get(0).periodMonth()).isEqualTo("2026-11");

        // Cross-tenant isolation: other org sees 0 failed reports
        TenantContext.setTenantId(otherOrgId);
        assertThat(service.getFailedReports()).isEmpty();
    }

    @Test
    void succeedsOnRetryAndMarksCorrectedInSubjectForVersionTwo() {
        addRecipient(orgId, "accountant@apex.com", true);
        AtomicInteger calls = new AtomicInteger(0);
        List<EmailMessage> sent = new ArrayList<>();
        emailBehavior = msg -> {
            if (calls.incrementAndGet() < 3) {
                throw new IllegalStateException("Transient 503");
            }
            sent.add(msg);
        };

        MonthlyReport result = service.generateAndDeliver(orgId, YearMonth.of(2026, 11), 2, false);

        assertThat(calls.get()).isEqualTo(3);
        assertThat(result.getStatus()).isEqualTo(MonthlyReportStatus.SENT);
        assertThat(result.getSentAt()).isNotNull();
        assertThat(result.getLastError()).isNull();
        assertThat(sent).hasSize(1);
        assertThat(sent.get(0).subject()).startsWith("[Corrected] Attendance report - November 2026 - Apex Builders");
        assertThat(sent.get(0).textBody()).contains("Total workers: 10");
        assertThat(sent.get(0).attachments().get(0).filename()).isEqualTo("attendance-report-2026-11-v2.pdf");
    }

    @Test
    void marksFailedImmediatelyWhenNoActiveRecipientsExist() {
        addRecipient(orgId, "paused@apex.com", false);
        AtomicInteger calls = new AtomicInteger(0);
        emailBehavior = msg -> calls.incrementAndGet();

        MonthlyReport result = service.generateAndDeliver(orgId, YearMonth.of(2026, 11), 1, false);

        assertThat(calls.get()).isZero();
        assertThat(result.getStatus()).isEqualTo(MonthlyReportStatus.FAILED);
        assertThat(result.getLastError()).contains("No active report recipients");
    }

    private void addRecipient(UUID org, String email, boolean active) {
        ReportRecipient r = new ReportRecipient(email, "Name", active);
        r.setId(UUID.randomUUID());
        r.setOrganizationId(org);
        recipientStore.add(r);
    }

    @SuppressWarnings("unchecked")
    private <T> T proxy(Class<T> iface, java.lang.reflect.InvocationHandler handler) {
        return (T) Proxy.newProxyInstance(iface.getClassLoader(), new Class<?>[]{iface}, handler);
    }
}
