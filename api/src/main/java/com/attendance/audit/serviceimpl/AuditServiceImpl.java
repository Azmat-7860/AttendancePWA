package com.attendance.audit.serviceimpl;

import com.attendance.audit.dto.AuditLogResponse;
import com.attendance.audit.entity.AuditLog;
import com.attendance.audit.repository.AuditLogRepository;
import com.attendance.audit.service.AuditService;
import com.attendance.tenant.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class AuditServiceImpl implements AuditService {

    private static final Logger log = LoggerFactory.getLogger(AuditServiceImpl.class);

    private final AuditLogRepository auditLogRepository;

    public AuditServiceImpl(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    @Override
    @Transactional
    public void record(
            String entity,
            UUID entityId,
            String action,
            UUID userId,
            Map<String, Object> oldValue,
            Map<String, Object> newValue
    ) {
        UUID orgId = TenantContext.requireTenantId();

        AuditLog entry = new AuditLog();
        entry.setOrganizationId(orgId);
        entry.setEntity(entity);
        entry.setEntityId(entityId);
        entry.setAction(action);
        entry.setUserId(userId);
        entry.setOldValue(oldValue);
        entry.setNewValue(newValue);

        auditLogRepository.save(entry);
        log.debug("Recorded audit entry: entity={}, entityId={}, action={}, organizationId={}",
                entity, entityId, action, orgId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<AuditLogResponse> getHistory(String entity, UUID entityId) {
        UUID orgId = TenantContext.requireTenantId();
        return auditLogRepository
                .findByOrganizationIdAndEntityAndEntityIdAndDeletedAtIsNullOrderByCreatedAtDesc(
                        orgId, entity.trim(), entityId
                )
                .stream()
                .map(AuditLogResponse::fromEntity)
                .toList();
    }
}
