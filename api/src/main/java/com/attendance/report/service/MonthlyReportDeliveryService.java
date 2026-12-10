package com.attendance.report.service;

import com.attendance.report.dto.FailedMonthlyReportDto;
import com.attendance.report.entity.MonthlyReport;

import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

public interface MonthlyReportDeliveryService {

    MonthlyReport generateAndDeliver(UUID organizationId, YearMonth periodMonth, int version, boolean includeWageSummary);

    List<FailedMonthlyReportDto> getFailedReports();
}
