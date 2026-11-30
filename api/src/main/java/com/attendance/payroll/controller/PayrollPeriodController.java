package com.attendance.payroll.controller;

import com.attendance.payroll.dto.CreatePayrollPeriodRequest;
import com.attendance.payroll.dto.PayrollPeriodResponse;
import com.attendance.payroll.service.PayrollPeriodService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payroll/periods")
public class PayrollPeriodController {

    private final PayrollPeriodService payrollPeriodService;

    public PayrollPeriodController(PayrollPeriodService payrollPeriodService) {
        this.payrollPeriodService = payrollPeriodService;
    }

    @GetMapping
    public ResponseEntity<List<PayrollPeriodResponse>> listPeriods() {
        return ResponseEntity.ok(payrollPeriodService.listPeriods());
    }

    @PostMapping
    public ResponseEntity<PayrollPeriodResponse> createPeriod(
            @Valid @RequestBody CreatePayrollPeriodRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(payrollPeriodService.createPeriod(request));
    }

    @PostMapping("/{id}/lock")
    public ResponseEntity<PayrollPeriodResponse> lockPeriod(@PathVariable UUID id) {
        return ResponseEntity.ok(payrollPeriodService.lockPeriod(id));
    }

    @PostMapping("/{id}/unlock")
    public ResponseEntity<PayrollPeriodResponse> unlockPeriod(@PathVariable UUID id) {
        return ResponseEntity.ok(payrollPeriodService.unlockPeriod(id));
    }
}
