package com.attendance.sync.service;

import com.attendance.advance.entity.Advance;
import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.sync.dto.SyncPullResponse;
import com.attendance.sync.dto.SyncRecordDto;
import com.attendance.worker.entity.PayType;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

public interface SyncStore {

    Optional<SyncRecordDto> findRecord(UUID organizationId, String entity, UUID entityId);

    boolean existsInTenant(UUID organizationId, String entity, UUID entityId);

    Optional<SyncRecordDto> findAttendanceByNaturalKey(
            UUID organizationId,
            UUID workerId,
            UUID siteId,
            LocalDate workDate
    );

    SyncRecordDto insertAttendance(
            UUID organizationId,
            UUID id,
            UUID workerId,
            UUID siteId,
            LocalDate workDate,
            AttendanceStatus status,
            Instant inTime,
            Instant outTime,
            int otMinutes,
            String note,
            UUID markedBy,
            Instant updatedAt
    );

    SyncRecordDto updateAttendance(
            UUID organizationId,
            UUID id,
            AttendanceStatus status,
            Instant inTime,
            Instant outTime,
            int otMinutes,
            String note,
            UUID markedBy,
            Instant updatedAt
    );

    SyncRecordDto insertSite(
            UUID organizationId,
            UUID id,
            String name,
            String address,
            boolean active,
            Instant updatedAt
    );

    SyncRecordDto updateSite(
            UUID organizationId,
            UUID id,
            String name,
            String address,
            boolean active,
            Instant updatedAt
    );

    SyncRecordDto insertWorker(
            UUID organizationId,
            UUID id,
            String name,
            String phone,
            String photoKey,
            String skill,
            PayType payType,
            BigDecimal rate,
            boolean active,
            Instant updatedAt
    );

    SyncRecordDto updateWorker(
            UUID organizationId,
            UUID id,
            String name,
            String phone,
            String photoKey,
            String skill,
            PayType payType,
            BigDecimal rate,
            boolean active,
            Instant updatedAt
    );

    SyncRecordDto insertWorkerSite(
            UUID organizationId,
            UUID id,
            UUID workerId,
            UUID siteId,
            LocalDate fromDate,
            LocalDate toDate,
            Instant updatedAt
    );

    SyncRecordDto updateWorkerSite(
            UUID organizationId,
            UUID id,
            LocalDate fromDate,
            LocalDate toDate,
            Instant updatedAt
    );

    SyncRecordDto insertAdvance(
            UUID organizationId,
            UUID id,
            UUID workerId,
            BigDecimal amount,
            LocalDate advanceDate,
            String note,
            BigDecimal recoveredAmount,
            UUID reversesId,
            Instant updatedAt
    );

    boolean existsAdvanceReversal(UUID organizationId, UUID reversesId);

    SyncRecordDto insertPayment(
            UUID organizationId,
            UUID id,
            UUID workerId,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal gross,
            BigDecimal deductions,
            BigDecimal net,
            BigDecimal paidAmount,
            Instant paidOn,
            String mode,
            Instant updatedAt
    );

    Optional<SyncRecordDto> softDelete(UUID organizationId, String entity, UUID id, Instant deletedAt);

    SyncPullResponse pullChanges(UUID organizationId, long cursor, int limit);
}
