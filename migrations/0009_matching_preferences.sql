-- Existing offers retain exact OR/AND matching. A choose rule adds an N-of requirement.
ALTER TABLE rules ADD COLUMN want_count INTEGER NOT NULL DEFAULT 0 CHECK(want_count BETWEEN 0 AND 20);
ALTER TABLE users ADD COLUMN favorites_json TEXT NOT NULL DEFAULT '[]';
CREATE TABLE want_items(
 rule_id TEXT NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
 card_key TEXT NOT NULL,
 qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 99),
 priority INTEGER NOT NULL CHECK(priority BETWEEN 1 AND 3),
 PRIMARY KEY(rule_id,card_key)
);
CREATE INDEX want_items_card ON want_items(card_key,rule_id);
CREATE INDEX rule_stock_card ON rule_stock(card_key,rule_id);
INSERT INTO want_items(rule_id,card_key,qty,priority)
 SELECT r.id,
 CASE WHEN COALESCE(json_extract(j.value,'$.category'),'photo')='photo' THEN
  CASE WHEN COALESCE(json_extract(j.value,'$.itemId'),'')<>'' THEN json_array(json_extract(j.value,'$.group'),json_extract(j.value,'$.seriesId'),json_extract(j.value,'$.itemId'),json_extract(j.value,'$.edition'))
  ELSE json_array(json_extract(j.value,'$.group'),CASE WHEN COALESCE(json_extract(j.value,'$.seriesId'),'')<>'' THEN 'id:'||json_extract(j.value,'$.seriesId') ELSE 'name:'||json_extract(j.value,'$.series') END,json_extract(j.value,'$.member'),json_extract(j.value,'$.type'),json_extract(j.value,'$.edition')) END
 ELSE CASE WHEN COALESCE(json_extract(j.value,'$.itemId'),'')<>'' THEN json_array(json_extract(j.value,'$.category'),json_extract(j.value,'$.group'),json_extract(j.value,'$.seriesId'),json_extract(j.value,'$.itemId'),json_extract(j.value,'$.edition'))
  ELSE json_array(json_extract(j.value,'$.category'),json_extract(j.value,'$.group'),json_extract(j.value,'$.series'),json_extract(j.value,'$.member'),json_extract(j.value,'$.type'),json_extract(j.value,'$.edition')) END END,
 json_extract(j.value,'$.qty'),COALESCE(json_extract(j.value,'$.priority'),2)
 FROM rules r,json_each(r.want_json) j;
CREATE TRIGGER notification_choose_match AFTER INSERT ON want_items
BEGIN
 INSERT OR IGNORE INTO notifications(owner,kind,subject_key,created)
 SELECT b.owner,'match',n.id,n.created
 FROM rules n JOIN rule_stock st ON st.card_key=NEW.card_key JOIN rules b ON b.id=st.rule_id
 JOIN users u ON u.id=b.owner JOIN users me ON me.id=n.owner
 WHERE n.id=NEW.rule_id AND n.active=1 AND b.active=1 AND b.owner<>n.owner
 AND (n.mode='choose' OR b.mode='choose') AND ((n.mode<>'choose' AND EXISTS(SELECT 1 FROM wants w WHERE w.rule_id=n.id AND w.sig=b.offer_sig)) OR (n.mode='choose' AND (SELECT COUNT(*) FROM rule_stock st WHERE st.rule_id=b.id)=n.want_count AND NOT EXISTS(SELECT 1 FROM rule_stock st WHERE st.rule_id=b.id AND (st.qty<>1 OR NOT EXISTS(SELECT 1 FROM want_items wi WHERE wi.rule_id=n.id AND wi.card_key=st.card_key))))) AND ((b.mode<>'choose' AND EXISTS(SELECT 1 FROM wants w WHERE w.rule_id=b.id AND w.sig=n.offer_sig)) OR (b.mode='choose' AND (SELECT COUNT(*) FROM rule_stock st WHERE st.rule_id=n.id)=b.want_count AND NOT EXISTS(SELECT 1 FROM rule_stock st WHERE st.rule_id=n.id AND (st.qty<>1 OR NOT EXISTS(SELECT 1 FROM want_items wi WHERE wi.rule_id=b.id AND wi.card_key=st.card_key))))) AND b.expires>n.created AND u.consent=1 AND me.consent=1 AND u.banned=0 AND me.banned=0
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

-- Prevent old Workers from publishing unindexed rules in the migration/deploy gap.
DROP TRIGGER stock_version_guard;
CREATE TRIGGER stock_version_guard BEFORE INSERT ON rules
 WHEN NEW.stock_version<>2
 BEGIN SELECT RAISE(ABORT,'STOCK_UPDATE_REQUIRED'); END;
