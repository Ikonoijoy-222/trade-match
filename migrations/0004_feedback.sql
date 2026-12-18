-- One-way feedback, anonymous in the ordinary moderator view.
CREATE TABLE feedback(
 id TEXT PRIMARY KEY,
 owner TEXT REFERENCES users(id) ON DELETE SET NULL,
 category TEXT NOT NULL CHECK(category IN ('要望','不具合','その他')),
 message TEXT NOT NULL,
 created INTEGER NOT NULL,
 resolved INTEGER NOT NULL DEFAULT 0 CHECK(resolved IN (0,1))
);
CREATE INDEX feedback_created ON feedback(created);
CREATE INDEX feedback_status ON feedback(resolved,created);
-- Identity access is audited before it is returned to an authorized moderator.
CREATE TABLE feedback_reveals(
 id TEXT PRIMARY KEY,
 feedback_id TEXT NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
 admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 reason TEXT NOT NULL,
 created INTEGER NOT NULL
);
CREATE INDEX feedback_reveals_feedback ON feedback_reveals(feedback_id);
