package com.attendance.sync.dto;

import java.util.List;

public record SyncPushResponse(
        List<SyncMutationResult> results
) {
}
