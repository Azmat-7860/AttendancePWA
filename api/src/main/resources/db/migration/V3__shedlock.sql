-- =============================================================================
-- V3__shedlock.sql
-- Distributed scheduler lock table for ShedLock (TRD 13.1 / T4-04)
-- =============================================================================

CREATE TABLE shedlock (
    name VARCHAR(64) NOT NULL,
    lock_until TIMESTAMPTZ NOT NULL,
    locked_at TIMESTAMPTZ NOT NULL,
    locked_by VARCHAR(255) NOT NULL,
    PRIMARY KEY (name)
);
