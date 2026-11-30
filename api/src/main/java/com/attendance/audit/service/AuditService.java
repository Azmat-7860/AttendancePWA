package com.attendance.audit.service;

import com.attendance.audit.dto.AuditLogResponse;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface AuditService {

    void record(
            String entity,
            UUID entityId,
            String action,
            UUID userId,
            Map<String, Object> oldValue,
            Map<String, Object> newValue
    );

    List<AuditLogResponse> getHistory(String entity, UUID entityId);
}
