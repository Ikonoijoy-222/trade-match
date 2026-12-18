-- Private, server-generated notifications. No free text or counterparty identity.
CREATE TABLE notifications(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('match','request','accepted','expiry')),
 subject_key TEXT NOT NULL,
 created INTEGER NOT NULL,
 read_at INTEGER,
 UNIQUE(owner,kind,subject_key)
);
CREATE INDEX notifications_owner ON notifications(owner,id);
CREATE INDEX notifications_created ON notifications(created);
CREATE INDEX notifications_subject ON notifications(kind,subject_key);
CREATE INDEX notifications_unread ON notifications(owner,id) WHERE read_at IS NULL;
-- The push endpoint is a sensitive, validated capability URL. A session FK stops
-- delivery after logout or session expiry, and owner FK stops delivery on withdrawal.
CREATE TABLE push_subscriptions(
 endpoint TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 session_hash TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE,
 client_key TEXT NOT NULL,
 auth_key TEXT NOT NULL,
 last_id INTEGER NOT NULL,
 created INTEGER NOT NULL,
 next_attempt INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX push_subscriptions_owner ON push_subscriptions(owner);
CREATE INDEX push_subscriptions_attempt ON push_subscriptions(next_attempt);
CREATE TRIGGER notification_request AFTER INSERT ON requests WHEN NEW.status='pending'
BEGIN
 INSERT OR IGNORE INTO notifications(owner,kind,subject_key,created) VALUES(NEW.receiver,'request',NEW.id,NEW.created);
END;
CREATE TRIGGER notification_accepted AFTER UPDATE OF status ON requests WHEN NEW.status='accepted' AND OLD.status='pending'
BEGIN
 INSERT OR IGNORE INTO notifications(owner,kind,subject_key,created) VALUES(NEW.sender,'accepted',NEW.id,NEW.accepted);
END;
-- New reciprocal matches are discovered as indexed want signatures are published.
-- Send at most one notice per matched user per newly published rule.
CREATE TRIGGER notification_match AFTER INSERT ON wants
BEGIN
 INSERT OR IGNORE INTO notifications(owner,kind,subject_key,created)
 SELECT b.owner,'match',n.id,n.created
 FROM rules n JOIN rules b ON b.offer_sig=NEW.sig JOIN wants wb ON wb.rule_id=b.id AND wb.sig=n.offer_sig
 JOIN users u ON u.id=b.owner JOIN users me ON me.id=n.owner
 WHERE n.id=NEW.rule_id AND n.active=1 AND b.active=1 AND b.owner<>n.owner
 AND b.expires>n.created AND u.consent=1 AND me.consent=1 AND u.banned=0 AND me.banned=0
 AND NOT EXISTS(SELECT 1 FROM blocks bl WHERE (bl.owner=n.owner AND bl.target=b.owner) OR (bl.owner=b.owner AND bl.target=n.owner))
 AND EXISTS(SELECT 1 FROM json_each(n.methods_json) m,json_each(b.methods_json) k WHERE
  (json_extract(m.value,'$.kind')='post' AND json_extract(k.value,'$.kind')='post')
  OR (json_extract(m.value,'$.kind')='event' AND json_extract(k.value,'$.kind')='event' AND json_extract(m.value,'$.date')>=date('now','+9 hours')
   AND ((json_extract(m.value,'$.eventId') IS NOT NULL AND json_extract(m.value,'$.eventId')=json_extract(k.value,'$.eventId')
     AND EXISTS(SELECT 1 FROM events e WHERE e.id=json_extract(m.value,'$.eventId') AND e.active=1 AND e.event_date>=date('now','+9 hours')))
    OR (json_extract(m.value,'$.eventId') IS NULL AND json_extract(k.value,'$.eventId') IS NULL AND json_extract(m.value,'$.date')=json_extract(k.value,'$.date') AND json_extract(m.value,'$.name')=json_extract(k.value,'$.name')))))
 GROUP BY b.owner;
 INSERT OR IGNORE INTO notifications(owner,kind,subject_key,created)
 SELECT n.owner,'match',n.id,n.created FROM rules n
 WHERE n.id=NEW.rule_id AND EXISTS(SELECT 1 FROM notifications WHERE kind='match' AND subject_key=n.id AND owner<>n.owner);
END;
CREATE INDEX rules_active_expiry ON rules(active,expires);
