package com.attendance.sync.repository;

import com.attendance.sync.entity.PayrollPeriod;
import com.attendance.sync.entity.PayrollPeriodStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Repository
public interface PayrollPeriodRepository extends JpaRepository<PayrollPeriod, UUID> {

    @Query("""
        SELECT COUNT(p) > 0 FROM PayrollPeriod p
        WHERE p.organizationId = :orgId
          AND p.status = :status
          AND p.deletedAt IS NULL
          AND p.startDate <= :targetDate
          AND p.endDate >= :targetDate
    """)
    boolean existsLockedPeriodCoveringDate(
            @Param("orgId") UUID orgId,
            @Param("status") PayrollPeriodStatus status,
            @Param("targetDate") LocalDate targetDate
    );

    List<PayrollPeriod> findByOrganizationId(UUID organizationId);

    List<PayrollPeriod> findByOrganizationIdAndDeletedAtIsNullOrderByStartDateDesc(UUID organizationId);

    java.util.Optional<PayrollPeriod> findByIdAndOrganizationIdAndDeletedAtIsNull(UUID id, UUID organizationId);

    boolean existsByOrganizationIdAndStartDateAndEndDateAndDeletedAtIsNull(
            UUID organizationId,
            LocalDate startDate,
            LocalDate endDate
    );
}
