package com.attendance.payroll.serviceimpl;

import com.attendance.audit.service.AuditService;
import com.attendance.auth.security.UserPrincipal;
import com.attendance.payroll.dto.CreatePayrollPeriodRequest;
import com.attendance.payroll.dto.PayrollPeriodResponse;
import com.attendance.payroll.service.PayrollPeriodService;
import com.attendance.sync.entity.PayrollPeriod;
import com.attendance.sync.entity.PayrollPeriodStatus;
import com.attendance.sync.repository.PayrollPeriodRepository;
import com.attendance.tenant.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class PayrollPeriodServiceImpl implements PayrollPeriodService {

    private static final Logger log = LoggerFactory.getLogger(PayrollPeriodServiceImpl.class);
    private static final String AUDIT_ENTITY = "payroll_period";

    private final PayrollPeriodRepository payrollPeriodRepository;
    private final AuditService auditService;

    public PayrollPeriodServiceImpl(
            PayrollPeriodRepository payrollPeriodRepository,
            AuditService auditService
    ) {
        this.payrollPeriodRepository = payrollPeriodRepository;
        this.auditService = auditService;
    }

    @Override
    @Transactional(readOnly = true)
    public List<PayrollPeriodResponse> listPeriods() {
        UUID orgId = TenantContext.requireTenantId();
        return payrollPeriodRepository
                .findByOrganizationIdAndDeletedAtIsNullOrderByStartDateDesc(orgId)
                .stream()
                .map(PayrollPeriodResponse::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    @PreAuthorize("hasRole('OWNER')")
    public PayrollPeriodResponse createPeriod(CreatePayrollPeriodRequest request) {
        UUID orgId = TenantContext.requireTenantId();
        if (request.endDate().isBefore(request.startDate())) {
            throw new IllegalArgumentException("endDate must not be before startDate");
        }
        if (payrollPeriodRepository.existsByOrganizationIdAndStartDateAndEndDateAndDeletedAtIsNull(
                orgId, request.startDate(), request.endDate())) {
            throw new IllegalArgumentException("Payroll period already exists for the specified dates");
        }

        PayrollPeriod period = new PayrollPeriod();
        period.setOrganizationId(orgId);
        period.setStartDate(request.startDate());
        period.setEndDate(request.endDate());
        period.setStatus(PayrollPeriodStatus.OPEN);
        period = payrollPeriodRepository.save(period);

        auditService.record(
                AUDIT_ENTITY,
                period.getId(),
                "CREATE",
                currentUserId(),
                null,
                snapshot(period)
        );
        log.info("Created payroll period id: {} under organization id: {}", period.getId(), orgId);
        return PayrollPeriodResponse.fromEntity(period);
    }

    @Override
    @Transactional
    @PreAuthorize("hasRole('OWNER')")
    public PayrollPeriodResponse lockPeriod(UUID id) {
        UUID orgId = TenantContext.requireTenantId();
        PayrollPeriod period = payrollPeriodRepository.findByIdAndOrganizationIdAndDeletedAtIsNull(id, orgId)
                .orElseThrow(() -> new IllegalArgumentException("Payroll period not found"));

        Map<String, Object> oldSnapshot = snapshot(period);
        UUID userId = currentUserId();
        period.setStatus(PayrollPeriodStatus.LOCKED);
        period.setLockedBy(userId);
        period = payrollPeriodRepository.save(period);

        auditService.record(AUDIT_ENTITY, period.getId(), "LOCK", userId, oldSnapshot, snapshot(period));
        log.info("Locked payroll period id: {} under organization id: {}", period.getId(), orgId);
        return PayrollPeriodResponse.fromEntity(period);
    }

    @Override
    @Transactional
    @PreAuthorize("hasRole('OWNER')")
    public PayrollPeriodResponse unlockPeriod(UUID id) {
        UUID orgId = TenantContext.requireTenantId();
        PayrollPeriod period = payrollPeriodRepository.findByIdAndOrganizationIdAndDeletedAtIsNull(id, orgId)
                .orElseThrow(() -> new IllegalArgumentException("Payroll period not found"));

        Map<String, Object> oldSnapshot = snapshot(period);
        period.setStatus(PayrollPeriodStatus.OPEN);
        period.setLockedBy(null);
        period = payrollPeriodRepository.save(period);

        auditService.record(
                AUDIT_ENTITY,
                period.getId(),
                "UNLOCK",
                currentUserId(),
                oldSnapshot,
                snapshot(period)
        );
        log.info("Unlocked payroll period id: {} under organization id: {}", period.getId(), orgId);
        return PayrollPeriodResponse.fromEntity(period);
    }

    private UUID currentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof UserPrincipal principal) {
            return principal.userId();
        }
        return null;
    }

    private Map<String, Object> snapshot(PayrollPeriod period) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("startDate", period.getStartDate().toString());
        map.put("endDate", period.getEndDate().toString());
        map.put("status", period.getStatus().name());
        map.put("lockedBy", period.getLockedBy() != null ? period.getLockedBy().toString() : null);
        return map;
    }
}
