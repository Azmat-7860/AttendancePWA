package com.attendance.sync.controller;

import com.attendance.auth.security.UserPrincipal;
import com.attendance.sync.dto.SyncPullResponse;
import com.attendance.sync.dto.SyncPushRequest;
import com.attendance.sync.dto.SyncPushResponse;
import com.attendance.sync.service.SyncService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/sync")
public class SyncController {

    private final SyncService syncService;

    public SyncController(SyncService syncService) {
        this.syncService = syncService;
    }

    @PostMapping("/push")
    public ResponseEntity<SyncPushResponse> push(
            @Valid @RequestBody SyncPushRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        SyncPushResponse response = syncService.push(request, principal);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/pull")
    public ResponseEntity<SyncPullResponse> pull(
            @RequestParam(name = "cursor", required = false, defaultValue = "0") long cursor,
            @RequestParam(name = "limit", required = false, defaultValue = "100") int limit
    ) {
        if (cursor < 0) {
            throw new IllegalArgumentException("cursor must be non-negative");
        }
        if (limit < 1 || limit > 500) {
            throw new IllegalArgumentException("limit must be between 1 and 500");
        }
        SyncPullResponse response = syncService.pull(cursor, limit);
        return ResponseEntity.ok(response);
    }
}
