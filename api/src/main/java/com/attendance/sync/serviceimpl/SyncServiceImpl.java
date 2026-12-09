package com.attendance.sync.serviceimpl;

import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.audit.service.AuditService;
import com.attendance.auth.security.UserPrincipal;
import com.attendance.sync.dto.*;
import com.attendance.sync.entity.PayrollPeriodStatus;
import com.attendance.sync.entity.ProcessedMutation;
import com.attendance.sync.repository.PayrollPeriodRepository;
import com.attendance.sync.repository.ProcessedMutationRepository;
import com.attendance.sync.service.SyncService;
import com.attendance.sync.service.SyncStore;
import com.attendance.tenant.TenantContext;
import com.attendance.user.entity.Role;
import com.attendance.worker.entity.PayType;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;

@Service
public class SyncServiceImpl implements SyncService {

    private static final Logger log = LoggerFactory.getLogger(SyncServiceImpl.class);

    private static final String OP_UPSERT = "upsert";
    private static final String OP_DELETE = "delete";

    private static final String REASON_STALE_VERSION = "STALE_VERSION";
    private static final String REASON_PERIOD_LOCKED = "PERIOD_LOCKED";
    private static final String REASON_VALIDATION_ERROR = "VALIDATION_ERROR";
    private static final String REASON_FORBIDDEN = "FORBIDDEN";
    private static final String REASON_NOT_FOUND = "NOT_FOUND";
    private static final String REASON_APPEND_ONLY_IMMUTABLE = "APPEND_ONLY_IMMUTABLE";
    private static final String REASON_UNSUPPORTED_ENTITY = "UNSUPPORTED_ENTITY";
    private static final String REASON_UNSUPPORTED_OPERATION = "UNSUPPORTED_OPERATION";

    private final ProcessedMutationRepository processedMutationRepository;
    private final PayrollPeriodRepository payrollPeriodRepository;
    private final SyncStore syncStore;
    private final AuditService auditService;
    private final TransactionTemplate requiresNewTx;

