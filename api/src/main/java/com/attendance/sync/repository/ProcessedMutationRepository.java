package com.attendance.sync.repository;

import com.attendance.sync.entity.ProcessedMutation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface ProcessedMutationRepository extends JpaRepository<ProcessedMutation, UUID> {

    Optional<ProcessedMutation> findByOrganizationIdAndMutationId(UUID organizationId, UUID mutationId);
}
