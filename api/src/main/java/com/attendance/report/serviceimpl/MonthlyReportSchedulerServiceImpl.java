package com.attendance.report.serviceimpl;

import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.org.OrganizationSettings;
import com.attendance.org.OrganizationSettingsRepository;
import com.attendance.report.dto.MonthlyReportJobRunResponse;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.service.MonthlyReportDeliveryService;
import com.attendance.report.service.MonthlyReportSchedulerService;
import com.attendance.tenant.TenantContext;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.UUID;

@Service
public class MonthlyReportSchedulerServiceImpl implements MonthlyReportSchedulerService {

    private static final Logger log = LoggerFactory.getLogger(MonthlyReportSchedulerServiceImpl.class);
    private static final ZoneId DEFAULT_ZONE = ZoneId.of("Asia/Kolkata");
    private static final LocalTime DEFAULT_REPORT_RUN_TIME = LocalTime.of(6, 0);
    private static final int MAX_CATCH_UP_MONTHS = 12;

    private final OrganizationRepository organizationRepository;
    private final OrganizationSettingsRepository organizationSettingsRepository;
    private final MonthlyReportRepository monthlyReportRepository;
    private final MonthlyReportDeliveryService deliveryService;
    private final Clock clock;

    public MonthlyReportSchedulerServiceImpl(
            OrganizationRepository organizationRepository,
            OrganizationSettingsRepository organizationSettingsRepository,
            MonthlyReportRepository monthlyReportRepository,
            MonthlyReportDeliveryService deliveryService,
            Clock clock
    ) {
        this.organizationRepository = organizationRepository;
        this.organizationSettingsRepository = organizationSettingsRepository;
        this.monthlyReportRepository = monthlyReportRepository;
        this.deliveryService = deliveryService;
        this.clock = clock;
    }

    @Override
    @SchedulerLock(name = "monthlyReportScheduler", lockAtMostFor = "PT10M", lockAtLeastFor = "PT5S")
    public MonthlyReportJobRunResponse runDueAndCatchUpReports() {
        List<Organization> organizations = organizationRepository.findByDeletedAtIsNull();
        int triggered = 0;
        int failed = 0;

        for (Organization org : organizations) {
            UUID orgId = org.getId();
            if (orgId == null) {
                continue;
            }

            ZoneId zone = resolveZone(org);
            LocalTime reportRunTime = resolveReportRunTime(orgId);
            ZonedDateTime nowInZone = ZonedDateTime.ofInstant(clock.instant(), zone);
            LocalDate today = nowInZone.toLocalDate();
            LocalTime nowTime = nowInZone.toLocalTime();

            YearMonth currentMonth = YearMonth.from(today);
            YearMonth previousMonth = currentMonth.minusMonths(1);
            boolean previousMonthDue = today.getDayOfMonth() > 1 || !nowTime.isBefore(reportRunTime);
            YearMonth latestEligible = previousMonthDue ? previousMonth : currentMonth.minusMonths(2);

            Instant orgCreatedAt = org.getCreatedAt() != null ? org.getCreatedAt() : clock.instant();
            YearMonth orgStartMonth = YearMonth.from(orgCreatedAt.atZone(zone));
            YearMonth earliestLookback = currentMonth.minusMonths(MAX_CATCH_UP_MONTHS);
            YearMonth firstCandidate = orgStartMonth.isAfter(earliestLookback) ? orgStartMonth : earliestLookback;

            for (YearMonth month = firstCandidate; !month.isAfter(latestEligible); month = month.plusMonths(1)) {
                String periodStr = month.toString();
                if (monthlyReportRepository.existsByOrganizationIdAndPeriodMonthAndDeletedAtIsNull(orgId, periodStr)) {
                    continue;
                }

                triggered++;
                TenantContext.setTenantId(orgId);
                try {
                    MonthlyReport report = deliveryService.generateAndDeliver(orgId, month, 1, false);
                    if (report.getStatus() == MonthlyReportStatus.FAILED) {
                        failed++;
                    }
                } catch (DataIntegrityViolationException ex) {
                    log.warn("Monthly report v1 already created concurrently orgId={} period={}", orgId, periodStr);
                    triggered--;
                } catch (Exception ex) {
                    failed++;
                    log.error("Monthly report scheduler failed orgId={} period={}", orgId, periodStr, ex);
                } finally {
                    TenantContext.clear();
                }
            }
        }

        log.info("Monthly report scheduler finished orgs={} triggered={} failed={}",
                organizations.size(), triggered, failed);
        return new MonthlyReportJobRunResponse(organizations.size(), triggered, failed);
    }

    private ZoneId resolveZone(Organization org) {
        String rawZone = org.getTimezone();
        if (rawZone == null || rawZone.isBlank()) {
            return DEFAULT_ZONE;
        }
        try {
            return ZoneId.of(rawZone);
        } catch (Exception ex) {
            log.warn("Invalid organization timezone orgId={}, falling back to default", org.getId());
            return DEFAULT_ZONE;
        }
    }

    private LocalTime resolveReportRunTime(UUID orgId) {
        return organizationSettingsRepository.findByOrganizationIdAndDeletedAtIsNull(orgId)
                .map(OrganizationSettings::getReportRunTime)
                .orElse(DEFAULT_REPORT_RUN_TIME);
    }
}
