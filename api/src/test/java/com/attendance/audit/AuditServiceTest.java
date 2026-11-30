package com.attendance.audit;

import com.attendance.audit.dto.AuditLogResponse;
import com.attendance.audit.entity.AuditLog;
import com.attendance.audit.repository.AuditLogRepository;
import com.attendance.audit.serviceimpl.AuditServiceImpl;
import com.attendance.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuditServiceTest {

    @Mock
    private AuditLogRepository auditLogRepository;

    private AuditServiceImpl auditService;
    private final UUID orgId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        auditService = new AuditServiceImpl(auditLogRepository);
        TenantContext.setTenantId(orgId);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void recordPersistsTenantScopedAuditEntry() {
        UUID entityId = UUID.randomUUID();
        Map<String, Object> oldValue = Map.of("status", "ABSENT");
        Map<String, Object> newValue = Map.of("status", "PRESENT");

        auditService.record("attendance", entityId, "UPDATE", userId, oldValue, newValue);

        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(captor.capture());

        AuditLog saved = captor.getValue();
        assertThat(saved.getOrganizationId()).isEqualTo(orgId);
        assertThat(saved.getEntity()).isEqualTo("attendance");
        assertThat(saved.getEntityId()).isEqualTo(entityId);
        assertThat(saved.getAction()).isEqualTo("UPDATE");
        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getOldValue()).isEqualTo(oldValue);
        assertThat(saved.getNewValue()).isEqualTo(newValue);
    }

    @Test
    void getHistoryReturnsEntriesScopedToTenant() {
        UUID entityId = UUID.randomUUID();
        AuditLog entry = new AuditLog();
        entry.setId(UUID.randomUUID());
        entry.setOrganizationId(orgId);
        entry.setEntity("attendance");
        entry.setEntityId(entityId);
        entry.setAction("CREATE");
        entry.setUserId(userId);
        entry.setNewValue(Map.of("status", "PRESENT"));

        when(auditLogRepository.findByOrganizationIdAndEntityAndEntityIdAndDeletedAtIsNullOrderByCreatedAtDesc(
                orgId, "attendance", entityId
        )).thenReturn(List.of(entry));

        List<AuditLogResponse> history = auditService.getHistory("attendance", entityId);

        assertThat(history).hasSize(1);
        assertThat(history.get(0).action()).isEqualTo("CREATE");
        assertThat(history.get(0).newValue()).containsEntry("status", "PRESENT");
    }
}
