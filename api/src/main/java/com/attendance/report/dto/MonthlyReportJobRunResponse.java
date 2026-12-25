package com.attendance.report.dto;

public record MonthlyReportJobRunResponse(
        int organizationsChecked,
        int reportsTriggered,
        int reportsFailed
) {
}
