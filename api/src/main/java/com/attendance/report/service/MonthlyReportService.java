package com.attendance.report.service;

import com.attendance.report.dto.MonthlyReportSummaryDto;

import java.time.YearMonth;
import java.util.List;

public interface MonthlyReportService {

    List<MonthlyReportSummaryDto> listReports();

    DownloadedMonthlyPdf downloadPdf(YearMonth periodMonth, Integer version);

    MonthlyReportSummaryDto regenerateAndSend(YearMonth periodMonth, boolean includeWageSummary);

    record DownloadedMonthlyPdf(String filename, byte[] pdfBytes) {
    }
}
