package com.attendance.sync.dto;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record SyncRecordDto(
        String entity,
        UUID id,
        UUID organizationId,
        Long serverVersion,
        Instant createdAt,
        Instant updatedAt,
        Instant deletedAt,
        Map<String, Object> data
) {
}
