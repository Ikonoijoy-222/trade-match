-- Additive migration: previous users and exchange records are retained.
-- NULL means there is no recorded site activity since this feature was deployed.
ALTER TABLE users ADD COLUMN last_seen INTEGER;
