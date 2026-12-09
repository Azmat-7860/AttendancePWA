package com.attendance.report.controller;

import com.attendance.report.dto.PayrollReportResponse;
import com.attendance.report.service.PayrollReportService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/reports")
public class PayrollReportController {

    private final PayrollReportService payrollReportService;

    public PayrollReportController(PayrollReportService payrollReportService) {
        this.payrollReportService = payrollReportService;
    }

    @GetMapping("/payroll")
    public ResponseEntity<PayrollReportResponse> getPayrollReport(
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(name = "siteId", required = false) UUID siteId
    ) {
        return ResponseEntity.ok(payrollReportService.getPayrollReport(from, to, siteId));
    }
}
