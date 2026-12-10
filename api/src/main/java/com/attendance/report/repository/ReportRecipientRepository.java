package com.attendance.report.repository;

import com.attendance.report.entity.ReportRecipient;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ReportRecipientRepository extends JpaRepository<ReportRecipient, UUID> {

    List<ReportRecipient> findByOrganizationIdAndDeletedAtIsNullOrderByCreatedAtAsc(UUID organizationId);

    List<ReportRecipient> findByOrganizationIdAndActiveTrueAndDeletedAtIsNull(UUID organizationId);

    Optional<ReportRecipient> findByOrganizationIdAndEmailIgnoreCase(UUID organizationId, String email);

    List<ReportRecipient> findByOrganizationId(UUID organizationId);
}
