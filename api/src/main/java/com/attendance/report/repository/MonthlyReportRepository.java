package com.attendance.report.repository;

import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MonthlyReportRepository extends JpaRepository<MonthlyReport, UUID> {

    List<MonthlyReport> findByOrganizationIdAndDeletedAtIsNullOrderByPeriodMonthDescVersionDesc(UUID organizationId);

    Optional<MonthlyReport> findTopByOrganizationIdAndPeriodMonthAndDeletedAtIsNullOrderByVersionDesc(
            UUID organizationId,
            String periodMonth
    );

    Optional<MonthlyReport> findByOrganizationIdAndPeriodMonthAndVersionAndDeletedAtIsNull(
            UUID organizationId,
            String periodMonth,
            int version
    );

    boolean existsByOrganizationIdAndPeriodMonthAndDeletedAtIsNull(
            UUID organizationId,
            String periodMonth
    );

    boolean existsByOrganizationIdAndPeriodMonthAndStatusAndDeletedAtIsNull(
            UUID organizationId,
            String periodMonth,
            MonthlyReportStatus status
    );

    List<MonthlyReport> findByOrganizationIdAndStatusAndDeletedAtIsNullOrderByPeriodMonthDescVersionDesc(
            UUID organizationId,
            MonthlyReportStatus status
    );
}
