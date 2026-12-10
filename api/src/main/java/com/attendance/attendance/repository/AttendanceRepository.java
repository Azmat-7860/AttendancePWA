package com.attendance.attendance.repository;

import com.attendance.attendance.entity.Attendance;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AttendanceRepository extends JpaRepository<Attendance, UUID> {

    Optional<Attendance> findByIdAndOrganizationId(UUID id, UUID organizationId);

    Optional<Attendance> findByOrganizationIdAndWorkerIdAndSiteIdAndWorkDate(
            UUID organizationId,
            UUID workerId,
            UUID siteId,
            LocalDate workDate
    );

    List<Attendance> findByOrganizationId(UUID organizationId);

    List<Attendance> findByOrganizationIdAndSiteIdAndWorkDateBetweenAndDeletedAtIsNull(
            UUID organizationId,
            UUID siteId,
            LocalDate from,
            LocalDate to
    );
}
