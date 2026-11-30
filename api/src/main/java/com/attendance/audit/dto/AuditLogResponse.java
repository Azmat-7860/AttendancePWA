package com.attendance.audit.dto;

import com.attendance.audit.entity.AuditLog;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record AuditLogResponse(
        UUID id,
        String entity,
        UUID entityId,
        String action,
        UUID userId,
        Map<String, Object> oldValue,
        Map<String, Object> newValue,
        Instant createdAt
) {
    public static AuditLogResponse fromEntity(AuditLog entry) {
        return new AuditLogResponse(
                entry.getId(),
                entry.getEntity(),
                entry.getEntityId(),
                entry.getAction(),
                entry.getUserId(),
                entry.getOldValue(),
                entry.getNewValue(),
                entry.getCreatedAt()
        );
    }
}
