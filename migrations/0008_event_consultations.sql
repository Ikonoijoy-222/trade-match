-- One-way event contacts do not represent an agreed exchange.
-- Existing requests are unchanged; older Workers create mutual requests by default.
ALTER TABLE requests ADD COLUMN kind TEXT NOT NULL DEFAULT 'mutual' CHECK(kind IN ('mutual','event_consultation'));
DROP TRIGGER lock_match;
CREATE TRIGGER lock_match AFTER UPDATE OF status ON requests
 WHEN NEW.status='accepted' AND OLD.status='pending' AND NEW.kind='mutual'
BEGIN
 UPDATE rules SET active=0 WHERE id IN (NEW.a,NEW.b);
 UPDATE inventory SET qty=qty-COALESCE((SELECT SUM(s.qty) FROM rule_stock s WHERE s.rule_id IN (NEW.a,NEW.b) AND s.owner=inventory.owner AND s.card_key=inventory.card_key),0)
 WHERE EXISTS(SELECT 1 FROM rule_stock s WHERE s.rule_id IN (NEW.a,NEW.b) AND s.owner=inventory.owner AND s.card_key=inventory.card_key);
 DELETE FROM rule_stock WHERE rule_id IN (NEW.a,NEW.b);
END;
