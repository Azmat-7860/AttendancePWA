package com.attendance.sync.entity;

import com.attendance.common.entity.BaseTenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.util.UUID;

/**
 * Idempotency record for sync mutations, unique per (organization_id, mutation_id).
 */
@Entity
@Table(name = "processed_mutations")
public class ProcessedMutation extends BaseTenantEntity {

    @Column(name = "mutation_id", nullable = false)
    private UUID mutationId;

    @Column(name = "result", nullable = false, length = 16)
    private String result;

    public ProcessedMutation() {
    }

    public ProcessedMutation(UUID mutationId, String result) {
        this.mutationId = mutationId;
        this.result = result;
    }

    public UUID getMutationId() {
        return mutationId;
    }

    public void setMutationId(UUID mutationId) {
        this.mutationId = mutationId;
    }

    public String getResult() {
        return result;
    }

    public void setResult(String result) {
        this.result = result;
    }
}
