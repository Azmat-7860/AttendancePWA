package com.attendance.report.service;

import com.attendance.report.dto.PayrollReportResponse;
import java.time.LocalDate;
import java.util.UUID;

public interface PayrollReportService {

    PayrollReportResponse getPayrollReport(LocalDate from, LocalDate to, UUID siteId);
}
