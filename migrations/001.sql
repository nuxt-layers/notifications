CREATE SCHEMA IF NOT EXISTS notifications;
REVOKE ALL ON SCHEMA notifications FROM PUBLIC;
CREATE TABLE IF NOT EXISTS notifications.schema_revision (version integer PRIMARY KEY CHECK (version = 1));
INSERT INTO notifications.schema_revision VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS notifications.definitions (
 tenant text NOT NULL, purpose text NOT NULL, version text NOT NULL,
 body jsonb NOT NULL, PRIMARY KEY (tenant,purpose,version)
);
CREATE TABLE IF NOT EXISTS notifications.notices (
 tenant text NOT NULL, id uuid NOT NULL, origin text NOT NULL, dedup text NOT NULL,
 fingerprint text NOT NULL, revision integer NOT NULL CHECK (revision > 0), body jsonb NOT NULL,
 PRIMARY KEY (tenant,id), UNIQUE (tenant,origin,dedup)
);
CREATE TABLE IF NOT EXISTS notifications.events (
 tenant text NOT NULL, id uuid NOT NULL, notice_id uuid NOT NULL, revision integer NOT NULL,
 body jsonb NOT NULL, checkpointed boolean NOT NULL DEFAULT false,
 PRIMARY KEY (tenant,id), UNIQUE (tenant,notice_id,revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_source_identity ON notifications.notices (tenant,origin,(body->'intent'->>'sourceEvent'),(body->'intent'->>'sourceRevision'),(body->'intent'->>'purpose'),(body->'intent'->>'audience'));
CREATE INDEX IF NOT EXISTS notifications_events_pending ON notifications.events (tenant,checkpointed,revision);
ALTER TABLE notifications.definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications.definitions FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications.notices FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications.events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_definitions ON notifications.definitions USING (tenant = current_setting('notifications.tenant',true)) WITH CHECK (tenant = current_setting('notifications.tenant',true));
CREATE POLICY tenant_notices ON notifications.notices USING (tenant = current_setting('notifications.tenant',true)) WITH CHECK (tenant = current_setting('notifications.tenant',true));
CREATE POLICY tenant_events ON notifications.events USING (tenant = current_setting('notifications.tenant',true)) WITH CHECK (tenant = current_setting('notifications.tenant',true));
GRANT USAGE ON SCHEMA notifications TO nl_notifications_runtime;
GRANT SELECT ON notifications.schema_revision TO nl_notifications_runtime;
GRANT SELECT,INSERT ON notifications.definitions TO nl_notifications_runtime;
GRANT SELECT,INSERT,UPDATE ON notifications.notices TO nl_notifications_runtime;
GRANT SELECT,INSERT ON notifications.events TO nl_notifications_runtime;
GRANT UPDATE (checkpointed) ON notifications.events TO nl_notifications_runtime;
