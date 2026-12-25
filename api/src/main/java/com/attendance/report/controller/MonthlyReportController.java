package com.attendance.report.controller;

import com.attendance.report.dto.FailedMonthlyReportDto;
import com.attendance.report.dto.MonthlyReportSummaryDto;
import com.attendance.report.service.MonthlyReportDeliveryService;
import com.attendance.report.service.MonthlyReportService;
import com.attendance.report.service.MonthlyReportService.DownloadedMonthlyPdf;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;

@RestController
@RequestMapping("/api/v1/reports/monthly")
public class MonthlyReportController {

    private final MonthlyReportDeliveryService deliveryService;
    private final MonthlyReportService monthlyReportService;

    public MonthlyReportController(
            MonthlyReportDeliveryService deliveryService,
            MonthlyReportService monthlyReportService
    ) {
        this.deliveryService = deliveryService;
        this.monthlyReportService = monthlyReportService;
    }

    @GetMapping
    public ResponseEntity<List<MonthlyReportSummaryDto>> listReports() {
        return ResponseEntity.ok(monthlyReportService.listReports());
    }

    @GetMapping("/{periodMonth}/pdf")
    public ResponseEntity<byte[]> downloadPdf(
            @PathVariable("periodMonth") String periodMonth,
            @RequestParam(name = "version", required = false) Integer version
    ) {
        YearMonth ym = parsePeriodMonth(periodMonth);
        DownloadedMonthlyPdf pdf = monthlyReportService.downloadPdf(ym, version);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDisposition(ContentDisposition.attachment().filename(pdf.filename()).build());
        return ResponseEntity.ok().headers(headers).body(pdf.pdfBytes());
    }

    @PostMapping("/{periodMonth}/send")
    public ResponseEntity<MonthlyReportSummaryDto> regenerateAndSend(
            @PathVariable("periodMonth") String periodMonth,
            @RequestParam(name = "includeWageSummary", defaultValue = "false") boolean includeWageSummary
    ) {
        YearMonth ym = parsePeriodMonth(periodMonth);
        return ResponseEntity.ok(monthlyReportService.regenerateAndSend(ym, includeWageSummary));
    }

    @GetMapping("/failed")
    public ResponseEntity<List<FailedMonthlyReportDto>> getFailedReports() {
        return ResponseEntity.ok(deliveryService.getFailedReports());
    }

    private YearMonth parsePeriodMonth(String raw) {
        try {
            return YearMonth.parse(raw);
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException("periodMonth must be in yyyy-MM format");
        }
    }
}
