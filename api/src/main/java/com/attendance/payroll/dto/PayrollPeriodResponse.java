package com.attendance.payroll.dto;

import com.attendance.sync.entity.PayrollPeriod;
import com.attendance.sync.entity.PayrollPeriodStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record PayrollPeriodResponse(
        UUID id,
        LocalDate startDate,
        LocalDate endDate,
        PayrollPeriodStatus status,
        UUID lockedBy,
        Instant createdAt,
        Instant updatedAt
) {
    public static PayrollPeriodResponse fromEntity(PayrollPeriod period) {
        return new PayrollPeriodResponse(
                period.getId(),
                period.getStartDate(),
                period.getEndDate(),
                period.getStatus(),
                period.getLockedBy(),
                period.getCreatedAt(),
                period.getUpdatedAt()
        );
    }
}
