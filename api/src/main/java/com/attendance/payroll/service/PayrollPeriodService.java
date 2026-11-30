package com.attendance.payroll.service;

import com.attendance.payroll.dto.CreatePayrollPeriodRequest;
import com.attendance.payroll.dto.PayrollPeriodResponse;

import java.util.List;
import java.util.UUID;

public interface PayrollPeriodService {

    List<PayrollPeriodResponse> listPeriods();

    PayrollPeriodResponse createPeriod(CreatePayrollPeriodRequest request);

    PayrollPeriodResponse lockPeriod(UUID id);

    PayrollPeriodResponse unlockPeriod(UUID id);
}
