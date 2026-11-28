package com.attendance.sync.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record SyncPushRequest(
        @NotNull(message = "mutations must not be null")
        @Size(max = 50, message = "Batch size must not exceed 50 mutations")
        @Valid
        List<SyncMutationRequest> mutations
) {
}
