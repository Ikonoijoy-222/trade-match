-- Additive stock/priority model. Backfill the minimum stock implied by existing active offers.
ALTER TABLE wants ADD COLUMN priority INTEGER NOT NULL DEFAULT 2 CHECK(priority BETWEEN 1 AND 3);
-- Reject outdated Workers creating offers without reservations during the deployment gap.
ALTER TABLE rules ADD COLUMN stock_version INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER stock_version_guard BEFORE INSERT ON rules
 WHEN NEW.stock_version<>1
 BEGIN SELECT RAISE(ABORT,'STOCK_UPDATE_REQUIRED'); END;
CREATE TABLE inventory(
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 card_key TEXT NOT NULL,
 card_json TEXT NOT NULL,
 qty INTEGER NOT NULL CHECK(qty BETWEEN 0 AND 9999),
 PRIMARY KEY(owner,card_key)
);
CREATE TABLE rule_stock(
 rule_id TEXT NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
 owner TEXT NOT NULL,
 card_key TEXT NOT NULL,
 qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 99),
 PRIMARY KEY(rule_id,card_key),
 FOREIGN KEY(owner,card_key) REFERENCES inventory(owner,card_key) ON DELETE CASCADE
);
CREATE INDEX rule_stock_inventory ON rule_stock(owner,card_key);
CREATE VIEW legacy_active_stock AS
 SELECT r.id AS rule_id,r.owner,
 CASE WHEN json_extract(j.value,'$.itemId')<>'' AND json_extract(j.value,'$.itemId') IS NOT NULL
 THEN json_array(json_extract(j.value,'$.group'),json_extract(j.value,'$.seriesId'),json_extract(j.value,'$.itemId'),json_extract(j.value,'$.edition'))
 ELSE json_array(json_extract(j.value,'$.group'),CASE WHEN COALESCE(json_extract(j.value,'$.seriesId'),'')<>'' THEN 'id:'||json_extract(j.value,'$.seriesId') ELSE 'name:'||json_extract(j.value,'$.series') END,json_extract(j.value,'$.member'),json_extract(j.value,'$.type'),json_extract(j.value,'$.edition')) END AS card_key,
 json_set(j.value,'$.qty',1) AS card_json,CAST(json_extract(j.value,'$.qty') AS INTEGER) AS qty
 FROM rules r,json_each(r.give_json) j WHERE r.active=1;
INSERT INTO inventory(owner,card_key,card_json,qty)
 SELECT owner,card_key,MIN(card_json),SUM(qty) FROM legacy_active_stock GROUP BY owner,card_key;
INSERT INTO rule_stock(rule_id,owner,card_key,qty)
 SELECT rule_id,owner,card_key,qty FROM legacy_active_stock;
DROP VIEW legacy_active_stock;

-- Reservations only count while a rule is active. All relevant changes are atomic in D1.
CREATE TRIGGER stock_reserve_guard BEFORE INSERT ON rule_stock
 WHEN NOT EXISTS(SELECT 1 FROM rules r WHERE r.id=NEW.rule_id AND r.owner=NEW.owner AND r.active=1)
 OR COALESCE((SELECT qty FROM inventory WHERE owner=NEW.owner AND card_key=NEW.card_key),-1)
 < NEW.qty+COALESCE((SELECT SUM(s.qty) FROM rule_stock s JOIN rules r ON r.id=s.rule_id WHERE s.owner=NEW.owner AND s.card_key=NEW.card_key AND r.active=1),0)
 BEGIN SELECT RAISE(ABORT,'STOCK_UNAVAILABLE'); END;
CREATE TRIGGER stock_quantity_guard BEFORE UPDATE OF qty ON inventory
 WHEN NEW.qty<COALESCE((SELECT SUM(s.qty) FROM rule_stock s JOIN rules r ON r.id=s.rule_id WHERE s.owner=OLD.owner AND s.card_key=OLD.card_key AND r.active=1),0)
 BEGIN SELECT RAISE(ABORT,'STOCK_RESERVED'); END;
-- Closing a rule frees its reservation. Approval first closes both then subtracts their stock.
DROP TRIGGER lock_match;
CREATE TRIGGER lock_match AFTER UPDATE OF status ON requests WHEN NEW.status='accepted' AND OLD.status='pending'
BEGIN
 UPDATE rules SET active=0 WHERE id IN (NEW.a,NEW.b);
 UPDATE inventory SET qty=qty-COALESCE((SELECT SUM(s.qty) FROM rule_stock s WHERE s.rule_id IN (NEW.a,NEW.b) AND s.owner=inventory.owner AND s.card_key=inventory.card_key),0)
 WHERE EXISTS(SELECT 1 FROM rule_stock s WHERE s.rule_id IN (NEW.a,NEW.b) AND s.owner=inventory.owner AND s.card_key=inventory.card_key);
 DELETE FROM rule_stock WHERE rule_id IN (NEW.a,NEW.b);
END;
CREATE TRIGGER inventory_limit_guard BEFORE INSERT ON inventory
 WHEN NOT EXISTS(SELECT 1 FROM inventory WHERE owner=NEW.owner AND card_key=NEW.card_key)
 AND (SELECT COUNT(*) FROM inventory WHERE owner=NEW.owner)>=2000
 BEGIN SELECT RAISE(ABORT,'INVENTORY_LIMIT'); END;