    public SyncServiceImpl(
            ProcessedMutationRepository processedMutationRepository,
            PayrollPeriodRepository payrollPeriodRepository,
            SyncStore syncStore,
            AuditService auditService,
            PlatformTransactionManager transactionManager
    ) {
        this.processedMutationRepository = processedMutationRepository;
        this.payrollPeriodRepository = payrollPeriodRepository;
        this.syncStore = syncStore;
        this.auditService = auditService;
        this.requiresNewTx = new TransactionTemplate(transactionManager);
        this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Override
    public SyncPushResponse push(SyncPushRequest request, UserPrincipal principal) {
        UUID orgId = TenantContext.requireTenantId();
        UUID userId = principal != null ? principal.userId() : null;
        boolean isOwner = principal != null && Role.OWNER.name().equalsIgnoreCase(principal.role());

        List<SyncMutationResult> results = new ArrayList<>(request.mutations().size());
        for (SyncMutationRequest mutation : request.mutations()) {
            SyncMutationResult result = requiresNewTx.execute(status ->
                    processSingleMutation(orgId, userId, isOwner, mutation)
            );
            results.add(result);
        }

        log.info("Sync push processed: organizationId={}, count={}", orgId, results.size());
        return new SyncPushResponse(results);
    }

    @Override
    public SyncPullResponse pull(long cursor, int limit) {
        UUID orgId = TenantContext.requireTenantId();
        SyncPullResponse response = syncStore.pullChanges(orgId, cursor, limit);
        log.debug("Sync pull completed: organizationId={}, cursor={}, returned={}, hasMore={}",
                orgId, cursor, response.changes().size(), response.hasMore());
        return response;
    }

    private SyncMutationResult processSingleMutation(
            UUID orgId,
            UUID userId,
            boolean isOwner,
            SyncMutationRequest mutation
    ) {
        String entity = normalize(mutation.entity());
        String op = normalize(mutation.op());

        Optional<ProcessedMutation> existingMutation = processedMutationRepository
                .findByOrganizationIdAndMutationId(orgId, mutation.mutationId());
        if (existingMutation.isPresent()) {
            SyncMutationStatus previousStatus = SyncMutationStatus.fromValue(existingMutation.get().getResult());
            SyncRecordDto currentRecord = syncStore.findRecord(orgId, entity, mutation.entityId()).orElse(null);
            log.debug("Skipping duplicate mutation: organizationId={}, mutationId={}, status={}",
                    orgId, mutation.mutationId(), previousStatus);
            return new SyncMutationResult(
                    mutation.mutationId(),
                    entity,
                    mutation.entityId(),
                    previousStatus,
                    null,
                    currentRecord
            );
        }

        SyncMutationResult result;
        try {
            if (!OP_UPSERT.equals(op) && !OP_DELETE.equals(op)) {
                result = rejected(mutation, entity, REASON_UNSUPPORTED_OPERATION, null);
            } else {
                result = switch (entity) {
                    case "attendance" -> handleAttendance(orgId, userId, isOwner, mutation, op);
                    case "site" -> handleSite(orgId, isOwner, mutation, op);
                    case "worker" -> handleWorker(orgId, mutation, op);
                    case "worker_site" -> handleWorkerSite(orgId, mutation, op);
                    case "advance" -> handleAdvance(orgId, isOwner, mutation, op);
                    case "payment" -> handlePayment(orgId, isOwner, mutation, op);
                    default -> rejected(mutation, entity, REASON_UNSUPPORTED_ENTITY, null);
                };
            }
        } catch (ValidationException ex) {
            log.debug("Validation error for mutation: organizationId={}, mutationId={}, entity={}",
                    orgId, mutation.mutationId(), entity);
            result = rejected(mutation, entity, REASON_VALIDATION_ERROR, null);
        }

        ProcessedMutation processed = new ProcessedMutation(mutation.mutationId(), result.status().getValue());
        processed.setOrganizationId(orgId);
        processedMutationRepository.save(processed);

        return result;
    }

    private SyncMutationResult handleAttendance(
            UUID orgId,
            UUID userId,
            boolean isOwner,
            SyncMutationRequest mutation,
            String op
    ) {
        UUID entityId = mutation.entityId();
        Optional<SyncRecordDto> existingOpt = syncStore.findRecord(orgId, "attendance", entityId);

        if (OP_DELETE.equals(op)) {
            if (existingOpt.isEmpty()) {
                return rejected(mutation, "attendance", REASON_NOT_FOUND, null);
            }
            SyncRecordDto existing = existingOpt.get();
            LocalDate workDate = LocalDate.parse((String) existing.data().get("workDate"));
            if (!isOwner && isPeriodLocked(orgId, workDate)) {
                return rejected(mutation, "attendance", REASON_PERIOD_LOCKED, existing);
            }
            if (!versionMatches(mutation.baseVersion(), existing.serverVersion())) {
                return conflict(mutation, "attendance", existing);
            }
            SyncRecordDto deleted = syncStore.softDelete(orgId, "attendance", entityId, Instant.now())
                    .orElse(existing);
            auditService.record("attendance", entityId, "DELETE", userId, existing.data(), deleted.data());
            return applied(mutation, "attendance", deleted);
        }

        JsonNode payload = requirePayload(mutation.payload());
        UUID workerId = requireUuid(payload, "workerId");
        UUID siteId = requireUuid(payload, "siteId");
        LocalDate workDate = requireLocalDate(payload, "workDate");
        AttendanceStatus status = requireEnum(payload, "status", AttendanceStatus.class);
        Instant inTime = optionalInstant(payload, "inTime");
        Instant outTime = optionalInstant(payload, "outTime");
        int otMinutes;
        if (hasNonNull(payload, "otMinutes")) {
            otMinutes = optionalInt(payload, "otMinutes", 0);
        } else if (hasNonNull(payload, "otHours")) {
            BigDecimal otHours = requireNonNegativeDecimal(payload, "otHours");
            try {
                otMinutes = otHours.multiply(BigDecimal.valueOf(60))
                        .setScale(0, RoundingMode.HALF_UP)
                        .intValueExact();
            } catch (ArithmeticException ex) {
                throw new ValidationException("Invalid value for otHours");
            }
        } else {
            otMinutes = 0;
        }
        if (otMinutes < 0) {
            throw new ValidationException("otMinutes must be >= 0");
        }
        String note = optionalString(payload, "note");
        UUID markedBy = optionalUuid(payload, "markedBy");
        if (markedBy == null) {
            markedBy = userId;
        }

        if (!isOwner && isPeriodLocked(orgId, workDate)) {
            return rejected(mutation, "attendance", REASON_PERIOD_LOCKED, existingOpt.orElse(null));
        }

        if (existingOpt.isPresent()) {
            SyncRecordDto existing = existingOpt.get();
            if (!versionMatches(mutation.baseVersion(), existing.serverVersion())) {
                return conflict(mutation, "attendance", existing);
            }
            SyncRecordDto updated = syncStore.updateAttendance(
                    orgId, entityId, status, inTime, outTime, otMinutes, note, markedBy, Instant.now()
            );
            auditService.record("attendance", entityId, "UPDATE", userId, existing.data(), updated.data());
            return applied(mutation, "attendance", updated);
        }

        if (mutation.baseVersion() != null && mutation.baseVersion() > 0) {
            return rejected(mutation, "attendance", REASON_NOT_FOUND, null);
        }

        Optional<SyncRecordDto> byNaturalKey = syncStore.findAttendanceByNaturalKey(orgId, workerId, siteId, workDate);
        if (byNaturalKey.isPresent()) {
            return conflict(mutation, "attendance", byNaturalKey.get());
        }

        if (!syncStore.existsInTenant(orgId, "worker", workerId)
                || !syncStore.existsInTenant(orgId, "site", siteId)) {
            return rejected(mutation, "attendance", REASON_NOT_FOUND, null);
        }

        SyncRecordDto created = syncStore.insertAttendance(
                orgId, entityId, workerId, siteId, workDate, status,
                inTime, outTime, otMinutes, note, markedBy, Instant.now()
        );
        auditService.record("attendance", entityId, "CREATE", userId, null, created.data());
        return applied(mutation, "attendance", created);
    }

    private SyncMutationResult handleSite(
            UUID orgId,
            boolean isOwner,
            SyncMutationRequest mutation,
            String op
    ) {
        if (!isOwner) {
            return rejected(mutation, "site", REASON_FORBIDDEN, null);
        }

        UUID entityId = mutation.entityId();
        Optional<SyncRecordDto> existingOpt = syncStore.findRecord(orgId, "site", entityId);

        if (OP_DELETE.equals(op)) {
            if (existingOpt.isEmpty()) {
                return rejected(mutation, "site", REASON_NOT_FOUND, null);
            }
            SyncRecordDto existing = existingOpt.get();
            if (isStaleLww(mutation.clientTime(), existing.updatedAt())) {
                return applied(mutation, "site", existing);
            }
            SyncRecordDto deleted = syncStore.softDelete(orgId, "site", entityId, mutation.clientTime())
                    .orElse(existing);
            return applied(mutation, "site", deleted);
        }

        JsonNode payload = requirePayload(mutation.payload());

        if (existingOpt.isPresent()) {
            SyncRecordDto existing = existingOpt.get();
            if (isStaleLww(mutation.clientTime(), existing.updatedAt())) {
                return applied(mutation, "site", existing);
            }
            Map<String, Object> data = existing.data();
            String name = hasNonNull(payload, "name") ? requireNonBlankString(payload, "name") : (String) data.get("name");
            String address = payload.has("address") ? optionalString(payload, "address") : (String) data.get("address");
            boolean active = payload.has("active") ? payload.get("active").asBoolean() : (Boolean) data.get("active");
            SyncRecordDto updated = syncStore.updateSite(orgId, entityId, name, address, active, mutation.clientTime());
            return applied(mutation, "site", updated);
        }

        String name = requireNonBlankString(payload, "name");
        String address = optionalString(payload, "address");
        boolean active = !payload.has("active") || payload.get("active").asBoolean(true);
        SyncRecordDto created = syncStore.insertSite(orgId, entityId, name, address, active, mutation.clientTime());
        return applied(mutation, "site", created);
    }

    private SyncMutationResult handleWorker(
            UUID orgId,
            SyncMutationRequest mutation,
            String op
    ) {
        UUID entityId = mutation.entityId();
        Optional<SyncRecordDto> existingOpt = syncStore.findRecord(orgId, "worker", entityId);

        if (OP_DELETE.equals(op)) {
            if (existingOpt.isEmpty()) {
                return rejected(mutation, "worker", REASON_NOT_FOUND, null);
            }
            SyncRecordDto existing = existingOpt.get();
            if (isStaleLww(mutation.clientTime(), existing.updatedAt())) {
                return applied(mutation, "worker", existing);
            }
            SyncRecordDto deleted = syncStore.softDelete(orgId, "worker", entityId, mutation.clientTime())
                    .orElse(existing);
            return applied(mutation, "worker", deleted);
        }

        JsonNode payload = requirePayload(mutation.payload());

        if (existingOpt.isPresent()) {
            SyncRecordDto existing = existingOpt.get();
            if (isStaleLww(mutation.clientTime(), existing.updatedAt())) {
                return applied(mutation, "worker", existing);
            }
            Map<String, Object> data = existing.data();
            String name = hasNonNull(payload, "name") ? requireNonBlankString(payload, "name") : (String) data.get("name");
            String phone = payload.has("phone") ? optionalString(payload, "phone") : (String) data.get("phone");
            String photoKey = payload.has("photoKey") ? optionalString(payload, "photoKey") : (String) data.get("photoKey");
            String skill = payload.has("skill") ? optionalString(payload, "skill") : (String) data.get("skill");
            PayType payType = hasNonNull(payload, "payType")
                    ? requireEnum(payload, "payType", PayType.class)
                    : PayType.valueOf((String) data.get("payType"));
            BigDecimal rate = hasNonNull(payload, "rate")
                    ? requireNonNegativeDecimal(payload, "rate")
                    : (BigDecimal) data.get("rate");
            boolean active = payload.has("active") ? payload.get("active").asBoolean() : (Boolean) data.get("active");

            SyncRecordDto updated = syncStore.updateWorker(
                    orgId, entityId, name, phone, photoKey, skill, payType, rate, active, mutation.clientTime()
            );
            return applied(mutation, "worker", updated);
        }

        String name = requireNonBlankString(payload, "name");
        String phone = optionalString(payload, "phone");
        String photoKey = optionalString(payload, "photoKey");
        String skill = optionalString(payload, "skill");
        PayType payType = requireEnum(payload, "payType", PayType.class);
        BigDecimal rate = requireNonNegativeDecimal(payload, "rate");
        boolean active = !payload.has("active") || payload.get("active").asBoolean(true);

        SyncRecordDto created = syncStore.insertWorker(
                orgId, entityId, name, phone, photoKey, skill, payType, rate, active, mutation.clientTime()
        );
        return applied(mutation, "worker", created);
    }

    private SyncMutationResult handleWorkerSite(
            UUID orgId,
            SyncMutationRequest mutation,
            String op
    ) {
        UUID entityId = mutation.entityId();
        Optional<SyncRecordDto> existingOpt = syncStore.findRecord(orgId, "worker_site", entityId);

        if (OP_DELETE.equals(op)) {
            if (existingOpt.isEmpty()) {
                return rejected(mutation, "worker_site", REASON_NOT_FOUND, null);
            }
            SyncRecordDto existing = existingOpt.get();
            if (isStaleLww(mutation.clientTime(), existing.updatedAt())) {
                return applied(mutation, "worker_site", existing);
            }
            SyncRecordDto deleted = syncStore.softDelete(orgId, "worker_site", entityId, mutation.clientTime())
                    .orElse(existing);
            return applied(mutation, "worker_site", deleted);
        }

        JsonNode payload = requirePayload(mutation.payload());

        if (existingOpt.isPresent()) {
            SyncRecordDto existing = existingOpt.get();
            if (isStaleLww(mutation.clientTime(), existing.updatedAt())) {
                return applied(mutation, "worker_site", existing);
            }
            Map<String, Object> data = existing.data();
            LocalDate fromDate = hasNonNull(payload, "fromDate")
                    ? requireLocalDate(payload, "fromDate")
                    : LocalDate.parse((String) data.get("fromDate"));
            LocalDate toDate = payload.has("toDate")
                    ? optionalLocalDate(payload, "toDate")
                    : (data.get("toDate") != null ? LocalDate.parse((String) data.get("toDate")) : null);
            SyncRecordDto updated = syncStore.updateWorkerSite(orgId, entityId, fromDate, toDate, mutation.clientTime());
            return applied(mutation, "worker_site", updated);
        }

        UUID workerId = requireUuid(payload, "workerId");
        UUID siteId = requireUuid(payload, "siteId");
        LocalDate fromDate = requireLocalDate(payload, "fromDate");
        LocalDate toDate = optionalLocalDate(payload, "toDate");

        if (!syncStore.existsInTenant(orgId, "worker", workerId)
                || !syncStore.existsInTenant(orgId, "site", siteId)) {
            return rejected(mutation, "worker_site", REASON_NOT_FOUND, null);
        }

        SyncRecordDto created = syncStore.insertWorkerSite(
                orgId, entityId, workerId, siteId, fromDate, toDate, mutation.clientTime()
        );
        return applied(mutation, "worker_site", created);
    }

    private SyncMutationResult handleAdvance(
            UUID orgId,
            boolean isOwner,
            SyncMutationRequest mutation,
            String op
    ) {
        if (!isOwner) {
            return rejected(mutation, "advance", REASON_FORBIDDEN, null);
        }
        UUID entityId = mutation.entityId();
        Optional<SyncRecordDto> existingOpt = syncStore.findRecord(orgId, "advance", entityId);

        if (OP_DELETE.equals(op) || existingOpt.isPresent()) {
            return rejected(mutation, "advance", REASON_APPEND_ONLY_IMMUTABLE, existingOpt.orElse(null));
        }

        JsonNode payload = requirePayload(mutation.payload());
        UUID workerId = requireUuid(payload, "workerId");
        BigDecimal amount = requireDecimal(payload, "amount");
        LocalDate advanceDate = requireLocalDate(payload, "advanceDate");
        String note = optionalString(payload, "note");
        BigDecimal recoveredAmount = hasNonNull(payload, "recoveredAmount")
                ? requireDecimal(payload, "recoveredAmount")
                : BigDecimal.ZERO;
        UUID reversesId = optionalUuid(payload, "reversesId");

        if (amount.compareTo(BigDecimal.ZERO) == 0 && recoveredAmount.compareTo(BigDecimal.ZERO) == 0) {
            throw new ValidationException("amount and recoveredAmount must not both be zero");
        }

        if (!syncStore.existsInTenant(orgId, "worker", workerId)) {
            return rejected(mutation, "advance", REASON_NOT_FOUND, null);
        }

        if (reversesId != null) {
            if (reversesId.equals(entityId)) {
                throw new ValidationException("advance cannot reverse itself");
            }
            Optional<SyncRecordDto> originalOpt = syncStore.findRecord(orgId, "advance", reversesId);
            if (originalOpt.isEmpty() || originalOpt.get().deletedAt() != null) {
                return rejected(mutation, "advance", REASON_NOT_FOUND, null);
            }
            Object origWorkerId = originalOpt.get().data() != null
                    ? originalOpt.get().data().get("workerId")
                    : null;
            if (origWorkerId == null || !workerId.toString().equals(origWorkerId.toString())) {
                throw new ValidationException("reversesId belongs to a different worker");
            }
            if (syncStore.existsAdvanceReversal(orgId, reversesId)) {
                throw new ValidationException("advance already reversed");
            }
        } else {
            if (amount.compareTo(BigDecimal.ZERO) < 0 || recoveredAmount.compareTo(BigDecimal.ZERO) < 0) {
                throw new ValidationException("amount and recoveredAmount must be >= 0 unless reversing an entry");
            }
        }

        SyncRecordDto created = syncStore.insertAdvance(
                orgId, entityId, workerId, amount, advanceDate, note, recoveredAmount, reversesId, Instant.now()
        );
        auditService.record("advance", entityId, "CREATE", null, null, created.data());
        return applied(mutation, "advance", created);
    }

    private SyncMutationResult handlePayment(
            UUID orgId,
            boolean isOwner,
            SyncMutationRequest mutation,
            String op
    ) {
        if (!isOwner) {
            return rejected(mutation, "payment", REASON_FORBIDDEN, null);
        }
        UUID entityId = mutation.entityId();
        Optional<SyncRecordDto> existingOpt = syncStore.findRecord(orgId, "payment", entityId);

        if (OP_DELETE.equals(op) || existingOpt.isPresent()) {
            return rejected(mutation, "payment", REASON_APPEND_ONLY_IMMUTABLE, existingOpt.orElse(null));
        }

        JsonNode payload = requirePayload(mutation.payload());
        UUID workerId = requireUuid(payload, "workerId");
        LocalDate periodStart = requireLocalDate(payload, "periodStart");
        LocalDate periodEnd = requireLocalDate(payload, "periodEnd");
        if (periodEnd.isBefore(periodStart)) {
            throw new ValidationException("periodEnd must not be before periodStart");
        }
        BigDecimal gross = hasNonNull(payload, "gross") ? requireDecimal(payload, "gross") : BigDecimal.ZERO;
        BigDecimal deductions = hasNonNull(payload, "deductions") ? requireDecimal(payload, "deductions") : BigDecimal.ZERO;
        BigDecimal net = hasNonNull(payload, "net") ? requireDecimal(payload, "net") : BigDecimal.ZERO;
        BigDecimal paidAmount = hasNonNull(payload, "paidAmount") ? requireDecimal(payload, "paidAmount") : BigDecimal.ZERO;
        Instant paidOn = optionalInstant(payload, "paidOn");
        String mode = optionalString(payload, "mode");

        if (!syncStore.existsInTenant(orgId, "worker", workerId)) {
            return rejected(mutation, "payment", REASON_NOT_FOUND, null);
        }

        SyncRecordDto created = syncStore.insertPayment(
                orgId, entityId, workerId, periodStart, periodEnd,
                gross, deductions, net, paidAmount, paidOn, mode, Instant.now()
        );
        auditService.record("payment", entityId, "CREATE", null, null, created.data());
        return applied(mutation, "payment", created);
    }

    private boolean isPeriodLocked(UUID orgId, LocalDate workDate) {
        return payrollPeriodRepository.existsLockedPeriodCoveringDate(orgId, PayrollPeriodStatus.LOCKED, workDate);
    }

    private static boolean versionMatches(Long baseVersion, Long serverVersion) {
        return baseVersion != null && baseVersion.equals(serverVersion);
    }

    private static boolean isStaleLww(Instant clientTime, Instant serverUpdatedAt) {
        return serverUpdatedAt != null && clientTime.isBefore(serverUpdatedAt);
    }

    private static SyncMutationResult applied(SyncMutationRequest m, String entity, SyncRecordDto record) {
        return new SyncMutationResult(m.mutationId(), entity, m.entityId(), SyncMutationStatus.APPLIED, null, record);
    }

    private static SyncMutationResult conflict(SyncMutationRequest m, String entity, SyncRecordDto serverRecord) {
        return new SyncMutationResult(
                m.mutationId(), entity, m.entityId(), SyncMutationStatus.CONFLICT, REASON_STALE_VERSION, serverRecord
        );
    }

    private static SyncMutationResult rejected(
            SyncMutationRequest m,
            String entity,
            String reason,
            SyncRecordDto serverRecord
    ) {
        return new SyncMutationResult(
                m.mutationId(), entity, m.entityId(), SyncMutationStatus.REJECTED, reason, serverRecord
        );
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private static JsonNode requirePayload(JsonNode payload) {
        if (payload == null || !payload.isObject()) {
            throw new ValidationException("payload must be a JSON object");
        }
        return payload;
    }

    private static boolean hasNonNull(JsonNode node, String field) {
        return node.has(field) && !node.get(field).isNull();
    }

    private static String requireNonBlankString(JsonNode node, String field) {
        if (!hasNonNull(node, field) || !node.get(field).isTextual() || node.get(field).asText().isBlank()) {
            throw new ValidationException(field + " is required");
        }
        return node.get(field).asText().trim();
    }

    private static String optionalString(JsonNode node, String field) {
        if (!hasNonNull(node, field)) {
            return null;
        }
        return node.get(field).asText();
    }

    private static UUID requireUuid(JsonNode node, String field) {
        String raw = requireNonBlankString(node, field);
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            throw new ValidationException("Invalid UUID for " + field);
        }
    }

    private static UUID optionalUuid(JsonNode node, String field) {
        if (!hasNonNull(node, field)) {
            return null;
        }
        try {
            return UUID.fromString(node.get(field).asText().trim());
        } catch (IllegalArgumentException ex) {
            throw new ValidationException("Invalid UUID for " + field);
        }
    }

    private static LocalDate requireLocalDate(JsonNode node, String field) {
        String raw = requireNonBlankString(node, field);
        try {
            return LocalDate.parse(raw);
        } catch (DateTimeParseException ex) {
            throw new ValidationException("Invalid date for " + field);
        }
    }

    private static LocalDate optionalLocalDate(JsonNode node, String field) {
        if (!hasNonNull(node, field)) {
            return null;
        }
        try {
            return LocalDate.parse(node.get(field).asText().trim());
        } catch (DateTimeParseException ex) {
            throw new ValidationException("Invalid date for " + field);
        }
    }

    private static Instant optionalInstant(JsonNode node, String field) {
        if (!hasNonNull(node, field)) {
            return null;
        }
        try {
            return Instant.parse(node.get(field).asText().trim());
        } catch (DateTimeParseException ex) {
            throw new ValidationException("Invalid timestamp for " + field);
        }
    }

    private static int optionalInt(JsonNode node, String field, int defaultVal) {
        if (!hasNonNull(node, field)) {
            return defaultVal;
        }
        if (!node.get(field).canConvertToInt()) {
            throw new ValidationException("Invalid integer for " + field);
        }
        return node.get(field).asInt();
    }

    private static BigDecimal requireDecimal(JsonNode node, String field) {
        if (!hasNonNull(node, field)) {
            throw new ValidationException("Invalid decimal for " + field);
        }
        JsonNode fieldNode = node.get(field);
        if (fieldNode.isNumber()) {
            return fieldNode.decimalValue();
        }
        if (fieldNode.isTextual()) {
            String raw = fieldNode.asText().trim();
            if (!raw.isEmpty()) {
                try {
                    return new BigDecimal(raw);
                } catch (NumberFormatException ex) {
                    throw new ValidationException("Invalid decimal for " + field);
                }
            }
        }
        throw new ValidationException("Invalid decimal for " + field);
    }

    private static BigDecimal requireNonNegativeDecimal(JsonNode node, String field) {
        BigDecimal value = requireDecimal(node, field);
        if (value.compareTo(BigDecimal.ZERO) < 0) {
            throw new ValidationException(field + " must be >= 0");
        }
        return value;
    }

    private static <E extends Enum<E>> E requireEnum(JsonNode node, String field, Class<E> enumType) {
        String raw = requireNonBlankString(node, field).toUpperCase(Locale.ROOT);
        try {
            return Enum.valueOf(enumType, raw);
        } catch (IllegalArgumentException ex) {
            throw new ValidationException("Invalid value for " + field);
        }
    }

    private static final class ValidationException extends RuntimeException {
        ValidationException(String message) {
            super(message);
        }
    }
}
