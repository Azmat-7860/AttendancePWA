-- Add reverses_id to advances for explicit append-only reversal linkage
ALTER TABLE advances
    ADD COLUMN reverses_id UUID REFERENCES advances(id);

-- Prevent reversing the same advance entry more than once
CREATE UNIQUE INDEX idx_advances_unique_reversal
    ON advances (organization_id, reverses_id)
    WHERE reverses_id IS NOT NULL AND deleted_at IS NULL;
