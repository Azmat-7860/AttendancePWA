package com.attendance.report;

import com.attendance.report.dto.MonthlyReportSummaryDto;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.service.MonthlyReportDeliveryService;
import com.attendance.report.service.MonthlyReportService.DownloadedMonthlyPdf;
import com.attendance.report.serviceimpl.MonthlyReportServiceImpl;
import com.attendance.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.time.YearMonth;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MonthlyReportServiceTest {

    private UUID orgA;
    private UUID orgB;
    private final List<MonthlyReport> store = new ArrayList<>();
    private MonthlyReportServiceImpl service;

    @BeforeEach
    void setUp() {
        orgA = UUID.randomUUID();
        orgB = UUID.randomUUID();
        store.clear();

        MonthlyReportRepository repo = (MonthlyReportRepository) Proxy.newProxyInstance(
                MonthlyReportRepository.class.getClassLoader(),
                new Class<?>[]{MonthlyReportRepository.class},
                (p, m, args) -> switch (m.getName()) {
                    case "findByOrganizationIdAndDeletedAtIsNullOrderByPeriodMonthDescVersionDesc" -> {
                        UUID orgId = (UUID) args[0];
                        yield store.stream()
                                .filter(r -> orgId.equals(r.getOrganizationId()) && r.getDeletedAt() == null)
                                .sorted(Comparator.comparing(MonthlyReport::getPeriodMonth).reversed()
                                        .thenComparing(Comparator.comparingInt(MonthlyReport::getVersion).reversed()))
                                .toList();
                    }
                    case "findTopByOrganizationIdAndPeriodMonthAndDeletedAtIsNullOrderByVersionDesc" -> {
                        UUID orgId = (UUID) args[0];
                        String pm = (String) args[1];
                        yield store.stream()
                                .filter(r -> orgId.equals(r.getOrganizationId())
                                        && pm.equals(r.getPeriodMonth())
                                        && r.getDeletedAt() == null)
                                .max(Comparator.comparingInt(MonthlyReport::getVersion));
                    }
                    case "findByOrganizationIdAndPeriodMonthAndVersionAndDeletedAtIsNull" -> {
                        UUID orgId = (UUID) args[0];
                        String pm = (String) args[1];
                        int v = (int) args[2];
                        yield store.stream()
                                .filter(r -> orgId.equals(r.getOrganizationId())
                                        && pm.equals(r.getPeriodMonth())
                                        && r.getVersion() == v
                                        && r.getDeletedAt() == null)
                                .findFirst();
                    }
                    default -> List.of();
                }
        );

        MonthlyReportDeliveryService deliveryService = new MonthlyReportDeliveryService() {
            @Override
            public MonthlyReport generateAndDeliver(UUID organizationId, YearMonth periodMonth, int version, boolean includeWageSummary) {
                MonthlyReport r = new MonthlyReport();
                r.setId(UUID.randomUUID());
                r.setOrganizationId(organizationId);
                r.setPeriodMonth(periodMonth.toString());
                r.setVersion(version);
                r.setStatus(MonthlyReportStatus.SENT);
                r.setPdfData(new byte[]{(byte) version});
                r.setChecksum("c".repeat(64));
                r.setGeneratedAt(Instant.now());
                r.setSentAt(Instant.now());
                r.setAttempts(1);
                store.add(r);
                return r;
            }

            @Override
            public List<com.attendance.report.dto.FailedMonthlyReportDto> getFailedReports() {
                return List.of();
            }
        };

        service = new MonthlyReportServiceImpl(repo, deliveryService);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void regenerateIncrementsVersionWhilePreservingPreviousVersionsAndEnforcingTenancy() {
        TenantContext.setTenantId(orgA);
        YearMonth nov = YearMonth.of(2026, 11);

        MonthlyReportSummaryDto v1 = service.regenerateAndSend(nov, false);
        MonthlyReportSummaryDto v2 = service.regenerateAndSend(nov, false);

        assertThat(v1.version()).isEqualTo(1);
        assertThat(v2.version()).isEqualTo(2);

        List<MonthlyReportSummaryDto> list = service.listReports();
        assertThat(list).hasSize(2);
        assertThat(list).extracting(MonthlyReportSummaryDto::version).containsExactly(2, 1);

        DownloadedMonthlyPdf latest = service.downloadPdf(nov, null);
        assertThat(latest.filename()).isEqualTo("attendance-report-2026-11-v2.pdf");
        assertThat(latest.pdfBytes()).containsExactly((byte) 2);

        DownloadedMonthlyPdf oldVersion = service.downloadPdf(nov, 1);
        assertThat(oldVersion.filename()).isEqualTo("attendance-report-2026-11-v1.pdf");
        assertThat(oldVersion.pdfBytes()).containsExactly((byte) 1);

        // Cross-tenant isolation
        TenantContext.setTenantId(orgB);
        assertThat(service.listReports()).isEmpty();
        assertThatThrownBy(() -> service.downloadPdf(nov, null))
                .isInstanceOf(NoSuchElementException.class);
    }
}
