package com.attendance.advance.repository;

import com.attendance.advance.entity.Advance;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AdvanceRepository extends JpaRepository<Advance, UUID> {

    Optional<Advance> findByIdAndOrganizationId(UUID id, UUID organizationId);

    List<Advance> findByOrganizationId(UUID organizationId);
}
