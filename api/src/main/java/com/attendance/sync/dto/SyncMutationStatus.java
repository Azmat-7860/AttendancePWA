package com.attendance.sync.dto;

import com.fasterxml.jackson.annotation.JsonValue;

public enum SyncMutationStatus {
    APPLIED("applied"),
    CONFLICT("conflict"),
    REJECTED("rejected");

    private final String value;

    SyncMutationStatus(String value) {
        this.value = value;
    }

    @JsonValue
    public String getValue() {
        return value;
    }

    public static SyncMutationStatus fromValue(String value) {
        for (SyncMutationStatus status : values()) {
            if (status.value.equalsIgnoreCase(value)) {
                return status;
            }
        }
        throw new IllegalArgumentException("Unknown SyncMutationStatus: " + value);
    }
}
