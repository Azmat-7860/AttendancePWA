package com.attendance.report.dto;

import com.attendance.worker.entity.PayType;
import java.math.BigDecimal;
import java.util.UUID;

public record WorkerPayrollLineDto(
        UUID workerId,
        String workerName,
        String skill,
        PayType payType,
        BigDecimal rate,
        int presentDays,
        int halfDays,
        int absentDays,
        int leaveDays,
        BigDecimal otHours,
        BigDecimal gross,
        BigDecimal advancesRecovered,
        BigDecimal net,
        BigDecimal outstandingAdvance
) {
}
