-- Daily, deduplicated activity. Existing user and exchange records remain unchanged.
-- Record dates in Japan time, not individual browsing events.
ALTER TABLE users ADD COLUMN activity_day TEXT;
CREATE TABLE activity_daily(
 day TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(day,user_id)
);
CREATE INDEX activity_daily_user ON activity_daily(user_id);
-- Begin charts from first day of actual collection, not migration time.
CREATE TABLE activity_tracking(
 id INTEGER PRIMARY KEY CHECK(id=1),
 started_day TEXT NOT NULL
);
CREATE INDEX users_created_usage ON users(created);
