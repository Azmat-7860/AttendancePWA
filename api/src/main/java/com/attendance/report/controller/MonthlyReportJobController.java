package com.attendance.report.controller;

import com.attendance.report.config.ReportProperties;
import com.attendance.report.dto.MonthlyReportJobRunResponse;
import com.attendance.report.service.MonthlyReportSchedulerService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Protected job endpoint allowing an external cron service to wake the API
 * and run due/catch-up monthly report generation and delivery.
 */
@RestController
@RequestMapping("/api/v1/jobs/monthly-reports")
public class MonthlyReportJobController {

    private static final String CRON_SECRET_HEADER = "X-Cron-Secret";

    private final MonthlyReportSchedulerService schedulerService;
    private final ReportProperties reportProperties;

    public MonthlyReportJobController(
            MonthlyReportSchedulerService schedulerService,
            ReportProperties reportProperties
    ) {
        this.schedulerService = schedulerService;
        this.reportProperties = reportProperties;
    }

    @PostMapping("/run")
    public ResponseEntity<MonthlyReportJobRunResponse> runMonthlyReports(
            @RequestHeader(name = CRON_SECRET_HEADER, required = false) String providedSecret
    ) {
        String configuredSecret = reportProperties.getCronSecret();
        if (configuredSecret == null || configuredSecret.isBlank() || providedSecret == null) {
            throw new BadCredentialsException("Invalid cron secret");
        }
        boolean matches = MessageDigest.isEqual(
                configuredSecret.getBytes(StandardCharsets.UTF_8),
                providedSecret.getBytes(StandardCharsets.UTF_8)
        );
        if (!matches) {
            throw new BadCredentialsException("Invalid cron secret");
        }
        MonthlyReportJobRunResponse response = schedulerService.runDueAndCatchUpReports();
        if (response == null) {
            response = new MonthlyReportJobRunResponse(0, 0, 0);
        }
        return ResponseEntity.ok(response);
    }
}
