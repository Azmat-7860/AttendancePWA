package com.attendance.report.serviceimpl;

import com.attendance.report.service.MonthlyReportSchedulerService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Triggers the month-end report and catch-up job on startup and every hour.
 * Invokes {@link MonthlyReportSchedulerService} through its Spring proxy so ShedLock applies.
 */
@Component
@ConditionalOnProperty(name = "app.report.scheduler-enabled", havingValue = "true", matchIfMissing = true)
public class MonthlyReportSchedulerTrigger {

    private static final Logger log = LoggerFactory.getLogger(MonthlyReportSchedulerTrigger.class);

    private final MonthlyReportSchedulerService schedulerService;

    public MonthlyReportSchedulerTrigger(MonthlyReportSchedulerService schedulerService) {
        this.schedulerService = schedulerService;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        log.debug("Running startup monthly report catch-up check");
        schedulerService.runDueAndCatchUpReports();
    }

    @Scheduled(cron = "0 0 * * * *")
    public void onHourlyTick() {
        log.debug("Running hourly monthly report check");
        schedulerService.runDueAndCatchUpReports();
    }
}
