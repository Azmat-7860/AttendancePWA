package com.attendance.sync.dto;

import java.util.List;

public record SyncPullResponse(
        List<SyncRecordDto> changes,
        long nextCursor,
        boolean hasMore
) {
}
