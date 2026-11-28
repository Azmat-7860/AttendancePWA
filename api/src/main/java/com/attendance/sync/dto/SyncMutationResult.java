package com.attendance.sync.dto;

import java.util.UUID;

public record SyncMutationResult(
        UUID mutationId,
        String entity,
        UUID entityId,
        SyncMutationStatus status,
        String reason,
        SyncRecordDto serverRecord
) {
}
