-- Forward migration from the unaccepted revision 1; owner migration transaction only.
ALTER TABLE notifications.notices DISABLE ROW LEVEL SECURITY;
DROP INDEX notifications.notifications_source_identity;
ALTER TABLE notifications.notices ADD COLUMN source_identity text;
UPDATE notifications.notices SET source_identity=encode(sha256(convert_to(origin||'|'||(body->'intent'->>'sourceEvent')||'|'||(body->'intent'->>'sourceRevision')||'|'||(body->'intent'->>'purpose')||'|'||(body->'intent'->>'audience'),'UTF8')),'hex'),
 dedup=encode(sha256(convert_to(origin||'|'||dedup,'UTF8')),'hex');
ALTER TABLE notifications.notices ALTER COLUMN source_identity SET NOT NULL;
CREATE UNIQUE INDEX notifications_source_identity ON notifications.notices(tenant,origin,source_identity);
ALTER TABLE notifications.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications.notices FORCE ROW LEVEL SECURITY;
CREATE TABLE notifications.audit_evidence (
 tenant text NOT NULL, id uuid NOT NULL, body jsonb NOT NULL, receipt text,
 PRIMARY KEY(tenant,id)
);
ALTER TABLE notifications.audit_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications.audit_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_audit_evidence ON notifications.audit_evidence USING (tenant=current_setting('notifications.tenant',true)) WITH CHECK (tenant=current_setting('notifications.tenant',true));
CREATE INDEX notifications_audit_pending ON notifications.audit_evidence(tenant,id) WHERE receipt IS NULL;
GRANT SELECT,INSERT ON notifications.audit_evidence TO nl_notifications_runtime;
GRANT UPDATE(receipt) ON notifications.audit_evidence TO nl_notifications_runtime;
GRANT DELETE ON notifications.notices, notifications.events TO nl_notifications_runtime;
ALTER TABLE notifications.schema_revision DROP CONSTRAINT schema_revision_version_check;
ALTER TABLE notifications.schema_revision ADD CHECK(version IN (1,2));
UPDATE notifications.schema_revision SET version=2 WHERE version=1;
