package com.attendance.report.service;

import com.attendance.report.dto.MonthlyReportJobRunResponse;

public interface MonthlyReportSchedulerService {

    /**
     * Evaluates all active organizations in their respective time zones and generates/emails
     * any due month-end report or missed past-month report that does not yet exist.
     *
     * @return summary counts of organizations checked, reports triggered, and failures
     */
    MonthlyReportJobRunResponse runDueAndCatchUpReports();
}
