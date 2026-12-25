package com.attendance.report;

import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.org.OrganizationSettings;
import com.attendance.org.OrganizationSettingsRepository;
import com.attendance.report.config.ReportProperties;
import com.attendance.report.controller.MonthlyReportJobController;
import com.attendance.report.dto.MonthlyReportJobRunResponse;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.service.MonthlyReportDeliveryService;
import com.attendance.report.serviceimpl.MonthlyReportSchedulerServiceImpl;
import com.attendance.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;

import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MonthlyReportSchedulerServiceTest {

    private final List<Organization> orgStore = new ArrayList<>();
    private final List<OrganizationSettings> settingsStore = new ArrayList<>();
    private final List<MonthlyReport> reportStore = new ArrayList<>();
    private final List<String> deliveredCalls = new ArrayList<>();
    private final AtomicReference<Instant> currentInstant = new AtomicReference<>(Instant.parse("2026-12-01T00:30:00Z"));

    private MonthlyReportSchedulerServiceImpl schedulerService;

    @BeforeEach
    void setUp() {
        orgStore.clear();
        settingsStore.clear();
        reportStore.clear();
        deliveredCalls.clear();

        OrganizationRepository orgRepo = proxy(OrganizationRepository.class, (p, m, args) -> {
            if ("findByDeletedAtIsNull".equals(m.getName())) {
                return orgStore.stream().filter(o -> o.getDeletedAt() == null).toList();
            }
            return List.of();
        });

        OrganizationSettingsRepository settingsRepo = proxy(OrganizationSettingsRepository.class, (p, m, args) -> {
            if ("findByOrganizationIdAndDeletedAtIsNull".equals(m.getName())) {
                UUID orgId = (UUID) args[0];
                return settingsStore.stream()
                        .filter(s -> orgId.equals(s.getOrganizationId()) && s.getDeletedAt() == null)
                        .findFirst();
            }
            return Optional.empty();
        });

        MonthlyReportRepository reportRepo = proxy(MonthlyReportRepository.class, (p, m, args) -> {
            if ("existsByOrganizationIdAndPeriodMonthAndDeletedAtIsNull".equals(m.getName())) {
                UUID orgId = (UUID) args[0];
                String periodMonth = (String) args[1];
                return reportStore.stream().anyMatch(r ->
                        orgId.equals(r.getOrganizationId())
                                && periodMonth.equals(r.getPeriodMonth())
                                && r.getDeletedAt() == null);
            }
            return false;
        });

        MonthlyReportDeliveryService deliveryService = new MonthlyReportDeliveryService() {
            @Override
            public MonthlyReport generateAndDeliver(UUID organizationId, YearMonth periodMonth, int version, boolean includeWageSummary) {
                assertThat(TenantContext.getTenantId()).isEqualTo(organizationId);
                deliveredCalls.add(organizationId + ":" + periodMonth + ":v" + version);

                MonthlyReport report = new MonthlyReport();
                report.setId(UUID.randomUUID());
                report.setOrganizationId(organizationId);
                report.setPeriodMonth(periodMonth.toString());
                report.setVersion(version);
                report.setStatus(MonthlyReportStatus.SENT);
                reportStore.add(report);
                return report;
            }

            @Override
            public List<com.attendance.report.dto.FailedMonthlyReportDto> getFailedReports() {
                return List.of();
            }
        };

        Clock mutableClock = new Clock() {
            @Override
            public ZoneId getZone() {
                return ZoneId.of("UTC");
            }

            @Override
            public Clock withZone(ZoneId zone) {
                return this;
            }

            @Override
            public Instant instant() {
                return currentInstant.get();
            }
        };

        schedulerService = new MonthlyReportSchedulerServiceImpl(
                orgRepo, settingsRepo, reportRepo, deliveryService, mutableClock
        );
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void runsOnFirstDayAtConfiguredOrgTimeAndIsIdempotentAcrossRepeats() {
        UUID orgId = UUID.randomUUID();
        Organization org = new Organization();
        org.setId(orgId);
        org.setOrganizationId(orgId);
        org.setName("Apex Builders");
        org.setTimezone("Asia/Kolkata");
        org.setCreatedAt(Instant.parse("2026-11-05T10:00:00Z"));
        orgStore.add(org);

        OrganizationSettings settings = new OrganizationSettings();
        settings.setOrganizationId(orgId);
        settings.setReportRunTime(LocalTime.of(6, 0));
        settingsStore.add(settings);

        // 2026-12-01 05:59 IST = 2026-12-01 00:29 UTC -> not due yet
        currentInstant.set(ZonedDateTime.of(2026, 12, 1, 5, 59, 0, 0, ZoneId.of("Asia/Kolkata")).toInstant());
        MonthlyReportJobRunResponse beforeSix = schedulerService.runDueAndCatchUpReports();
        assertThat(beforeSix.reportsTriggered()).isZero();
        assertThat(deliveredCalls).isEmpty();

        // 2026-12-01 06:00 IST -> due for 2026-11
        currentInstant.set(ZonedDateTime.of(2026, 12, 1, 6, 0, 0, 0, ZoneId.of("Asia/Kolkata")).toInstant());
        MonthlyReportJobRunResponse atSix = schedulerService.runDueAndCatchUpReports();
        assertThat(atSix.organizationsChecked()).isEqualTo(1);
        assertThat(atSix.reportsTriggered()).isEqualTo(1);
        assertThat(atSix.reportsFailed()).isZero();
        assertThat(deliveredCalls).containsExactly(orgId + ":2026-11:v1");

        // Second run on the same month sends nothing
        MonthlyReportJobRunResponse secondRun = schedulerService.runDueAndCatchUpReports();
        assertThat(secondRun.reportsTriggered()).isZero();
        assertThat(deliveredCalls).hasSize(1);
        assertThat(TenantContext.getTenantId()).isNull();
    }

    @Test
    void catchesUpMissedPastMonthsWithoutDuplicatingSentOrFailedReports() {
        UUID orgId = UUID.randomUUID();
        Organization org = new Organization();
        org.setId(orgId);
        org.setOrganizationId(orgId);
        org.setName("Sunrise Infra");
        org.setTimezone("Asia/Kolkata");
        org.setCreatedAt(Instant.parse("2026-08-10T04:00:00Z"));
        orgStore.add(org);

        MonthlyReport augustSent = new MonthlyReport();
        augustSent.setId(UUID.randomUUID());
        augustSent.setOrganizationId(orgId);
        augustSent.setPeriodMonth("2026-08");
        augustSent.setVersion(1);
        augustSent.setStatus(MonthlyReportStatus.SENT);
        reportStore.add(augustSent);

        MonthlyReport octoberFailed = new MonthlyReport();
        octoberFailed.setId(UUID.randomUUID());
        octoberFailed.setOrganizationId(orgId);
        octoberFailed.setPeriodMonth("2026-10");
        octoberFailed.setVersion(1);
        octoberFailed.setStatus(MonthlyReportStatus.FAILED);
        reportStore.add(octoberFailed);

        // Current date: 2026-12-10 -> 2026-09 and 2026-11 are missing
        currentInstant.set(Instant.parse("2026-12-10T09:00:00Z"));
        MonthlyReportJobRunResponse res = schedulerService.runDueAndCatchUpReports();

        assertThat(res.reportsTriggered()).isEqualTo(2);
        assertThat(deliveredCalls).containsExactly(
                orgId + ":2026-09:v1",
                orgId + ":2026-11:v1"
        );
    }

    @Test
    void jobControllerValidatesCronSecret() {
        ReportProperties props = new ReportProperties();
        props.setCronSecret("super-secret-cron-token");
        MonthlyReportJobController controller = new MonthlyReportJobController(schedulerService, props);

        assertThatThrownBy(() -> controller.runMonthlyReports(null))
                .isInstanceOf(BadCredentialsException.class);
        assertThatThrownBy(() -> controller.runMonthlyReports("wrong-secret"))
                .isInstanceOf(BadCredentialsException.class);

        var okResponse = controller.runMonthlyReports("super-secret-cron-token");
        assertThat(okResponse.getStatusCode().value()).isEqualTo(200);
        assertThat(okResponse.getBody()).isNotNull();
        assertThat(okResponse.getBody().organizationsChecked()).isZero();

        props.setCronSecret("");
        assertThatThrownBy(() -> controller.runMonthlyReports(""))
                .isInstanceOf(BadCredentialsException.class);
    }

    @SuppressWarnings("unchecked")
    private static <T> T proxy(Class<T> iface, java.lang.reflect.InvocationHandler handler) {
        return (T) Proxy.newProxyInstance(iface.getClassLoader(), new Class<?>[]{iface}, handler);
    }
}
