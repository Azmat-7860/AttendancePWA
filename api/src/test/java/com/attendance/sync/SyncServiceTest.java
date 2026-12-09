package com.attendance.sync;

import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.audit.service.AuditService;
import com.attendance.auth.security.UserPrincipal;
import com.attendance.sync.dto.*;
import com.attendance.sync.entity.PayrollPeriodStatus;
import com.attendance.sync.entity.ProcessedMutation;
import com.attendance.sync.repository.PayrollPeriodRepository;
import com.attendance.sync.repository.ProcessedMutationRepository;
import com.attendance.sync.service.SyncStore;
import com.attendance.sync.serviceimpl.SyncServiceImpl;
import com.attendance.tenant.TenantContext;
import com.attendance.worker.entity.PayType;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SyncServiceTest {

    @Mock
    private ProcessedMutationRepository processedMutationRepository;

    @Mock
    private PayrollPeriodRepository payrollPeriodRepository;

    @Mock
    private SyncStore syncStore;

    @Mock
    private AuditService auditService;

    @Mock
    private PlatformTransactionManager transactionManager;

    private SyncServiceImpl syncService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    private final UUID orgId = UUID.randomUUID();
    private final UUID ownerId = UUID.randomUUID();
    private final UUID supervisorId = UUID.randomUUID();
    private UserPrincipal ownerPrincipal;
    private UserPrincipal supervisorPrincipal;

    @BeforeEach
    void setUp() {
        lenient().when(transactionManager.getTransaction(any(TransactionDefinition.class)))
                .thenReturn(new SimpleTransactionStatus());
        syncService = new SyncServiceImpl(
                processedMutationRepository,
                payrollPeriodRepository,
                syncStore,
                auditService,
                transactionManager
        );
        TenantContext.setTenantId(orgId);
        ownerPrincipal = new UserPrincipal(ownerId, orgId, "owner@acme.test", "OWNER");
        supervisorPrincipal = new UserPrincipal(supervisorId, orgId, "sup@acme.test", "SUPERVISOR");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    @DisplayName("Duplicate mutationId is idempotent and returns stored result without re-applying")
    void duplicateMutationIsIdempotent() {
        UUID mutationId = UUID.randomUUID();
        UUID attendanceId = UUID.randomUUID();
        ProcessedMutation pm = new ProcessedMutation(mutationId, "applied");
        pm.setOrganizationId(orgId);

        SyncRecordDto existing = new SyncRecordDto(
                "attendance", attendanceId, orgId, 10L,
                Instant.now(), Instant.now(), null, Map.of("status", "PRESENT")
        );

        when(processedMutationRepository.findByOrganizationIdAndMutationId(orgId, mutationId))
                .thenReturn(Optional.of(pm));
        when(syncStore.findRecord(orgId, "attendance", attendanceId))
                .thenReturn(Optional.of(existing));

        ObjectNode payload = objectMapper.createObjectNode()
                .put("workerId", UUID.randomUUID().toString())
                .put("siteId", UUID.randomUUID().toString())
                .put("workDate", "2026-11-18")
                .put("status", "ABSENT");

        SyncPushRequest request = new SyncPushRequest(List.of(
                new SyncMutationRequest(mutationId, "attendance", attendanceId, "upsert", null, payload, Instant.now())
        ));

        SyncPushResponse response = syncService.push(request, supervisorPrincipal);

        assertThat(response.results()).hasSize(1);
        SyncMutationResult result = response.results().get(0);
        assertThat(result.status()).isEqualTo(SyncMutationStatus.APPLIED);
        assertThat(result.serverRecord()).isEqualTo(existing);
        verify(syncStore, never()).insertAttendance(any(), any(), any(), any(), any(), any(), any(), any(), anyInt(), any(), any(), any());
        verify(syncStore, never()).updateAttendance(any(), any(), any(), any(), any(), anyInt(), any(), any(), any());
        verify(processedMutationRepository, never()).save(any());
    }

    @Test
    @DisplayName("Stale baseVersion on attendance returns conflict with current server record")
    void staleBaseVersionReturnsConflict() {
        UUID mutationId = UUID.randomUUID();
        UUID attendanceId = UUID.randomUUID();
        UUID workerId = UUID.randomUUID();
        UUID siteId = UUID.randomUUID();

        SyncRecordDto currentServer = new SyncRecordDto(
                "attendance", attendanceId, orgId, 42L,
                Instant.now(), Instant.now(), null,
                Map.of("workerId", workerId, "siteId", siteId, "workDate", "2026-11-18", "status", "PRESENT")
        );

        when(processedMutationRepository.findByOrganizationIdAndMutationId(orgId, mutationId))
                .thenReturn(Optional.empty());
        when(syncStore.findRecord(orgId, "attendance", attendanceId))
                .thenReturn(Optional.of(currentServer));
        when(payrollPeriodRepository.existsLockedPeriodCoveringDate(orgId, PayrollPeriodStatus.LOCKED, LocalDate.of(2026, 11, 18)))
                .thenReturn(false);

        ObjectNode payload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("siteId", siteId.toString())
                .put("workDate", "2026-11-18")
                .put("status", "ABSENT");

        SyncPushRequest request = new SyncPushRequest(List.of(
                new SyncMutationRequest(mutationId, "attendance", attendanceId, "upsert", 41L, payload, Instant.now())
        ));

        SyncPushResponse response = syncService.push(request, supervisorPrincipal);

        assertThat(response.results()).hasSize(1);
        SyncMutationResult result = response.results().get(0);
        assertThat(result.status()).isEqualTo(SyncMutationStatus.CONFLICT);
        assertThat(result.reason()).isEqualTo("STALE_VERSION");
        assertThat(result.serverRecord()).isEqualTo(currentServer);
        verify(syncStore, never()).updateAttendance(any(), any(), any(), any(), any(), anyInt(), any(), any(), any());
        verify(processedMutationRepository).save(any(ProcessedMutation.class));
    }

    @Test
    @DisplayName("Locked payroll period rejects supervisor attendance mutation with PERIOD_LOCKED, allows owner")
    void lockedPeriodRejectsSupervisorAllowsOwner() {
        UUID supMutationId = UUID.randomUUID();
        UUID ownerMutationId = UUID.randomUUID();
        UUID attendanceId = UUID.randomUUID();
        UUID workerId = UUID.randomUUID();
        UUID siteId = UUID.randomUUID();
        LocalDate workDate = LocalDate.of(2026, 10, 15);

        when(processedMutationRepository.findByOrganizationIdAndMutationId(eq(orgId), any()))
                .thenReturn(Optional.empty());
        when(payrollPeriodRepository.existsLockedPeriodCoveringDate(orgId, PayrollPeriodStatus.LOCKED, workDate))
                .thenReturn(true);

        ObjectNode payload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("siteId", siteId.toString())
                .put("workDate", workDate.toString())
                .put("status", "PRESENT");

        // Supervisor rejected
        SyncPushResponse supResponse = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(supMutationId, "attendance", attendanceId, "upsert", null, payload, Instant.now())
                )),
                supervisorPrincipal
        );
        assertThat(supResponse.results().get(0).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(supResponse.results().get(0).reason()).isEqualTo("PERIOD_LOCKED");

        // Owner allowed
        when(syncStore.findRecord(orgId, "attendance", attendanceId)).thenReturn(Optional.empty());
        when(syncStore.findAttendanceByNaturalKey(orgId, workerId, siteId, workDate)).thenReturn(Optional.empty());
        when(syncStore.existsInTenant(orgId, "worker", workerId)).thenReturn(true);
        when(syncStore.existsInTenant(orgId, "site", siteId)).thenReturn(true);
        SyncRecordDto created = new SyncRecordDto(
                "attendance", attendanceId, orgId, 50L, Instant.now(), Instant.now(), null, Map.of("status", "PRESENT")
        );
        when(syncStore.insertAttendance(eq(orgId), eq(attendanceId), eq(workerId), eq(siteId), eq(workDate),
                eq(AttendanceStatus.PRESENT), isNull(), isNull(), eq(0), isNull(), eq(ownerId), any()))
                .thenReturn(created);

        SyncPushResponse ownerResponse = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(ownerMutationId, "attendance", attendanceId, "upsert", null, payload, Instant.now())
                )),
                ownerPrincipal
        );
        assertThat(ownerResponse.results().get(0).status()).isEqualTo(SyncMutationStatus.APPLIED);
        assertThat(ownerResponse.results().get(0).serverRecord()).isEqualTo(created);
    }

    @Test
    @DisplayName("Out-of-order worker LWW keeps newer server record when clientTime is older")
    void outOfOrderWorkerLwwKeepsNewerRecord() {
        UUID mutationId = UUID.randomUUID();
        UUID workerId = UUID.randomUUID();
        Instant serverUpdatedAt = Instant.parse("2026-11-18T12:00:00Z");
        Instant olderClientTime = Instant.parse("2026-11-18T11:00:00Z");

        SyncRecordDto newerServer = new SyncRecordDto(
                "worker", workerId, orgId, 15L,
                Instant.parse("2026-11-18T10:00:00Z"), serverUpdatedAt, null,
                Map.of("name", "Ramesh Kumar", "payType", "DAILY", "rate", new BigDecimal("600.00"), "active", true)
        );

        when(processedMutationRepository.findByOrganizationIdAndMutationId(orgId, mutationId))
                .thenReturn(Optional.empty());
        when(syncStore.findRecord(orgId, "worker", workerId))
                .thenReturn(Optional.of(newerServer));

        ObjectNode stalePayload = objectMapper.createObjectNode()
                .put("name", "Old Name");

        SyncPushResponse response = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mutationId, "worker", workerId, "upsert", null, stalePayload, olderClientTime)
                )),
                ownerPrincipal
        );

        assertThat(response.results().get(0).status()).isEqualTo(SyncMutationStatus.APPLIED);
        assertThat(response.results().get(0).serverRecord()).isEqualTo(newerServer);
        verify(syncStore, never()).updateWorker(any(), any(), any(), any(), any(), any(), any(), any(), anyBoolean(), any());
    }

    @Test
    @DisplayName("Advances are append-only: updates and deletes are rejected with APPEND_ONLY_IMMUTABLE")
    void advancesAreAppendOnly() {
        UUID updateMutationId = UUID.randomUUID();
        UUID deleteMutationId = UUID.randomUUID();
        UUID advanceId = UUID.randomUUID();

        SyncRecordDto existing = new SyncRecordDto(
                "advance", advanceId, orgId, 20L, Instant.now(), Instant.now(), null,
                Map.of("amount", new BigDecimal("500.00"))
        );

        when(processedMutationRepository.findByOrganizationIdAndMutationId(eq(orgId), any()))
                .thenReturn(Optional.empty());
        when(syncStore.findRecord(orgId, "advance", advanceId))
                .thenReturn(Optional.of(existing));

        ObjectNode payload = objectMapper.createObjectNode()
                .put("workerId", UUID.randomUUID().toString())
                .put("amount", 1000.00)
                .put("advanceDate", "2026-11-18");

        SyncPushResponse response = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(updateMutationId, "advance", advanceId, "upsert", null, payload, Instant.now()),
                        new SyncMutationRequest(deleteMutationId, "advance", advanceId, "delete", null, null, Instant.now())
                )),
                ownerPrincipal
        );

        assertThat(response.results()).hasSize(2);
        assertThat(response.results().get(0).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(response.results().get(0).reason()).isEqualTo("APPEND_ONLY_IMMUTABLE");
        assertThat(response.results().get(1).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(response.results().get(1).reason()).isEqualTo("APPEND_ONLY_IMMUTABLE");
    }

    @Test
    @DisplayName("Owner can push advance, recovery (amount=0, recoveredAmount>0), and reversal; supervisor is forbidden")
    void advanceCreationRecoveryReversalAndRoleCheck() {
        UUID workerId = UUID.randomUUID();
        UUID advId = UUID.randomUUID();
        UUID recId = UUID.randomUUID();
        UUID revId = UUID.randomUUID();
        UUID supAdvId = UUID.randomUUID();

        UUID mAdv = UUID.randomUUID();
        UUID mRec = UUID.randomUUID();
        UUID mRev = UUID.randomUUID();
        UUID mSup = UUID.randomUUID();

        when(processedMutationRepository.findByOrganizationIdAndMutationId(eq(orgId), any()))
                .thenReturn(Optional.empty());
        when(syncStore.findRecord(eq(orgId), eq("advance"), any())).thenReturn(Optional.empty());
        when(syncStore.existsInTenant(orgId, "worker", workerId)).thenReturn(true);

        SyncRecordDto originalAdvance = new SyncRecordDto(
                "advance", advId, orgId, 31L, Instant.now(), Instant.now(), null,
                Map.of(
                        "workerId", workerId.toString(),
                        "amount", new BigDecimal("1000.00"),
                        "advanceDate", "2026-11-18",
                        "recoveredAmount", BigDecimal.ZERO
                )
        );
        when(syncStore.findRecord(orgId, "advance", advId))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(originalAdvance));
        when(syncStore.existsAdvanceReversal(orgId, advId)).thenReturn(false);

        when(syncStore.insertAdvance(
                eq(orgId), any(), eq(workerId), any(), eq(LocalDate.of(2026, 11, 18)),
                any(), any(), any(), any()
        )).thenAnswer(inv -> new SyncRecordDto(
                "advance", inv.getArgument(1), orgId, 32L, Instant.now(), Instant.now(), null,
                Map.of("amount", inv.getArgument(3))
        ));

        ObjectNode advPayload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("amount", 1000.00)
                .put("advanceDate", "2026-11-18")
                .put("note", "Travel");

        ObjectNode recPayload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("amount", 0.00)
                .put("recoveredAmount", 400.00)
                .put("advanceDate", "2026-11-18")
                .put("note", "Cash recovery");

        ObjectNode revPayload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("amount", -1000.00)
                .put("recoveredAmount", 0.00)
                .put("advanceDate", "2026-11-18")
                .put("reversesId", advId.toString())
                .put("note", "Entered by mistake");

        SyncPushResponse ownerResponse = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mAdv, "advance", advId, "upsert", null, advPayload, Instant.now()),
                        new SyncMutationRequest(mRec, "advance", recId, "upsert", null, recPayload, Instant.now()),
                        new SyncMutationRequest(mRev, "advance", revId, "upsert", null, revPayload, Instant.now())
                )),
                ownerPrincipal
        );

        assertThat(ownerResponse.results()).hasSize(3);
        assertThat(ownerResponse.results()).allSatisfy(r ->
                assertThat(r.status()).isEqualTo(SyncMutationStatus.APPLIED)
        );

        // Supervisor cannot push advances
        SyncPushResponse supResponse = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mSup, "advance", supAdvId, "upsert", null, advPayload, Instant.now())
                )),
                supervisorPrincipal
        );
        assertThat(supResponse.results().get(0).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(supResponse.results().get(0).reason()).isEqualTo("FORBIDDEN");
    }

    @Test
    @DisplayName("Duplicate reversal of the same advance is rejected")
    void duplicateAdvanceReversalRejected() {
        UUID workerId = UUID.randomUUID();
        UUID originalId = UUID.randomUUID();
        UUID revId = UUID.randomUUID();
        UUID mutationId = UUID.randomUUID();

        SyncRecordDto originalAdvance = new SyncRecordDto(
                "advance", originalId, orgId, 31L, Instant.now(), Instant.now(), null,
                Map.of(
                        "workerId", workerId.toString(),
                        "amount", new BigDecimal("500.00"),
                        "advanceDate", "2026-11-18",
                        "recoveredAmount", BigDecimal.ZERO
                )
        );

        when(processedMutationRepository.findByOrganizationIdAndMutationId(orgId, mutationId))
                .thenReturn(Optional.empty());
        when(syncStore.findRecord(orgId, "advance", revId)).thenReturn(Optional.empty());
        when(syncStore.existsInTenant(orgId, "worker", workerId)).thenReturn(true);
        when(syncStore.findRecord(orgId, "advance", originalId)).thenReturn(Optional.of(originalAdvance));
        when(syncStore.existsAdvanceReversal(orgId, originalId)).thenReturn(true);

        ObjectNode revPayload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("amount", -500.00)
                .put("advanceDate", "2026-11-18")
                .put("reversesId", originalId.toString());

        SyncPushResponse response = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mutationId, "advance", revId, "upsert", null, revPayload, Instant.now())
                )),
                ownerPrincipal
        );

        assertThat(response.results().get(0).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(response.results().get(0).reason()).isEqualTo("VALIDATION_ERROR");
    }

    @Test
    @DisplayName("Owner can push append-only payments; updates/deletes are immutable and supervisor is forbidden")
    void paymentsAppendOnlyAndRoleCheck() {
        UUID workerId = UUID.randomUUID();
        UUID paymentId = UUID.randomUUID();
        UUID mCreate = UUID.randomUUID();
        UUID mUpdate = UUID.randomUUID();
        UUID mDelete = UUID.randomUUID();
        UUID mSup = UUID.randomUUID();

        SyncRecordDto createdDto = new SyncRecordDto(
                "payment", paymentId, orgId, 40L, Instant.now(), Instant.now(), null,
                Map.of("paidAmount", new BigDecimal("2500.00"), "mode", "CASH")
        );

        when(processedMutationRepository.findByOrganizationIdAndMutationId(eq(orgId), any()))
                .thenReturn(Optional.empty());
        when(syncStore.existsInTenant(orgId, "worker", workerId)).thenReturn(true);
        when(syncStore.findRecord(orgId, "payment", paymentId))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(createdDto))
                .thenReturn(Optional.of(createdDto));
        when(syncStore.insertPayment(
                eq(orgId), eq(paymentId), eq(workerId),
                eq(LocalDate.of(2026, 11, 1)), eq(LocalDate.of(2026, 11, 30)),
                any(), any(), any(), eq(new BigDecimal("2500.00")), any(), eq("CASH"), any()
        )).thenReturn(createdDto);

        ObjectNode payload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("periodStart", "2026-11-01")
                .put("periodEnd", "2026-11-30")
                .put("gross", "5000.00")
                .put("deductions", "500.00")
                .put("net", "4500.00")
                .put("paidAmount", "2500.00")
                .put("paidOn", "2026-11-30T10:00:00Z")
                .put("mode", "CASH");

        SyncPushResponse ownerResponse = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mCreate, "payment", paymentId, "upsert", null, payload, Instant.now()),
                        new SyncMutationRequest(mUpdate, "payment", paymentId, "upsert", null, payload, Instant.now()),
                        new SyncMutationRequest(mDelete, "payment", paymentId, "delete", null, null, Instant.now())
                )),
                ownerPrincipal
        );

        assertThat(ownerResponse.results()).hasSize(3);
        assertThat(ownerResponse.results().get(0).status()).isEqualTo(SyncMutationStatus.APPLIED);
        assertThat(ownerResponse.results().get(1).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(ownerResponse.results().get(1).reason()).isEqualTo("APPEND_ONLY_IMMUTABLE");
        assertThat(ownerResponse.results().get(2).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(ownerResponse.results().get(2).reason()).isEqualTo("APPEND_ONLY_IMMUTABLE");

        SyncPushResponse supResponse = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mSup, "payment", UUID.randomUUID(), "upsert", null, payload, Instant.now())
                )),
                supervisorPrincipal
        );
        assertThat(supResponse.results().get(0).status()).isEqualTo(SyncMutationStatus.REJECTED);
        assertThat(supResponse.results().get(0).reason()).isEqualTo("FORBIDDEN");
    }

    @Test
    @DisplayName("Soft delete on attendance sets tombstone and requires matching baseVersion")
    void softDeleteAttendanceChecksVersion() {
        UUID mutationId = UUID.randomUUID();
        UUID attendanceId = UUID.randomUUID();
        Instant now = Instant.now();

        SyncRecordDto existing = new SyncRecordDto(
                "attendance", attendanceId, orgId, 30L, now, now, null,
                Map.of("workDate", "2026-11-18", "status", "PRESENT")
        );
        SyncRecordDto tombstoned = new SyncRecordDto(
                "attendance", attendanceId, orgId, 31L, now, now, now,
                Map.of("workDate", "2026-11-18", "status", "PRESENT")
        );

        when(processedMutationRepository.findByOrganizationIdAndMutationId(orgId, mutationId))
                .thenReturn(Optional.empty());
        when(syncStore.findRecord(orgId, "attendance", attendanceId))
                .thenReturn(Optional.of(existing));
        when(payrollPeriodRepository.existsLockedPeriodCoveringDate(orgId, PayrollPeriodStatus.LOCKED, LocalDate.of(2026, 11, 18)))
                .thenReturn(false);
        when(syncStore.softDelete(eq(orgId), eq("attendance"), eq(attendanceId), any()))
                .thenReturn(Optional.of(tombstoned));

        SyncPushResponse response = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mutationId, "attendance", attendanceId, "delete", 30L, null, now)
                )),
                supervisorPrincipal
        );

        assertThat(response.results().get(0).status()).isEqualTo(SyncMutationStatus.APPLIED);
        assertThat(response.results().get(0).serverRecord().deletedAt()).isNotNull();
        assertThat(response.results().get(0).serverRecord().serverVersion()).isEqualTo(31L);
    }

    @Test
    @DisplayName("Pull delegates to SyncStore with authenticated TenantContext organizationId")
    void pullUsesTenantContext() {
        SyncPullResponse expected = new SyncPullResponse(List.of(), 5L, false);
        when(syncStore.pullChanges(orgId, 5L, 100)).thenReturn(expected);

        SyncPullResponse actual = syncService.pull(5L, 100);

        assertThat(actual).isEqualTo(expected);
        verify(syncStore).pullChanges(orgId, 5L, 100);
    }

    @Test
    @DisplayName("Worker upsert accepts decimal rate serialized as a numeric string")
    void workerUpsertAcceptsStringRate() {
        UUID mutationId = UUID.randomUUID();
        UUID workerId = UUID.randomUUID();
        Instant now = Instant.now();

        when(processedMutationRepository.findByOrganizationIdAndMutationId(orgId, mutationId))
                .thenReturn(Optional.empty());
        when(syncStore.findRecord(orgId, "worker", workerId))
                .thenReturn(Optional.empty());

        SyncRecordDto created = new SyncRecordDto(
                "worker", workerId, orgId, 10L, now, now, null,
                Map.of("name", "Suresh Naik", "payType", "DAILY", "rate", new BigDecimal("600.00"), "active", true)
        );
        when(syncStore.insertWorker(
                eq(orgId), eq(workerId), eq("Suresh Naik"), eq("+919876543210"),
                isNull(), eq("Mason"), eq(PayType.DAILY), eq(new BigDecimal("600.00")), eq(true), any()
        )).thenReturn(created);

        ObjectNode payload = objectMapper.createObjectNode()
                .put("name", "Suresh Naik")
                .put("phone", "+919876543210")
                .put("skill", "Mason")
                .put("payType", "DAILY")
                .put("rate", "600.00")
                .put("active", true);

        SyncPushResponse response = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mutationId, "worker", workerId, "upsert", null, payload, now)
                )),
                ownerPrincipal
        );

        assertThat(response.results()).hasSize(1);
        assertThat(response.results().get(0).status()).isEqualTo(SyncMutationStatus.APPLIED);
    }

    @Test
    @DisplayName("Attendance upsert converts otHours to otMinutes when otMinutes is omitted")
    void attendanceUpsertConvertsOtHoursToOtMinutes() {
        UUID mutationId = UUID.randomUUID();
        UUID attendanceId = UUID.randomUUID();
        UUID workerId = UUID.randomUUID();
        UUID siteId = UUID.randomUUID();
        LocalDate workDate = LocalDate.of(2026, 12, 1);
        Instant now = Instant.now();

        when(processedMutationRepository.findByOrganizationIdAndMutationId(orgId, mutationId))
                .thenReturn(Optional.empty());
        when(payrollPeriodRepository.existsLockedPeriodCoveringDate(orgId, PayrollPeriodStatus.LOCKED, workDate))
                .thenReturn(false);
        when(syncStore.findRecord(orgId, "attendance", attendanceId)).thenReturn(Optional.empty());
        when(syncStore.findAttendanceByNaturalKey(orgId, workerId, siteId, workDate)).thenReturn(Optional.empty());
        when(syncStore.existsInTenant(orgId, "worker", workerId)).thenReturn(true);
        when(syncStore.existsInTenant(orgId, "site", siteId)).thenReturn(true);

        SyncRecordDto created = new SyncRecordDto(
                "attendance", attendanceId, orgId, 11L, now, now, null,
                Map.of("status", "PRESENT", "otMinutes", 90)
        );
        when(syncStore.insertAttendance(
                eq(orgId), eq(attendanceId), eq(workerId), eq(siteId), eq(workDate),
                eq(AttendanceStatus.PRESENT), isNull(), isNull(), eq(90), isNull(), eq(supervisorId), any()
        )).thenReturn(created);

        ObjectNode payload = objectMapper.createObjectNode()
                .put("workerId", workerId.toString())
                .put("siteId", siteId.toString())
                .put("workDate", workDate.toString())
                .put("status", "PRESENT")
                .put("otHours", 1.5);

        SyncPushResponse response = syncService.push(
                new SyncPushRequest(List.of(
                        new SyncMutationRequest(mutationId, "attendance", attendanceId, "upsert", null, payload, now)
                )),
                supervisorPrincipal
        );

        assertThat(response.results()).hasSize(1);
        assertThat(response.results().get(0).status()).isEqualTo(SyncMutationStatus.APPLIED);
    }
}
