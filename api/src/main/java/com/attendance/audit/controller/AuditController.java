package com.attendance.audit.controller;

import com.attendance.audit.dto.AuditLogResponse;
import com.attendance.audit.service.AuditService;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/audit")
@Validated
public class AuditController {

    private final AuditService auditService;

    public AuditController(AuditService auditService) {
        this.auditService = auditService;
    }

    @GetMapping
    public ResponseEntity<List<AuditLogResponse>> getHistory(
            @RequestParam @NotBlank String entity,
            @RequestParam @NotNull UUID entityId
    ) {
        return ResponseEntity.ok(auditService.getHistory(entity, entityId));
    }
}
