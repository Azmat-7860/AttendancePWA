package com.attendance.payroll;

import com.attendance.audit.service.AuditService;
import com.attendance.auth.security.UserPrincipal;
import com.attendance.payroll.dto.CreatePayrollPeriodRequest;
import com.attendance.payroll.dto.PayrollPeriodResponse;
import com.attendance.payroll.serviceimpl.PayrollPeriodServiceImpl;
import com.attendance.sync.entity.PayrollPeriod;
import com.attendance.sync.entity.PayrollPeriodStatus;
import com.attendance.sync.repository.PayrollPeriodRepository;
import com.attendance.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PayrollPeriodServiceTest {

    @Mock
    private PayrollPeriodRepository payrollPeriodRepository;

    @Mock
    private AuditService auditService;

    private PayrollPeriodServiceImpl payrollPeriodService;
    private final UUID orgId = UUID.randomUUID();
    private final UUID ownerId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        payrollPeriodService = new PayrollPeriodServiceImpl(payrollPeriodRepository, auditService);
        TenantContext.setTenantId(orgId);
        UserPrincipal principal = new UserPrincipal(ownerId, orgId, "owner@acme.test", "OWNER");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, List.of())
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        TenantContext.clear();
    }

    @Test
    void createPeriodRejectsEndDateBeforeStartDate() {
        CreatePayrollPeriodRequest req = new CreatePayrollPeriodRequest(
                LocalDate.of(2026, 11, 30),
                LocalDate.of(2026, 11, 1)
        );
        assertThatThrownBy(() -> payrollPeriodService.createPeriod(req))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("endDate");
    }

    @Test
    void lockAndUnlockPeriodUpdatesStatusAndRecordsAudit() {
        UUID periodId = UUID.randomUUID();
        PayrollPeriod period = new PayrollPeriod();
        period.setId(periodId);
        period.setOrganizationId(orgId);
        period.setStartDate(LocalDate.of(2026, 11, 1));
        period.setEndDate(LocalDate.of(2026, 11, 30));
        period.setStatus(PayrollPeriodStatus.OPEN);

        when(payrollPeriodRepository.findByIdAndOrganizationIdAndDeletedAtIsNull(periodId, orgId))
                .thenReturn(Optional.of(period));
        when(payrollPeriodRepository.save(any(PayrollPeriod.class))).thenAnswer(inv -> inv.getArgument(0));

        PayrollPeriodResponse locked = payrollPeriodService.lockPeriod(periodId);
        assertThat(locked.status()).isEqualTo(PayrollPeriodStatus.LOCKED);
        assertThat(locked.lockedBy()).isEqualTo(ownerId);
        verify(auditService).record(eq("payroll_period"), eq(periodId), eq("LOCK"), eq(ownerId), any(), any());

        PayrollPeriodResponse unlocked = payrollPeriodService.unlockPeriod(periodId);
        assertThat(unlocked.status()).isEqualTo(PayrollPeriodStatus.OPEN);
        assertThat(unlocked.lockedBy()).isNull();
        verify(auditService).record(eq("payroll_period"), eq(periodId), eq("UNLOCK"), eq(ownerId), any(), any());
    }
}
