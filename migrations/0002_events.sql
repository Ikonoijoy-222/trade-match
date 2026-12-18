-- Additive: existing users, rules, requests and sessions are unchanged.
CREATE TABLE events (
 id TEXT PRIMARY KEY,
 group_name TEXT NOT NULL,
 name TEXT NOT NULL,
 venue TEXT NOT NULL,
 event_date TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created INTEGER NOT NULL,
 updated INTEGER NOT NULL,
 UNIQUE(group_name,name,venue,event_date)
);
CREATE INDEX events_availability ON events(active,event_date);
-- Do not change the meaning of an event referenced by any existing rule.
CREATE TRIGGER event_lock_details BEFORE UPDATE OF group_name,name,venue,event_date ON events
WHEN (NEW.group_name<>OLD.group_name OR NEW.name<>OLD.name OR NEW.venue<>OLD.venue OR NEW.event_date<>OLD.event_date)
 AND EXISTS(SELECT 1 FROM rules r,json_each(r.methods_json) m WHERE json_extract(m.value,'$.eventId')=OLD.id)
BEGIN SELECT RAISE(ABORT,'EVENT_IN_USE'); END;
-- Enforce current, canonical managed event details even if an admin acts concurrently.
CREATE TRIGGER event_rule_guard BEFORE INSERT ON rules
WHEN EXISTS(SELECT 1 FROM json_each(NEW.methods_json) m
 WHERE json_extract(m.value,'$.eventId') IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM events e WHERE e.id=json_extract(m.value,'$.eventId')
  AND e.active=1 AND e.event_date>=date('now','+9 hours')
  AND e.event_date=json_extract(m.value,'$.date') AND e.name=json_extract(m.value,'$.name')
  AND e.venue=json_extract(m.value,'$.venue') AND e.group_name=json_extract(m.value,'$.group')))
BEGIN SELECT RAISE(ABORT,'EVENT_UNAVAILABLE'); END;
-- No new application may have only ended/disabled meeting methods.
CREATE TRIGGER event_request_guard BEFORE INSERT ON requests
WHEN NOT EXISTS(SELECT 1 FROM json_each(NEW.methods_json) m WHERE
 json_extract(m.value,'$.kind')='post' OR
 (json_extract(m.value,'$.kind')='event' AND json_extract(m.value,'$.date')>=date('now','+9 hours')
 AND (json_extract(m.value,'$.eventId') IS NULL OR EXISTS(SELECT 1 FROM events e
  WHERE e.id=json_extract(m.value,'$.eventId') AND e.active=1 AND e.event_date>=date('now','+9 hours')))))
BEGIN SELECT RAISE(ABORT,'EVENT_UNAVAILABLE'); END;
-- Pending requests without any usable meeting method expire when an event is stopped.
CREATE TRIGGER event_stop_pending AFTER UPDATE OF active ON events WHEN NEW.active=0
BEGIN
 UPDATE requests SET status='expired' WHERE status='pending'
 AND EXISTS(SELECT 1 FROM json_each(methods_json) m WHERE json_extract(m.value,'$.eventId')=NEW.id)
 AND NOT EXISTS(SELECT 1 FROM json_each(methods_json) m WHERE
 json_extract(m.value,'$.kind')='post' OR
 (json_extract(m.value,'$.kind')='event' AND json_extract(m.value,'$.date')>=date('now','+9 hours')
 AND (json_extract(m.value,'$.eventId') IS NULL OR EXISTS(SELECT 1 FROM events e
  WHERE e.id=json_extract(m.value,'$.eventId') AND e.active=1 AND e.event_date>=date('now','+9 hours')))));
END;
