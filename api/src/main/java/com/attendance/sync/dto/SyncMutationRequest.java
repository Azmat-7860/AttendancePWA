package com.attendance.sync.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.util.UUID;

public record SyncMutationRequest(
        @NotNull(message = "mutationId is required")
        UUID mutationId,

        @NotBlank(message = "entity is required")
        String entity,

        @NotNull(message = "entityId is required")
        UUID entityId,

        @NotBlank(message = "op is required")
        String op,

        Long baseVersion,

        JsonNode payload,

        @NotNull(message = "clientTime is required")
        Instant clientTime
) {
}
