package com.attendance.report.controller;

import com.attendance.report.dto.FailedMonthlyReportDto;
import com.attendance.report.service.MonthlyReportDeliveryService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/reports/monthly")
public class MonthlyReportController {

    private final MonthlyReportDeliveryService deliveryService;

    public MonthlyReportController(MonthlyReportDeliveryService deliveryService) {
        this.deliveryService = deliveryService;
    }

    @GetMapping("/failed")
    public ResponseEntity<List<FailedMonthlyReportDto>> getFailedReports() {
        return ResponseEntity.ok(deliveryService.getFailedReports());
    }
}
