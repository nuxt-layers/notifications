-- Only qualified maintenance commands may retire source evidence and definition content.
GRANT UPDATE(body) ON notifications.definitions TO nl_notifications_runtime;
GRANT DELETE ON notifications.audit_evidence TO nl_notifications_runtime;
ALTER TABLE notifications.schema_revision DROP CONSTRAINT schema_revision_version_check;
ALTER TABLE notifications.schema_revision ADD CHECK(version IN (1,2,3));
UPDATE notifications.schema_revision SET version=3 WHERE version=2;
