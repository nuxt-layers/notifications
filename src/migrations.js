import { readFile } from 'node:fs/promises';

export async function migrateNotifications(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('notifications-migration-v1'))");
    const found = await client.query("SELECT to_regclass('notifications.schema_revision') AS relation");
    if (found.rows[0].relation) {
      const revision = await client.query('SELECT version FROM notifications.schema_revision');
      if (revision.rows.length !== 1 || ![1,2,3].includes(revision.rows[0].version)) throw new Error('NOT_SCHEMA_INCOMPATIBLE');
    } else {
      await client.query(await readFile(new URL('../migrations/001.sql', import.meta.url), 'utf8'));
    }
    const revision = await client.query('SELECT version FROM notifications.schema_revision');
    if(revision.rows[0].version===1) await client.query(await readFile(new URL('../migrations/002.sql',import.meta.url),'utf8'));
    const after = await client.query('SELECT version FROM notifications.schema_revision');
    if(after.rows[0].version===2) await client.query(await readFile(new URL('../migrations/003.sql',import.meta.url),'utf8'));
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
